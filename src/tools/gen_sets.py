#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Song Du
"""Synthesize the built-in SAMPLE sets: PIANO, FLUTE and SAX. No audio input.

gen_samples.py imports zones(). It encodes each zone as IMA ADPCM for the SAMPLE,
GRAIN and SLICE engines. Standard library only, fixed seeds: the same input gives
the same output.

  gen_sets.py OUTDIR [--unison X]    write each zone as a WAV file, to listen to it (X: PIANO_UNISON)

SAMPLE plays PIANO live (eng_sample.c pno_*): piano_tables() gives the partials of the model
below in PIANO_TABLES tables, one every PIANO_TABLE_STEP semitones, and the engine runs them as
sine oscillators. PIANO keeps one recorded zone, piano() at middle C (PIANO_ZONES): GRAIN, SLICE
and the waveform view play it. FLUTE and SAX are an attack and one loop. All parts of a looped
zone repeat exactly over the loop: harmonics, vibrato, tremolo and noise.

A PIANO note has 2 or 3 unison strings, tuned PIANO_UNISON times UNISON_CENTS apart
(unison 0: one string, the PIANO before this). tools/piano_ab.py and
tools/piano_music.py make A/B files to compare the settings by ear.
"""
import argparse
import math
import random
import struct
from pathlib import Path

TAU = 2 * math.pi

# set: [(root MIDI note, stored rate in Hz, seconds)]. PIANO keeps one zone, at note 60, for GRAIN, SLICE and the
# waveform view (SAMPLE plays PIANO live from PIANO_TABLES). Until SZ49 there were 5 zones (36 and 48 at 11025 Hz,
# 60, 72 and 84 at 22050 Hz: 20,949 B of ADPCM)
PIANO_ZONES = [(60, 11025, 0.55)]
# the live PIANO (eng_sample.c pno_*): a table of partials every PIANO_TABLE_STEP semitones from PIANO_TABLE_FIRST;
# a note plays the nearest table, transposed. A table up to PIANO_SPLIT runs at 11025 Hz, above it at 22050 Hz.
# A table keeps the partials down to PIANO_CUT_DB below its strongest. PIANO_UNISON_K: the partials 1..K get the
# unison strings, the higher ones one string (40: all, the shipped samples' rule; 3 costs about half the CPU)
PIANO_TABLE_FIRST, PIANO_TABLE_STEP, PIANO_TABLES = 24, 6, 15
PIANO_SPLIT = 54
PIANO_CUT_DB = -30
PIANO_UNISON_K = 40
PIANO_BLOCK = 32                     # samples per envelope step (eng_sample.c PNO_BLK)
PIANO_PH_SPAN = round(0.6 / (2 * math.pi) * 2 ** 32)   # string phases 0 .. 0.6 rad, as piano()
# set: [(root MIDI note, stored rate in Hz)]
WIND_ZONES = {"FLUTE": [(72, 22050), (84, 22050)], "SAX": [(58, 22050), (70, 22050)]}
ATTACK, LOOP = 0.15, 0.20            # seconds before the loop, loop length (rounded to whole cycles)
VIBRATO_HZ = 5.2
# PIANO unison: a note has 1 string below 62 Hz, 2 strings below 110 Hz, 3 strings above (unison 0: always 1).
# The detune of each string in cents, at unison 1. The strings beat slowly against each other.
# PIANO_UNISON is the shipped setting: chosen by ear against 0 and 1, in the music of tools/piano_music.py.
PIANO_UNISON = 2.5
UNISON_HZ = (62.0, 110.0)
UNISON_CENTS = {1: (0.0,), 2: (-0.9, 0.9), 3: (0.0, -1.2, 1.2)}


def hz(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def piano_strings(note, unison):
    """-> the detune of each string of the note in cents. unison 0: one string. String 0 keeps that string's phases"""
    f0 = hz(note)
    m = 1 if unison <= 0 or f0 < UNISON_HZ[0] else 2 if f0 < UNISON_HZ[1] else 3
    return [c * unison for c in UNISON_CENTS[m]]


def smooth(x):
    """0 below 0, 1 above 1, a smooth step between"""
    return 0.0 if x <= 0 else 1.0 if x >= 1 else x * x * (3 - 2 * x)


def piano_note(note):
    """-> the model's constants for a note: f0, stretch, slope, tone, fast, slow"""
    f0 = hz(note)
    stretch = 1.0e-4 * 2 ** (max(0, note - 48) / 12 * 1.15)
    slope = 1.05 + 0.5 * (note - 36) / 48           # higher notes have fewer strong partials
    tone = 2400 + 40 * (note - 36)                  # hammer low-pass, Hz
    fast, slow = 0.22 * 2 ** (-(note - 60) / 24), 1.6 * 2 ** (-(note - 60) / 18)
    return f0, stretch, slope, tone, fast, slow


def piano_partial(k, f0, stretch, slope, tone):
    """-> partial k: its frequency in Hz, its level, its decay factor (1 for the fundamental, more above)"""
    f = k * f0 * math.sqrt(1 + stretch * k * k)
    amp = abs(math.sin(k * math.pi / 8.2)) * k ** -slope * math.exp(-f / tone * 0.35)
    return f, amp, 1 + 0.12 * (k - 1)


def piano(note, sr, secs, unison=PIANO_UNISON):
    """a struck string: stretched partials that decay faster when they are higher, and a hammer thump.
    unison > 0: 2 or 3 strings (piano_strings). unison 0 gives the one-string samples, the PIANO before the unison"""
    n = int(secs * sr)
    f0, stretch, slope, tone, fast, slow = piano_note(note)
    rng = random.Random(note)
    ratio = [2 ** (c / 1200) for c in piano_strings(note, unison)]
    added = [random.Random(1000 * s + note) for s in range(1, len(ratio))]   # phases of strings 1 and 2
    out = [0.0] * n
    for k in range(1, 41):
        f, amp, kd = piano_partial(k, f0, stretch, slope, tone)
        if f > 0.45 * sr:
            break
        if amp < 1e-4:
            continue
        da, db = math.exp(-kd / (fast * sr)), math.exp(-kd / (slow * sr))
        for s, r in enumerate(ratio):               # one hammer hits all strings: phases in the same small range
            w, ph = TAU * f * r / sr, (added[s - 1] if s else rng).uniform(0, 0.6)
            a, b = 0.65 * amp / len(ratio), 0.35 * amp / len(ratio)
            for i in range(n):
                out[i] += (a + b) * math.sin(w * i + ph)
                a *= da
                b *= db
    y, level = 0.0, 0.10 * max(abs(v) for v in out)
    for i in range(min(n, int(0.05 * sr))):         # the thump: low-passed noise for a few ms
        y += 0.35 * (rng.uniform(-1, 1) - y)
        out[i] += level * y * math.exp(-i / (0.008 * sr))
    rise, fade = int(0.002 * sr), int(min(0.15, secs / 3) * sr)
    for i in range(rise):                           # no click at the start
        out[i] *= i / rise
    for i in range(fade):                           # the cut: a raised-cosine fade
        out[n - fade + i] *= 0.5 + 0.5 * math.cos(math.pi * (i + 1) / fade)
    return out, None


def piano_rate(note):
    """the rate a live PIANO table runs at"""
    return 11025 if note <= PIANO_SPLIT else 22050


def piano_phase(k, s):
    """the start phase (2^32 a turn) of string s of partial k: eng_sample.c pno_phase, bit for bit"""
    h = ((k * 0x9E3779B1) ^ (s * 0x85EBCA77)) & 0xFFFFFFFF
    return (h >> 16) * (PIANO_PH_SPAN >> 16)


def piano_tables(unison=PIANO_UNISON):
    """-> [[(k, stretch Q16, level Q15, fast and slow decay per PIANO_BLOCK samples Q16)]] for the live PIANO, one list a
    table, strongest partial first. The model is piano()'s; the levels put the first 0.15 s of the table's own note
    (strings, phases and decays as the engine plays them, no thump) at a peak of 30000"""
    tables = []
    for j in range(PIANO_TABLES):
        note = PIANO_TABLE_FIRST + j * PIANO_TABLE_STEP
        sr = piano_rate(note)
        f0, stretch, slope, tone, fast, slow = piano_note(note)
        parts = []
        for k in range(1, 41):
            f, amp, kd = piano_partial(k, f0, stretch, slope, tone)
            if f > 0.45 * sr:
                break
            if amp >= 1e-4:
                parts.append((k, f, amp, fast / kd, slow / kd))
        top = max(p[2] for p in parts)
        parts = sorted((p for p in parts if p[2] >= top * 10 ** (PIANO_CUT_DB / 20)), key=lambda p: -p[2])
        cents = piano_strings(note, unison)
        n = int(0.15 * sr)
        out = [0.0] * n
        for k, f, amp, tf, ts in parts:
            strings = cents if k <= PIANO_UNISON_K else [0.0]
            da, db = math.exp(-1 / (tf * sr)), math.exp(-1 / (ts * sr))
            for s, c in enumerate(strings):
                w, ph = TAU * f * 2 ** (c / 1200) / sr, TAU * piano_phase(k, s) / 2 ** 32
                a, b = 0.65 * amp / len(strings), 0.35 * amp / len(strings)
                for i in range(n):
                    out[i] += (a + b) * math.sin(w * i + ph)
                    a *= da
                    b *= db
        gain = 30000 / 32768 / max(abs(v) for v in out)
        blk = PIANO_BLOCK / sr
        tables.append([(k, round((f / (k * f0) - 1) * 65536), round(amp * gain * 32768),
                        min(65535, round(65536 * math.exp(-blk / tf))), min(65535, round(65536 * math.exp(-blk / ts))))
                       for k, f, amp, tf, ts in parts])
    return tables


def loop_noise(length, sr, lo, hi, seed):
    """band-passed noise that repeats exactly every length samples"""
    rng = random.Random(seed)
    white = [rng.uniform(-1, 1) for _ in range(length)]
    a, b = 1 - math.exp(-TAU * hi / sr), 1 - math.exp(-TAU * lo / sr)
    y1 = y2 = 0.0
    out = []
    for _ in range(3):                              # run the filter round the loop until it settles
        out = []
        for v in white:
            y1 += a * (v - y1)
            y2 += b * (y1 - y2)
            out.append(y1 - y2)
    peak = max(abs(v) for v in out)
    return [v / peak for v in out]


def wind(note, sr, levels, late, vibrato, tremolo, breath, band, chiff, rough, seed):
    """a blown tone: harmonics that enter one after the other, breath noise, then one exact loop.
    levels(k, f): the level of harmonic k at f Hz. late: how much later a higher harmonic enters.
    vibrato in cents, tremolo and breath as a part of the full level, band: the breath band in Hz,
    chiff: the extra breath at the start, rough: random slow level change (a reed)"""
    ls = int(ATTACK * sr)
    cycles = max(1, round(hz(note) * LOOP))
    length = round(cycles * sr / hz(note))
    f = cycles * sr / length                        # whole cycles in the loop (a fraction of a cent off)
    fv = max(1, round(VIBRATO_HZ * length / sr)) * sr / length
    n, settle = ls + length, ls - int(0.01 * sr)    # steady before the loop starts
    dev = f * (2 ** (vibrato / 1200) - 1) / fv / TAU
    rng = random.Random(seed)
    slow = [(m * sr / length, rng.uniform(0, TAU), rng.uniform(0.5, 1)) for m in range(4, 14)]
    depth = [smooth((i - 0.3 * settle) / (0.7 * settle)) for i in range(n)]
    phase = [f * i / sr + dev * depth[i] * math.sin(TAU * fv * (i - ls) / sr) for i in range(n)]
    out = [0.0] * n
    for k in range(1, 41):
        if k * f > 0.45 * sr:
            break
        amp = levels(k, k * f)
        if amp < 1e-4:
            continue
        enter = min(settle, int(0.045 * sr * (1 + late * (k - 1))))
        for i in range(n):
            out[i] += amp * (1.0 if i >= enter else smooth(i / enter)) * math.sin(TAU * k * phase[i])
    full = max(abs(v) for v in out[ls:])
    noise = loop_noise(length, sr, band[0], band[1], seed + 1)
    for i in range(n):
        t = (i - ls) / sr
        level = 1 + tremolo * depth[i] * math.sin(TAU * fv * t + 1.0)
        level += rough * depth[i] * sum(a * math.sin(TAU * fs * t + p) for fs, p, a in slow) / len(slow)
        air = breath * smooth(i / (0.01 * sr)) * (1 + chiff * math.exp(-i / (0.03 * sr)) * (1 - depth[i]))
        out[i] = out[i] * level + full * air * noise[(i - ls) % length]
    return out, (ls, n - 1)


def flute(note, sr):
    ratio = 0.45 * 2 ** (-(note - 72) / 12 * 0.85)  # a higher note is closer to a sine
    return wind(note, sr, lambda k, f: ratio ** (k - 1) * (1.15 if k == 2 else 1.0), late=0.5,
                vibrato=12, tremolo=0.06, breath=0.035, band=(1500, 7000), chiff=4.0, rough=0.0, seed=note)


def sax(note, sr):
    def levels(k, f):
        body = sum(g * math.exp(-((f - c) / w) ** 2) for c, w, g in ((650, 380, 1.0), (1500, 520, 0.8), (2900, 750, 0.35)))
        return k ** -0.9 * (0.25 + body) / (1 + (f / 3000) ** 2)   # a reed is bright, but not a sawtooth
    return wind(note, sr, levels, late=0.04, vibrato=5, tremolo=0.03, breath=0.05, band=(1800, 6500),
                chiff=2.0, rough=0.25, seed=note)


def zones(name, unison=PIANO_UNISON):
    """-> [(root MIDI note, rate, samples as floats, (loop start, loop end) or None)].
    unison: PIANO's unison strings (PIANO_UNISON: the shipped set; 0: one string). The other sets ignore it"""
    if name == "PIANO":
        return [(note, sr) + piano(note, sr, secs, unison) for note, sr, secs in PIANO_ZONES]
    return [(note, sr) + {"FLUTE": flute, "SAX": sax}[name](note, sr) for note, sr in WIND_ZONES[name]]


def write_wav(path, samples, sr):
    peak = max(1e-9, max(abs(v) for v in samples))
    data = b"".join(struct.pack("<h", int(v * 30000 / peak)) for v in samples)
    fmt = struct.pack("<HHIIHH", 1, 1, sr, sr * 2, 2, 16)
    body = b"WAVEfmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(data)) + data
    path.write_bytes(b"RIFF" + struct.pack("<I", len(body)) + body)


def main(outdir, unison=PIANO_UNISON):
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    for name in ("PIANO", "FLUTE", "SAX"):
        for note, sr, samples, loop in zones(name, unison):
            if loop:                                # three more turns of the loop, to hear the seam
                samples = samples + samples[loop[0]:loop[1] + 1] * 3
            write_wav(out / f"{name} {note}.wav", samples, sr)
            print(f"{name} {note}: {len(samples)} samples at {sr} Hz")


if __name__ == "__main__":
    ap =argparse.ArgumentParser(description="write each zone as a WAV file, to listen to it")
    ap.add_argument("outdir")
    ap.add_argument("--unison", type=float, default=PIANO_UNISON,
                    help="PIANO unison strings, X times UNISON_CENTS (0: one string; default: the shipped setting)")
    a = ap.parse_args()
    main(a.outdir, a.unison)
