import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import * as path from 'node:path';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', source)(exports, name => {
    if (!(name in dependencies)) throw Error(`Unexpected import: ${name}`);
    return dependencies[name];
  });
  return exports;
}

const announcement = load('../lib/announcement.ts');
const { matchingAnnouncement } = announcement;

test('includes both version bounds and compares components numerically', () => {
  const data = { minVersion: 'v1.2.0', maxVersion: '1.10.0', message: 'Please update.' };
  assert.equal(matchingAnnouncement(data, '1.2.0'), 'Please update.');
  assert.equal(matchingAnnouncement(data, '1.10.0'), 'Please update.');
  assert.equal(matchingAnnouncement(data, '1.9.0'), 'Please update.');
  assert.equal(matchingAnnouncement(data, '1.1.9'), null);
  assert.equal(matchingAnnouncement(data, '1.10.1'), null);
});

test('supports open bounds and disables empty messages', () => {
  assert.equal(matchingAnnouncement({ minVersion: null, maxVersion: null, message: '  Hello\nworld  ' }, '1.0.0'), 'Hello\nworld');
  assert.equal(matchingAnnouncement({ minVersion: '1.0.0', maxVersion: null, message: 'x' }, '2.0.0'), 'x');
  assert.equal(matchingAnnouncement({ minVersion: null, maxVersion: '1.0.0', message: 'x' }, '2.0.0'), null);
  assert.equal(matchingAnnouncement({ minVersion: null, maxVersion: null, message: '  ' }, '1.0.0'), null);
});

test('rejects invalid configuration and unsupported versions', () => {
  assert.equal(matchingAnnouncement({ minVersion: '1.0', maxVersion: null, message: 'x' }, '1.0.0'), null);
  assert.equal(matchingAnnouncement({ minVersion: '2.0.0', maxVersion: '1.0.0', message: 'x' }, '1.5.0'), null);
  assert.equal(matchingAnnouncement({ message: 'x' }, '1.0.0'), null);
  assert.equal(matchingAnnouncement({ minVersion: null, maxVersion: null, message: 'x' }, '1.0.0-beta.1'), null);
});

test('route checks authorization, reads the upstream file and handles failures', async () => {
  const originalFetch = globalThis.fetch;
  const originalVercel = process.env.VERCEL;
  const dependencies = { '../../../lib/auth': { isAdmin: async () => true }, '../../../lib/announcement': announcement, '../../../package.json': { version: '1.0.0' }, 'node:fs/promises': fsPromises, 'node:path': path };
  const route = load('../app/api/announcement/route.ts', dependencies);
  let requested;
  try {
    process.env.VERCEL = '1';
    globalThis.fetch = async url => {
      requested = url;
      return Response.json({ minVersion: '1.0.0', maxVersion: '1.1.0', message: 'Notice' });
    };
    const response = await route.GET(new Request('http://localhost'));
    assert.deepEqual(await response.json(), { message: 'Notice' });
    assert.equal(requested, 'https://raw.githubusercontent.com/Entangld/use_my_llm/main/announcement.json');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    dependencies['../../../lib/auth'].isAdmin = async () => false;
    assert.equal((await route.GET(new Request('http://localhost'))).status, 401);
    dependencies['../../../lib/auth'].isAdmin = async () => true;
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.deepEqual(await (await route.GET(new Request('http://localhost'))).json(), { message: null });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = originalVercel;
  }
});

test('local deployments read the local file without calling GitHub', async () => {
  const originalFetch = globalThis.fetch;
  const originalVercel = process.env.VERCEL;
  const originalEnv = process.env.NODE_ENV;
  const originalAuthUrl = process.env.BETTER_AUTH_URL;
  const paths = [];
  try {
    delete process.env.VERCEL;
    process.env.NODE_ENV = 'production';
    process.env.BETTER_AUTH_URL = 'http://localhost:3000';
    globalThis.fetch = async () => { throw new Error('Unexpected network call'); };
    const dependencies = {
      '../../../lib/auth': { isAdmin: async () => true },
      '../../../lib/announcement': announcement,
      '../../../package.json': { version: '1.0.0' },
      'node:fs/promises': { readFile: async file => {
        paths.push(file);
        if (paths.length === 1) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
        return JSON.stringify({ minVersion: null, maxVersion: null, message: 'Local notice' });
      } },
      'node:path': path,
    };
    const route = load('../app/api/announcement/route.ts', dependencies);
    assert.deepEqual(await (await route.GET(new Request('http://localhost'))).json(), { message: 'Local notice' });
    assert.equal(paths.length, 2);
    assert.equal(paths[1], path.resolve(process.cwd(), '..', 'announcement.json'));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = originalVercel;
    if (originalEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalEnv;
    if (originalAuthUrl === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = originalAuthUrl;
  }
});
