import pg from 'pg';
import { getMigrations } from 'better-auth/db/migration';
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const migration = await getMigrations({database:pool, emailAndPassword:{enabled:true,disableSignUp:true}, secret:process.env.BETTER_AUTH_SECRET, baseURL:process.env.BETTER_AUTH_URL});
await migration.runMigrations();
await pool.query(`
CREATE TABLE IF NOT EXISTS uml_endpoints (id text primary key, domain text not null, key_hash text not null, revoked boolean not null default false, created_at timestamptz not null default now());
CREATE TABLE IF NOT EXISTS uml_logs (id text primary key, endpoint_id text not null, domain text not null, request jsonb not null, verdict text not null, reason text not null, created_at timestamptz not null default now());
CREATE INDEX IF NOT EXISTS uml_logs_created_at_idx ON uml_logs(created_at DESC);
`);
await pool.end();
console.log('Better Auth and application tables initialized.');
