// Creates the database (if missing) and applies schema.sql.
// Usage: npm run db:init
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { db } = require('../config/env');

async function main() {
  const conn = await mysql.createConnection({
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    multipleStatements: true,
  });

  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${db.database}\``);
  await conn.query(`USE \`${db.database}\``);

  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await conn.query(schema);

  console.log(`✓ Database "${db.database}" is ready`);
  await conn.end();
}

main().catch((err) => {
  console.error('✗ Failed to initialise database:', err.message);
  process.exit(1);
});
