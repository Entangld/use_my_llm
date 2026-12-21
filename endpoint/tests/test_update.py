import os
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


UPDATE_SCRIPT = Path(__file__).resolve().parents[1] / 'update.py'


class UpdateTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.upstream = self.root / 'upstream'
        self.fork = self.root / 'fork.git'
        self.clone = self.root / 'clone'
        self.bin = self.root / 'bin'
        self.bin.mkdir()
        self.backups = self.root / 'backups'
        self.events = self.root / 'events'
        self.mock_python = self.root / 'mock-python'
        self.mock_python.mkdir()
        (self.mock_python / 'sitecustomize.py').write_text('''
import io, json, os, urllib.error, urllib.request
def mock_open(request, timeout=None):
    tag = request.full_url.rsplit('/', 1)[-1]
    if tag == 'latest': tag = os.environ.get('TEST_LATEST_RELEASE', 'v1.1.0')
    if tag == 'v9.9.9': raise urllib.error.HTTPError(request.full_url, 404, 'Not found', {}, None)
    return io.BytesIO(json.dumps({'tag_name': tag, 'draft': False, 'prerelease': '-beta' in tag}).encode())
urllib.request.urlopen = mock_open
''')
        self.git(self.root, 'init', '-b', 'main', str(self.upstream))
        self.git(self.upstream, 'config', 'user.email', 'test@example.com')
        self.git(self.upstream, 'config', 'user.name', 'Test')
        (self.upstream / 'endpoint' / 'scripts').mkdir(parents=True)
        shutil.copy(UPDATE_SCRIPT, self.upstream / 'endpoint' / 'update.py')
        shutil.copy(UPDATE_SCRIPT.parent / 'github_cli.py', self.upstream / 'endpoint' / 'github_cli.py')
        (self.upstream / 'endpoint' / 'scripts' / 'migrate-all.mjs').write_text('// test runner\n')
        self.lock = self.upstream / 'endpoint' / 'package-lock.json'
        self.lock.write_text(json.dumps({'packages': {'node_modules/better-auth': {'version': '1.0.0'}, 'node_modules/other': {'version': '1.0.0'}}}))
        (self.upstream / 'version').write_text('one')
        self.git(self.upstream, 'add', '.')
        self.git(self.upstream, 'commit', '-m', 'Initial')
        self.git(self.root, 'clone', '--bare', str(self.upstream), str(self.fork))
        self.git(self.root, 'clone', str(self.fork), str(self.clone))
        self.git(self.clone, 'config', 'user.email', 'test@example.com')
        self.git(self.clone, 'config', 'user.name', 'Test')
        for name, body in [
            ('npm', 'test "$1" = ci && test -f scripts/migrate-all.mjs'),
            ('node', 'echo migration >> "$TEST_EVENT_LOG"; test "$1" = scripts/migrate-all.mjs && test -f "$1" && test -n "$DATABASE_URL" && test "$FAIL_MIGRATIONS" != 1'),
            ('pg_dump', '''echo backup >> "$TEST_EVENT_LOG"
test -f "$PGSERVICEFILE" || exit 1
test -z "$DATABASE_URL" || exit 1
for arg in "$@"; do case "$arg" in --file=*) output="${arg#--file=}" ;; esac; done
printf PGDMP > "$output"
test "$FAIL_DUMP" != 1'''),
        ]:
            executable = self.bin / name
            executable.write_text('#!/bin/sh\n' + body + '\n')
            executable.chmod(0o755)
        self.env = {**os.environ, 'PATH': str(self.bin) + os.pathsep + os.environ['PATH'],
                    'DATABASE_URL': 'postgresql://user:secret@localhost/example',
                    'PYTHONPATH': str(self.mock_python), 'TEST_EVENT_LOG': str(self.events)}

    def git(self, directory, *args):
        return subprocess.run(['git', *args], cwd=directory, check=True, text=True,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout.strip()

    def upstream_commit(self, migration=False):
        (self.upstream / 'version').write_text('two')
        if migration:
            (self.upstream / 'endpoint' / 'scripts' / 'migrate-new.mjs').write_text('// migration\n')
        self.git(self.upstream, 'add', '.')
        self.git(self.upstream, 'commit', '-m', 'Update')
        self.git(self.upstream, 'tag', 'v1.1.0')
        return self.git(self.upstream, 'rev-parse', 'HEAD')

    def update(self, *args, **extra_env):
        environment = {**self.env, **extra_env}
        if environment.get('DATABASE_URL') is None:
            environment.pop('DATABASE_URL', None)
        return subprocess.run(['python3', str(self.clone / 'endpoint' / 'update.py'),
                               '--upstream', str(self.upstream), '--backup-dir', str(self.backups), *args], cwd=self.clone,
                              env=environment, input='', text=True,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE)

    def test_updates_fork_after_migrations(self):
        target = self.upstream_commit(migration=True)
        result = self.update()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), target)
        self.assertLess(result.stdout.index('Applying database migrations'), result.stdout.index('Pushing the updated'))
        self.assertEqual(self.events.read_text().splitlines(), ['backup', 'migration'])
        self.assertEqual(len(list(self.backups.glob('*.dump'))), 1)

    def test_failed_migration_leaves_fork_unchanged_and_can_be_retried(self):
        original = self.git(self.fork, 'rev-parse', 'main')
        target = self.upstream_commit(migration=True)
        result = self.update(FAIL_MIGRATIONS='1')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), original)
        self.assertNotIn('secret', result.stdout + result.stderr)
        retry = self.update()
        self.assertEqual(retry.returncode, 0, retry.stderr)
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), target)

    def test_no_migration_does_not_need_database_url_or_backup(self):
        target = self.upstream_commit()
        result = self.update(DATABASE_URL=None)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('No migration changes detected', result.stdout)
        self.assertFalse(self.events.exists())
        self.assertFalse(self.backups.exists())
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), target)

    def test_backup_failure_stops_before_migration_or_push(self):
        original = self.git(self.fork, 'rev-parse', 'main')
        self.upstream_commit(migration=True)
        result = self.update(FAIL_DUMP='1')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), original)
        self.assertEqual(self.events.read_text().splitlines(), ['backup'])
        self.assertEqual(list(self.backups.glob('*.dump')), [])
        self.assertNotIn('secret', result.stdout + result.stderr)

    def test_forced_migrations_backup_even_without_migration_changes(self):
        self.upstream_commit()
        result = self.update('--force-migrations')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.events.read_text().splitlines(), ['backup', 'migration'])

    def test_better_auth_dependency_change_triggers_backup_and_migration(self):
        data = json.loads(self.lock.read_text())
        data['packages']['node_modules/better-auth']['version'] = '2.0.0'
        self.lock.write_text(json.dumps(data))
        self.upstream_commit()
        result = self.update()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.events.read_text().splitlines(), ['backup', 'migration'])

    def test_unrelated_dependency_change_does_not_require_database(self):
        data = json.loads(self.lock.read_text())
        data['packages']['node_modules/other']['version'] = '2.0.0'
        self.lock.write_text(json.dumps(data))
        self.upstream_commit()
        result = self.update(DATABASE_URL=None)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(self.events.exists())

    def test_divergent_fork_is_not_overwritten(self):
        (self.clone / 'custom').write_text('custom')
        self.git(self.clone, 'add', 'custom')
        self.git(self.clone, 'commit', '-m', 'Custom change')
        self.git(self.clone, 'push', 'origin', 'main')
        fork_head = self.git(self.fork, 'rev-parse', 'main')
        self.upstream_commit()
        result = self.update()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), fork_head)
        self.assertIn('diverged', result.stderr)

    def test_explicit_release_excludes_newer_unreleased_commits(self):
        target = self.upstream_commit()
        (self.upstream / 'version').write_text('three')
        self.git(self.upstream, 'add', 'version')
        self.git(self.upstream, 'commit', '-m', 'Unreleased')
        result = self.update('--version', '1.1.0')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), target)

    def test_default_release_excludes_newer_unreleased_commits(self):
        target = self.upstream_commit()
        (self.upstream / 'version').write_text('three')
        self.git(self.upstream, 'add', 'version')
        self.git(self.upstream, 'commit', '-m', 'Unreleased')
        result = self.update()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), target)

    def test_unknown_release_does_not_update_fork(self):
        original = self.git(self.fork, 'rev-parse', 'main')
        result = self.update('--version', 'v9.9.9')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('not found', result.stderr)
        self.assertEqual(self.git(self.fork, 'rev-parse', 'main'), original)


if __name__ == '__main__':
    unittest.main()
