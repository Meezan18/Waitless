const mysql = require('mysql2/promise');
const { db } = require('./env');

const pool = mysql.createPool({
  ...db,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true, // keep DATE/DATETIME as strings, avoids timezone surprises
  timezone: 'Z',
});

const RETRYABLE = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);
const MAX_ATTEMPTS = 4;

/**
 * Runs `work(conn)` inside a transaction. Commits on success, rolls back on any error.
 * Deadlocks and lock timeouts are retried with a short jittered backoff, as MySQL
 * recommends: under heavy concurrency the database may abort one transaction to let
 * another through, and simply re-running it is the correct response.
 */
async function withTransaction(work) {
  for (let attempt = 1; ; attempt++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await work(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback().catch(() => {});
      if (!RETRYABLE.has(err.code) || attempt >= MAX_ATTEMPTS) throw err;
      await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 30));
    } finally {
      conn.release();
    }
  }
}

module.exports = { pool, withTransaction };
