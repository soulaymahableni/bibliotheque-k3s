import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { createBaseApp, finishApp, HttpError, parse, requireAdmin, requireAuth } from './http.js';

export const GENRES = ['roman', 'science-fiction', 'jeunesse', 'poésie', 'essai'];

const idSchema = z.string().regex(/^[0-9a-f]{24}$/, 'identifiant invalide');
const bookSchema = z.object({
  isbn: z.string().transform((v) => v.replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^(\d{9}[\dX]|\d{13})$/, 'ISBN à 10 ou 13 chiffres attendu')),
  title: z.string().trim().min(1, 'titre requis').max(200),
  author: z.string().trim().min(1, 'auteur requis').max(120),
  year: z.number().int().min(-3000).max(2100),
  genre: z.enum(GENRES),
  total: z.number().int().min(1, '1 exemplaire minimum').max(999),
});
const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  genre: z.enum(GENRES).optional(),
});
const holdSchema = z.object({ loanId: z.uuid() });

export function createApp({ config, db, logger }) {
  const app = createBaseApp({ db, logger });
  const admin = [requireAuth(config), requireAdmin];
  const expectedKey = Buffer.from(config.internalApiKey);

  const requireInternal = (req, _res, next) => {
    const key = Buffer.from(req.headers['x-internal-key'] ?? '');
    if (key.length !== expectedKey.length || !timingSafeEqual(key, expectedKey)) {
      throw new HttpError(403, 'Accès interne uniquement.');
    }
    next();
  };

  app.get('/api/books', async (req, res) => {
    res.json(await db.list(parse(listSchema, req.query)));
  });

  app.get('/api/books/:id', async (req, res) => {
    const book = await db.get(parse(idSchema, req.params.id));
    if (!book) throw new HttpError(404, 'Livre introuvable.');
    res.json(book);
  });

  app.post('/api/books', ...admin, async (req, res) => {
    const book = await db.create(parse(bookSchema, req.body));
    if (!book) throw new HttpError(409, 'Un livre porte déjà cet ISBN.');
    res.status(201).json(book);
  });

  app.put('/api/books/:id', ...admin, async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const outcome = await db.update(id, parse(bookSchema, req.body));
    if (outcome === 'missing') throw new HttpError(404, 'Livre introuvable.');
    if (outcome === 'duplicate') throw new HttpError(409, 'Un livre porte déjà cet ISBN.');
    if (outcome === 'conflict') {
      throw new HttpError(409, 'Trop d’exemplaires sont empruntés pour ce total, ou le stock vient de changer.');
    }
    res.json(await db.get(id));
  });

  app.delete('/api/books/:id', ...admin, async (req, res) => {
    const outcome = await db.remove(parse(idSchema, req.params.id));
    if (outcome === 'missing') throw new HttpError(404, 'Livre introuvable.');
    if (outcome === 'conflict') throw new HttpError(409, 'Des exemplaires de ce livre sont encore empruntés.');
    res.status(204).end();
  });

  // Routes internes, appelées par loan-service. L'Ingress ne les expose pas.
  app.post('/internal/books/:id/reserve', requireInternal, async (req, res) => {
    const { loanId } = parse(holdSchema, req.body);
    const { status, book } = await db.reserve(parse(idSchema, req.params.id), loanId);
    if (status === 'missing') throw new HttpError(404, 'Livre introuvable.');
    if (status === 'unavailable') throw new HttpError(409, 'Aucun exemplaire disponible.');
    res.json(book);
  });

  app.post('/internal/books/:id/release', requireInternal, async (req, res) => {
    const { loanId } = parse(holdSchema, req.body);
    await db.release(parse(idSchema, req.params.id), loanId);
    res.status(204).end();
  });

  return finishApp(app);
}
