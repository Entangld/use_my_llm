import { isAdmin } from '../../../lib/auth';
import { matchingAnnouncement } from '../../../lib/announcement';
import { version } from '../../../package.json';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const source = 'https://raw.githubusercontent.com/Entangld/use_my_llm/main/announcement.json';

function useLocalAnnouncement() {
  if (process.env.VERCEL) return false;
  if (process.env.NODE_ENV === 'development') return true;
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(process.env.BETTER_AUTH_URL || '').hostname);
  } catch { return false; }
}

async function localAnnouncement() {
  // Next normally starts in endpoint/, while a root-level launch may use the repository root.
  for (const path of [resolve(process.cwd(), 'announcement.json'), resolve(process.cwd(), '..', 'announcement.json')]) {
    try { return JSON.parse(await readFile(path, 'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  throw new Error('Local announcement not found');
}

export async function GET(req: Request) {
  if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    let data: unknown;
    if (useLocalAnnouncement()) data = await localAnnouncement();
    else {
      const response = await fetch(source, { next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('Announcement unavailable');
      data = await response.json();
    }
    const message = matchingAnnouncement(data, version);
    return Response.json({ message }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ message: null }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
}
