# SPDX-License-Identifier: AGPL-3.0-only
"""Verify the pinned renderer, source and matching installer before publishing."""
import hashlib, json, re
from pathlib import Path
from zipfile import ZipFile
DIRECTORY=Path(__file__).resolve().parent/'liushang'
manifest=json.loads((DIRECTORY/'manifest.json').read_text())
def listener_files():
    for name,digest in manifest['files'].items():
        if hashlib.sha256((DIRECTORY/name).read_bytes()).hexdigest()!=digest:
            raise ValueError(f'Unexpected LiuShang file: {name}')
    if not re.fullmatch('[0-9a-f]{40,64}',manifest['commit']):
        raise ValueError('Invalid LiuShang commit')
    with ZipFile(DIRECTORY/'Liushang-source.zip') as archive:
        for item in ('LICENSE','sim/entry.c','firmware/river.c','sim/listen.js','sim/audio.js'):
            archive.getinfo(item)
        if archive.testzip():raise ValueError('Corrupted source package')
    return {('' if name.endswith('.zip') else 'fm1-liushang/')+name:(DIRECTORY/name).read_bytes()
            for name in manifest['files'] if name.endswith(('.html','.fwsc','.zip'))}
