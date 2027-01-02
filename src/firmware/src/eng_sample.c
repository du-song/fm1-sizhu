/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments */
/* SAMPLE: IMA ADPCM sample sets, and PIANO played live (pno_*). */
static const char *const N_ONOFF_E[] = {"OFF", "ON"};
/* IMA ADPCM sample sets (tools/gen_samples.py), native rates, zones across
 * the keyboard, loops with the ADPCM state stored at the loop start.
 * SET is P_E0 (EDIT 1, KNOB 1). SET 4 was PERC, the GM drum kit: retired, an alias of PIANO; its sounds
 * load as the DRUM engine (core.h drum_from_perc). */
typedef struct {
    uint32_t off, n, ls, le;     /* byte offset, samples, loop start / end (sample index) */
    uint32_t rate;               /* source rate / 44100, Q16 */
    int16_t root16;              /* root pitch in 1/16 semitone */
    int16_t pred;                /* ADPCM state at the loop start */
    uint8_t idx, lo, hi, looped;
} smp_zone_t;
typedef struct {
    const char *name;
    uint16_t z0, nz;
} smp_set_t;
typedef struct {                 /* a partial of the live PIANO (tools/gen_sets.py piano_tables) */
    uint16_t s;                  /* stretch Q16: the partial is k * (1 + s / 65536) times the note */
    uint16_t amp;                /* level Q15 (all its strings together) */
    uint16_t mf, ms;             /* the fast and the slow part's decay per PNO_BLK samples, Q16 */
    uint8_t k;                   /* partial number */
} pno_partial_t;
#include "felucca_samples.h"
#if defined(SMP_PERC_SLOT) && SMP_PERC_SLOT != SMP_SET_PERC
#error "tools/gen_samples.py PERC_SLOT != core.h SMP_SET_PERC"
#endif

static const int16_t IMA_STEP[89] = {
    7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
    107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
    876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428,
    4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350,
    22385, 24623, 27086, 29794, 32767};
static const int8_t IMA_IDX[8] = {-1, -1, -1, -1, 2, 4, 6, 8};
/* 2^(i/192), Q16: pitch ratios in 1/16 semitones, d16 >= -3072 (16 octaves down) */
static uint32_t pow2_q16(int32_t d16)
{
    uint32_t u = (uint32_t)(d16 + 192 * 16), oct = u / 192u;     /* no loop for negative d16 */
    uint32_t r = pitch_inc(1600 + u % 192u) / (pitch_inc(1600) >> 16);   /* 2^(d/192) via the pitch table */
    return oct >= 16u ? r << (oct - 16u) : r >> (16u - oct);
}

/* ---- user sample slots (USB DISK import or editor SysEx)
 * 3 slots of 80 KiB at flash 0xA0000.. (Felucca data region), read through the plain XIP
 * window. Slot = header (magic, count, name, data length, CRC32) + up to 16 zones in the
 * smp_zone_t layout (off relative to the slot's data at +512) + IMA ADPCM data. */
#include "../bsp/chip/fm1_xip.h"   /* relative: hostsim includes this file too */
#if defined(SMK_SAMPLES) && FELUCCA_FLASH
#define SMP_USER_SLOTS 2
#define SMP_USER_BASE SMK_SAMPLES
#else
#define SMP_USER_SLOTS 3
#define SMP_USER_BASE 0xA0000u
#endif
#define SMP_USER_SIZE 0x14000u
#if defined(SMK_SAMPLES) && FELUCCA_FLASH
_Static_assert(SMP_USER_BASE + SMP_USER_SIZE * SMP_USER_SLOTS == SMK_STOCK_MARK, "SMK samples");
#endif
#define SMP_USER_DATA 512u
#define SMP_USER_MAGIC 0x504D5346u                  /* "FSMP" */
#define SMP_NALL (SMP_NSETS + SMP_USER_SLOTS)
typedef struct {
    uint32_t magic;
    uint16_t version;
    uint8_t nz, rsv;
    char name[8];
    uint32_t data_len, crc, rsv2[2];
    smp_zone_t zone[16];
} smp_user_hdr_t;                                   /* 32 + 16 x 28 = 480 B, data at +512 */
static smp_zone_t usr_zone[SMP_USER_SLOTS][16];     /* RAM copy, off tagged with the slot */
static uint8_t usr_nz[SMP_USER_SLOTS];
static const char *const SMP_ALL_NAMES[SMP_NALL] = {SMP_SET_NAMES_INIT, "USR1", "USR2"
#if SMP_USER_SLOTS == 3
    , "USR3"
#endif
};

#ifndef SMP_USER_XIP                                /* host tests: a RAM image of the slots */
#define SMP_USER_XIP(k) fm1_xip_ptr(SMP_USER_BASE + (k) * SMP_USER_SIZE)
#endif
static const uint8_t *smp_user_xip(uint32_t k) { return SMP_USER_XIP(k); }

/* In RAM only, offsets >= 1 MiB name an XIP slot. Keep each access inside its
 * actual array, including with 64-bit host pointers. Flash headers stay relative. */
#define SMP_BANK 0x100000u
_Static_assert(sizeof SMP_DATA < SMP_BANK && SMP_USER_SIZE < SMP_BANK, "sample offsets overlap");
static inline uint8_t smp_byte(uint32_t off)
{
    uint32_t bank = off / SMP_BANK;
    return bank ? smp_user_xip(bank - 1u)[off % SMP_BANK] : SMP_DATA[off];
}
#if FELUCCA_SLICE
static void slc_user_scan(uint32_t k, int valid);   /* eng_slice.c: SLICE's slice table of the slot */
#else
#define slc_user_scan(k, valid) ((void)0)
#endif
static uint32_t smp_user_gen;                       /* + 1 per slot scan (GRAIN: its seek index follows uploads) */

/* (re)read slot k from flash: valid header -> zones usable; call after boot and after an upload
 * (main loop: SLICE scans the slot's audio here). The zones are checked in a copy: an unusable slot leaves
 * every zone of it empty (n 0: a voice still on it ends), never a half-checked one */
static void smp_user_scan(uint32_t k)
{
    const smp_user_hdr_t *h = (const smp_user_hdr_t *)smp_user_xip(k);
    smp_zone_t zt[16];
    uint32_t i, base, nz = 0;
    smp_user_gen++;
    usr_nz[k] = 0;
    slc_user_scan(k, 0);
    if (h->magic == SMP_USER_MAGIC && h->version == 1 && h->nz && h->nz <= 16u &&
        h->data_len <= SMP_USER_SIZE - SMP_USER_DATA) {
        base = (k + 1u) * SMP_BANK + SMP_USER_DATA;
        for (nz = h->nz, i = 0; i < nz; i++) {
            smp_zone_t *z = &zt[i];
            *z = h->zone[i];
            if (z->off > h->data_len || z->n > 2u * SMP_USER_SIZE || z->off + (z->n + 1u) / 2u > h->data_len ||
                z->idx > 88u || !z->rate || z->rate > 4u << 16 || z->ls > z->le || z->le >= z->n || z->lo > z->hi) {
                nz = 0;                             /* zone outside the data or malformed: slot unusable */
                break;
            }
            z->off += base;
        }
    }
    for (i = 0; i < 16u; i++)
        usr_zone[k][i] = i < nz ? zt[i] : (smp_zone_t){0};
    if (!nz)
        return;
    usr_nz[k] = (uint8_t)nz;
    slc_user_scan(k, 1);
}

/* A missing sample (SAMPLE, GRAIN, SLICE: an empty or invalid user slot, a set this build has no data for) plays
 * this instead, like a hardware sampler with its sample gone: a plain sine at the note's pitch (+ d16, 1/16
 * semitones), at half the peak of a full sample, through the engine's one-pole low-pass (lp Q15, state *y) and the
 * voice's amp (the ADSR: no click at the start, phase 0, or the end). *ph its phase. The UI says so once
 * (engines.c snd_missing, ui_input.c sample_notice). */
static void smp_sine(int32_t *out, uint32_t n, const vmod_t *m, int32_t d16, int32_t lp, uint32_t *ph, int32_t *y)
{
    uint32_t i, p = *ph, inc = pitch_inc((uint32_t)clamp(m->pitch16 + d16, 0, 2047));
    int32_t s = *y;
    for (i = 0; i < n; i++, p += inc) {
        s += mulq15((sine_i(p) >> 1) - s, lp);
        out[i] += voice_amp(s, m, i) << 1;
    }
    *ph = p;
    *y = s;
}
/* SET / SRC si (0..SMP_NALL - 1) has no sample data: an empty or invalid user slot, a built-in set without data */
static int smp_set_missing(uint32_t si)
{
    if (si < SMP_NSETS)
        return !SMP_ZONES[SMP_SETS[si].z0].n;
    return !usr_nz[(si - SMP_NSETS) % SMP_USER_SLOTS];
}

/* zone index in a voice: < 0x8000 built-in, else 0x8000 | slot << 5 | zone */
static inline const smp_zone_t *smp_zone(uint32_t zi)
{
    return zi < 0x8000u ? &SMP_ZONES[zi] : &usr_zone[(zi >> 5) & 3u][zi & 31u];
}

/* ---- PIANO, played live (SZ50): until SZ49 it was 5 zones of ADPCM (20,949 B). The model is the one those zones
 * were made with (tools/gen_sets.py piano): stretched partials, each in 2 parts that decay at different rates (both
 * faster for a higher partial), 2 or 3 unison strings, and a hammer thump of low-passed noise. A note plays the
 * partials of the nearest table (PNO_PARTIALS, one every PNO_TAB_STEP semitones), transposed, as sine oscillators
 * (32-bit phase, SINE without interpolation) at 11025 or 22050 Hz, with each partial's amplitude a ramp over blocks
 * of PNO_BLK samples. SAMPLE's resampler takes it from there as it takes a zone (pitch, CUT, BITS, DRV, ADSR): the
 * voice's zone is pno_voice_t.z, its root the note. A note rings while its key is held, until every partial is
 * below PNO_FLOOR. The recorded PIANO zone (middle C) is still there for GRAIN, SLICE and the waveform view.
 * State: the part's engine memory, a pno_voice_t per voice. Only 32-bit multiplies (bsp/docs/CPU.md). */
#define PNO_MAXP 36u                 /* partials a voice (a table has up to 33) */
#define PNO_MAXO 80u                 /* oscillators a voice (up to 72 with 3 strings) */
#define PNO_LIM 0x73333333u          /* a partial's phase step below 0.45 turns: no alias */
#define PNO_FLOOR 1                  /* a string's amplitude (Q15) at which its partial stops */
#define SMP_ZI_PNO 0x7FFF            /* s[4] of a live PIANO voice */
typedef struct {
    int32_t lf, ls;                  /* a string's fast and slow part, Q30 */
    int32_t a;                       /* a string's amplitude at the end of the last block, Q15 */
    uint8_t idx, nstr, o;            /* its table entry, strings (0: stopped), first oscillator */
} pno_part_t;
typedef struct {
    smp_zone_t z;                    /* rate and root for sample_render */
    int32_t buf[PNO_BLK];
    pno_part_t p[PNO_MAXP];
    uint32_t ph[PNO_MAXO], inc[PNO_MAXO];
    int32_t ny, ng, nz;              /* the thump: low-pass state, gain Q15, noise */
    uint16_t age, thump, ed, rq;     /* samples made, the thump's length, its decay a sample Q16, 1 / rise Q16 */
    uint8_t tab, np, pos, rise, ready, done;
} pno_voice_t;
ENG_MEM_FITS("SAMPLE", sizeof(pno_voice_t) * NVOICE);

/* the voice's state; 0 for a track outside trk[] (no engine memory): that voice plays the recorded zone */
static pno_voice_t *pno_of(track_t *t, voice_t *v)
{
    return t >= &trk[0] && t < &trk[NPART] ? (pno_voice_t *)ENG_MEM(t - trk) + (v - t->v) : 0;
}
/* the start phase of string s of partial k: tools/gen_sets.py piano_phase, bit for bit */
static uint32_t pno_phase(uint32_t k, uint32_t s)
{
    return (((k * 0x9E3779B1u) ^ (s * 0x85EBCA77u)) >> 16) * (PNO_PH_SPAN >> 16);
}

/* the note's oscillators, from the table nearest to it. The root: the pitch at the note's first block without the
 * glide (a glide starts at the last note's pitch: voice.c), so SAMPLE's resampler only bends, glides and tunes */
static __attribute__((noinline)) void pno_start(track_t *t, voice_t *v, pno_voice_t *pv, const vmod_t *m)
{
    int32_t r = clamp((m->pitch16 - (v->pitch_cur - v->pitch16) + t->p[P_E1] * 16 + 8) >> 4, 0, 127);
    uint32_t j = (uint32_t)clamp((r - PNO_TAB_FIRST + PNO_TAB_STEP / 2 - 1) / PNO_TAB_STEP, 0, PNO_NTAB - 1);
    uint32_t low = PNO_TAB_FIRST + j * PNO_TAB_STEP <= PNO_SPLIT, i, s, no = 0;
    uint32_t inc0 = pitch_inc((uint32_t)r * 16u) << (low ? 2 : 1);
    uint32_t nstr = r >= PNO_STR3 ? 3u : r >= PNO_STR2 ? 2u : 1u, det = nstr == 3u ? PNO_DET3 : PNO_DET2;
    const pno_partial_t *e = &PNO_PARTIALS[PNO_TAB[j]];
    pv->z = (smp_zone_t){0, 0xFFFFFFFFu, 0, 0, low ? 16384u : 32768u, (int16_t)(r * 16), 0, 0, 0, 127, 0};
    pv->tab = (uint8_t)j;
    pv->np = 0;
    for (i = 0; i < PNO_TAB[j + 1] - PNO_TAB[j] && pv->np < PNO_MAXP && no < PNO_MAXO; i++) {
        uint32_t k = e[i].k, ns = k <= PNO_UNISON_K ? nstr : 1u, inc, d;
        pno_part_t *q = &pv->p[pv->np];
        if (inc0 > PNO_LIM / k)
            continue;                                   /* above 0.45 turns a sample after the transposition */
        inc = inc0 * k;
        inc += (uint32_t)mulq16((int32_t)inc, e[i].s);
        if (inc > PNO_LIM - (inc >> 9))                 /* (room for the strings' detune) */
            continue;
        if (no + ns > PNO_MAXO)
            ns = 1u;
        d = (uint32_t)mulq16((int32_t)inc, det);
        for (s = 0; s < ns; s++) {                       /* gen_sets.py UNISON_CENTS: (-, +) or (0, -, +) */
            pv->inc[no + s] = ns == 1u ? inc : s == (ns == 3u ? 1u : 0u) ? inc - d : s == ns - 1u ? inc + d : inc;
            pv->ph[no + s] = pno_phase(k, s);
        }
        q->lf = (int32_t)(e[i].amp / ns) * 21299;       /* 0.65 Q15: the fast part */
        q->ls = (int32_t)(e[i].amp / ns) * 11469;       /* 0.35: the slow part */
        q->a = (q->lf + q->ls) >> 15;
        q->idx = (uint8_t)i;
        q->nstr = (uint8_t)ns;
        q->o = (uint8_t)no;
        no += ns;
        pv->np++;
    }
    pv->ny = 0;
    pv->ng = 3000;                                      /* the thump: 0.1 x the partials' peak (30000) */
    pv->nz = (int32_t)(0x2545F491u ^ (uint32_t)r);
    pv->age = 0;
    pv->thump = low ? 551u : 1102u;                     /* 50 ms */
    pv->ed = low ? 64797u : 65166u;                     /* e^(-1 / 8 ms) a sample */
    pv->rise = low ? 22u : 44u;                         /* 2 ms from 0 (no click at the start) */
    pv->rq = low ? 2979u : 1489u;                       /* 65536 / rise */
    pv->pos = PNO_BLK;
    pv->done = 0;
    pv->ready = 1;
}

/* the next PNO_BLK samples into pv->buf */
static __attribute__((noinline)) void pno_block(pno_voice_t *pv)
{
    int32_t *b = pv->buf;
    const pno_partial_t *tab = &PNO_PARTIALS[PNO_TAB[pv->tab]];
    uint32_t i, j, alive = 0;
    for (i = 0; i < PNO_BLK; i++)
        b[i] = 0;
    for (j = 0; j < pv->np; j++) {
        pno_part_t *q = &pv->p[j];
        const pno_partial_t *e = &tab[q->idx];
        uint32_t o = q->o, p0, p1, p2, i0, i1, i2;
        int32_t a1, A, dA;
        if (!q->nstr)
            continue;
        q->lf = mulq16(q->lf, e->mf);
        q->ls = mulq16(q->ls, e->ms);
        a1 = (q->lf + q->ls) >> 15;
        if (a1 < PNO_FLOOR && q->a < PNO_FLOOR) {
            q->nstr = 0;                                /* inaudible: this partial stops */
            continue;
        }
        alive++;
        A = q->a << 5;                                  /* the amplitude, a ramp from q->a to a1 over the block */
        dA = a1 - q->a;
        q->a = a1;
        p0 = pv->ph[o];
        i0 = pv->inc[o];
        if (q->nstr == 1u) {
            for (i = 0; i < PNO_BLK; i++, p0 += i0, A += dA)
                b[i] += (SINE[p0 >> 22] * (A >> 5)) >> 15;
        } else if (q->nstr == 2u) {
            p1 = pv->ph[o + 1];
            i1 = pv->inc[o + 1];
            for (i = 0; i < PNO_BLK; i++, p0 += i0, p1 += i1, A += dA)
                b[i] += ((SINE[p0 >> 22] + SINE[p1 >> 22]) * (A >> 5)) >> 15;
            pv->ph[o + 1] = p1;
        } else {
            p1 = pv->ph[o + 1];
            i1 = pv->inc[o + 1];
            p2 = pv->ph[o + 2];
            i2 = pv->inc[o + 2];
            for (i = 0; i < PNO_BLK; i++, p0 += i0, p1 += i1, p2 += i2, A += dA)
                b[i] += ((SINE[p0 >> 22] + SINE[p1 >> 22] + SINE[p2 >> 22]) * (A >> 5)) >> 15;
            pv->ph[o + 1] = p1;
            pv->ph[o + 2] = p2;
        }
        pv->ph[o] = p0;
    }
    for (i = 0; i < PNO_BLK && pv->age + i < pv->thump; i++) {   /* the thump: noise through a one-pole low-pass */
        pv->ny += mulq15(((int32_t)noise32(&pv->nz) >> 16) - pv->ny, 11469);
        b[i] += mulq15(pv->ny, pv->ng);
        pv->ng = mulq16(pv->ng, pv->ed);
    }
    for (i = 0; i < PNO_BLK && pv->age + i < pv->rise; i++)
        b[i] = mulq16(b[i], (pv->age + i) * pv->rq);
    pv->age = (uint16_t)(pv->age + PNO_BLK < 60000u ? pv->age + PNO_BLK : 60000u);
    pv->done = !alive && pv->age >= pv->thump;
    pv->pos = 0;
}

/* the next sample of a live PIANO voice; at its end the voice's position reaches its zone's end (one-shot end).
 * Out of line: sample_render's loop for the recorded zones stays as it was (tests/target_budget.py) */
static __attribute__((noinline)) int32_t pno_next(pno_voice_t *pv, voice_t *v)
{
    if (pv->pos >= PNO_BLK) {
        if (pv->done) {
            v->ph[0] = pv->z.n;
            return 0;
        }
        pno_block(pv);
    }
    return clamp(pv->buf[pv->pos++], -32768, 32767);
}

/* voice: ph[0] position (samples), ph[1] fraction Q16, s[0] predictor, s[1] step
 * index, s[2] previous sample, s[3] current sample, s[4] zone (SMP_ZI_PNO: PIANO live), s[5] step Q16 */
static inline int32_t sample_next(const smp_zone_t *z, voice_t *v, int loop)
{
    uint32_t pos = v->ph[0], b = smp_byte(z->off + (pos >> 1));
    uint32_t code = (pos & 1u) ? (b >> 4) : (b & 15u);
    int32_t step = IMA_STEP[(uint32_t)v->s[1] <= 88u ? v->s[1] : 88], vd = step >> 3;
    if (code & 4u)
        vd += step;
    if (code & 2u)
        vd += step >> 1;
    if (code & 1u)
        vd += step >> 2;
    v->s[0] = clamp(v->s[0] + ((code & 8u) ? -vd : vd), -32768, 32767);
    v->s[1] = clamp(v->s[1] + IMA_IDX[code & 7u], 0, 88);
    pos++;
    if (pos > z->le && z->looped && loop) {
        pos = z->ls;
        v->s[0] = z->pred;
        v->s[1] = z->idx;
    }
    v->ph[0] = pos;
    return v->s[0];
}

static void sample_note_on(track_t *t, voice_t *v)
{
    uint32_t si = (uint32_t)t->p[P_E0] % SMP_NALL, i, zi = 0xFFFFu, width = 128u;
    if (si < SMP_NSETS) {                           /* a built-in set: its zones split the keyboard */
        const smp_set_t *set = &SMP_SETS[si];
        for (i = 0; i < set->nz; i++)
            if (v->note >= SMP_ZONES[set->z0 + i].lo && v->note <= SMP_ZONES[set->z0 + i].hi) {
                zi = set->z0 + i;
                break;
            }
        v->s[4] = (int32_t)(zi == 0xFFFFu ? set->z0 : zi);
        if (SMP_SET_ORIG[si] == PNO_SET && zi != 0xFFFFu && pno_of(t, v)) {
            v->s[4] = SMP_ZI_PNO;                       /* PIANO plays live (pno_start at its first block) */
            pno_of(t, v)->ready = 0;
        }
    } else {                                        /* user slot: silent if empty; the narrowest zone plays */
        uint32_t k = si - SMP_NSETS;
        for (i = 0; i < usr_nz[k]; i++) {
            const smp_zone_t *z = &usr_zone[k][i];
            if (v->note >= z->lo && v->note <= z->hi && z->hi - z->lo <= width) {
                zi = 0x8000u | k << 5 | i;
                width = z->hi - z->lo;
            }
        }
        v->s[4] = (int32_t)(zi == 0xFFFFu ? 0 : zi);
    }
    v->ph[0] = 0;
    v->ph[1] = 0;
    v->s[0] = 0;
    v->s[1] = 0;
    v->s[2] = v->s[3] = 0;
    v->s[6] = zi == 0xFFFFu;     /* 1 = sample ended (one-shot); a kit key with no sound stays silent */
    v->s[7] = 0;                 /* lo-pass state */
    if (smp_set_missing(si))
        v->s[6] = 2;             /* 2 = no sample data: the sine (smp_sine; ph[0] its phase) */
}

static void sample_render(track_t *t, voice_t *v, int32_t *out, uint32_t n, const vmod_t *m)
{
    const int16_t *p = t->p;
    pno_voice_t *pv = v->s[4] == SMP_ZI_PNO ? pno_of(t, v) : 0;
    const smp_zone_t *z = pv ? &pv->z : smp_zone((uint32_t)v->s[4]);
    uint32_t i, frac;
    if (pv && !pv->ready && !v->s[6]) {
        pno_start(t, v, pv, m);
        v->s[3] = pno_next(pv, v);                      /* prime the interpolator */
    }
    frac = v->ph[1];
    int32_t d16 = clamp(m->pitch16 + p[P_E1] * 16 - z->root16, -1536, 576);   /* <= 3 octaves up: bounded decode load */
    uint32_t r = pow2_q16(d16), stepq = (r >> 8) * (z->rate >> 8);   /* Q16 samples per output */
    int32_t bits = p[P_E2], lp = 4000 + ((clamp((p[P_E4] << 8) + m->cutoff, 0, 127 << 8) * 28767) >> 15);
    int32_t drv = p[P_E6], sh = bits / 10;
    if (v->s[6] == 2) {                               /* no sample data: the sine at the note's pitch + TUNE */
        smp_sine(out, n, m, p[P_E1] * 16, lp, &v->ph[0], &v->s[7]);
        return;
    }
    if (v->s[6] || !z->n) {
        v->active = 0;
        return;
    }
    if (!pv && v->ph[0] == 0 && v->ph[1] == 0 && v->s[3] == 0)
        v->s[3] = sample_next(z, v, p[P_E3]);         /* prime the interpolator */
    for (i = 0; i < n; i++) {
        int32_t s;
        frac += stepq;
        while (frac >= 65536u) {
            frac -= 65536u;
            v->s[2] = v->s[3];
            if (v->ph[0] >= z->n) {                   /* one-shot reached its end */
                v->s[6] = 1;
                v->s[3] = 0;
                if (frac >= 65536u) {                /* past the last sample-to-zero interval */
                    v->s[2] = 0;
                    frac &= 65535u;
                }
                break;
            }
            v->s[3] = pv ? pno_next(pv, v) : sample_next(z, v, p[P_E3]);
        }
        s = v->s[2] + (((v->s[3] - v->s[2]) * (int32_t)(frac >> 1)) >> 15);
        if (sh)                                       /* BITS: 0 = clean, up to 12 bits removed */
            s = (s >> sh) * (1 << sh);
        if (drv)
            s = softclip(s + (((s >> 2) * (drv * 150)) >> 11));   /* = s * drv * 600 / 32768, no overflow */
        v->s[7] += mulq15(s - v->s[7], lp);           /* gentle tone control (CUT) */
        out[i] += voice_amp(v->s[7], m, i) * 2;
        if (v->s[6])
            break;
    }
    v->ph[1] = frac;
}

static const engine_t ENG_SAMPLE = {
    .name = "SAMPLE",
    .page_title = {"SET", "TONE"},
    .edit = {
        {"SET", F_ENUM, 0, SMP_NALL - 1, 0, SMP_ALL_NAMES, 0},
        {"TUNE", F_SEMI, -24, 24, 0, 0, 0},
        {"BITS", F_INT, 0, 127, 0, 0, 0},
        {"LOOP", F_ENUM, 0, 1, 1, N_ONOFF_E, 0},
        {"CUT", F_INT, 0, 127, 127, 0, 0},
        {"-", F_INT, 0, 0, 0, 0, 0},
        {"DRV", F_PCT, 0, 127, 0, 0, 0},
        {"-", F_INT, 0, 0, 0, 0, 0},
    },
    .presets = SMP_PRESET_TABLE,
    .npresets = SMP_NPRESETS,
    .note_on = sample_note_on,
    .render = sample_render,
    .knob = {P_E0, P_E4, P_ATK, P_REL},
    .sampled = 1,
    .mem = sizeof(pno_voice_t) * NVOICE,
};
