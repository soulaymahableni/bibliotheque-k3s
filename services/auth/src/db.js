import bcrypt from 'bcryptjs';
import pg from 'pg';

const MIGRATION_LOCK = 41001;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text NOT NULL UNIQUE,
    name          text NOT NULL,
    password_hash text NOT NULL,
    role          text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
    created_at    timestamptz NOT NULL DEFAULT now()
  );
`;

async function migrate(pool, config) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Verrou : plusieurs réplicas peuvent démarrer en même temps.
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
    await client.query(SCHEMA);
    if (config.admin) {
      await client.query(
        `INSERT INTO users (email, name, password_hash, role)
         VALUES ($1, 'Administrateur', $2, 'admin') ON CONFLICT (email) DO NOTHING`,
        [config.admin.email, await bcrypt.hash(config.admin.password, 10)],
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function connect(config, logger) {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: 10,
    connectionTimeoutMillis: 3000,
  });
  pool.on('error', (err) => logger.error({ err }, 'connexion PostgreSQL perdue'));

  try {
    await migrate(pool, config);
  } catch (err) {
    await pool.end();
    throw err;
  }

  return {
    ping: () => pool.query('SELECT 1'),
    close: () => pool.end(),
    async createUser({ email, name, passwordHash }) {
      const { rows } = await pool.query(
        `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role`,
        [email, name, passwordHash],
      );
      return rows[0] ?? null;
    },
    async findByEmail(email) {
      const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      return rows[0] ?? null;
    },
    async findById(id) {
      const { rows } = await pool.query('SELECT id, email, name, role FROM users WHERE id = $1', [id]);
      return rows[0] ?? null;
    },
  };
}
