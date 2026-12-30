# SPDX-License-Identifier: GPL-3.0-only
"""Verify the vendored engine offline or import a specific sizhu-engine commit."""
import argparse
import hashlib
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
REPO = 'https://github.com/du-song/sizhu-engine.git'
PREFIX = f'SiZhu-Engine {REPO} '
FILES = (
    'firmware/src/eng_sizhu.c',
    'firmware/src/sizhu_waves.h',
    'firmware/src/sizhu_labels.h',
    'firmware/src/sizhu_glyphs.h',
    'firmware/src/sizhu_index.h',
    'registry/engine.json',
    'registry/play.csv',
    'registry/instruments.csv',
    'registry/initial-ids.csv',
    'registry/ctis.csv',
    'tools/gen_sizhu.py',
    'tools/gen_sizhu_labels.py',
    'tools/sizhu_registry.py',
    'tools/family.py',
    'LICENSES/OFL-NotoSansSC.txt',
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


def check(root=ROOT):
    lines = (root/'UPSTREAM.lock').read_text().splitlines()
    pins = [line for line in lines if line.startswith('SiZhu-Engine ')]
    if len(pins) != 1 or not re.fullmatch(re.escape(PREFIX) + r'[0-9a-f]{40} sha256 [0-9a-f]{64}', pins[0]):
        raise ValueError('Expected one SiZhu-Engine pin in UPSTREAM.lock')
    commit = pins[0].split()[2]
    local = {name: (root/name).read_bytes() for name in FILES}
    if lock_line(commit, local) != pins[0]:
        raise ValueError('SiZhu engine differs from UPSTREAM.lock. Review engine edits before importing a revision.')
    return commit


def snapshot(repo, commit):
    # Only read committed files. Never execute code from the other checkout.
    return {name: git(repo, 'cat-file', 'blob', f'{commit}:{name}') for name in FILES}


def verify_checkout(root, repo):
    pin = check(root)
    data = snapshot(repo, pin)
    changed = [name for name in FILES if (root/name).read_bytes() != data[name]]
    if changed:
        raise ValueError('Engine source mismatch: ' + ', '.join(changed))


def update(root, repo, ref):
    check(root)
    commit = revision(repo, ref)
    data = snapshot(repo, commit)
    lock = root/'UPSTREAM.lock'
    lines = lock.read_text().splitlines()
    for name, content in data.items():
        dest = root/name
        if dest.read_bytes() != content:
            dest.write_bytes(content)
    pin = lock_line(commit, data)
    lock.write_text(''.join((pin if line.startswith(PREFIX) else line) + '\n' for line in lines))
    return check(root)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument('--compare', type=Path, metavar='CHECKOUT')
    actions.add_argument('--import-revision', nargs=2, metavar=('CHECKOUT', 'REVISION'))
    args = parser.parse_args()
    try:
        if args.compare:
            verify_checkout(ROOT, args.compare)
        if args.import_revision:
            update(ROOT, *args.import_revision)
        print(f'SiZhu engine {check()[:12]} verified ({len(FILES)} files)')
    except subprocess.CalledProcessError as exc:
        parser.error(exc.stderr.decode(errors='replace').strip() or str(exc))
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
