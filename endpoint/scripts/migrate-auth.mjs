import pg from 'pg';
import { getMigrations } from 'better-auth/db/migration';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  // Match the authentication schema configuration used by init-db.mjs.
  const migration = await getMigrations({
    database: pool,
    emailAndPassword: { enabled: true, disableSignUp: true },
  });
  await migration.runMigrations();
  console.log('Better Auth migrations completed.');
} finally {
  await pool.end();
}
