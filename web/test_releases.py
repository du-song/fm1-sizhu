"""Check release discovery without network access or firmware files."""
import io
import json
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
            self.assertEqual(releases.published_firmware(), {'sz70': 'a' * 64})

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
        with patch.dict('os.environ', SIZHU_RELEASE='sz0100'):
            self.assertEqual(target.source_target(), 'sz100')


if __name__ == '__main__':
    unittest.main()
