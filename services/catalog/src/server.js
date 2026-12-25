import { setTimeout as sleep } from 'node:timers/promises';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createLogger } from './http.js';
import { connect } from './db.js';

const config = loadConfig();
const logger = createLogger('catalog-service');

// La base peut démarrer après le service : on réessaie pendant une minute environ.
async function connectWithRetry(attempts = 30) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await connect(config, logger);
    } catch (err) {
      if (attempt === attempts) throw err;
      logger.warn({ attempt, reason: err.message }, 'base indisponible, nouvel essai dans 2 s');
      await sleep(2000);
    }
  }
}

const db = await connectWithRetry();
const app = createApp({ config, db, logger });
const server = app.listen(config.port, () => logger.info({ port: config.port }, 'service démarré'));

// Arrêt propre : Kubernetes envoie SIGTERM avant de supprimer le pod.
async function shutdown(signal) {
  logger.info({ signal }, 'arrêt en cours');
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
