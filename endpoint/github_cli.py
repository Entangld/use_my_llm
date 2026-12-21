"""Install GitHub CLI when needed and prepare GitHub authentication."""

import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shlex
import shutil
import subprocess
import tarfile
import tempfile
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import zipfile

RELEASE_URL = 'https://api.github.com/repos/cli/cli/releases/latest'
DOWNLOAD_PREFIX = 'https://github.com/cli/cli/releases/download/'


def github_remote(url):
    if url.lower().startswith('git@github.com:'):
        return True
    parsed = urlsplit(url)
    return parsed.scheme in ('https', 'ssh') and parsed.hostname == 'github.com'


def platform_asset(system, machine, release):
    architecture = {'x86_64': 'amd64', 'amd64': 'amd64', 'aarch64': 'arm64', 'arm64': 'arm64'}.get(machine.lower())
    platform_name = {'Darwin': 'macOS', 'Linux': 'linux', 'Windows': 'windows'}.get(system)
    if not architecture or not platform_name:
        raise ValueError('Automatic GitHub CLI installation is not available for this operating system or processor. Install it from https://cli.github.com/ and rerun the update.')
    extension = 'tar.gz' if system == 'Linux' else 'zip'
    return f'gh_{release}_{platform_name}_{architecture}.{extension}'


def release_asset(release, name):
    assets = release.get('assets')
    if not isinstance(assets, list):
        raise ValueError('GitHub CLI release information is incomplete.')
    asset = next((item for item in assets if isinstance(item, dict) and item.get('name') == name), None)
    url = asset.get('browser_download_url') if asset else None
    if not isinstance(url, str) or not url.startswith(DOWNLOAD_PREFIX):
        raise ValueError(f'The official GitHub CLI release does not provide {name}. Install GitHub CLI from https://cli.github.com/ and rerun the update.')
    return asset


def download(url):
    request = Request(url, headers={'User-Agent': 'use-my-llm-updater', 'Accept': 'application/octet-stream'})
    return urlopen(request, timeout=60)


def install_cli():
    print('GitHub CLI was not found. Installing the official build for this computer...', flush=True)
    request = Request(RELEASE_URL, headers={'User-Agent': 'use-my-llm-updater', 'Accept': 'application/vnd.github+json'})
    with urlopen(request, timeout=15) as response:
        release = json.load(response)
    tag = release.get('tag_name') if isinstance(release, dict) else None
    if not isinstance(tag, str) or not re.fullmatch(r'v\d+\.\d+\.\d+', tag):
        raise ValueError('Could not determine the latest stable GitHub CLI version.')
    version = tag[1:]
    system = platform.system()
    asset_name = platform_asset(system, platform.machine(), version)
    asset = release_asset(release, asset_name)
    digest = asset.get('digest')
    if isinstance(digest, str) and re.fullmatch(r'sha256:[0-9a-fA-F]{64}', digest):
        expected = digest.split(':', 1)[1].lower()
    else:
        checksums = release_asset(release, f'gh_{version}_checksums.txt')
        with download(checksums['browser_download_url']) as response:
            lines = response.read(1024 * 1024).decode('utf-8').splitlines()
        matches = [match.group(1).lower() for line in lines if (match := re.fullmatch(r'([0-9a-fA-F]{64})\s+\*?' + re.escape(asset_name), line.strip()))]
        if len(matches) != 1:
            raise ValueError('Could not verify the official GitHub CLI download.')
        expected = matches[0]

    install_dir = Path.home() / '.local' / 'share' / 'use-my-llm' / 'bin'
    install_dir.mkdir(parents=True, exist_ok=True)
    executable = 'gh.exe' if system == 'Windows' else 'gh'
    destination = install_dir / executable
    with tempfile.TemporaryDirectory(prefix='use-my-llm-gh-') as temporary:
        archive_path = Path(temporary) / asset_name
        digest = hashlib.sha256()
        total = 0
        with download(asset['browser_download_url']) as response, archive_path.open('wb') as archive:
            while block := response.read(1024 * 1024):
                total += len(block)
                if total > 200 * 1024 * 1024:
                    raise ValueError('The GitHub CLI download is larger than expected.')
                digest.update(block)
                archive.write(block)
        if digest.hexdigest() != expected:
            raise ValueError('The downloaded GitHub CLI file failed its integrity check.')
        archive_root = asset_name.removesuffix('.tar.gz').removesuffix('.zip')
        member = f'{archive_root}/bin/{executable}'
        if system == 'Linux':
            with tarfile.open(archive_path, 'r:gz') as archive:
                entry = archive.getmember(member)
                if not entry.isfile() or entry.size > 200 * 1024 * 1024:
                    raise ValueError('The GitHub CLI archive contains an invalid executable.')
                binary = archive.extractfile(entry)
                if binary is None:
                    raise ValueError('Could not read the GitHub CLI executable.')
                install_binary(binary, destination)
        else:
            with zipfile.ZipFile(archive_path) as archive:
                entry = archive.getinfo(member)
                if entry.is_dir() or entry.file_size > 200 * 1024 * 1024:
                    raise ValueError('The GitHub CLI archive contains an invalid executable.')
                with archive.open(entry) as binary:
                    install_binary(binary, destination)
    print(f'GitHub CLI installed at {destination}.', flush=True)
    return str(destination)


def install_binary(binary, destination):
    fd, name = tempfile.mkstemp(prefix='gh-', dir=destination.parent)
    try:
        with os.fdopen(fd, 'wb') as output:
            shutil.copyfileobj(binary, output)
        os.chmod(name, 0o755)
        os.replace(name, destination)
    finally:
        Path(name).unlink(missing_ok=True)


def authenticate_github():
    executable = shutil.which('gh')
    if not executable:
        local = Path.home() / '.local' / 'share' / 'use-my-llm' / 'bin' / ('gh.exe' if platform.system() == 'Windows' else 'gh')
        executable = str(local) if local.is_file() else install_cli()
    status = subprocess.run([executable, 'auth', 'status', '--hostname', 'github.com'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if status.returncode:
        print('Sign in to GitHub using the browser instructions. Use an account with access to your fork.', flush=True)
        subprocess.run([executable, 'auth', 'login', '--hostname', 'github.com', '--web'], check=True)
        subprocess.run([executable, 'auth', 'status', '--hostname', 'github.com'], check=True, stdout=subprocess.DEVNULL)
    else:
        print('Using your existing GitHub CLI login.', flush=True)
    # Override helpers only for these Git commands. Do not change the user's Git config.
    return ['-c', 'credential.https://github.com.helper=', '-c', f'credential.https://github.com.helper=!{shlex.quote(executable)} auth git-credential']
