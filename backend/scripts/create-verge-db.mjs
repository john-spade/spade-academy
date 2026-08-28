// Creates a fresh dedicated database on the same Postgres server the
// current DATABASE_URL points at. Run: node scripts/create-verge-db.mjs
import 'dotenv/config';
import pkg from 'pg';
const { Client } = pkg;

const url = new URL(process.env.DATABASE_URL);
const dbName = 'verge_lms';
url.pathname = '/postgres'; // connect to the maintenance DB to create databases

const client = new Client({
  connectionString: url.toString(),
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

try {
  await client.connect();
  const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount > 0) {
    console.log(`Database "${dbName}" already exists.`);
  } else {
    await client.query(`CREATE DATABASE "${dbName}"`);
    console.log(`Created database "${dbName}".`);
  }
} catch (err) {
  console.error('Failed:', err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
