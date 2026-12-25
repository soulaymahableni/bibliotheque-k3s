// Socle HTTP du service : journaux JSON, sondes de santé, authentification, erreurs.
import express from 'express';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import pino from 'pino';
import pinoHttp from 'pino-http';

export const JWT_ISSUER = 'bibliocloud-auth';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createLogger(name) {
  return pino({
    name,
    level: process.env.LOG_LEVEL ?? 'info',
    redact: ['req.headers.authorization', 'req.headers["x-internal-key"]'],
  });
}

export function createBaseApp({ db, logger }) {
  const app = express();
  app.use(helmet());
  app.use(
    pinoHttp({ logger, autoLogging: { ignore: (req) => req.url.startsWith('/health/') } }),
  );
  app.use(express.json({ limit: '50kb' }));

  // Vivacité : le processus répond. Ne dépend volontairement pas de la base,
  // sinon une panne de base ferait redémarrer tous les pods.
  app.get('/health/live', (_req, res) => res.json({ status: 'ok' }));

  // Disponibilité : le pod ne reçoit du trafic que si sa base répond.
  app.get('/health/ready', async (req, res) => {
    try {
      await db.ping();
      res.json({ status: 'ready' });
    } catch (err) {
      req.log.warn({ err }, 'base de données injoignable');
      res.status(503).json({ status: 'unavailable' });
    }
  });
  return app;
}

export function requireAuth(config) {
  return (req, _res, next) => {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Connexion requise.');
    try {
      const claims = jwt.verify(token, config.jwtSecret, {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
      });
      req.user = { id: claims.sub, name: claims.name, role: claims.role };
    } catch {
      throw new HttpError(401, 'Session expirée ou invalide. Reconnectez-vous.');
    }
    next();
  };
}

export function requireAdmin(req, _res, next) {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'Action réservée aux administrateurs.');
  next();
}

export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const [issue] = result.error.issues;
    throw new HttpError(400, `${issue.path.join('.') || 'requête'} : ${issue.message}`);
  }
  return result.data;
}

export function finishApp(app) {
  app.use((_req, _res, next) => next(new HttpError(404, 'Ressource introuvable.')));
  app.use((err, req, res, _next) => {
    const status = err.status ?? 500;
    if (status >= 500) req.log.error({ err }, 'erreur serveur');
    const message = status === 500 ? 'Erreur interne du service.' : err.message;
    res.status(status).json({ error: message });
  });
  return app;
}
