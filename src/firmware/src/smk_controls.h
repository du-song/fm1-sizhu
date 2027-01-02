/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments
 * SMK-37 Pro port: Copyright (C) 2026 M. Geisler (genkigenki/makkuro) */
/* the wheels (stock: mux C address 4 = pitch, 5 = mod), self-calibrating: the pitch wheel's rest is its centre
 * (taken at power-on, followed slowly while it rests), each wheel's range grows to what it has reached (the
 * travel is short: raw ~445..640 pitch, ~474..629 mod on a unit). Pitch: a 14-bit bend -8192..8191 with a dead
 * band around the centre; mod: 0..127, up (lower raw) = more. The audio ISR plays them as the selected track's
 * MIDI pitch bend and CC1 (seq.c smk_wheels_block) */
static void smk_wheels(void)
{
    enum { DEAD = 12, SPAN0 = 80, MOD_LO = 485, MOD_HI = 615 };
    static int32_t pc, plo, phi, mlo, mhi, rest;
    int32_t p = fm1_in.wheel[0], m = fm1_in.wheel[1], d, b, mw;
    if (fm1_in.frames < 300u)                     /* (the readings settle) */
        return;
    if (!pc) {
        pc = p;
        plo = p - SPAN0;
        phi = p + SPAN0;
        mlo = m < MOD_LO ? m : MOD_LO;
        mhi = m > MOD_HI ? m : MOD_HI;
    }
    if (p < plo)
        plo = p;
    if (p > phi)
        phi = p;
    if (m < mlo)
        mlo = m;
    if (m > mhi)
        mhi = m;
    d = p - pc;
    if (d > -DEAD && d < DEAD) {
        b = 0;
        if (++rest > 200) {                        /* resting: the centre follows a slow drift */
            pc += d > 0 ? 1 : d < 0 ? -1 : 0;
            rest = 0;
        }
    } else {
        rest = 0;
        b = d > 0 ? (d - DEAD) * 8191 / (phi - pc - DEAD > 1 ? phi - pc - DEAD : 1)
                  : (d + DEAD) * 8192 / (pc - plo - DEAD > 1 ? pc - plo - DEAD : 1);
        b = clamp(b, -8192, 8191);
    }
    mw = mhi - m <= DEAD ? 0 : (mhi - m - DEAD) * 127 / (mhi - mlo - DEAD > 1 ? mhi - mlo - DEAD : 1);
    smk_bend14 = (int16_t)b;
    smk_modw = (uint8_t)clamp(mw, 0, 127);
}

/* Follow the key captured at strike time, including through a layout
 * change. Publish all 27 positions to the normal aftertouch path. */
static void smk_pressure(void)
{
    uint8_t pressure[KT_KEYS] = {0};
    for (unsigned pad = 0; pad < SMK_NPAD; ++pad) {
        unsigned key = smk_pad_note[pad];
        if (!key)
            continue;
        unsigned k = key - 1u;
        int sens = trk[kb_trk[k]].p[P_ATSNS];
        if (!kb_chn[k] || sens <= 0)
            continue;
        int v = clamp(fm1_in.pad_press[pad] * (sens + 5) / 10, 0, 127);
        if (v > pressure[k])
            pressure[k] = (uint8_t)v;
    }
    /* Re-evaluate the owning part while pads are down. A quick re-strike
     * after a split change may have the same pressure in both UI frames. */
    int changed = fm1_in.pnotes != 0;
    for (unsigned k = 0; k < KT_KEYS; ++k)
        if (kt_p[k] != pressure[k]) {
            kt_p[k] = pressure[k];
            changed = 1;
        }
    if (changed)
        ++kt_seq;
}
