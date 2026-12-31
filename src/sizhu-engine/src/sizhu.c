/* SPDX-License-Identifier: AGPL-3.0-only */
#include "sizhu.h"
#include "tables.h"

typedef sizhu_voice sz_note;
typedef struct {
    int32_t pitch16, amp0, amp1, cutoff, envq15;
    uint32_t inc;
} sz_mod;

static inline int32_t sz_clamp(int32_t x, int32_t low, int32_t high)
{
    return x < low ? low : x > high ? high : x;
}

static inline uint32_t sz_pitch_inc(uint32_t pitch)
{
    /* One octave at sixteenth-semitone resolution. Lower octaves are exact
     * binary shifts of the stored phase increments. */
    unsigned below = 2047 - pitch;
    return sz_octave[191 - below % 192] >> (below / 192);
}

static inline int32_t sz_sine(uint32_t phase)
{
    unsigned i = phase >> 22;
    int32_t fraction = (phase >> 7) & 32767;
    return sz_sinusoid[i] + (((sz_sinusoid[i+1] - sz_sinusoid[i]) * fraction) >> 15);
}

static inline int32_t sz_amplify(int32_t sample, const sz_mod *m, uint32_t i)
{
    /* Interpolate toward zero. Keep both Q15 rounding steps for the mix. */
    int32_t gain = m->amp0 + (m->amp1 - m->amp0) * (int32_t)i / SIZHU_BLOCK_FRAMES;
    return (((sample * gain) >> 15) * 24000) >> 15;
}

#include "synthesis.inc"

#define SZ(name,uid,slot,pos,bright,ring,k1,k2,k3,k4,attack,release) \
    {name,uid,{slot,pos,bright,ring,k1,k2,k3,k4},attack,release}
static const sizhu_preset bank[] = {
#include "presets.inc"
};
#undef SZ
_Static_assert(sizeof bank / sizeof *bank == sizeof sz_bodies / sizeof *sz_bodies,
               "one preset per instrument model");

unsigned sizhu_preset_count(void)
{
    return sizeof bank / sizeof *bank;
}

uint16_t sizhu_preset_id(unsigned slot)
{
    return slot < sizhu_preset_count() ? bank[slot].id : 0;
}

int sizhu_load_preset(sizhu_preset *preset, uint16_t id)
{
    uint16_t parent = id;
    int k4 = -1;
    const char *variant = 0;
    switch (id) {
#define ENDPOINT(uid,base,value,label) \
    case uid: parent = base; k4 = value; variant = label; break;
#include "endpoints.inc"
#undef ENDPOINT
    }
    for (unsigned i = 0; i < sizhu_preset_count(); ++i) {
        if (bank[i].id != parent) continue;
        *preset = bank[i];
        preset->id = id;
        if (variant) {
            preset->name = variant;
            preset->params[SIZHU_K4] = k4;
        }
        return 1;
    }
    return 0;
}

void sizhu_init(sizhu_voice *voice)
{
    *voice = (sizhu_voice){0};
    voice->state.id = 255;
}

void sizhu_note_on(sizhu_voice *voice, const sizhu_preset *preset,
                   uint8_t midi_note, uint8_t velocity)
{
    voice->note = sz_clamp(midi_note, 0, 127);
    voice->vel = sz_clamp(velocity, 0, 127);
    voice->pitch16 = voice->note * 16;
    voice->gate = 1;
    sz_core_start(&voice->state, preset->params[SIZHU_MODEL], voice);
    voice->env = 1 << 24;
}

void sizhu_note_off(sizhu_voice *voice)
{
    voice->gate = 0;
}

void sizhu_render(sizhu_voice *voice, const sizhu_preset *preset,
                  int32_t out[SIZHU_BLOCK_FRAMES], int level)
{
    int pitch = sz_clamp(voice->pitch16, 0, 2047);
    sz_mod mod = {
        .pitch16 = pitch, .inc = sz_pitch_inc(pitch),
        .amp0 = voice->env_out, .amp1 = sz_clamp(level, 0, 32767),
        .envq15 = sz_clamp(voice->env >> 9, 0, 32767)
    };
    sz_core_render(&voice->state, preset->params, voice, out, SIZHU_BLOCK_FRAMES, &mod);
    voice->age += SIZHU_BLOCK_FRAMES;
    voice->env_out = mod.amp1;
}
