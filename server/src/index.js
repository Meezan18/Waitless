const http = require('http');
const app = require('./app');
const { port } = require('./config/env');
const { pool } = require('./config/db');
const { initSockets } = require('./sockets');

const server = http.createServer(app);
initSockets(server);

async function start() {
  try {
    await pool.query('SELECT 1');
    console.log('✓ Connected to MySQL');
  } catch (err) {
    console.error('✗ Cannot reach MySQL:', err.message);
    console.error('  Check DB_* values in server/.env, then run `npm run db:init`.');
    process.exit(1);
  }

  server.listen(port, () => console.log(`✓ Waitless API running on http://localhost:${port}`));
}

start();

const shutdown = () => {
  server.close(() => pool.end().then(() => process.exit(0)));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
