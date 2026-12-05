import pg from 'pg';
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query("CREATE TABLE IF NOT EXISTS uml_settings (id integer primary key CHECK (id = 1), terms text not null, guard_model text not null, execution_model text not null)");
  // Serialize migrations with settings writers and other migration processes.
  await client.query('LOCK TABLE uml_settings IN ACCESS EXCLUSIVE MODE');
  await client.query(`CREATE TABLE IF NOT EXISTS uml_terms_versions (
    version serial primary key, terms text not null, created_at timestamptz not null default now()
  )`);
  await client.query('ALTER TABLE uml_settings ADD COLUMN IF NOT EXISTS web_search boolean NOT NULL DEFAULT false');
  await client.query('ALTER TABLE uml_settings ADD COLUMN IF NOT EXISTS structured_outputs boolean NOT NULL DEFAULT false');
  await client.query("ALTER TABLE uml_settings ADD COLUMN IF NOT EXISTS guard_provider text NOT NULL DEFAULT 'openai'");
  await client.query("ALTER TABLE uml_settings ADD COLUMN IF NOT EXISTS execution_provider text NOT NULL DEFAULT 'ollama'");
  await client.query('ALTER TABLE uml_settings ADD COLUMN IF NOT EXISTS terms_version integer REFERENCES uml_terms_versions(version)');
  await client.query('ALTER TABLE uml_logs ADD COLUMN IF NOT EXISTS terms_version integer REFERENCES uml_terms_versions(version)');
  await client.query('ALTER TABLE uml_logs ADD COLUMN IF NOT EXISTS request_status text');
  await client.query('ALTER TABLE uml_logs ADD COLUMN IF NOT EXISTS failure_reason text');
  await client.query('ALTER TABLE uml_logs ADD COLUMN IF NOT EXISTS guard_provider text');
  await client.query('ALTER TABLE uml_logs ADD COLUMN IF NOT EXISTS execution_provider text');
  await client.query('ALTER TABLE uml_logs ADD COLUMN IF NOT EXISTS guard_model text');
  await client.query('ALTER TABLE uml_logs ADD COLUMN IF NOT EXISTS execution_model text');
  const { rows } = await client.query("SELECT terms FROM uml_settings WHERE id = 1 AND terms_version IS NULL AND length(trim(terms)) > 0");
  if (rows.length) {
    const v = await client.query('INSERT INTO uml_terms_versions(terms) VALUES ($1) RETURNING version', [rows[0].terms]);
    await client.query('UPDATE uml_settings SET terms_version = $1 WHERE id = 1', [v.rows[0].version]);
  }
  await client.query('COMMIT');
  console.log('Provider settings, terms versioning and activity log migration complete.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
