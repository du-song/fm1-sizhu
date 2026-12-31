# SPDX-License-Identifier: AGPL-3.0-only
"""Bake the same WenKai face for every score title. No font parser at the edge."""
from pathlib import Path
import struct
import zlib
from fontTools.ttLib import TTFont
from PIL import ImageFont

directory = Path(__file__).parent / 'cards'
font_file = directory / 'LXGWWenKaiTC-Medium.ttf'
BATCH = 128


def glyph(font, char):
    mask, (x, y) = font.getmask2(char, mode='L', anchor='ls')
    width, height = mask.size
    header = struct.pack('<HHhhh', width, height, x, y, round(font.getlength(char)))
    # Independently compressed glyphs let the Worker expand just the title.
    return header + zlib.compress(bytes(mask), 3)


def bake(asset, urls):
    font = ImageFont.truetype(font_file, 114, layout_engine=ImageFont.Layout.BASIC)
    with TTFont(font_file) as face:
        codes = sorted(c for c in face.getBestCmap() if c >= 32)
    packages = []
    # Each batch has a sorted (codepoint, offset) index and a final sentinel.
    for start in range(0, len(codes), BATCH):
        chars = codes[start:start+BATCH]
        index, body = bytearray(), bytearray()
        offset = (len(chars) + 1) * 8
        for c in chars:
            index += struct.pack('<II', c, offset + len(body))
            body += glyph(font, chr(c))
        index += struct.pack('<II', 0xffffffff, offset + len(body))
        key = 'wenkai' + str(start // BATCH)
        asset(key, bytes(index + body), 'bin')
        packages.append([chars[0], urls[key]])
    ranges = []
    for code in codes:
        if ranges and code == ranges[-1][1] + 1:
            ranges[-1][1] = code
        else:
            ranges.append([code, code])
    return packages, ranges
