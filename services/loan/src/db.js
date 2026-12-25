import pg from 'pg';

const MIGRATION_LOCK = 41002;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS loans (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL,
    user_name   text NOT NULL,
    book_id     text NOT NULL,
    book_title  text NOT NULL DEFAULT '',
    book_author text NOT NULL DEFAULT '',
    status      text NOT NULL CHECK (status IN ('pending', 'active', 'returned')),
    borrowed_at timestamptz NOT NULL DEFAULT now(),
    due_at      timestamptz NOT NULL,
    returned_at timestamptz
  );
  -- Un lecteur ne peut pas emprunter deux fois le même livre en même temps.
  CREATE UNIQUE INDEX IF NOT EXISTS loans_one_open_per_book
    ON loans (user_id, book_id) WHERE status <> 'returned';
  CREATE INDEX IF NOT EXISTS loans_by_user ON loans (user_id, borrowed_at DESC);
`;

const COLUMNS = `id, user_id AS "userId", user_name AS "userName", book_id AS "bookId",
  book_title AS "bookTitle", book_author AS "bookAuthor", status,
  borrowed_at AS "borrowedAt", due_at AS "dueAt", returned_at AS "returnedAt"`;

export async function connect(config, logger) {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: 10,
    connectionTimeoutMillis: 3000,
  });
  pool.on('error', (err) => logger.error({ err }, 'connexion PostgreSQL perdue'));

  async function transaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  try {
    await transaction(async (client) => {
      // Verrou : plusieurs réplicas peuvent démarrer en même temps.
      await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
      await client.query(SCHEMA);
    });
  } catch (err) {
    await pool.end();
    throw err;
  }

  return {
    ping: () => pool.query('SELECT 1'),
    close: () => pool.end(),

    async createPending({ userId, userName, bookId, days }) {
      const { rows } = await pool.query(
        `INSERT INTO loans (user_id, user_name, book_id, status, due_at)
         VALUES ($1, $2, $3, 'pending', now() + make_interval(days => $4))
         ON CONFLICT DO NOTHING RETURNING id`,
        [userId, userName, bookId, days],
      );
      return rows[0]?.id ?? null;
    },

    async activate(id, book) {
      const { rows } = await pool.query(
        `UPDATE loans SET status = 'active', book_title = $2, book_author = $3
         WHERE id = $1 AND status = 'pending' RETURNING ${COLUMNS}`,
        [id, book.title, book.author],
      );
      if (!rows[0]) throw new Error(`emprunt ${id} introuvable à l'activation`);
      return rows[0];
    },

    deletePending: (id) => pool.query(`DELETE FROM loans WHERE id = $1 AND status = 'pending'`, [id]),

    async stalePending() {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM loans
         WHERE status = 'pending' AND borrowed_at < now() - interval '2 minutes'`,
      );
      return rows;
    },

    async list({ userId }) {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM loans
         WHERE status <> 'pending' AND ($1::uuid IS NULL OR user_id = $1)
         ORDER BY (status = 'active') DESC, borrowed_at DESC LIMIT 200`,
        [userId ?? null],
      );
      return rows;
    },

    // Le retour n'est validé que si `release` a réussi ; sinon tout est annulé.
    giveBack: (id, userId, release) =>
      transaction(async (client) => {
        const { rows } = await client.query(
          `UPDATE loans SET status = 'returned', returned_at = now()
           WHERE id = $1 AND status = 'active' AND ($2::uuid IS NULL OR user_id = $2)
           RETURNING ${COLUMNS}`,
          [id, userId ?? null],
        );
        if (!rows[0]) return null;
        await release(rows[0]);
        return rows[0];
      }),
  };
}
