import pg from 'pg';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
 await client.query('BEGIN');
 await client.query('LOCK TABLE uml_settings, uml_endpoints IN ACCESS EXCLUSIVE MODE');
 await client.query('ALTER TABLE uml_endpoints ADD COLUMN IF NOT EXISTS terms text, ADD COLUMN IF NOT EXISTS terms_version integer REFERENCES uml_terms_versions(version)');
 const global = await client.query('SELECT terms, terms_version FROM uml_settings WHERE id=1');
 if (global.rows[0]) {
  let version = global.rows[0].terms_version;
  if (!version && global.rows[0].terms.trim()) {
   const created = await client.query('INSERT INTO uml_terms_versions(terms) VALUES($1) RETURNING version', [global.rows[0].terms]);
   version = created.rows[0].version;
  }
  await client.query('UPDATE uml_endpoints SET terms=$1, terms_version=$2 WHERE terms IS NULL', [global.rows[0].terms, version]);
 }
 await client.query('COMMIT');
 console.log('Endpoint terms migration complete.');
} catch (error) { await client.query('ROLLBACK'); throw error; }
finally { client.release(); await pool.end(); }
