#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Music on SAMPLE's PIANO with and without the unison strings of gen_sets.py, to decide by ear.
Standard library and the C compiler only. Run ./build.sh --headers-only first.

  piano_music.py OUTDIR [--unison X] [--wide Y]

Three pieces, each through the firmware itself (tools/piano_music.c: the SAMPLE engine, the voices,
the effects and the master, as the device plays them):
  1 bach-prelude-c       J. S. Bach, Prelude in C major BWV 846, bars 1 to 19 and a closing chord
  2 satie-gymnopedie-1   E. Satie, Gymnopedie No. 1, bars 1 to 16
  3 jasmine-flower       茉莉花, the notes of the library project web/music/editions/jasmine.szp1.fun
                         (its four guzheng tracks together)
Each piece is written dry and with a send of 40 to the ROOM reverb, in three variants that sort
next to each other:
  "1 bach-prelude-c dry a-plain.wav"          one string per note: the PIANO before the unison
  "1 bach-prelude-c dry b-unison.wav"         unison X (default 1: the nominal spread, gen_sets.UNISON_CENTS)
  "1 bach-prelude-c dry c-unison-wide.wav"    unison Y (default 2.5: the shipped samples, gen_sets.PIANO_UNISON)

For each variant the script makes the sample header as gen_samples.py does and builds piano_music.c
against it. It stops if the header with the shipped unison is not build/gen/felucca_samples.h. The
three variants of a file then get the same RMS (attenuation only), and one gain for all three puts
the highest peak at -3 dB.
"""
import argparse
import array
import math
import subprocess
import sys
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parent
sys.path.insert(0, str(HERE))
import gen_samples  # noqa: E402
import gen_sets  # noqa: E402

FS = 44100
TAIL = 3.0                   # seconds after the last note
SEND = 40                    # the reverb send of the "room" files
PEAK = 10 ** (-3 / 20) * 32767
INCLUDE = ["build/gen", "firmware/src", "firmware/hal", "firmware/bsp/chip", "firmware/bsp/boards/fm1"]


def midi(name):
    """"C4" -> 60, "F#3" -> 54, "Bb3" -> 58"""
    step = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}[name[0]]
    acc = name.count("#") - name.count("b")
    return 12 * (int(name[-1]) + 1) + step + acc


# Bach, BWV 846: each bar is five notes, played 1 2 3 4 5 3 4 5 in sixteenths, twice. Bars 1 to 19.
BACH = """C4 E4 G4 C5 E5 / C4 D4 A4 D5 F5 / B3 D4 G4 D5 F5 / C4 E4 G4 C5 E5 / C4 E4 A4 E5 A5 /
C4 D4 F#4 A4 D5 / B3 D4 G4 D5 G5 / B3 C4 E4 G4 C5 / A3 C4 E4 G4 C5 / D3 A3 D4 F#4 C5 /
G3 B3 D4 G4 B4 / G3 Bb3 E4 G4 C#5 / F3 A3 D4 A4 D5 / F3 Ab3 D4 F4 B4 / E3 G3 C4 G4 C5 /
E3 F3 A3 C4 F4 / D3 F3 A3 C4 F4 / G2 D3 G3 B3 F4 / C3 E3 G3 C4 E4"""


def bach():
    """-> [(seconds, note, seconds held, velocity)]"""
    six = 60 / 72 / 4
    out, t = [], 0.0
    bars = [[midi(n) for n in bar.split()] for bar in BACH.split("/")]
    for bar in bars:
        for _ in range(2):
            out.append((t, bar[0], 8 * six, 88))                 # the two lower voices hold for the half bar
            out.append((t + six, bar[1], 7 * six, 76))
            for k, i in enumerate((2, 3, 4, 2, 3, 4)):
                out.append((t + (2 + k) * six, bar[i], 2 * six, 74 if k % 3 else 80))
            t += 8 * six
    for k, n in enumerate(bars[-1]):                             # the closing chord, spread a little
        out.append((t + 0.03 * k, n, 16 * six, 84))
    return out


# Satie, Gymnopedie No. 1, bars 1 to 16, 3/4. The left hand: a bass note, then a chord on beat 2.
SATIE_LEFT = [("G2", "B3 D4 F#4"), ("D2", "A3 C#4 F#4")]         # the bars alternate
SATIE_MELODY = {5: "- F#5 A5", 6: "G5 F#5 C#5", 7: "B4 C#5 D5", 8: "A4 = =", 9: "F#4 = =", 10: "= = =",
                11: "= = =", 12: "= = =", 13: "- F#5 A5", 14: "G5 F#5 C#5", 15: "B4 C#5 D5", 16: "A4 = ="}


def satie():
    beat = 60 / 72
    out, held = [], None
    for bar in range(1, 17):
        t = (bar - 1) * 3 * beat
        bass, chord = SATIE_LEFT[(bar - 1) % 2]
        out.append((t, midi(bass), 3 * beat, 72))
        out += [(t + beat, midi(n), 2 * beat, 58) for n in chord.split()]
        for k, n in enumerate(SATIE_MELODY.get(bar, "- - -").split()):
            if n == "=" and held is not None:                    # the note goes on
                out[held] = out[held][:2] + (out[held][2] + beat, out[held][3])
            elif n not in "-=":
                held = len(out)
                out.append((t + k * beat, midi(n), beat, 92))
    return out


# 茉莉花: (position in 1/16 step, note, steps held, velocity, track) from the library project (84 BPM, a quarter
# note a step, 56 steps; track 2 plays half a step early, NUDGE -8). The gate of tracks 1 and 2 is 55 / 127 of
# the step, of tracks 3 and 4 nearly all of it.
JASMINE = [(0, 64, 1, 96, 3), (16, 64, 1, 84, 1), (24, 67, 1, 88, 2), (32, 69, 1, 99, 1), (40, 72, 1, 97, 2),
           (48, 72, 1, 88, 1), (56, 69, 1, 83, 2), (64, 67, 1, 97, 3), (80, 67, 1, 85, 1), (88, 69, 1, 87, 2),
           (96, 67, 2, 95, 4), (128, 64, 1, 89, 3), (144, 64, 1, 80, 1), (152, 67, 1, 84, 2), (160, 69, 1, 94, 1),
           (168, 72, 1, 91, 2), (176, 72, 1, 85, 1), (184, 69, 1, 79, 2), (192, 67, 1, 94, 3), (208, 67, 1, 82, 1),
           (216, 69, 1, 84, 2), (224, 67, 2, 90, 4), (256, 67, 1, 98, 3), (272, 67, 1, 85, 3), (288, 67, 1, 96, 3),
           (304, 64, 1, 84, 1), (312, 67, 1, 87, 2), (320, 69, 1, 104, 3), (336, 69, 1, 87, 3), (352, 67, 2, 95, 4),
           (384, 64, 1, 96, 3), (400, 62, 1, 84, 1), (408, 64, 1, 88, 2), (416, 67, 1, 102, 3), (432, 64, 1, 89, 1),
           (440, 62, 1, 83, 2), (448, 60, 1, 97, 3), (464, 60, 1, 84, 1), (472, 62, 1, 86, 2), (480, 60, 2, 92, 4),
           (512, 64, 1, 97, 1), (520, 62, 1, 84, 2), (528, 60, 1, 85, 1), (536, 64, 1, 90, 2), (544, 62, 2, 93, 4),
           (568, 64, 1, 84, 2), (576, 67, 1, 97, 3), (592, 69, 1, 97, 1), (600, 72, 1, 98, 2), (608, 67, 2, 95, 4),
           (640, 62, 1, 94, 3), (656, 64, 1, 86, 1), (664, 67, 1, 91, 2), (672, 62, 1, 91, 1), (680, 64, 1, 87, 2),
           (688, 60, 1, 86, 1), (696, 57, 1, 80, 2), (704, 55, 2, 92, 4), (736, 57, 1, 91, 3), (752, 60, 1, 93, 3),
           (768, 62, 2, 94, 4), (792, 64, 1, 82, 2), (800, 60, 1, 93, 1), (808, 62, 1, 82, 2), (816, 60, 1, 84, 1),
           (824, 57, 1, 78, 2), (832, 55, 4, 89, 4)]
JASMINE_GATE = {1: 55 / 127, 2: 55 / 127, 3: 116 / 127, 4: 119 / 127}


def jasmine():
    step = 60 / 84
    return [(0.5 * step + p / 16 * step, n, (held - 1 + JASMINE_GATE[trk]) * step, v) for p, n, held, v, trk in JASMINE]


PIECES = [("1 bach-prelude-c", bach), ("2 satie-gymnopedie-1", satie), ("3 jasmine-flower", jasmine)]


def events(notes):
    """-> the text for piano_music.c. A note that sounds again ends its earlier sound first"""
    ev = []
    for t, n, d, v in notes:
        ev.append((round(t * FS), 1, n, v))
        ev.append((round((t + d) * FS) - 1, 0, n, 0))
    ev.sort()
    last = ev[-1][0] + round(TAIL * FS)
    return "".join(f"{at} {n} {v}\n" for at, _, n, v in ev) + f"{last} 0 0\n"


def read_wav(path):
    with wave.open(str(path), "rb") as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (2, 2, FS)
        x = array.array("h")
        x.frombytes(w.readframes(w.getnframes()))
    return x


def write_wav(path, x, gain):
    y = array.array("h", (max(-32768, min(32767, round(s * gain))) for s in x))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(FS)
        w.writeframes(y.tobytes())


def main(outdir, unison, wide):
    out = Path(outdir).resolve()
    work = out / "work"
    work.mkdir(parents=True, exist_ok=True)
    shipped = SRC / "build/gen/felucca_samples.h"
    if not shipped.exists():
        sys.exit("piano_music: run ./build.sh --headers-only first")
    subprocess.run([sys.executable, str(HERE / "gen_waves.py"), str(gen_samples.GENDIR)], check=True,
                   stdout=subprocess.DEVNULL)
    variants = [("a-plain", 0.0), ("b-unison", unison), ("c-unison-wide", wide)]
    player = {}
    for v, x in variants:
        d = work / v
        d.mkdir(exist_ok=True)
        text = gen_samples.build(x).header()
        if x == gen_sets.PIANO_UNISON and text != shipped.read_text():
            sys.exit(f"piano_music: the header of {v} is not the shipped build/gen/felucca_samples.h")
        (d / "felucca_samples.h").write_text(text)
        player[v] = d / "piano_music"
        subprocess.run(["cc", "-O2", "-w", f"-I{d}"] + [f"-I{SRC / i}" for i in INCLUDE] +
                       [str(HERE / "piano_music.c"), "-o", str(player[v]), "-lm"], check=True)
    print("gain in dB of a-plain, b-unison, c-unison-wide (RMS match, then one gain to a peak of -3 dB)")
    for name, score in PIECES:
        score_file = work / f"{name}.txt"
        score_file.write_text(events(score()))
        for label, send in (("dry", 0), ("room", SEND)):
            x = {}
            for v, _ in variants:
                raw = work / f"{name} {label} {v}.wav"
                subprocess.run([str(player[v]), str(score_file), str(raw), str(send)], check=True,
                               stdout=subprocess.DEVNULL)
                x[v] = read_wav(raw)
            rms = {v: math.sqrt(sum(s * s for s in x[v]) / len(x[v])) for v in x}
            low = min(rms.values())
            gain = {v: low / rms[v] for v in x}
            top = max(max(abs(min(x[v])), max(x[v])) * gain[v] for v in x)
            for v in x:
                gain[v] *= PEAK / top
                write_wav(out / f"{name} {label} {v}.wav", x[v], gain[v])
            print(f"  {name} {label}: " + ", ".join(f"{20 * math.log10(gain[v]):+.2f}" for v, _ in variants) +
                  f"   {len(x['a-plain']) / 2 / FS:.1f} s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="music on PIANO with and without unison strings, as WAV files")
    ap.add_argument("outdir")
    ap.add_argument("--unison", type=float, default=1.0, help="the b variant (default 1)")
    ap.add_argument("--wide", type=float, default=2.5, help="the c variant (default 2.5)")
    a = ap.parse_args()
    main(a.outdir, a.unison, a.wide)
