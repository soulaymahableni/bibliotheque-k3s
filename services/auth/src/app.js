import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { createBaseApp, finishApp, HttpError, JWT_ISSUER, parse, requireAuth } from './http.js';

const email = z.email('adresse e-mail invalide').max(200).transform((v) => v.toLowerCase());
const registerSchema = z.object({
  email,
  name: z.string().trim().min(2, '2 caractères minimum').max(80),
  // bcrypt ignore tout ce qui dépasse 72 octets
  password: z.string().min(10, '10 caractères minimum')
    .refine((v) => Buffer.byteLength(v) <= 72, '72 octets maximum'),
});
const loginSchema = z.object({ email, password: z.string().min(1).max(200) });

const publicUser = ({ id, email, name, role }) => ({ id, email, name, role });

export function createApp({ config, db, logger }) {
  const app = createBaseApp({ db, logger });
  // Comparé quand l'e-mail est inconnu : le temps de réponse ne révèle pas les comptes existants.
  const dummyHash = bcrypt.hashSync('compte-inexistant', 10);

  const session = (user) => ({
    token: jwt.sign({ name: user.name, role: user.role }, config.jwtSecret, {
      algorithm: 'HS256',
      subject: user.id,
      issuer: JWT_ISSUER,
      expiresIn: config.jwtTtl,
    }),
    user: publicUser(user),
  });

  app.post('/api/auth/register', async (req, res) => {
    const { email, name, password } = parse(registerSchema, req.body);
    const user = await db.createUser({ email, name, passwordHash: await bcrypt.hash(password, 10) });
    if (!user) throw new HttpError(409, 'Un compte existe déjà avec cette adresse e-mail.');
    res.status(201).json(session(user));
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const user = await db.findByEmail(email);
    const valid = await bcrypt.compare(password, user?.password_hash ?? dummyHash);
    if (!user || !valid) throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
    res.json(session(user));
  });

  app.get('/api/auth/me', requireAuth(config), async (req, res) => {
    const user = await db.findById(req.user.id);
    if (!user) throw new HttpError(401, 'Ce compte n’existe plus.');
    res.json(publicUser(user));
  });

  return finishApp(app);
}
