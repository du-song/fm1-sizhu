"""Check release discovery without network access or firmware files."""
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import releases
import target


def release(number, **fields):
    tag = f'sz{number:04d}'
    asset = dict(name=f'sizhu-{tag}.fwsc', state='uploaded',
                 size=612216, digest='sha256:' + 'a' * 64)
    return dict(tag_name=tag, draft=False, prerelease=False, assets=[asset]) | fields


class ReleaseTests(unittest.TestCase):
    @patch.dict('os.environ', SIZHU_RELEASES_TOKEN='')
    @patch.object(releases, 'urlopen')
    def test_pagination_and_numeric_order(self, open_url):
        first = [release(70)] + [release(i, prerelease=True) for i in range(101, 200)]
        second = [release(45), release(100)]
        open_url.side_effect = [io.StringIO(json.dumps(page)) for page in (first, second)]
        self.assertEqual(list(releases.published_firmware()), ['sz100', 'sz70', 'sz45'])
        request = open_url.call_args.args[0]
        self.assertTrue(request.full_url.endswith('&page=2'))
        self.assertFalse(request.has_header('Authorization'))

    @patch.dict('os.environ', SIZHU_RELEASES_TOKEN='test-token')
    @patch.object(releases, 'urlopen', return_value=io.StringIO('[]'))
    def test_workflow_auth(self, open_url):
        self.assertEqual(list(releases.github_releases()), [])
        request = open_url.call_args.args[0]
        self.assertEqual(request.host, 'api.github.com')
        self.assertEqual(request.get_header('Authorization'), 'Bearer test-token')
        self.assertNotIn('Authorization', request.headers)  # Never forward on redirect.

    def test_only_matching_published_packages(self):
        rows = [release(70), release(47, draft=True), release(48, prerelease=True),
                release(49, tag_name='sz49'), release(41), release(50, assets=[]),
                release(51, assets=release(52)['assets']), release(53)]
        rows[-1]['assets'][0]['state'] = 'starter'
        with patch.object(releases, 'github_releases', return_value=rows):
            self.assertEqual(releases.published_firmware(), {'sz70': ('sz0070', 'a' * 64)})

    def test_sz52_release_alias(self):
        old, new = release(52), release(52, tag_name='sizhu-0052')
        raw = b'x' * releases.PACKAGE_SIZE
        for row in old, new:
            row['assets'][0]['digest'] = 'sha256:' + hashlib.sha256(raw).hexdigest()
        for rows, expected in (([old], 'sz0052'), ([new], 'sizhu-0052'),
                               ([old, new], 'sizhu-0052'), ([new, old], 'sizhu-0052')):
            with (self.subTest(expected=expected),
                  patch.object(releases, 'github_releases', return_value=rows),
                  patch.object(releases, 'urlopen', return_value=io.BytesIO(raw)) as get,
                  patch.object(releases, 'product_of', return_value='FM-1_89640052')):
                (info, _), = releases.firmware_packages()
                self.assertEqual(info['tag'], 'sz52')
                self.assertTrue(get.call_args.args[0].endswith(f'/{expected}/sizhu-sz0052.fwsc'))
        with patch.object(releases, 'github_releases', return_value=[new, release(52)]):
            with self.assertRaisesRegex(ValueError, 'Conflicting'):
                releases.published_firmware()

    def test_invalid_metadata(self):
        for changes in [dict(size=1), dict(digest=None), dict(digest='sha256:bad')]:
            row = release(70)
            row['assets'][0].update(changes)
            with self.subTest(changes=changes), patch.object(releases, 'github_releases', return_value=[row]):
                with self.assertRaisesRegex(ValueError, 'sizhu-sz0070.fwsc'):
                    releases.published_firmware()

    def test_no_stable_packages(self):
        with patch.object(releases, 'github_releases', return_value=[release(70, draft=True)]):
            with self.assertRaisesRegex(ValueError, 'No stable'):
                releases.published_firmware()

    def test_requires_protected_replacement(self):
        with patch.object(releases, 'github_releases', return_value=[release(44), release(45)]):
            self.assertEqual(list(releases.published_firmware()), ['sz45'])

    def test_source_override(self):
        with patch.dict('os.environ', SIZHU_RELEASE='sizhu-0052'):
            self.assertEqual(target.source_target(), 'sz52')
        with patch.dict('os.environ', SIZHU_RELEASE='sz0100'):
            self.assertEqual(target.source_target(), 'sz100')

    def test_main_is_separate_even_with_the_same_device_version(self):
        stable, main = b's' * releases.PACKAGE_SIZE, b'm' * releases.PACKAGE_SIZE
        digest = hashlib.sha256(stable).hexdigest()
        commit = 'abcd1234' * 8
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'sizhu-sz0051.fwsc'
            path.write_bytes(main)
            (path.parent / 'SHA256SUMS').write_text(f'{hashlib.sha256(main).hexdigest()}  {path.name}\n')
            with (patch.object(releases, 'target', 'sz51'),
                  patch.object(releases, 'image', return_value=path),
                  patch.object(releases, 'published_firmware', return_value={'sz51': ('sz0051', digest), 'sz50': ('sz0050', digest)}),
                  patch.object(releases, 'urlopen', side_effect=[io.BytesIO(stable), io.BytesIO(stable)]),
                  patch.object(releases, 'product_of', side_effect=['FM-1_89640051'] * 2 + ['FM-1_89640050'])):
                packages = list(releases.firmware_packages(main_commit=commit))
                self.assertEqual([info['tag'] for info, _ in packages], ['sz51', 'main', 'sz50'])
                info, raw = packages[1]
                self.assertEqual(raw, main)
                self.assertEqual(info['editor'], packages[0][0]['editor'])
                self.assertEqual(info['filename'], 'sizhu-main-abcd1234.fwsc')
                self.assertEqual(info['url'], f'https://github.com/{target.repository}/tree/{commit}')
                self.assertNotEqual(info['sha'], packages[0][0]['sha'])
                path.write_bytes(stable)
                with self.assertRaisesRegex(ValueError, 'Local checksum mismatch'):
                    releases.firmware_package('sz51', commit=commit)

    def test_main_requires_full_commit(self):
        for value in ('', 'main', 'abcd1234', 'x' * 40):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, 'commit SHA'):
                list(releases.firmware_packages(main_commit=value))


if __name__ == '__main__':
    unittest.main()
