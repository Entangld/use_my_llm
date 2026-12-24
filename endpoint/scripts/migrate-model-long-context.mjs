import pg from 'pg';
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
 await pool.query('ALTER TABLE uml_models ADD COLUMN IF NOT EXISTS long_context_pricing jsonb');
 console.log('Long-context pricing is ready.');
} finally { await pool.end(); }
