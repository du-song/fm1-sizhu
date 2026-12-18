#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments
"""Build the SAMPLER engine's sample sets into a C header.

Samples are stored as IMA ADPCM (4 bit) at their own rate, with their root and loop points.
The ADPCM state at the loop start is stored so loops restart exactly.

Sets:
  PIANO, FLUTE, SAX   synthesized by tools/gen_sets.py, no audio input. Up to SZ48 they were
             recordings (Versilian Studios, CC0). Set 1, once TRANH, and set 4, once PERC, are
             aliases of PIANO.
SAMPLE's factory presets end before set 4 (SMP_PERC_SLOT); every sample set and SET / USR
index stays in its original place.
A retired set keeps its index as an alias: the original's name and zones (no data), and a
preset equal to the original's (SMP_SET_ORIG), so old projects and presets play it and
browsing skips it (params.c enum_orig, ui.c preset_orig).
Set 4 was PERC, the GM-mapped drum kit (Felucca's generated drums and CC0 hand percussion,
~66 KB of flash): retired, the DRUM engine plays the same GM map. A sound that selected it
loads as DRUM with its default kit (core.h drum_from_perc); what that cannot reach (GRAIN's
SRC, a value sent live) plays the alias, PIANO.

SLICE's BREAK, a one-bar drum loop of Felucca's generated drums (22 KB of flash), was rendered here
until SZ49; SiZhu removed it. SLICE's SRC 0, once BREAK, plays PIANO (eng_slice.c).

SLICE's SRC PIANO (added in 1.0.4 after BREAK and USR1-3) is the PIANO set's middle C zone itself:
no data of its own, only its slice table (one AUTO slice, the note's attack): SLC_PIANO_INIT.
(1.2 .. 1.4.1 kept a copy of that zone after BREAK, as their PIANO had none; 1.5 shares it again.)

  gen_samples.py OUT.h                                       the header (tools/build.py)

The header is cached (build/gen_samples.cache) under a hash of every
input file, this script, gen_sets.py, sampleio.py and the Python version, so
unchanged inputs skip the synthesis and the encoding.
"""
import hashlib
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sampleio as sio  # noqa: E402
import gen_sets  # noqa: E402
from sampleio import ima_encode, key_split, peak  # noqa: E402

SRC = Path(__file__).resolve().parents[1]
CACHE = SRC / "build" / "gen_samples.cache"
TR = 22050                                   # stored sample rate

# Built-in sets: name -> kind ("oneshot" decaying, "sus" looped sustain), synthesized by gen_sets.py. The other
# slots of the 8 are for the user (USR1-3, loaded from the web editor). TRANH was removed (66 KB of flash); its
# index 1 stays, an alias of PIANO ("alias": the set named). PERC (the GM kit) was removed (66 KB); its index 4
# stays, an alias of PIANO too (PERC_SLOT; its sounds load as the DRUM engine)
SETS = [("PIANO", "oneshot"), ("PIANO", "alias"), ("FLUTE", "sus"), ("SAX", "sus"), ("PIANO", "alias")]
PERC_SLOT = 4                                # core.h SMP_SET_PERC: SAMPLE's factory presets end before it


SLC_PIANO_NOTE = 60                          # SLICE's SRC PIANO: the PIANO zone of this root (middle C)
SLC_GRID, SLC_AUTO = 128, 32                # eng_slice.c slc_src_t

ENV = {"wave":(5, 80, 100, 50), "kit": (0, 127, 127, 60), "multi": (0, 85, 0, 75),
       "oneshot": (0, 127, 127, 70), "sus": (12, 80, 120, 60)}

def ima_states(data, positions):
    """IMA ADPCM decoder state before sample p for each p (ascending), packed as eng_slice.c reads it:
    (predictor & 0xFFFF) | index << 16 (segment 0)"""
    pred, idx, out, want = 0, 0, [], list(positions)
    for n in range(max(want) + 1 if want else 0):
        while want and want[0] == n:
            out.append((pred & 0xFFFF) | idx << 16)
            want.pop(0)
        code = (data[n >> 1] >> (4 * (n & 1))) & 15
        step = sio.IMA_STEP[idx]
        vd = step >> 3
        if code & 4:
            vd += step
        if code & 2:
            vd += step >> 1
        if code & 1:
            vd += step >> 2
        pred = max(-32768, min(32767, pred - vd if code & 8 else pred + vd))
        idx = max(0, min(88, idx + sio.IMA_IDX[code & 7]))
    return out


class Builder:
    def __init__(self, unison=gen_sets.PIANO_UNISON):
        self.unison = unison                    # PIANO's unison strings (gen_sets.py): the shipped setting
        self.zones, self.sets, self.blob, self.kinds = [], [], bytearray(), {}
        self.alias = {}                         # set index -> the set index it aliases
        self.pno = None
        self.tables = gen_sets.piano_tables(unison)   # SAMPLE's PIANO, played live (eng_sample.c pno_*)

    def slice_piano(self):
        """SLICE's PIANO: the PIANO set's SLC_PIANO_NOTE zone (its data, no copy); its slice table: decoder states
        at k * len / SLC_GRID, one AUTO slice at 0 (a single note has one attack)"""
        z = next((z for name, z0, nz in self.sets if name == "PIANO"
                  for z in self.zones[z0:z0 + nz] if z["root16"] == SLC_PIANO_NOTE * 16), None)
        if not z:
            return
        off, n = z["off"], z["n"]
        data = self.blob[off:off + (n + 1) // 2]
        grid = ima_states(data, [k * n // SLC_GRID for k in range(SLC_GRID)])
        self.pno = dict(off=off, n=n, rate=z["sr"], grid=grid, apos=[0], ast=ima_states(data, [0]))

    def add(self, s, loop_start):
        """ADPCM-encode s into the blob (each sample starts on an even offset) -> (offset, state at loop_start)"""
        enc, st = ima_encode(s, loop_start)
        off = len(self.blob)
        self.blob += enc
        if len(self.blob) & 1:
            self.blob.append(0)
        return off, st

    def add_set(self, name, kind, entries):
        """entries: zone dicts with root16 (and key for a kit); assigns the key ranges"""
        if not entries:
            return
        if kind == "kit":
            for e in entries:
                e["lo"] = e["hi"] = e["key"]
        else:
            entries.sort(key=lambda e: e["root16"])
            for e, (lo, hi) in zip(entries, key_split([e["root16"] // 16 for e in entries])):
                e["lo"], e["hi"] = lo, hi
        self.sets.append((name, len(self.zones), len(entries)))
        self.zones += entries
        self.kinds[name] = kind

    def alias_set(self, name):
        """a retired set's index: the zones of the earlier set `name` (no data of its own)"""
        orig = next(i for i, (n, _, _) in enumerate(self.sets) if n == name)
        self.alias[len(self.sets)] = orig
        self.sets.append(self.sets[orig])

    def gen_set(self, name, kind):
        """a synthesized set (gen_sets.py): each zone at its own rate, its peak at 30000"""
        entries = []
        for root, sr, x, loop in gen_sets.zones(name, self.unison):
            pk = peak(x)
            s = [int(v * 30000 / pk) for v in x]
            ls, le = loop if loop else (len(s), len(s))
            off, st = self.add(s, ls)
            entries.append(dict(off=off, n=len(s), ls=ls, le=le, looped=bool(loop), sr=sr,
                                root16=root * 16, pred=st[0], idx=st[1], key=None))
        self.add_set(name, kind, entries)

    def header(self):
        zones, sets, blob = self.zones, self.sets, self.blob
        L = ["/* generated by tools/gen_samples.py: IMA ADPCM sample sets */", "#pragma once",
             "#include <stdint.h>", ""]
        L.append(f"static const uint8_t SMP_DATA[{max(1, len(blob))}] = {{")
        for i in range(0, len(blob), 32):
            L.append("    " + ",".join(map(str, blob[i:i + 32])) + ",")
        if not blob:
            L.append("    0,")
        L.append("};")
        L.append("static const smp_zone_t SMP_ZONES[] = {")
        for e in zones:
            rate = int(round(e["sr"] / 44100 * 65536))
            L.append(f"    {{{e['off']}, {e['n']}, {e['ls']}, {e['le']}, {rate}, {e['root16']}, {e['pred']}, "
                     f"{e['idx']}, {e['lo']}, {e['hi']}, {1 if e['looped'] else 0}}},")
        if not zones:
            L.append("    {0, 0, 0, 0, 65536, 960, 0, 0, 0, 127, 0},")
        L.append("};")
        L.append("static const smp_set_t SMP_SETS[] = {")
        for name, z0, nz in sets:
            L.append(f'    {{"{name}", {z0}, {nz}}},')
        if not sets:
            L.append('    {"NONE", 0, 1},')
        L.append("};")
        L.append(f"#define SMP_NSETS {max(1, len(sets))}")
        named = sets or [("NONE", 0, 0)]
        perc = PERC_SLOT if len(named) > PERC_SLOT else len(named)
        L.append(f"#define SMP_NPRESETS {perc}")
        if len(named) > PERC_SLOT:
            L.append(f"#define SMP_PERC_SLOT {PERC_SLOT}   /* once PERC (the GM kit): an alias, its sounds load as DRUM */")
        L.append("/* the initializers from SMP_NPRESETS on (the retired PERC's alias) are outside factory browsing */")
        L.append("static const preset_t SMP_PRESET_TABLE[] = {")
        for i, (name, _, _) in enumerate(named):
            k = self.kinds.get(name, "wave")
            a, d, s_, r = ENV[k]
            loop = 0 if k == "kit" else 1
            pat = ", PAT(12)" if k == "kit" else ""     # a kit: engines.c PATTERNS[11] BEAT
            si = self.alias.get(i, i)                   # an alias: the original's preset (hidden by its name)
            L.append(f'    {{"{name}", {{{si}, 0, 0, {loop}, 127, 0, 0, 0}}, {{{a}, {d}, {s_}, {r}}}, 0, 0{pat}}},')
        L.append("};")
        orig = [self.alias.get(i, i) for i in range(len(named))]
        L.append("/* SET i plays SMP_SET_ORIG[i]: != i for a retired set kept as an alias (its preset i too) */")
        L.append("static const uint8_t SMP_SET_ORIG[] = {" + ", ".join(map(str, orig)) + "};")
        L.append(f"#define SMP_NALIAS {sum(1 for i, o in enumerate(orig) if o != i and i < perc)}   /* among the presets */")
        names = ", ".join(f'"{n}"' for n, _, _ in named)
        L.append("#define SMP_SET_NAMES_INIT " + names)
        L.append("static const char *const SMP_SET_NAMES[] = {" + names + "};")
        L += self.live_header()
        L += self.piano_header()
        return "\n".join(L) + "\n"

    def live_header(self):
        """SAMPLE's PIANO, played live (eng_sample.c pno_*): the partial tables of gen_sets.piano_tables()"""
        u, G = self.unison, gen_sets
        first = lambda m: next((n for n in range(128) if len(G.piano_strings(n, u)) >= m), 128)
        det = lambda m: round((2 ** (abs(G.UNISON_CENTS[m][-1]) * u / 1200) - 1) * 65536)
        starts = [0]
        for tb in self.tables:
            starts.append(starts[-1] + len(tb))
        L = ["", "/* SAMPLE's PIANO, played live (eng_sample.c pno_*): a table of partials every PNO_TAB_STEP semitones",
             " * (tools/gen_sets.py piano_tables), each {stretch Q16, level Q15, fast and slow decay per PNO_BLK samples",
             " * Q16, partial number}, strongest first. A note plays the nearest table, transposed */",
             f"#define PNO_SET {next(i for i, (n, _, _) in enumerate(self.sets) if n == 'PIANO')}",
             f"#define PNO_TAB_FIRST {G.PIANO_TABLE_FIRST}", f"#define PNO_TAB_STEP {G.PIANO_TABLE_STEP}",
             f"#define PNO_NTAB {G.PIANO_TABLES}", f"#define PNO_SPLIT {G.PIANO_SPLIT}   /* tables up to this note: 11025 Hz */",
             f"#define PNO_BLK {G.PIANO_BLOCK}", f"#define PNO_UNISON_K {G.PIANO_UNISON_K}",
             f"#define PNO_STR2 {first(2)}   /* first note with 2 strings */", f"#define PNO_STR3 {first(3)}",
             f"#define PNO_DET2 {det(2)}   /* the strings' detune, (2^(cents / 1200) - 1) Q16 */",
             f"#define PNO_DET3 {det(3)}", f"#define PNO_PH_SPAN {G.PIANO_PH_SPAN}u",
             "static const uint16_t PNO_TAB[PNO_NTAB + 1] = {" + ", ".join(map(str, starts)) + "};",
             "static const pno_partial_t PNO_PARTIALS[] = {"]
        for j, tb in enumerate(self.tables):
            L.append(f"    /* note {G.PIANO_TABLE_FIRST + j * G.PIANO_TABLE_STEP} */ " +
                     " ".join(f"{{{s}, {a}, {mf}, {ms}, {k}}}," for k, s, a, mf, ms in tb))
        L.append("};")
        return L

    @staticmethod
    def slc_init(name, b):
        """an eng_slice.c slc_src_t initializer (len, rate, nseg, nauto, seg[], grid[], apos[], ast[])"""
        rate = int(round(b.get("rate", TR) / 44100 * 65536))

        def lst(v, k):
            v = list(v) + [0] * (k - len(v))
            return ", \\\n    ".join(", ".join(map(str, v[i:i + 12])) for i in range(0, len(v), 12))
        return [f"#define {name} {{{b['n']}, {rate}, 1, {len(b['apos'])}, {{{{{b['off']}, 0, {b['n']}}}}}, {{ \\",
                "    " + lst(b["grid"], SLC_GRID) + "}, { \\", "    " + lst(b["apos"], SLC_AUTO) + "}, { \\",
                "    " + lst(b["ast"], SLC_AUTO) + "}}"]

    def piano_header(self):
        """SLC_PIANO_INIT: SLICE's PIANO, the PIANO zone of middle C ({0}: none)"""
        b = self.pno
        if not b:
            return ["#define SLC_PIANO_INIT {0}"]
        return ["", f"/* SLICE's PIANO: the PIANO zone of MIDI {SLC_PIANO_NOTE} ({b['n']} samples at SMP_DATA[{b['off']}]) */",
                f"#define SLC_PIANO_NOTE {SLC_PIANO_NOTE}"] + self.slc_init("SLC_PIANO_INIT", b)

    def summary(self):
        own = self.pno and not any(z["off"] == self.pno["off"] for z in self.zones)
        brk = f", SLICE PIANO ({'own copy' if own else 'shared'}) {self.pno['n']} samples" if self.pno else ""
        live = sum(map(len, self.tables))
        return (f"samples: {len(self.sets)} sets, {len(self.zones)} zones, {len(self.blob)} B ADPCM{brk}; "
                f"live PIANO {len(self.tables)} tables, {live} partials ({live * 10} B)")


def slice_on():
    """the SLICE engine is built (src/core.h: on unless FELUCCA_SLICE=0)"""
    return os.environ.get("FELUCCA_SLICE", "1") != "0"


def input_key():
    """hash of everything the header depends on"""
    h = hashlib.sha256()
    here = Path(__file__).resolve().parent
    for p in (here / "gen_samples.py", here / "gen_sets.py", here / "sampleio.py"):
        h.update(p.read_bytes())
    h.update(repr((sys.version_info[:2], slice_on())).encode())   # sum() differs across versions
    return h.hexdigest()


def build(unison=gen_sets.PIANO_UNISON):
    """-> the Builder with every set. unison: PIANO's unison strings, for tools/piano_music.py (default: shipped)"""
    b = Builder(unison)
    for name, kind in SETS:
        if kind == "alias":
            b.alias_set(name)
        else:
            b.gen_set(name, kind)
    if slice_on():                                  # SLICE's PIANO: only when that engine is built
        b.slice_piano()                             # (no data of its own: the PIANO set's)
    return b


def main(out):
    key = input_key()
    try:
        ck, summary, text = CACHE.read_text().split("\n", 2)
        if ck == key:
            Path(out).write_text(text)
            print(summary + " (cached)")
            return
    except (OSError, ValueError):
        pass
    b = build()
    text = b.header()
    Path(out).write_text(text)
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(f"{key}\n{b.summary()}\n{text}")
    print(b.summary())


if __name__ == "__main__":
    main(sys.argv[1])
