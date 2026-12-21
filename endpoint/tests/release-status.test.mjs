import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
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
const status = load('../lib/release-status.ts');

test('commit ancestry takes precedence over version numbers', () => {
  assert.equal(status.releaseStatus('v1.0.0', 'v1.1.0', 'behind'), 'update_available');
  assert.equal(status.releaseStatus('v1.0.0', 'v1.1.0', 'ahead'), 'ahead');
  assert.equal(status.releaseStatus('v1.0.0', 'v1.1.0', 'diverged'), 'diverged');
  assert.equal(status.releaseStatus('v1.0.0', 'v1.0.0', 'identical'), 'up_to_date');
});

test('version-only comparisons remain qualified when commit history is unavailable', () => {
  assert.equal(status.releaseStatus('v1.0.0', 'v1.10.0'), 'version_update');
  assert.equal(status.releaseStatus('v1.0.0', 'v1.0.0'), 'unknown');
  assert.equal(status.releaseStatus('v2.0.0', 'v1.9.0'), 'unknown');
  assert.equal(status.releaseStatus('v1.0.0', 'v1.1.0-beta'), 'unknown');
});

test('release route requires admin and uses commit comparison', async () => {
  const originalFetch = globalThis.fetch;
  const originalSha = process.env.VERCEL_GIT_COMMIT_SHA;
  const sha = 'a'.repeat(40);
  const calls = [];
  try {
    process.env.VERCEL_GIT_COMMIT_SHA = sha;
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      return Response.json(url.includes('/compare/') ? { status: 'behind' } : { tag_name: 'v1.1.0', draft: false, prerelease: false });
    };
    const dependencies = { '../../../lib/auth': { isAdmin: async () => true }, '../../../lib/release-status': status, '../../../package.json': { version: '1.0.0' } };
    const route = load('../app/api/release/route.ts', dependencies);
    const response = await route.GET(new Request('http://localhost/api/release'));
    const result = await response.json();
    assert.equal(result.status, 'update_available');
    assert.equal(result.currentCommit, sha);
    assert.equal(result.releaseUrl, 'https://github.com/Entangld/use_my_llm/releases/tag/v1.1.0');
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call.options.cache === 'no-store'));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    dependencies['../../../lib/auth'].isAdmin = async () => false;
    assert.equal((await route.GET(new Request('http://localhost/api/release'))).status, 401);
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSha === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
    else process.env.VERCEL_GIT_COMMIT_SHA = originalSha;
  }
});

test('release route distinguishes missing releases from lookup errors', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const route = load('../app/api/release/route.ts', { '../../../lib/auth': { isAdmin: async () => true }, '../../../lib/release-status': status, '../../../package.json': { version: '1.0.0' } });
    globalThis.fetch = async () => new Response(null, { status: 404 });
    assert.equal((await (await route.GET(new Request('http://localhost'))).json()).status, 'no_release');
    globalThis.fetch = async () => new Response(null, { status: 503 });
    assert.equal((await (await route.GET(new Request('http://localhost'))).json()).status, 'unavailable');
  } finally { globalThis.fetch = originalFetch; }
});
