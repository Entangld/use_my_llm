import pg from 'pg';
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(`CREATE TABLE IF NOT EXISTS uml_settings (
    id integer primary key CHECK (id = 1),
    terms text not null,
    guard_model text not null,
    execution_model text not null
  )`);
  console.log('Settings table is ready. Sign in to configure usage terms and model identifiers.');
} finally {
  await pool.end();
}
