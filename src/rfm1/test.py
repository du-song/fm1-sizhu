# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Song Du
"""Exercise the packaged module in FM1VST's wasm3 runner without a MIDI device."""
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from fm1_install import HS_QUERY, HS_FULL, parse_identity

runner, package, version, product = sys.argv[1:]


def play(*args):
    # The runner also checks for a non-silent chord, LCD writes and traps.
    log = subprocess.check_output([runner, '--seconds', '1', '--readouts', *args, package], text=True)
    print(log.splitlines()[-1])
    return log


with tempfile.TemporaryDirectory() as tmp:
    requests = Path(tmp) / 'studio.syx'
    replies = Path(tmp) / 'replies.syx'
    flash = Path(tmp) / 'flash.bin'
    info = bytes.fromhex('F0 7D 46 4C 01')
    requests.write_bytes(HS_QUERY + HS_FULL + info + b'\xf7')
    log = play('--frame-ms', '33', '--press', 'EDIT@1800', '--press', 'HOME@2400',
               '--turn', 'ALGO@3100:1', '--sysex', requests, '--midi-out', replies,
               '--flash-out', flash, '--expect-ui', 'part 2')
    assert '"TREM" "VIB" "GLISS" "HARM"' in log, 'Guzheng labels missing'
    assert '"TREM" "VIB" "PRESS" "SLIDE"' in log, 'Erhu labels missing'
    short, full, editor, _ = replies.read_bytes().split(b'\xf7', 3)
    assert parse_identity(short + b'\xf7').text == product[:8]
    assert parse_identity(full + b'\xf7').text == product
    assert editor.startswith(info + version.encode() + b'\0')
    assert editor.endswith(bytes([0x58, 1, 82])), 'Studio transport capability missing'
    assert flash.stat().st_size == 1024 * 1024
    restored = play('--flash-in', flash, '--expect-ui', 'part 2')
    assert '"TREM" "VIB" "PRESS" "SLIDE"' in restored, 'Selected track did not persist'

# A fresh boot starts on guzheng. Step through the whole factory bank, allowing
# a screen refresh between turns, and check all four labels on every instrument.
slots = json.loads(Path('src/registry/engine.json').read_text())['slots']
turns = [arg for i in range(1, len(slots)) for arg in ('--turn', f'PRESETS@{800 + 55*i}:1')]
log = play('--settle', str(900 + 55 * len(slots)), *turns)
rows = [line for line in log.splitlines() if ' knobs ' in line and not line.startswith('labels@0:')]
assert len(rows) == len(slots), 'Missing instrument label updates'
for slot, row in zip(slots, rows):
    labels = re.findall(r'"([^"]*)"', row)[3:7]
    assert len(labels) == 4 and all(re.fullmatch('[A-Z ]{1,10}', s) for s in labels), (slot, row)
print(f'RemoteFM1 passed Studio identity, saved state and HOME labels for {len(slots)} instruments.')
