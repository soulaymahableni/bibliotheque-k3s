import { z } from 'zod';
import { createCatalogClient } from './catalog.js';
import { createBaseApp, finishApp, HttpError, parse, requireAdmin, requireAuth } from './http.js';

const borrowSchema = z.object({
  bookId: z.string().regex(/^[0-9a-f]{24}$/, 'identifiant invalide'),
});
const idSchema = z.uuid('identifiant invalide');

export function createApp({ config, db, logger, catalog = createCatalogClient(config) }) {
  const app = createBaseApp({ db, logger });
  const auth = requireAuth(config);

  app.get('/api/loans', auth, async (req, res) => {
    res.json(await db.list({ userId: req.user.id }));
  });

  app.get('/api/loans/all', auth, requireAdmin, async (_req, res) => {
    res.json(await db.list({}));
  });

  // Emprunt réparti sur deux bases (petite saga) :
  // 1. emprunt « pending » dans PostgreSQL, 2. réservation dans le catalogue (MongoDB),
  // 3. emprunt « active ». En cas d'échec, on libère l'exemplaire et on efface l'étape 1.
  app.post('/api/loans', auth, async (req, res) => {
    const { bookId } = parse(borrowSchema, req.body);
    const loanId = await db.createPending({
      userId: req.user.id,
      userName: req.user.name,
      bookId,
      days: config.loanDays,
    });
    if (!loanId) throw new HttpError(409, 'Vous avez déjà emprunté ce livre.');
    try {
      const book = await catalog.reserve(bookId, loanId);
      res.status(201).json(await db.activate(loanId, book));
    } catch (err) {
      await cancel({ id: loanId, bookId }, req.log);
      throw err;
    }
  });

  app.post('/api/loans/:id/return', auth, async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const owner = req.user.role === 'admin' ? undefined : req.user.id;
    const loan = await db.giveBack(id, owner, (l) => catalog.release(l.bookId, l.id));
    if (!loan) throw new HttpError(404, 'Emprunt introuvable ou déjà rendu.');
    res.json(loan);
  });

  async function cancel({ id, bookId }, log) {
    try {
      await catalog.release(bookId, id); // idempotent
      await db.deletePending(id);
    } catch (err) {
      // L'emprunt reste « pending » : le nettoyage périodique réessaiera.
      log.warn({ err, loanId: id }, 'annulation différée');
    }
  }

  // Emprunts restés « pending » après l'arrêt brutal d'un pod ou une panne du catalogue.
  app.locals.cleanup = async () => {
    for (const loan of await db.stalePending()) await cancel(loan, logger);
  };
  setInterval(
    () => app.locals.cleanup().catch((err) => logger.warn({ err }, 'nettoyage impossible')),
    60_000,
  ).unref();

  return finishApp(app);
}
