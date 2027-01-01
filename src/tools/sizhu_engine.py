# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Verify the engine submodule and refresh its generated FM-1 files offline."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
REPO = 'https://github.com/du-song/sizhu.git'
PREFIX = f'SiZhu-Engine {REPO} '
# Match the engine's --felucca export. Read the pinned blobs as data, including
# the adapter template, so checking a revision never runs foreign code.
ADAPTER = 'adapters/felucca/'
INLINE = ('include/sizhu_state.h', 'src/synthesis.inc', 'src/presets.inc')
DISPLAY = ('sizhu_labels.h', 'sizhu_glyphs.h', 'sizhu_index.h')
OFL = 'LICENSES/OFL-NotoSansSC.txt'
SOURCES = (
    'LICENSE', OFL, 'Makefile', 'examples/minimal.c', 'tests/render.c', 'tests/zh.c',
    'include/sizhu_zh.h', 'display/README.md', 'display/sizhu_zh.c', 'display/zh_labels.inc',
    *INLINE, 'include/sizhu.h', 'src/sizhu.c', 'src/sizhu_waves.h',
    'src/tables.h', 'src/endpoints.inc',
    'registry/engine.json', 'registry/play.csv', 'registry/presets.csv',
    'registry/instruments.csv', 'registry/initial-ids.csv',
    'tools/check.py', 'tools/export.py', 'tools/family.py', 'tools/gen_sizhu.py',
    'tools/gen_glyphs.py', 'tools/gen_tables.py', 'tools/sizhu_registry.py', 'tools/sizhu_index.py',
    *(ADAPTER + f for f in (*DISPLAY, 'eng_sizhu.c', 'fm1_profile.py',
                            'gen_sizhu_labels.py', 'overlay.py', 'profile.json')),
)
FILES = (
    'firmware/src/eng_sizhu.c', 'firmware/src/sizhu_waves.h',
    *('firmware/src/' + f for f in DISPLAY),
    'LICENSES/MPL-2.0.txt', OFL,
    *('sizhu-engine/' + f for f in SOURCES),
    'registry/engine.json', 'registry/play.csv', 'registry/initial-ids.csv',
)


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), *args], stderr=subprocess.PIPE)


def revision(repo, ref):
    return git(repo, 'rev-parse', '--verify', '--end-of-options', ref + '^{commit}').decode().strip()


def lock_line(commit, contents):
    # Include the paths so a renamed or omitted file also changes the digest.
    digest = hashlib.sha256()
    for name in FILES:
        digest.update(name.encode() + b'\0' + hashlib.sha256(contents[name]).digest())
    return PREFIX + commit + ' sha256 ' + digest.hexdigest()


def pin_line(root):
    lines = (root/'UPSTREAM.lock').read_text().splitlines()
    pins = [line for line in lines if line.startswith('SiZhu-Engine ')]
    if len(pins) != 1 or not re.fullmatch(re.escape(PREFIX) + r'[0-9a-f]{64} sha256 [0-9a-f]{64}', pins[0]):
        raise ValueError('Expected one SiZhu-Engine pin in UPSTREAM.lock')
    return pins[0]


def check(root=ROOT):
    pin = pin_line(root)
    commit = pin.split()[2]
    repo = root/'sizhu-engine'
    if not (repo/'include/sizhu.h').is_file():
        raise ValueError('Run git submodule update --init --recursive from the repository root')
    # Offline distributions contain plain files without Git metadata.
    if (repo/'.git').exists() and revision(repo, 'HEAD') != commit:
        raise ValueError('Engine checkout differs from UPSTREAM.lock. Update the submodule or run --sync.')
    local = {name: (root/name).read_bytes() for name in FILES}
    if lock_line(commit, local) != pin:
        raise ValueError('SiZhu engine differs from UPSTREAM.lock. Review engine edits before importing a revision.')
    return commit


def snapshot(repo, commit):
    source = {name: git(repo, 'cat-file', 'blob', f'{commit}:{name}') for name in SOURCES}
    return overlay(source)


def overlay(source):
    data = {'sizhu-engine/' + name: content for name, content in source.items()}
    code = source[ADAPTER + 'eng_sizhu.c']
    for name in INLINE:
        directive = f'#include "../../{name}"'.encode()
        if code.count(directive) != 1:
            raise ValueError(f'Unexpected adapter include for {name}')
        code = code.replace(directive, source[name].rstrip())
    data['firmware/src/eng_sizhu.c'] = code
    data['firmware/src/sizhu_waves.h'] = source['src/sizhu_waves.h']
    for name in DISPLAY:
        data['firmware/src/' + name] = source[ADAPTER + name]
    data['LICENSES/MPL-2.0.txt'] = source['LICENSE']
    data[OFL] = source[OFL]

    # The project codec and Studio still consume one merged JSON object.
    # The host catalog and its CTIS cross-references stay outside this import.
    profile = json.loads(source[ADAPTER + 'profile.json'])
    bank = json.loads(source['registry/engine.json'])
    fields = [f'  "{key}": {json.dumps(value, ensure_ascii=False)}'
              for key, value in {**profile, **bank}.items()]
    data['registry/engine.json'] = ('{\n' + ',\n'.join(fields) + '\n}\n').encode()
    for name in ('registry/play.csv', 'registry/initial-ids.csv'):
        data[name] = source[name]
    return data


def verify_checkout(root, repo):
    pin = check(root)
    data = snapshot(repo, pin)
    changed = [name for name in FILES if (root/name).read_bytes() != data[name]]
    if changed:
        raise ValueError('Engine source mismatch: ' + ', '.join(changed))


def sync(root=ROOT):
    """Refresh only host files. Never write inside the engine checkout."""
    repo = root/'sizhu-engine'
    if not (repo/'.git').exists():
        raise ValueError('Initialize the sizhu-engine submodule before syncing')
    old = pin_line(root)
    previous = snapshot(repo, old.split()[2])
    if lock_line(old.split()[2], previous) != old:
        raise ValueError('Previous engine snapshot differs from UPSTREAM.lock')
    commit = revision(repo, 'HEAD')
    data = snapshot(repo, commit)
    for name in FILES:
        expected = data if name.startswith('sizhu-engine/') else previous
        if (root/name).read_bytes() != expected[name]:
            raise ValueError(f'{name} differs from the committed version. Review local edits before syncing.')
    for name in FILES:
        if not name.startswith('sizhu-engine/') and data[name] != previous[name]:
            (root/name).write_bytes(data[name])
    lock = root/'UPSTREAM.lock'
    lock.write_text(lock.read_text().replace(old, lock_line(commit, data)))
    return check(root)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument('--compare', type=Path, metavar='CHECKOUT')
    actions.add_argument('--sync', action='store_true', help='Refresh the host files from the checked-out submodule')
    args = parser.parse_args()
    try:
        if args.compare:
            verify_checkout(ROOT, args.compare)
        if args.sync:
            sync()
        print(f'SiZhu engine {check()[:12]} verified ({len(FILES)} files)')
    except subprocess.CalledProcessError as exc:
        parser.error(exc.stderr.decode(errors='replace').strip() or str(exc))
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
