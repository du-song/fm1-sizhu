# SPDX-License-Identifier: AGPL-3.0-only
"""Export a standalone source package or an overlay for a Felucca host."""
import argparse
from pathlib import Path

from check import ROOT, CORE, DATA, TOOLS, check, compare, felucca

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='New directory for the source package')
    parser.add_argument('--felucca', action='store_true', help='Export the single-translation-unit adapter')
    args = parser.parse_args()
    check()
    names = CORE + DATA + TOOLS + ('tools/check.py', 'tools/export.py', 'LICENSE',
                                   'Makefile', 'tests/render.c', 'examples/minimal.c')
    files = {f: (ROOT/f).read_bytes() for f in names}
    if args.felucca:
        files = felucca().package(files)
    args.output.mkdir(parents=True, exist_ok=False)
    for name, data in files.items():
        target = args.output/name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    compare(args.output, files)
