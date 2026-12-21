import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch
import zipfile


spec = importlib.util.spec_from_file_location('github_cli', Path(__file__).resolve().parents[1] / 'github_cli.py')
github_cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(github_cli)


class GithubCliTest(unittest.TestCase):
    def test_selects_official_assets_for_supported_systems(self):
        self.assertEqual(github_cli.platform_asset('Darwin', 'arm64', '2.1.0'), 'gh_2.1.0_macOS_arm64.zip')
        self.assertEqual(github_cli.platform_asset('Windows', 'AMD64', '2.1.0'), 'gh_2.1.0_windows_amd64.zip')
        self.assertEqual(github_cli.platform_asset('Linux', 'aarch64', '2.1.0'), 'gh_2.1.0_linux_arm64.tar.gz')
        with self.assertRaisesRegex(ValueError, 'operating system or processor'):
            github_cli.platform_asset('Linux', 'unknown', '2.1.0')

    def test_installs_verified_archive_for_each_system(self):
        for system, machine in [('Darwin', 'arm64'), ('Windows', 'AMD64'), ('Linux', 'x86_64')]:
            with self.subTest(system=system), tempfile.TemporaryDirectory() as directory:
                name = github_cli.platform_asset(system, machine, '2.1.0')
                root = name.removesuffix('.tar.gz').removesuffix('.zip')
                executable = 'gh.exe' if system == 'Windows' else 'gh'
                member = f'{root}/bin/{executable}'
                archive = io.BytesIO()
                if system == 'Linux':
                    with tarfile.open(fileobj=archive, mode='w:gz') as tar:
                        entry = tarfile.TarInfo(member)
                        entry.size = len(b'gh executable')
                        tar.addfile(entry, io.BytesIO(b'gh executable'))
                else:
                    with zipfile.ZipFile(archive, 'w') as zip_file:
                        zip_file.writestr(member, b'gh executable')
                archive_bytes = archive.getvalue()
                release = {'tag_name': 'v2.1.0', 'assets': [{'name': name, 'browser_download_url': github_cli.DOWNLOAD_PREFIX + 'v2.1.0/' + name, 'digest': 'sha256:' + hashlib.sha256(archive_bytes).hexdigest()}]}
                def fake_urlopen(request, timeout=None):
                    return io.BytesIO(json.dumps(release).encode() if request.full_url == github_cli.RELEASE_URL else archive_bytes)
                with patch.object(github_cli.platform, 'system', return_value=system), patch.object(github_cli.platform, 'machine', return_value=machine), patch.object(github_cli.Path, 'home', return_value=Path(directory)), patch.object(github_cli, 'urlopen', side_effect=fake_urlopen):
                    installed = Path(github_cli.install_cli())
                self.assertEqual(installed.read_bytes(), b'gh executable')

    def test_authenticates_when_needed_and_uses_scoped_git_helper(self):
        results = [subprocess.CompletedProcess([], 1), subprocess.CompletedProcess([], 0), subprocess.CompletedProcess([], 0)]
        with patch.object(github_cli.shutil, 'which', return_value='/path with spaces/gh'), patch.object(github_cli.subprocess, 'run', side_effect=results) as run:
            options = github_cli.authenticate_github()
        self.assertEqual(run.call_count, 3)
        self.assertEqual(run.call_args_list[1].args[0][1:3], ['auth', 'login'])
        self.assertIn('--web', run.call_args_list[1].args[0])
        self.assertIn("'/path with spaces/gh'", options[-1])

    def test_uses_existing_session_without_logging_in_again(self):
        with patch.object(github_cli.shutil, 'which', return_value='/usr/bin/gh'), patch.object(github_cli.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)) as run:
            github_cli.authenticate_github()
        self.assertEqual(run.call_count, 1)

    def test_scoped_git_helper_supplies_credentials_for_https(self):
        with tempfile.TemporaryDirectory(prefix='gh helper ') as directory:
            executable = Path(directory) / 'gh'
            executable.write_text('#!/bin/sh\nprintf "username=x-access-token\\npassword=test-token\\n"\n')
            executable.chmod(0o755)
            with patch.object(github_cli.shutil, 'which', return_value=str(executable)), patch.object(github_cli.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)):
                options = github_cli.authenticate_github()
            result = subprocess.run(['git', *options, 'credential', 'fill'], input='protocol=https\nhost=github.com\n\n', text=True, capture_output=True, check=True)
            self.assertIn('username=x-access-token', result.stdout)
            self.assertIn('password=test-token', result.stdout)

    def test_untrusted_or_corrupt_download_is_rejected(self):
        with self.assertRaises(ValueError):
            github_cli.release_asset({'assets': [{'name': 'x', 'browser_download_url': 'https://example.com/x'}]}, 'x')
        name = 'gh_2.1.0_linux_amd64.tar.gz'
        release = {'tag_name': 'v2.1.0', 'assets': [{'name': name, 'browser_download_url': github_cli.DOWNLOAD_PREFIX + 'v2.1.0/' + name, 'digest': 'sha256:' + '0' * 64}]}
        def fake_urlopen(request, timeout=None):
            return io.BytesIO(json.dumps(release).encode() if request.full_url == github_cli.RELEASE_URL else b'bad archive')
        with tempfile.TemporaryDirectory() as directory, patch.object(github_cli.platform, 'system', return_value='Linux'), patch.object(github_cli.platform, 'machine', return_value='x86_64'), patch.object(github_cli.Path, 'home', return_value=Path(directory)), patch.object(github_cli, 'urlopen', side_effect=fake_urlopen):
            with self.assertRaisesRegex(ValueError, 'integrity check'):
                github_cli.install_cli()
            self.assertFalse((Path(directory) / '.local/share/use-my-llm/bin/gh').exists())

    def test_detects_github_remotes(self):
        self.assertTrue(github_cli.github_remote('https://github.com/user/repo.git'))
        self.assertTrue(github_cli.github_remote('git@github.com:user/repo.git'))
        self.assertTrue(github_cli.github_remote('ssh://git@github.com/user/repo.git'))
        self.assertFalse(github_cli.github_remote('/tmp/repo.git'))
        self.assertFalse(github_cli.github_remote('https://github.com.example.com/user/repo.git'))

    def test_login_failure_stops_before_release_fetch_or_database_changes(self):
        update_spec = importlib.util.spec_from_file_location('test_update_module', Path(__file__).resolve().parents[1] / 'update.py')
        update_module = importlib.util.module_from_spec(update_spec)
        with patch.dict(sys.modules, {'github_cli': github_cli}):
            update_spec.loader.exec_module(update_module)
        responses = [
            subprocess.CompletedProcess([], 0, stdout='main\n'),
            subprocess.CompletedProcess([], 0, stdout=''),
            subprocess.CompletedProcess([], 0, stdout='https://github.com/user/fork.git\n'),
            subprocess.CompletedProcess([], 0, stdout='https://github.com/user/fork.git\n'),
        ]
        with patch.object(sys, 'argv', ['update.py']), patch.object(update_module, 'git', side_effect=responses), patch.object(update_module, 'authenticate_github', side_effect=ValueError('login failed')), patch.object(update_module, 'get_release') as get_release, patch.object(update_module, 'backup_database') as backup:
            with self.assertRaisesRegex(ValueError, 'login failed'):
                update_module.main()
            get_release.assert_not_called()
            backup.assert_not_called()


if __name__ == '__main__':
    unittest.main()
