# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Harmonic measurements for a short, pitched fragment. Input is 44.1 kHz PCM."""
import argparse
import wave

import numpy as np

FS = 44100


def partials(x, fundamental, start, duration, count=32):
    """Peak amplitude and frequency within +/- 0.22 F0 of each expected line.

    F0 is a hint, not an estimate. Index 0 is unused, so H1 is at index 1.
    Use half the sung frequency to inspect alternate glottal cycles.
    """
    window = x[round(start*FS):round((start+duration)*FS)]
    if not 0 < len(window) <= 2*FS or start < 0 or start+duration > len(x)/FS:
        raise ValueError('select up to two seconds inside the recording')
    if fundamental < 10 or (count+.22)*fundamental >= FS/2:
        raise ValueError('check F0 and harmonic count')
    spectrum = abs(np.fft.rfft(window*np.hanning(len(window)), 2*FS))
    level = np.zeros(count+1)
    freq = np.zeros(count+1)
    for h in range(1, count+1):
        lo, hi = (round(2*fundamental*(h+d)) for d in (-.22, .22))
        peak = lo+np.argmax(spectrum[lo:hi])
        level[h], freq[h] = spectrum[peak], peak/2
    return level, freq


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('wav')
    parser.add_argument('fundamental', type=float)
    parser.add_argument('start', type=float)
    parser.add_argument('duration', type=float)
    args = parser.parse_args()
    with wave.open(args.wav) as w:
        if (w.getframerate(), w.getsampwidth()) != (FS, 2):
            parser.error('use 44.1 kHz, signed 16-bit PCM')
        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels()).mean(axis=1)
    a, f = partials(x, args.fundamental, args.start, args.duration)
    if a.max() == 0:
        parser.error('silent window')
    db = 20*np.log10(np.maximum(a/a.max(), 1e-8))
    print('Lines within 30 dB of the strongest of H1..32', np.count_nonzero(db >= -30))
    print('Harmonic  Peak (Hz)  Relative (dB)')
    for h in range(1, len(a)):
        print(f'H{h:<8} {f[h]:9.1f}  {db[h]:8.1f}')
