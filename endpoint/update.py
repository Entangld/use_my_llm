#!/usr/bin/env python3
"""Update a fork and migrate its existing endpoint database."""

import argparse
import getpass
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
UPSTREAM = 'https://github.com/Entangld/use_my_llm.git'
RELEASES_API = 'https://api.github.com/repos/Entangld/use_my_llm/releases'
VERSION_PATTERN = re.compile(r'v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?')


def run(command, *, capture=False, env=None, check=True):
    return subprocess.run(
        command, cwd=ROOT, env=env, text=True, check=check,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )


def git(*args, capture=False, check=True):
    return run(['git', *args], capture=capture, check=check)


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
    args = parser.parse_args()
    database_url = args.database_url or os.environ.get('DATABASE_URL')
    if not database_url:
        database_url = getpass.getpass('PostgreSQL URL for the endpoint database (input hidden): ').strip()
    if not database_url:
        raise ValueError('A PostgreSQL URL is required.')
    parsed = urlsplit(database_url)
    if parsed.scheme not in ('postgres', 'postgresql') or not parsed.hostname:
        raise ValueError('Enter a valid postgres:// or postgresql:// URL.')

    branch = git('branch', '--show-current', capture=True).stdout.strip()
    if branch != 'main':
        raise ValueError('Check out your fork’s main branch before running this update.')
    if git('status', '--porcelain', '--untracked-files=no', capture=True).stdout.strip():
        raise ValueError('Commit or stash tracked changes before updating the fork.')
    push_urls = git('remote', 'get-url', '--push', '--all', 'origin', capture=True).stdout.splitlines()
    if not push_urls or any(same_remote(url, args.upstream) for url in push_urls):
        raise ValueError('origin must point to your fork, not the upstream repository.')

    print('Checking GitHub releases...', flush=True)
    release = get_release(args.version)
    print(f'Selected release {release}.', flush=True)
    print('Fetching your fork and the release tag...', flush=True)
    git('fetch', 'origin', 'refs/heads/main:refs/remotes/origin/main')
    git('fetch', '--no-tags', args.upstream, f'refs/tags/{release}')
    target = git('rev-parse', 'FETCH_HEAD^{commit}', capture=True).stdout.strip()
    if not ancestor('HEAD', target) or not ancestor('refs/remotes/origin/main', target):
        raise ValueError('Your local or fork main branch cannot fast-forward to this release. It may be newer or have diverged. No force push was attempted.')

    print('Fast-forwarding the local checkout...', flush=True)
    git('merge', '--ff-only', target)
    endpoint = ROOT / 'endpoint'
    if not (endpoint / 'scripts' / 'migrate-all.mjs').is_file():
        raise ValueError('The updated checkout does not contain the migration runner. The fork was not pushed.')

    print('Installing the updated endpoint dependencies...', flush=True)
    subprocess.run(['npm', 'ci'], cwd=endpoint, env=os.environ.copy(), check=True)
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
