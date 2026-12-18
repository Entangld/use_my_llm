import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query('CREATE INDEX IF NOT EXISTS uml_logs_created_at_idx ON uml_logs(created_at DESC)');
  console.log('Activity log index is ready.');
} finally {
  await pool.end();
}
