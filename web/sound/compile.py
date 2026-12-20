# SPDX-License-Identifier: GPL-3.0-only
"""Compile the sound guide's WebAssembly instrument and mixer with Zig 0.13.0."""
import os
from pathlib import Path
import subprocess

directory = Path(__file__).resolve().parent
src = directory.parents[1] / 'src'
scratch = directory.parent / 'build/sound'
scratch.mkdir(parents=True, exist_ok=True)

# Use the same host initialization and presets as the simulator. Leave out the
# host's WAV writer, filesystem access and process-based benchmarks for WASI.
host = (src / 'tests/hostsim.c').read_text()
host = (host[host.index('#include <math.h>'):host.index('#define inst (trk[0])')] +
        host[host.index('static void host_tracks_init('):host.index('/* A saved SAMPLE PERC')])

# Keep the device source unchanged. Expose individual string partials and
# hammer noise in the guide, preserving the normal path when probes are off.
engines = (src / 'firmware/src/engines.c').read_text()
sample = (src / 'firmware/src/eng_sample.c').read_text()
for old, new in [
    ('    pv->np = 0;', """    pv->np = 0;
    if (guide_strings) {
        nstr = guide_strings;
        det = guide_detune;
    }"""),
    ('inc, e[i].s);', 'inc, (e[i].s * guide_stretch + 50) / 100);'),
    ('        d = (uint32_t)mulq16((int32_t)inc, det);', """        if (guide_strings) {
            guide_k[pv->np] = k;
            guide_hz[pv->np] = inc * ((low ? 11025.0 : 22050.0) / 4294967296.0);
            guide_count = pv->np + 1;
        }
        d = (uint32_t)mulq16((int32_t)inc, det);"""),
    ('        if (!q->nstr)', '        if (!q->nstr || (guide_only && guide_only != j + 1))'),
    ('pv->age + i < pv->thump;', '!guide_strings && pv->age + i < pv->thump;'),
]:
    assert sample.count(old) == 1, 'Check the piano probe against the current engine'
    sample = sample.replace(old, new)
assert engines.count('#include "eng_sample.c"') == 1
include = '#include "../firmware/src/engines.c"'
assert host.count(include) == 1
host = host.replace(include, engines.replace('#include "eng_sample.c"', sample))

# Record control signals in the generated copy only. A voice update covers 32 samples.
voice = (src / 'firmware/src/voice.c').read_text()
render = '        e->render(t, v,'
probe = """        if(ti==0){
            meters[0]=env; meters[1]=lfo; meters[2]=m.pitch16; meters[3]=m.amp1;
            meters[4]=m.cutoff>>8; meters[5]=v->stage;
        }
"""
include = '#include "../firmware/src/voice.c"'
assert voice.count(render) == 1 and host.count(include) == 1, 'Check the voice probe against the current engine'
host = host.replace(include, 'static int meters[6];\n' + voice.replace(render, probe + render))
(scratch / 'guide_host.h').write_text(host)

includes = ['tests', 'build/gen', 'firmware/src', 'firmware/hal', 'firmware/bsp/chip', 'firmware/bsp/boards/fm1']
subprocess.run([
    os.environ.get('ZIG', 'zig'), 'cc', '-target', 'wasm32-wasi', '-mexec-model=reactor',
    '-O3', '-ffp-contract=off', '-std=gnu99', '-w', '-DSIZHU_RELEASE', '-DFELUCCA_VERSION="guide"',
    *['-I' + str(src / folder) for folder in includes], '-I.',
    '-Wl,-z,stack-size=262144', '-Wl,--strip-all', '-Wl,--export-dynamic',
    '-o', 'lesson.wasm', str(directory / 'lesson.c')
], cwd=scratch, check=True, env=dict(os.environ, ZIG_GLOBAL_CACHE_DIR=str(scratch / 'zig-cache'),
                                   ZIG_LOCAL_CACHE_DIR=str(scratch / 'zig-cache-local')))
