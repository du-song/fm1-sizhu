# SPDX-License-Identifier: AGPL-3.0-only
"""Serve the pinned FM-1 player and its exact AGPL source together."""
import hashlib
from pathlib import Path
from zipfile import ZipFile

DIRECTORY = Path(__file__).resolve().parent / 'liushang'
FILES = {
    'l.html': '47586ffa49178447c115272f72e250be439e7ec373b05f1faf0e1901749fd67c',
    'Liushang-source.zip': '5e77a498fce82bf4cd325c99cfdf62a80469d9a04d003b01d0d4af2c8ed4badc',
}


def listener_files():
    files = {}
    for name, digest in FILES.items():
        data = (DIRECTORY / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f'Unexpected Liushang file: {name}')
        files[name] = data
    with ZipFile(DIRECTORY / 'Liushang-source.zip') as source:
        for path in ('LICENSE', 'Makefile', 'sim/listen.in', 'sim/listen.js', 'sim/entry.c',
                     'sim/language.js', 'sim/qr-v1.json', 'firmware/voices.json',
                     'firmware/form.h', 'firmware/slot.h', 'firmware/arrangement.h'):
            source.getinfo(path)
        if source.testzip():
            raise ValueError('Corrupt Liushang source archive')
    if b'./Liushang-source.zip' not in files['l.html']:
        raise ValueError('Missing corresponding source link in the Liushang player')
    return files
