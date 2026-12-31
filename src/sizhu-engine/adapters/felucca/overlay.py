# SPDX-License-Identifier: AGPL-3.0-only
"""Emit a firmware overlay for hosts that include eng_sizhu.c directly."""
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
import fm1_profile
from sizhu_registry import check


def files():
    fm1_profile.validate()
    check((HERE/'sizhu_index.h').read_text() == fm1_profile.make_header(),
          "Stale display index. Regenerate with adapters/felucca/fm1_profile.py")
    # Preserve direct access to the preset rows for the firmware catalog tools.
    code = (HERE/'eng_sizhu.c').read_text()
    for name in ('include/sizhu_state.h', 'src/synthesis.inc', 'src/presets.inc'):
        directive = f'#include "../../{name}"'
        check(code.count(directive) == 1, f"Expected one {directive}")
        code = code.replace(directive, (ROOT/name).read_text().rstrip())
    return {'firmware/src/eng_sizhu.c': code.encode(),
            'firmware/src/sizhu_waves.h': (ROOT/'src/sizhu_waves.h').read_bytes(),
            **{'firmware/src/'+name: (HERE/name).read_bytes() for name in
               ('sizhu_labels.h', 'sizhu_index.h', 'sizhu_glyphs.h')}}


def package(sources):
    # Keep the generators outside the host's own registry and tools.
    adapter = ('eng_sizhu.c', 'overlay.py', 'fm1_profile.py', 'profile.json',
               'gen_sizhu_labels.py', 'sizhu_labels.h', 'sizhu_glyphs.h', 'sizhu_index.h')
    ofl = 'LICENSES/OFL-NotoSansSC.txt'
    result = files()
    result[ofl] = (ROOT/ofl).read_bytes()
    result['LICENSES/AGPL-3.0-only.txt'] = sources['LICENSE']
    result['sizhu-engine/'+ofl] = result[ofl]
    result.update({'sizhu-engine/'+f: data for f, data in sources.items()})
    result.update({'sizhu-engine/adapters/felucca/'+f: (HERE/f).read_bytes() for f in adapter})
    return result


def check_font(work, font, compare):
    adapter = work/'adapters/felucca'
    adapter.mkdir(parents=True)
    for name in ('gen_sizhu_labels.py', 'fm1_profile.py', 'profile.json'):
        shutil.copyfile(HERE/name, adapter/name)
    subprocess.run([sys.executable, adapter/'gen_sizhu_labels.py', font], check=True)
    compare(adapter, {f: (HERE/f).read_bytes() for f in ('sizhu_glyphs.h', 'sizhu_labels.h')})
