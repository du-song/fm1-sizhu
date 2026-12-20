"""Fetch the locked Linux toolchain and three SDK files for the Pages runner."""
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile

from build import SDK_SHA256


def fetch(url, path, expected):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['curl', '-fsSL', '--retry', '3', '-o', path, url], check=True)
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise SystemExit(f'Unexpected SHA-256 for {url}')


if __name__ == '__main__':
    toolchain = Path(os.environ['JIELI_TOOLCHAIN'])
    sdk = Path(os.environ['AC79_SDK'])
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(tmp) / 'jieli.tar.xz'
        fetch('https://pkgman.jieliapp.com/s/linux-toolchain', archive,
              'a1545cddbc451a06bac43eb5cd96d831470c42a97c5c0b1f98879a20fc7647bd')
        toolchain.mkdir(parents=True)
        subprocess.run(['tar', '-xJf', archive, '--strip-components=1', '-C', toolchain], check=True)

    # GitHub mirror of the AC79 SDK revision in UPSTREAM.lock.
    revision = 'd179b4484759423312073f5fbb232501aa491047'
    base = f'https://raw.githubusercontent.com/amitv87/fw-AC79_AIoT_SDK/{revision}'
    for name, sha in SDK_SHA256.items():
        path = 'cpu/wl82/tools/' + name
        fetch(f'{base}/{path}', sdk / path, sha)
