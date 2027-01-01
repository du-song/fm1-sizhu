# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Offline engine imports must not overwrite edits or mix revisions."""
import shutil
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
        self.repo = self.host/'sizhu-engine'
        self.host.mkdir()
        for name in engine.SOURCES:
            path = self.repo/name
            path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(engine.ROOT/'sizhu-engine'/name, path)
        engine.git(self.repo, 'init', '--quiet', '--object-format=sha256')
        self.original = self.commit()
        data = engine.snapshot(self.repo, self.original)
        for name, content in data.items():
            dest = self.host/name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(content)
        self.lock = self.host/'UPSTREAM.lock'
        self.lock.write_text('other dependency\n' + engine.lock_line(self.original, data) + '\n')

    def commit(self):
        engine.git(self.repo, 'add', '.')
        engine.git(self.repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                   '-c', 'commit.gpgSign=false', 'commit', '--quiet', '-m', 'Fixture')
        return engine.revision(self.repo, 'HEAD')

    def test_export_matches_firmware(self):
        # Compare the offline import with the bundled exporter, including
        # generated headers, license texts and the preferred source files.
        with TemporaryDirectory() as tmp:
            export = Path(tmp)/'export'
            subprocess.run([sys.executable, engine.ROOT/'sizhu-engine/tools/export.py',
                            '--felucca', export], check=True)
            expected = {p.relative_to(export).as_posix() for p in export.rglob('*') if p.is_file()}
            self.assertEqual(expected, {n for n in engine.FILES if not n.startswith('registry/')})
            for name in expected:
                self.assertEqual((export/name).read_bytes(), (engine.ROOT/name).read_bytes(), name)

    def test_update(self):
        engine.verify_checkout(self.host, self.repo)
        name = 'src/synthesis.inc'
        (self.repo/name).write_bytes(b'updated')
        revised = self.commit()
        (self.repo/name).write_bytes(b'uncommitted')
        with self.assertRaisesRegex(ValueError, 'differs'):
            engine.sync(self.host)
        self.assertEqual((self.repo/name).read_bytes(), b'uncommitted')
        engine.git(self.repo, 'restore', name)
        self.assertEqual(engine.sync(self.host), revised)
        self.assertEqual((self.host/'sizhu-engine'/name).read_bytes(), b'updated')
        code = (self.host/'firmware/src/eng_sizhu.c').read_bytes()
        self.assertIn(b'updated', code)
        self.assertNotIn(b'uncommitted', code)
        self.assertNotIn(b'../../src/', code)
        self.assertTrue(self.lock.read_text().startswith('other dependency\n'))
        engine.verify_checkout(self.host, self.repo)
        engine.git(self.repo, 'checkout', '--quiet', '--detach', self.original)
        self.assertEqual(engine.sync(self.host), self.original)

    def test_stale_submodule(self):
        (self.repo/'README.md').write_text('metadata only')
        self.commit()
        with self.assertRaisesRegex(ValueError, 'checkout differs'):
            engine.check(self.host)

    def test_local_change(self):
        target = self.host/engine.FILES[2]
        target.write_bytes(b'edited')
        with self.assertRaisesRegex(ValueError, 'differs'):
            engine.sync(self.host)
        self.assertEqual(target.read_bytes(), b'edited')

    def test_incompatible_adapter(self):
        (self.repo/engine.ADAPTER/'eng_sizhu.c').write_bytes(b'no includes')
        with self.assertRaisesRegex(ValueError, 'adapter include'):
            self.commit()
            engine.sync(self.host)
        self.assertIn(self.original, self.lock.read_text())
        self.assertEqual((self.host/'firmware/src/eng_sizhu.c').read_bytes(),
                         engine.snapshot(self.repo, self.original)['firmware/src/eng_sizhu.c'])

    def test_missing_source(self):
        (self.repo/engine.SOURCES[0]).write_bytes(b'updated')
        (self.repo/engine.SOURCES[-1]).unlink()
        with self.assertRaises(subprocess.CalledProcessError):
            self.commit()
            engine.sync(self.host)
        self.assertIn(self.original, self.lock.read_text())
        self.assertEqual((self.host/'firmware/src/eng_sizhu.c').read_bytes(),
                         engine.snapshot(self.repo, self.original)['firmware/src/eng_sizhu.c'])


if __name__ == '__main__':
    unittest.main()
