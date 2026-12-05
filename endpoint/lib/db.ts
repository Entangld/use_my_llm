import { Pool } from 'pg';
const globalPool = globalThis as typeof globalThis & { umlPool?: Pool };
export const pool = globalPool.umlPool ?? new Pool({ connectionString: process.env.DATABASE_URL });
if (process.env.NODE_ENV !== 'production') globalPool.umlPool = pool;
