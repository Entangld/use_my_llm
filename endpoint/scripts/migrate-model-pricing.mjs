import pg from 'pg';
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
 await pool.query(`ALTER TABLE uml_models
  ADD COLUMN IF NOT EXISTS reasoning_supported boolean,
  ADD COLUMN IF NOT EXISTS reasoning_pricing text CHECK (reasoning_pricing IN ('output', 'separate')),
  ADD COLUMN IF NOT EXISTS reasoning_price numeric CHECK (reasoning_price >= 0),
  ADD COLUMN IF NOT EXISTS web_search_supported boolean,
  ADD COLUMN IF NOT EXISTS web_search_price numeric CHECK (web_search_price >= 0),
  ADD COLUMN IF NOT EXISTS web_search_unit text CHECK (web_search_unit IN ('calls', 'queries'))`);
 console.log('Extended model pricing is ready.');
} finally { await pool.end(); }
