# SPDX-License-Identifier: AGPL-3.0-only
"""Serve the pinned FM-1 player and its exact AGPL source together."""
import hashlib
from pathlib import Path
from zipfile import ZipFile

DIRECTORY = Path(__file__).resolve().parent / 'liushang'
FILES = {
    'l.html': 'dd7148392223f42e85367270af1458bc09e9c0d7298fc6a267aa5cda24a28ef0',
    'Liushang-source.zip': '2a895937b2011234bbe38738929a0cb014078537df9358570f2a237d05faeb24',
}


def listener_files():
    files = {}
    for name, digest in FILES.items():
        data = (DIRECTORY / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f'Unexpected Liushang file: {name}')
        files[name] = data
    with ZipFile(DIRECTORY / 'Liushang-source.zip') as source:
        for path in ('LICENSE', 'Makefile', 'sim/listen.in', 'sim/listen.js', 'sim/entry.c'):
            source.getinfo(path)
        if source.testzip():
            raise ValueError('Corrupt Liushang source archive')
    if b'./Liushang-source.zip' not in files['l.html']:
        raise ValueError('Missing corresponding source link in the Liushang player')
    return files
