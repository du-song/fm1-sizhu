# SPDX-License-Identifier: AGPL-3.0-only
"""Serve the pinned FM-1 player and its exact AGPL source together."""
import hashlib
from pathlib import Path
from zipfile import ZipFile

DIRECTORY = Path(__file__).resolve().parent / 'liushang'
FILES = {
    'l.html': '943f93c8ae0bafd24c1d8591dd76fd58ff3c35ebed19690ee5d825e413f54f1e',
    'Liushang-source.zip': '4cff395611ea72afded0fd8d46c2a44593018d973b384f664a2cc2d39c99634a',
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
                     'sim/language.js', 'sim/qr-v1.json', 'firmware/voices.json'):
            source.getinfo(path)
        if source.testzip():
            raise ValueError('Corrupt Liushang source archive')
    if b'./Liushang-source.zip' not in files['l.html']:
        raise ValueError('Missing corresponding source link in the Liushang player')
    return files
