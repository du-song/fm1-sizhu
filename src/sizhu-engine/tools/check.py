# SPDX-License-Identifier: AGPL-3.0-only
"""Validate the registry, generated tables and optional host copies."""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

import gen_tables
import sizhu_registry as reg

ROOT = reg.ROOT
DATA = tuple('registry/' + f for f in (
    'engine.json', 'play.csv', 'instruments.csv', 'initial-ids.csv', 'presets.csv'))
TOOLS = tuple('tools/' + f for f in (
    'gen_sizhu.py', 'gen_tables.py', 'sizhu_registry.py', 'sizhu_index.py', 'family.py'))
CORE = ('include/sizhu.h', 'include/sizhu_state.h', 'src/sizhu.c', 'src/synthesis.inc',
        'src/tables.h', 'src/sizhu_waves.h', 'src/presets.inc', 'src/endpoints.inc')
ADAPTER = ROOT/'adapters/felucca'


def felucca():
    if not ADAPTER.is_dir():
        raise SystemExit("Use the full engine checkout for the Felucca adapter.")
    sys.path.insert(0, str(ADAPTER))
    import overlay
    return overlay


def compare(directory, files):
    changed = [name for name, expected in files.items()
               if not (directory/name).is_file() or (directory/name).read_bytes() != expected]
    if changed:
        raise SystemExit(f'{directory} differs in ' + ', '.join(changed))
    print(f'{directory} matches all {len(files)} files')


def check():
    reg.validate()
    if [int(row['id']) for row in reg.rows('play.csv')] != reg.slots:
        raise SystemExit('play.csv order must agree with the engine slots')
    for name, text in reg.generated().items():
        reg.check((ROOT/name).read_text() == text, f'Stale {name}. Run python3 tools/sizhu_index.py')
    reg.check((ROOT/'src/tables.h').read_text() == gen_tables.generate(),
              'Stale oscillator tables. Run python3 tools/gen_tables.py')
    print(f'{len(reg.slots)} models, {len(reg.names)} instrument IDs')


def generated(font):
    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        for name in TOOLS + DATA:
            (work/name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT/name, work/name)
        (work/'src').mkdir()
        subprocess.run([sys.executable, work/'tools/gen_sizhu.py'], check=True)
        compare(work, {'src/sizhu_waves.h': (ROOT/'src/sizhu_waves.h').read_bytes()})
        if font:
            felucca().check_font(work, font, compare)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directories', type=Path, nargs='*', help='Source directories to compare')
    parser.add_argument('--felucca', action='store_true', help='Check adapter and compare firmware files')
    parser.add_argument('--generated', action='store_true', help='Rebuild wave tables in a temporary folder')
    parser.add_argument('--font', type=Path, help='Also regenerate LCD labels and glyphs with Noto Sans SC')
    args = parser.parse_args()
    check()
    if args.generated or args.font:
        generated(args.font)
    files = felucca().files() if args.felucca else {f: (ROOT/f).read_bytes() for f in CORE + DATA + TOOLS}
    for directory in args.directories:
        compare(directory, files)
