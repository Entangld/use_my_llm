import pg from 'pg';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
 await client.query('BEGIN');
 await client.query('LOCK TABLE uml_settings, uml_endpoints IN ACCESS EXCLUSIVE MODE');
 await client.query('ALTER TABLE uml_endpoints ADD COLUMN IF NOT EXISTS execution_provider text, ADD COLUMN IF NOT EXISTS execution_model text, ADD COLUMN IF NOT EXISTS structured_outputs boolean, ADD COLUMN IF NOT EXISTS web_search boolean');
 await client.query(`UPDATE uml_endpoints e SET execution_provider=s.execution_provider, execution_model=s.execution_model, structured_outputs=s.structured_outputs, web_search=s.web_search FROM uml_settings s WHERE s.id=1 AND e.execution_provider IS NULL`);
 await client.query('COMMIT');
 console.log('Endpoint execution settings migration complete.');
} catch (error) { await client.query('ROLLBACK'); throw error; }
finally { client.release(); await pool.end(); }
