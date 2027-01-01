# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Song Du
"""Build and exercise the SiZhu RemoteFM1 module with FM1VST's Felucca adapter."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[2]
os.chdir(root)
sys.path.insert(0, str(root / 'web'))
from target import release_for_tag, target

release = release_for_tag(target)
out = Path('src/build/rfm1')
out.mkdir(parents=True, exist_ok=True)
metadata = 'RemoteFM1Metadata.json'
zig = os.environ.get('ZIG', 'zig')
os.environ['ZIG_GLOBAL_CACHE_DIR'] = str(root / out / 'zig-cache')


def run(*args):
    subprocess.run(args, check=True)


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def checkout():
    entry = next(s for s in Path('src/UPSTREAM.lock').read_text().splitlines() if s.startswith('FM1VST '))
    _, url, revision = entry.split()
    path = Path(os.environ.get('FM1VST', out / revision))
    if 'FM1VST' not in os.environ and not path.exists():
        with tempfile.TemporaryDirectory(dir=out) as tmp:
            run('git', 'init', '-q', tmp)
            run('git', '-C', tmp, 'fetch', '--depth=1', url, revision)
            run('git', '-C', tmp, 'checkout', '-q', '--detach', revision)
            Path(tmp).rename(path)
    if output('git', '-C', path, 'rev-parse', 'HEAD') != revision:
        sys.exit(f'Expected FM1VST at {revision} (src/UPSTREAM.lock)')
    return path, revision


vst, glue_commit = checkout()
tools = vst / 'tools'
common = vst / 'core-glue/common'
runner = out / 'rfm1_run'
wasm = out / 'sizhu.wasm'
desc = out / 'descriptor.json'
# RemoteFM1 compares the numeric part of the release tag to the manifest.
version = release.github_tag.removeprefix('sizhu-')
package = out / f'sizhu-{version}.rfm1'

# Same wasm3 interpreter and sources as FM1VST's fm1_rfm1_finish.
w3 = vst / 'third_party/wasm3/source'
units = 'bind code compile core emit env exec function info module optimize parse'
run(os.environ.get('CC', 'cc'), '-std=gnu11', '-O3', '-w',
    '-fomit-frame-pointer', '-I', w3, '-I', vst / 'core-api', tools / 'rfm1_run/rfm1_run.c',
    *(w3 / f'm3_{u}.c' for u in units.split()), '-lm', '-o', runner)

run('sh', 'web/sim/headers.sh', out, 'seq.c')
run(sys.executable, tools / 'rfm1_labels.py', 'header', '--metadata', metadata,
    '--out', out / 'rfm1_meta_labels.h')
# The upstream checker accepts up to 40 hex digits. Keep the full Git ID in About.
commit = output('git', 'rev-parse', 'HEAD')
defines = {
    'FELUCCA_VERSION': release.version, 'FELUCCA_ID': release.product,
    'FM1CORE_ID': 'sizhu', 'FM1CORE_VERSION': version,
    'FM1CORE_COMMIT': output('git', 'rev-parse', '--short=40', 'HEAD'),
    'FM1CORE_LICENSE': 'AGPL-3.0-only AND GPL-3.0-only AND MPL-2.0', 'FM1CORE_FAMILY': 'felucca_web',
}
includes = [vst / 'core-api', common, vst / 'core-glue/felucca_web', out, 'src', 'src/tests',
            'src/web/emu', 'src/build/gen', 'src/firmware/src', 'src/firmware/hal',
            'src/firmware/bsp/chip', 'src/firmware/bsp/boards/fm1']
run(zig, 'cc', '-target', 'wasm32-wasi', '-mexec-model=reactor', '-O3', '-ffp-contract=off',
    '-std=gnu11', '-w', '-include', 'src/rfm1/wasi.h', '-DFM1CORE_RFM1=1', '-DRFM1_META',
    '-D' + release.engine_define, *(f'-D{k}="{v}"' for k, v in defines.items()),
    *(f'-I{path}' for path in includes), '-Wl,-z,stack-size=1048576', '-Wl,--strip-all',
    '-Wl,--initial-memory=0x800000', '-Wl,--max-memory=0x800000', '-o', wasm,
    'src/rfm1/core.c', 'src/rfm1/descriptor.c', common / 'rfm1_shim.c', common / 'nor.c')
run(runner, '--describe', '--out', desc, wasm)

credits = out / 'credits.txt'
dirty = ' (local changes)' if output('git', 'status', '--porcelain') else ''
credits.write_text(f'SiZhu by Song Du\nhttps://github.com/du-song/fm1-sizhu/tree/{commit}{dirty}\n'
                   f'RemoteFM1 adapter from FM1VST by Quixotic7\n'
                   f'https://github.com/Quixotic7/FM1VST/tree/{glue_commit}\n\n'
                   + Path('src/CREDITS.md').read_text())
licenses = ['AGPL-3.0-only (SiZhu)=LICENSE', 'GPL-3.0-only (Felucca and FM1VST)=src/LICENSE',
            'Felucca notices=src/LICENSING.md', 'felucca-bsp notices=src/firmware/bsp/NOTICE']
licenses.extend(f'{p.stem}={p}' for p in sorted(Path('src/LICENSES').glob('*.txt')))
run(sys.executable, tools / 'rfm1_pack.py', '--wasm', wasm, '--describe', desc,
    '--out', package, '--author', 'Song Du', '--built-by', 'SiZhu, Zig ' + output(zig, 'version') + dirty,
    '--skin-metadata', metadata, '--credits-file', credits,
    *(arg for spec in licenses for arg in ('--license-file', spec)))
run(sys.executable, tools / 'rfm1_check.py', '--run', runner, package)
run(sys.executable, 'src/rfm1/test.py', runner, package, release.version, release.product)
