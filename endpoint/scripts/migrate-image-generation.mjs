import pg from 'pg';
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
 await pool.query(`ALTER TABLE uml_models ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'text';
 ALTER TABLE uml_endpoints ADD COLUMN IF NOT EXISTS image_provider text;
 ALTER TABLE uml_endpoints ADD COLUMN IF NOT EXISTS image_model text;`);
 console.log('Image generation settings initialized.');
} finally {await pool.end()}
