# SPDX-License-Identifier: GPL-3.0-only
"""Offline engine imports must not overwrite edits or mix revisions."""
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import sizhu_engine as engine


class EngineTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.host = Path(tmp.name)/'host'
        self.repo = Path(tmp.name)/'engine'
        for directory in (self.host, self.repo):
            for name in engine.FILES:
                path = directory/name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(name.encode())
        engine.git(self.repo, 'init', '--quiet')
        self.original = self.commit()
        data = engine.snapshot(self.repo, self.original)
        self.lock = self.host/'UPSTREAM.lock'
        self.lock.write_text('other dependency\n' + engine.lock_line(self.original, data) + '\n')

    def commit(self):
        engine.git(self.repo, 'add', '.')
        engine.git(self.repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                   '-c', 'commit.gpgSign=false', 'commit', '--quiet', '-m', 'Fixture')
        return engine.revision(self.repo, 'HEAD')

    def test_update(self):
        engine.verify_checkout(self.host, self.repo)
        name = engine.FILES[0]
        (self.repo/name).write_bytes(b'updated')
        revised = self.commit()
        (self.repo/name).write_bytes(b'uncommitted')
        self.assertEqual(engine.update(self.host, self.repo, revised), revised)
        self.assertEqual((self.host/name).read_bytes(), b'updated')
        self.assertTrue(self.lock.read_text().startswith('other dependency\n'))
        engine.verify_checkout(self.host, self.repo)
        self.assertEqual(engine.update(self.host, self.repo, self.original), self.original)

    def test_local_change(self):
        target = self.host/engine.FILES[2]
        target.write_bytes(b'edited')
        with self.assertRaisesRegex(ValueError, 'differs'):
            engine.update(self.host, self.repo, self.original)
        self.assertEqual(target.read_bytes(), b'edited')

    def test_missing_source(self):
        (self.repo/engine.FILES[0]).write_bytes(b'updated')
        (self.repo/engine.FILES[-1]).unlink()
        with self.assertRaises(subprocess.CalledProcessError):
            engine.update(self.host, self.repo, self.commit())
        self.assertEqual(engine.check(self.host), self.original)


if __name__ == '__main__':
    unittest.main()
