import pg from 'pg';
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
 await pool.query(`ALTER TABLE uml_models
  ADD COLUMN IF NOT EXISTS cache_read_price numeric CHECK (cache_read_price >= 0),
  ADD COLUMN IF NOT EXISTS cache_write_5m_price numeric CHECK (cache_write_5m_price >= 0),
  ADD COLUMN IF NOT EXISTS cache_write_1h_price numeric CHECK (cache_write_1h_price >= 0),
  ADD COLUMN IF NOT EXISTS cache_write_30m_price numeric CHECK (cache_write_30m_price >= 0),
  ADD COLUMN IF NOT EXISTS cache_write_12h_price numeric CHECK (cache_write_12h_price >= 0)`);
 console.log('Cached token pricing is ready.');
} finally { await pool.end(); }
