import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Keep this list in dependency order when adding migrations.
const migrations = [
  'migrate-auth.mjs',
  'migrate-settings.mjs',
  'migrate-versions.mjs',
  'migrate-endpoint-terms.mjs',
  'migrate-endpoint-execution.mjs',
  'migrate-endpoint-pause.mjs',
  'migrate-model-catalog.mjs',
  'migrate-model-pricing.mjs',
  'migrate-model-cache-pricing.mjs',
  'migrate-model-long-context.mjs',
  'migrate-model-usage.mjs',
  'migrate-image-generation.mjs',
  'migrate-log-index.mjs',
  'migrate-context.mjs',
  'migrate-context-chat.mjs',
  'migrate-context-auto-map.mjs',
  'migrate-context-auto-map-override.mjs',
  'migrate-context-file-model.mjs',
  'migrate-context-file-model-threshold.mjs',
  'migrate-context-metadata.mjs',
  'migrate-context-provider-counts.mjs',
  'migrate-context-maps.mjs',
  'migrate-context-domain-maps.mjs',
  'migrate-context-detailed-map.mjs',
  'migrate-context-map-enabled.mjs',
  'migrate-context-map-activity.mjs',
  'migrate-activity-request-type.mjs',
  'migrate-context-access.mjs',
];
const directory = fileURLToPath(new URL('.', import.meta.url));

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}

// Do not silently omit a migration introduced in a newer checkout.
const available = (await readdir(directory)).filter(name => /^migrate-.*\.mjs$/.test(name) && name !== 'migrate-all.mjs');
const unlisted = available.filter(name => !migrations.includes(name));
const missing = migrations.filter(name => !available.includes(name));
if (unlisted.length || missing.length) {
  console.error('The migration list needs updating.');
  if (unlisted.length) console.error(`Unlisted: ${unlisted.join(', ')}`);
  if (missing.length) console.error(`Missing: ${missing.join(', ')}`);
  process.exit(1);
}

for (const migration of migrations) {
  console.log(`\nRunning ${migration}...`);
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(migration, import.meta.url))], {
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error || result.status !== 0) {
    console.error(`Migration failed: ${migration}. Fix the error and rerun the update.`);
    if (result.error) console.error(result.error.message);
    process.exit(result.status || 1);
  }
}
console.log('\nAll application migrations completed.');
