import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
if (!process.env.DATABASE_URL || !email) throw Error('Set DATABASE_URL and ADMIN_EMAIL');
let password=process.env.ADMIN_PASSWORD;
if (!password) {
 const rl=createInterface({input:process.stdin,output:process.stderr});
 password=await rl.question('Admin password (input visible): ');
 rl.close();
}
if(password.length<12) throw Error('Use a password of at least 12 characters');
const hash=await hashPassword(password);
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const client=await pool.connect();
try {
 await client.query('BEGIN');
 const existing=await client.query('SELECT id FROM "user" WHERE email=$1',[email]);
 if(existing.rowCount) throw Error('Admin account already exists; no changes made');
 const id=randomUUID();
 await client.query('INSERT INTO "user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES ($1,$2,$3,true,now(),now())',[id,'Administrator',email]);
 await client.query('INSERT INTO "account" (id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES ($1,$2,$3,$4,$5,now(),now())',[randomUUID(),id,'credential',id,hash]);
 await client.query('COMMIT');
 console.log('Admin account created.');
} catch(e){await client.query('ROLLBACK');throw e} finally{client.release();await pool.end()}
