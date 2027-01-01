# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Release IDs and the USB-MIDI handshake, without a device or SDK."""
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import fm1_install as install
from sizhu_identity import release_for_tag


def reply(product):
    body = product.encode().ljust(24, b"\0") + b"\xef\x40\x14"
    packet = bytes([0, 0x59, 0x11, 27, 0, 0]) + body + bytes([~sum(body) & 255])
    return b"\xf0" + install.pack7(packet) + b"\xf7"


class IdentityTest(unittest.TestCase):
    def test_versions(self):
        for version in (40, 41):
            release = release_for_tag(f"sz{version}")
            self.assertEqual(release.product, "FM-1_918")
            self.assertEqual(release.engine_define, f"SIZHU_SZ{version}")
        for version in range(42, 10000):
            self.assertEqual(release_for_tag(f"sz{version}").product, f"FM-1_{89640000 + version}")
        for tag in ("sz", "sz39", "sz042", "sz42a", "sz10000", "sz４２"):
            with self.assertRaises(ValueError):
                release_for_tag(tag)

    def test_release_names(self):
        for number in (42, 51, 52, 100, 1000, 9999):
            release = release_for_tag(f"sz{number}")
            prefix = "sz" if number < 52 else "sizhu-"
            self.assertEqual(release.github_tag, f"{prefix}{number:04d}")
            self.assertEqual(release.stem, f"sizhu-sz{number:04d}")
            self.assertEqual(release.directory, f"release-sz{number:04d}")
            self.assertEqual(release.editor, f"SiZhu SZ{number}")
            self.assertEqual(release.engine_define, "SIZHU_RELEASE")
            self.assertEqual(release.display, release.editor)
        old = release_for_tag("sz41")
        self.assertEqual(old.stem, "felucca-1.8.5-sz41")
        self.assertEqual(old.github_tag, "v1.8.5-sz41")
        self.assertEqual(old.editor, "FELUCCA v1.8.5-sz41")

    def test_full_identity(self):
        link = Mock()
        link.read.side_effect = [reply("FM-1_896"), reply("FM-1_89640042")]
        self.assertEqual(install.handshake(link).text, "FM-1_89640042")
        full = b"\xf0" + install.pack7(bytes([0, 0x59, 0x11, 1, 0, 0, 1, 0xfe])) + b"\xf7"
        self.assertEqual([c.args[0] for c in link.send.call_args_list], [install.HS_QUERY, full])

    def test_fallback(self):
        for second in (None, reply("FM-1_89640042")):
            link = Mock()
            link.read.side_effect = [reply("FM-1_015"), second]
            self.assertEqual(install.handshake(link).text, "FM-1_015")
        link = Mock()
        link.read.side_effect = [reply("ota-FM-1_900")]
        self.assertTrue(install.handshake(link).loader)
        link.send.assert_called_once_with(install.HS_QUERY)


if __name__ == "__main__":
    unittest.main()
