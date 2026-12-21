#!/usr/bin/env python3
"""Update a fork and migrate its existing endpoint database."""

import argparse
from datetime import datetime, timezone
import getpass
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, quote, unquote, urlsplit
from urllib.request import Request, urlopen
from github_cli import authenticate_github, github_remote

ROOT = Path(__file__).resolve().parent.parent
UPSTREAM = 'https://github.com/Entangld/use_my_llm.git'
RELEASES_API = 'https://api.github.com/repos/Entangld/use_my_llm/releases'
VERSION_PATTERN = re.compile(r'v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?')
GIT_AUTH_OPTIONS = []


def run(command, *, capture=False, env=None, check=True):
    return subprocess.run(
        command, cwd=ROOT, env=env, text=True, check=check,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )


def git(*args, capture=False, check=True):
    return run(['git', *GIT_AUTH_OPTIONS, *args], capture=capture, check=check)


def same_remote(first, second):
    def canonical(value):
        value = value.strip().removesuffix('/').removesuffix('.git')
        if value.startswith('git@github.com:'):
            return 'github.com/' + value.split(':', 1)[1].lower()
        if value.startswith(('https://github.com/', 'ssh://git@github.com/')):
            return 'github.com/' + urlsplit(value).path.strip('/').lower()
        return value
    return canonical(first) == canonical(second)


def ancestor(older, newer):
    return git('merge-base', '--is-ancestor', older, newer, check=False).returncode == 0


def auth_dependency_versions(ref):
    result = git('show', f'{ref}:endpoint/package-lock.json', capture=True, check=False)
    if result.returncode:
        return None
    try:
        packages = json.loads(result.stdout)['packages']
        if 'node_modules/better-auth' not in packages:
            return None
        return {name: item.get('version') for name, item in packages.items()
                if name == 'node_modules/better-auth' or name.startswith('node_modules/@better-auth/')}
    except (ValueError, KeyError, AttributeError, TypeError):
        return None


def migrations_changed(base, target):
    changed = git('diff', '--name-only', '-z', '--no-renames', base, target, '--', 'endpoint', capture=True).stdout.split('\0')
    for name in changed:
        if (re.fullmatch(r'endpoint/scripts/migrate-[^/]+\.mjs', name)
                or name in ('endpoint/scripts/init-db.mjs', 'endpoint/lib/auth.ts')
                or name.startswith('endpoint/migrations/')
                or (name.startswith('endpoint/scripts/') and name.endswith('.sql'))):
            return True
    if 'endpoint/package-lock.json' in changed or 'endpoint/package.json' in changed:
        old, new = auth_dependency_versions(base), auth_dependency_versions(target)
        if old is None or new is None or old != new:
            return True
    return False


def read_database_url(argument):
    database_url = argument or os.environ.get('DATABASE_URL')
    if not database_url:
        database_url = getpass.getpass('PostgreSQL URL for the endpoint database (input hidden): ').strip()
    if not database_url:
        raise ValueError('A PostgreSQL URL is required for database migrations.')
    parsed = urlsplit(database_url)
    if parsed.scheme not in ('postgres', 'postgresql') or not parsed.hostname:
        raise ValueError('Enter a valid postgres:// or postgresql:// URL.')
    return database_url


def backup_database(database_url, backup_dir):
    if shutil.which('pg_dump') is None:
        raise ValueError('pg_dump was not found. Install PostgreSQL client tools before running database migrations.')
    parsed = urlsplit(database_url)
    params = {'host': parsed.hostname}
    if parsed.port is not None:
        params['port'] = str(parsed.port)
    if parsed.path and parsed.path != '/':
        params['dbname'] = unquote(parsed.path[1:])
    if parsed.username is not None:
        params['user'] = unquote(parsed.username)
    if parsed.password is not None:
        params['password'] = unquote(parsed.password)
    params.update(parse_qsl(parsed.query, keep_blank_values=True))
    if any(not re.fullmatch(r'[A-Za-z_][A-Za-z_0-9]*', key) or '\n' in value or '\r' in value or value != value.strip() for key, value in params.items()):
        raise ValueError('The PostgreSQL URL contains connection settings that cannot be passed safely to pg_dump.')

    backup_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    fd, name = tempfile.mkstemp(prefix=f'use-my-llm-{stamp}-', suffix='.dump', dir=backup_dir)
    os.close(fd)
    backup = Path(name)
    try:
        with tempfile.TemporaryDirectory(prefix='use-my-llm-pg-') as temporary:
            service_file = Path(temporary) / 'pg_service.conf'
            service_fd = os.open(service_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(service_fd, 'w', encoding='utf-8') as file:
                file.write('[use_my_llm_backup]\n')
                for key, value in params.items():
                    file.write(f'{key}={value}\n')
            backup_env = os.environ.copy()
            backup_env.pop('DATABASE_URL', None)
            backup_env['PGSERVICEFILE'] = str(service_file)
            print(f'Backing up the database to {backup}...', flush=True)
            subprocess.run(['pg_dump', '--no-password', '--format=custom',
                            '--dbname=service=use_my_llm_backup', f'--file={backup}'],
                           cwd=ROOT, env=backup_env, check=True)
        with backup.open('rb') as file:
            if file.read(5) != b'PGDMP':
                raise ValueError('pg_dump did not create a valid custom-format archive.')
    except BaseException:
        backup.unlink(missing_ok=True)
        raise
    print(f'Database backup saved to {backup}. Keep it private.', flush=True)
    return backup


def get_release(version=None):
    if version and not version.startswith('v'):
        version = 'v' + version
    if version and not VERSION_PATTERN.fullmatch(version):
        raise ValueError('Release version must look like v1.0.0 or v1.1.0-beta.1.')
    url = RELEASES_API + ('/tags/' + quote(version, safe='') if version else '/latest')
    request = Request(url, headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'use-my-llm-updater'})
    try:
        with urlopen(request, timeout=15) as response:
            release = json.load(response)
    except HTTPError as error:
        if error.code == 404:
            raise ValueError('The requested published release was not found on GitHub.') from error
        raise ValueError(f'GitHub release lookup failed (HTTP {error.code}).') from error
    except (URLError, TimeoutError, json.JSONDecodeError) as error:
        raise ValueError('Could not read release information from GitHub.') from error
    tag = release.get('tag_name') if isinstance(release, dict) else None
    if not isinstance(tag, str) or not VERSION_PATTERN.fullmatch(tag) or release.get('draft') is not False:
        raise ValueError('GitHub returned an invalid or unpublished release.')
    if version and tag != version:
        raise ValueError('GitHub returned a different release than requested.')
    if not version and release.get('prerelease') is not False:
        raise ValueError('The latest release must be a stable release.')
    return tag


def main():
    parser = argparse.ArgumentParser(description='Fast-forward your fork and migrate its endpoint database.')
    parser.add_argument('--database-url', help='PostgreSQL URL. Prefer DATABASE_URL or the hidden prompt to avoid shell history.')
    parser.add_argument('--upstream', default=UPSTREAM, help='Upstream repository URL or local path.')
    parser.add_argument('--version', help='Published release tag, for example v1.2.0. Defaults to the latest stable release.')
    parser.add_argument('--force-migrations', action='store_true', help='Back up and run migrations even if no migration changes are detected.')
    parser.add_argument('--backup-dir', type=Path, default=Path.home() / 'use-my-llm-backups', help='Directory for database backups.')
    args = parser.parse_args()

    branch = git('branch', '--show-current', capture=True).stdout.strip()
    if branch != 'main':
        raise ValueError('Check out your fork’s main branch before running this update.')
    if git('status', '--porcelain', '--untracked-files=no', capture=True).stdout.strip():
        raise ValueError('Commit or stash tracked changes before updating the fork.')
    push_urls = git('remote', 'get-url', '--push', '--all', 'origin', capture=True).stdout.splitlines()
    if not push_urls or any(same_remote(url, args.upstream) for url in push_urls):
        raise ValueError('origin must point to your fork, not the upstream repository.')

    origin_url = git('remote', 'get-url', 'origin', capture=True).stdout.strip()
    if any(github_remote(url) for url in [origin_url, *push_urls]):
        global GIT_AUTH_OPTIONS
        GIT_AUTH_OPTIONS = authenticate_github()

    print('Checking GitHub releases...', flush=True)
    release = get_release(args.version)
    print(f'Selected release {release}.', flush=True)
    print('Fetching your fork and the release tag...', flush=True)
    git('fetch', 'origin', 'refs/heads/main:refs/remotes/origin/main')
    git('fetch', '--no-tags', args.upstream, f'refs/tags/{release}')
    target = git('rev-parse', 'FETCH_HEAD^{commit}', capture=True).stdout.strip()
    if not ancestor('HEAD', target) or not ancestor('refs/remotes/origin/main', target):
        raise ValueError('Your local or fork main branch cannot fast-forward to this release. It may be newer or have diverged. No force push was attempted.')

    migrate = args.force_migrations or migrations_changed('refs/remotes/origin/main', target)
    database_url = None
    if migrate:
        if git('cat-file', '-e', f'{target}:endpoint/scripts/migrate-all.mjs', check=False, capture=True).returncode:
            raise ValueError('The selected release does not contain the migration runner. The fork was not pushed.')
        print('Database migrations requested.' if args.force_migrations else 'Database migration changes detected.', flush=True)
        database_url = read_database_url(args.database_url)
        backup_database(database_url, args.backup_dir.expanduser().resolve())
    else:
        print('No migration changes detected. Assuming the database matches the current fork main; skipping database backup and migrations.', flush=True)

    print('Fast-forwarding the local checkout...', flush=True)
    git('merge', '--ff-only', target)
    endpoint = ROOT / 'endpoint'
    if migrate and not (endpoint / 'scripts' / 'migrate-all.mjs').is_file():
        raise ValueError('The updated checkout does not contain the migration runner. The fork was not pushed.')

    print('Installing the updated endpoint dependencies...', flush=True)
    subprocess.run(['npm', 'ci'], cwd=endpoint, env=os.environ.copy(), check=True)
    if migrate:
        migration_env = os.environ.copy()
        migration_env['DATABASE_URL'] = database_url
        print('Applying database migrations before updating the fork...', flush=True)
        subprocess.run(['node', 'scripts/migrate-all.mjs'], cwd=endpoint, env=migration_env, check=True)

    print('Pushing the updated main branch to your fork...', flush=True)
    git('push', 'origin', 'HEAD:refs/heads/main')
    print('Update complete. Check your Vercel deployment for the new commit.', flush=True)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, EOFError, KeyboardInterrupt) as error:
        print(f'Update stopped: {error}', file=sys.stderr)
        print('The fork was not pushed unless the push step completed. Fix the error and rerun the script.', file=sys.stderr)
        sys.exit(1)
