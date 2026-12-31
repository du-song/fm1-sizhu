/* SPDX-License-Identifier: AGPL-3.0-only */
#ifndef SIZHU_STATE_H
#define SIZHU_STATE_H
#include <stdint.h>
enum { SIZHU_SAMPLE_RATE = 44100, SIZHU_BLOCK_FRAMES = 32 };

/* Storage layout for static allocation. Fields are private to the renderer. */
typedef struct {
    uint32_t phase[8], lfo, slow, age, rng, clock;
    int32_t level[8], burst, bright, drift, lp, bp, hiss, smooth, last;
    uint8_t id, wheel, technique, strike, fade, bass_pick;
} sizhu_state;
#endif
