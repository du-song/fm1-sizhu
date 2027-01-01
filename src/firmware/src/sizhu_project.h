/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * SZP1 direct instrument IDs. Offsets and bit order: doc/SZP1.md.
 * Only this boundary translates between the registry and local DSP slots. */
#include "sizhu_index.h"
#define SZP_MAGIC 0x31505A53u
enum { SZP_IDS = PROJ_FM6_OFF + 448, SZP_DIRECT = SZP_IDS + 16,
       SZP_LOCK = SZP_DIRECT + 16, SZP_REV = SZP_LOCK + 16,
       SZP_TEMPER = SZP_REV + NTRK, SZP_TONIC, SZP_UTAG,
       SZP_USER = SZP_UTAG + NTRK, SZP_SPARE = SZP_USER + NTRK };
_Static_assert(P_COUNT == 114 && P_E0 == 106 && NTRK == 4 && MOTION_MAX == 128 &&
               FM6_PACKED == 128 && SZP_SPARE + 2 == PROJ_NAME_OFF, "SZP1 layout");

static void szp_put(uint8_t *p, unsigned id) { p[0] = id; p[1] = id >> 8; }
static unsigned szp_get(const uint8_t *p) { return p[0] | (p[1] << 8); }
static __attribute__((noinline)) int szp_local(unsigned id)
{
    for (unsigned i = 0; i < NELEM(sz_ids); i++)
        if (id == sz_ids[i]) return i;
    return -1;
}

static int szp_sweep(const int16_t *p)
{
    for (unsigned k = 0; k < NMSLOT_ALL; k++)
        if (ms_dst(p, k) == MD_E1 && ms_src(p, k) && ms_amt(p, k)) return 1;
    return 0;
}

static int szp_pack(uint8_t *b, const project_t *q, uint32_t motion_off)
{
    /* Equal temperament writes two zero bytes, as every release before. */
    if (q->temper >= TEMPER_N || q->tonic >= 12u || (!q->temper && q->tonic)) return 0;
    b[SZP_TEMPER] = q->temper;
    b[SZP_TONIC] = q->tonic;
    /* Destination is zeroed. Eight 7-bit patch bytes occupy seven bytes. */
    const uint8_t *patch = (const uint8_t *)q->fm6;
    for (unsigned i = 0; i < sizeof q->fm6; i++) {
        unsigned bit = 7*i, off = PROJ_FM6_OFF + bit/8;
        unsigned value = patch[i] << (bit%8);
        b[off] |= value;
        b[off+1] |= value >> 8;
    }
    for (unsigned t = 0; t < NTRK; t++) {
        /* SZP1 already packs all seven bits of each FM6 value contiguously.
         * Keep the optional User Bank links in the extension area instead. */
        if (q->user[t] > UP_SLOTS || (!q->user[t] && q->utag[t])) return 0;
        b[SZP_UTAG+t] = q->utag[t];
        b[SZP_USER+t] = q->user[t];
        const proj_trk_t *a = &q->t[t];
        if (a->engine >= NENGINES) return 0;
        b[SZP_REV+t] = sz_rev[a->engine];
        if (a->engine != ENGI_SIZHU) continue;
        unsigned s = a->p[P_E0], cursor = a->preset;
        if (cursor == PROJ_DEF_SOUND) s = TRK_DEF[t][1];
        if (s >= NELEM(sz_ids) || (cursor >= NELEM(sz_ids) && cursor != PROJ_DEF_SOUND)
            || szp_sweep(a->p)) return 0;
        unsigned off = 68u + t * (P_COUNT + 2u + NSTEP * 9u);
        b[off + P_E0] = 64;
        b[off + P_COUNT + 1u] = cursor == PROJ_DEF_SOUND ? PROJ_DEF_SOUND : 0;
        szp_put(b + SZP_IDS + 4*t, sz_ids[s]);
        if (cursor != PROJ_DEF_SOUND) szp_put(b + SZP_IDS + 4*t + 2, sz_ids[cursor]);
    }
    for (unsigned i = 0; i < q->motion.count; i++) {
        const motion_event_t *e = &q->motion.event[i];
        if (MOTION_ID(e) != P_E0 || q->t[e->place >> 6].engine != ENGI_SIZHU) continue;
        if ((unsigned)e->value >= NELEM(sz_ids)) return 0;
        b[SZP_DIRECT + i/8] |= 1u << (i%8);
        if (e->param & MOTION_LOCK) b[SZP_LOCK + i/8] |= 1u << (i%8);
        szp_put(b + motion_off + 5 + 3*i, sz_ids[e->value]);
    }
    return 1;
}

static int szp_unpack(project_t *q, const uint8_t *b)
{
    if (q->motion.count > MOTION_MAX) return 0;
    for (unsigned i = SZP_SPARE; i < PROJ_NAME_OFF; i++) if (b[i]) return 0;
    if (b[SZP_TEMPER] >= TEMPER_N || b[SZP_TONIC] >= 12u || (!b[SZP_TEMPER] && b[SZP_TONIC])) return 0;
    q->temper = b[SZP_TEMPER];
    q->tonic = b[SZP_TONIC];
    for (unsigned t = 0; t < NTRK; t++) {
        q->user[t] = b[SZP_USER+t];
        q->utag[t] = b[SZP_UTAG+t];
        if (q->user[t] > UP_SLOTS || (!q->user[t] && q->utag[t])) return 0;
        proj_trk_t *a = &q->t[t];
        if (b[SZP_REV+t] != sz_rev[a->engine]) return 0;
        unsigned id = szp_get(b + SZP_IDS + 4*t), cursor = szp_get(b + SZP_IDS + 4*t + 2);
        if (a->engine != ENGI_SIZHU) {
            if (id || cursor) return 0;
            continue;
        }
        int s = szp_local(id), c = szp_local(cursor);
        if (s < 0 || a->p[P_E0] || szp_sweep(a->p)) return 0;
        if (a->preset && (a->preset != PROJ_DEF_SOUND || cursor || s != TRK_DEF[t][1])) return 0;
        a->p[P_E0] = s;
        /* A missing browser cursor is cosmetic. Never choose sound from it. */
        if (!a->preset) a->preset = c < 0 ? s : c;
    }
    for (unsigned i = 0; i < MOTION_MAX; i++) {
        motion_event_t *e = &q->motion.event[i];
        unsigned mask = 1u << (i%8), lock = b[SZP_LOCK+i/8] & mask;
        int active = i < q->motion.count && q->t[e->place >> 6].engine == ENGI_SIZHU;
        if (b[SZP_DIRECT+i/8] & mask) {
            if (!active) return 0;
            int s = szp_local(e->param | ((uint8_t)e->value << 8));
            if (s < 0) return 0;
            e->param = P_E0 | (lock ? MOTION_LOCK : 0);
            e->value = s;
        } else if (lock || (active && MOTION_ID(e) == P_E0)) return 0;
    }
    uint8_t *patch = (uint8_t *)q->fm6;
    for (unsigned i = 0; i < sizeof q->fm6; i++)
        patch[i] = (szp_get(b + PROJ_FM6_OFF + 7*i/8) >> (7*i%8)) & 127;
    return 1;
}
