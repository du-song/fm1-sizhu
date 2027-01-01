#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Song Du
"""A/B files for the PIANO unison strings of gen_sets.py, to decide by ear. Standard library only.

  piano_ab.py OUTDIR [--unison X] [--wide Y]

For each PIANO zone it writes three variants that sort next to each other:
  "PIANO 60 a-plain.wav"          one string per note: the PIANO before the unison
  "PIANO 60 b-unison.wav"         unison X (default 1: the nominal spread, gen_sets.UNISON_CENTS)
  "PIANO 60 c-unison-wide.wav"    unison Y (default 2.5: the shipped samples, gen_sets.PIANO_UNISON)
and "PIANO all <variant>.wav", the five zones one after the other.

Each zone is made as gen_samples.py makes it (peak at 30000, IMA ADPCM at the stored rate), then
decoded: the files are what the device plays. The script stops if the variant with the shipped
unison is not the shipped PIANO data. The three variants of a zone then get the same RMS (attenuation only). The
"all" files are at 44100 Hz, with linear interpolation as eng_sample.c plays a zone at its root.

It also prints, for two partials of each zone, how much the envelope of each variant changes
against the plain one (dB, max - min), and the ADPCM size of the set for each variant.
"""
import argparse
import cmath
import math
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gen_sets  # noqa: E402
import gen_samples  # noqa: E402
from sampleio import IMA_IDX, IMA_STEP, ima_encode, peak  # noqa: E402

PARTIALS = (1, 4)            # a low and a high partial, both strong (the strike comb has a null near k = 8)
T0 = 0.06                    # s: the envelope check starts after the hammer thump (50 ms)
FLOOR_DB = -40               # ... and stops where the plain partial is this far below its maximum
SEQ_RATE, SEQ_GAP = 44100, 0.25


def ima_decode(data, n):
    """IMA ADPCM, low nibble first, from predictor 0 / index 0 (as gen_samples.ima_states) -> n samples"""
    pred, idx, out = 0, 0, []
    for i in range(n):
        code = (data[i >> 1] >> (4 * (i & 1))) & 15
        step = IMA_STEP[idx]
        vd = step >> 3
        if code & 4:
            vd += step
        if code & 2:
            vd += step >> 1
        if code & 1:
            vd += step >> 2
        pred = max(-32768, min(32767, pred - vd if code & 8 else pred + vd))
        idx = max(0, min(88, idx + IMA_IDX[code & 7]))
        out.append(pred)
    return out


def encode(x):
    """floats -> (ADPCM bytes, padded as gen_samples.Builder.add pads them; the decoded samples)"""
    pk = peak(x)
    s = [int(v * 30000 / pk) for v in x]            # as gen_samples.Builder.gen_set
    data, _ = ima_encode(s, len(s))                 # a one-shot: no loop
    return data + bytes(len(data) & 1), ima_decode(data, len(s))


def mavg(x, w):
    """moving average over w samples, centred"""
    c = [0.0]
    for v in x:
        c.append(c[-1] + v)
    n, h = len(x), w // 2
    return [(c[min(n, i - h + w)] - c[max(0, i - h)]) / w for i in range(n)]


def envelope(x, sr, f, f0):
    """the level of the partial at f Hz: x mixed down by f, then two moving averages over whole
    periods of f0, so that the next partials fall in the nulls of the filter"""
    w = max(1, round(math.ceil(0.01 * f0) * sr / f0))
    re = mavg(mavg([v * math.cos(math.tau * f * i / sr) for i, v in enumerate(x)], w), w)
    im = mavg(mavg([v * math.sin(math.tau * f * i / sr) for i, v in enumerate(x)], w), w)
    return [math.hypot(a, b) for a, b in zip(re, im)], w


def span_db(v):
    return 20 * math.log10(max(v) / max(1e-12, min(v)))


def write_wav(path, x, sr):
    data = b"".join(struct.pack("<h", max(-32768, min(32767, round(v)))) for v in x)
    fmt = struct.pack("<HHIIHH", 1, 1, sr, sr * 2, 2, 16)
    body = b"WAVEfmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(data)) + data
    path.write_bytes(b"RIFF" + struct.pack("<I", len(body)) + body)


def upsample(x, sr, to):
    """linear interpolation, as eng_sample.c plays a zone at its root note"""
    step, out, p = sr / to, [], 0.0
    while p < len(x) - 1:
        i = int(p)
        out.append(x[i] + (x[i + 1] - x[i]) * (p - i))
        p += step
    return out


def main(outdir, unison, wide):
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    variants = [("a-plain", 0.0), ("b-unison", unison), ("c-unison-wide", wide)]
    shipped = gen_samples.Builder()
    shipped.gen_set("PIANO", "oneshot")
    made = {v: gen_sets.zones("PIANO", x) for v, x in variants}
    plain = made["a-plain"]
    coded = {v: [encode(z[2]) for z in made[v]] for v, _ in variants}
    for v, x in variants:
        if x == gen_sets.PIANO_UNISON and b"".join(d for d, _ in coded[v]) != bytes(shipped.blob):
            sys.exit(f"piano_ab: {v} is not the shipped PIANO data")
    size = {v: sum(len(d) for d, _ in coded[v]) for v, _ in variants}

    print(f"strings (cents) at unison {unison:g} / {wide:g}:")
    for note, sr, secs in gen_sets.PIANO_ZONES:
        print(f"  {note}: {gen_sets.piano_strings(note, unison)} / {gen_sets.piano_strings(note, wide)}")
    print("RMS match: gain in dB of a-plain, b-unison, c-unison-wide (the quietest gets 0)")
    seq = {v: [] for v, _ in variants}
    for zi, (note, sr, secs) in enumerate(gen_sets.PIANO_ZONES):
        rms = {v: math.sqrt(sum(s * s for s in coded[v][zi][1]) / len(coded[v][zi][1])) for v, _ in variants}
        low = min(rms.values())
        gain = {v: low / rms[v] for v, _ in variants}
        print(f"  PIANO {note}: " + ", ".join(f"{20 * math.log10(gain[v]):+.2f}" for v, _ in variants))
        for v, _ in variants:
            x = [s * gain[v] for s in coded[v][zi][1]]
            write_wav(out / f"PIANO {note} {v}.wav", x, sr)
            seq[v] += upsample(x, sr, SEQ_RATE) + [0.0] * int(SEQ_GAP * SEQ_RATE)
    for v, _ in variants:
        write_wav(out / f"PIANO all {v}.wav", seq[v], SEQ_RATE)

    print(f"envelope change against a-plain, dB (max - min), from {T0} s to the end fade, where the plain")
    print(f"partial is above {FLOOR_DB} dB. adpcm: a-plain decoded against its float data (the codec alone).")
    print("ideal: equal strings in phase, no codec. beats: beat cycles of the strings in the whole zone")
    print("zone   k      Hz  win s  adpcm |  b: beats ideal  meas |  c: beats ideal  meas")
    for zi, (note, sr, secs) in enumerate(gen_sets.PIANO_ZONES):
        f0 = gen_sets.hz(note)
        stretch = 1.0e-4 * 2 ** (max(0, note - 48) / 12 * 1.15)    # as gen_sets.piano
        fade = int(min(0.15, secs / 3) * sr)
        for k in PARTIALS:
            f = k * f0 * math.sqrt(1 + stretch * k * k)
            ref, w = envelope(coded["a-plain"][zi][1], sr, f, f0)
            top = max(ref[int(T0 * sr):])
            idx = [i for i in range(int(T0 * sr), len(ref) - fade - w) if ref[i] > top * 10 ** (FLOOR_DB / 20)]
            flo, _ = envelope(plain[zi][2], sr, f, f0)
            row = f"{note:4} {k:3} {f:7.1f}  {len(idx) / sr:5.2f}  {span_db([ref[i] / flo[i] for i in idx]):5.2f} |"
            for v, x in variants[1:]:
                env, _ = envelope(coded[v][zi][1], sr, f, f0)
                det = [2 ** (c / 1200) - 1 for c in gen_sets.piano_strings(note, x)]
                diff = min((abs(a - b) for a in det for b in det if a != b), default=0.0) * f
                ideal = [abs(sum(cmath.exp(1j * math.tau * f * d * i / sr) for d in det)) for i in idx]
                meas = [env[i] / ref[i] for i in idx]
                row += f"  {diff * secs:5.2f} {min(99.0, span_db(ideal)):5.1f} {span_db(meas):5.1f} |"
            print(row)
    print("PIANO ADPCM bytes: " + ", ".join(f"{v} {size[v]}" for v, _ in variants) +
          (" (equal)" if len(set(size.values())) == 1 else " (NOT equal)"))
    print(f"wrote {3 * len(gen_sets.PIANO_ZONES) + 3} files to {out}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="A/B files for the PIANO unison strings")
    ap.add_argument("outdir")
    ap.add_argument("--unison", type=float, default=1.0, help="b-unison: X times gen_sets.UNISON_CENTS")
    ap.add_argument("--wide", type=float, default=2.5, help="c-unison-wide: Y times gen_sets.UNISON_CENTS")
    a = ap.parse_args()
    main(a.outdir, a.unison, a.wide)
