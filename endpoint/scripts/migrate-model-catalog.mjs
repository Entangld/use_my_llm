import pg from 'pg';
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
 await pool.query(`CREATE TABLE IF NOT EXISTS uml_models (provider text NOT NULL, model text NOT NULL, input_price numeric NOT NULL CHECK (input_price >= 0), output_price numeric NOT NULL CHECK (output_price >= 0), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (provider, model))`);
 console.log('Model catalog initialized. Existing endpoints and guard settings are unchanged.');
} finally { await pool.end(); }
