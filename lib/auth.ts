import { betterAuth } from 'better-auth';
import { pool } from './db';
export const auth = betterAuth({
  database: pool,
  emailAndPassword: { enabled: true, disableSignUp: true },
});
export async function isAdmin(headers: Headers) {
  if (!process.env.ADMIN_EMAIL) return false;
  const session = await auth.api.getSession({ headers });
  return !!session?.user.emailVerified && session.user.email.toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase();
}
