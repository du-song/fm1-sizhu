# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""FM-1 identity shared by the SiZhu firmware and installer builds."""
import re
from typing import NamedTuple


# The public tag changed at SZ52. Both tags can exist for the same binary.
RELEASE_TAG = re.compile(r"(?:sz|sizhu-)([0-9]{4})")


class Release(NamedTuple):
    github_tag: str
    stem: str
    product: str
    version: str
    legacy: bool = False

    @property
    def directory(self):
        if self.legacy:
            return "release-" + self.version.removeprefix("v")
        return "release-" + self.stem.removeprefix("sizhu-")

    @property
    def engine_define(self):
        if self.legacy:
            return "SIZHU_" + self.version.split("-")[-1].upper()
        return "SIZHU_RELEASE"

    @property
    def editor(self):
        return "FELUCCA " + self.version if self.legacy else self.version

    @property
    def display(self):
        return "Felucca " + self.version if self.legacy else self.version


def release_for_tag(tag):
    """Map an unpadded SZ tag to the package, update protocol and screen names."""
    if tag in ("sz40", "sz41"):
        version = f"1.8.5-{tag}"
        return Release(f"v{version}", f"felucca-{version}", "FM-1_918", f"v{version}", True)
    match = re.fullmatch(r"sz([1-9][0-9]{1,3})", tag)
    if not match or int(match[1]) < 42:
        raise ValueError(f"Invalid SiZhu release {tag!r}, expected sz40 through sz9999")
    number = match[1].zfill(4)
    github_tag = f"sizhu-{number}" if int(number) >= 52 else f"sz{number}"
    return Release(github_tag, f"sizhu-sz{number}", f"FM-1_8964{number}", f"SiZhu {tag.upper()}")
