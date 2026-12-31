/* SPDX-License-Identifier: AGPL-3.0-only */
#ifndef SIZHU_H
#define SIZHU_H

#include "sizhu_state.h"

#ifdef __cplusplus
extern "C" {
#endif

enum {
    SIZHU_MODEL, SIZHU_POSITION, SIZHU_BRIGHTNESS, SIZHU_RING,
    SIZHU_K1, SIZHU_K2, SIZHU_K3, SIZHU_K4, SIZHU_PARAM_COUNT
};

typedef struct {
    const char *name;
    uint16_t id;                   /* Permanent instrument ID, including variants. */
    int16_t params[SIZHU_PARAM_COUNT]; /* Model is read-only. Other values are 0..127. */
    uint8_t attack, release;       /* 0..127 hints for the host's envelope. */
} sizhu_preset;

typedef struct {
    sizhu_state state;
    uint32_t age;
    int32_t env, env_out;
    uint8_t note, vel, gate;
    int32_t pitch16;               /* MIDI pitch in sixteenths of a semitone. */
} sizhu_voice;

/* Enumerate playable slots. ID 0 indicates an out-of-range slot. */
unsigned sizhu_preset_count(void);
uint16_t sizhu_preset_id(unsigned slot);
/* Returns 1 on success or 0 for an unknown or reserved ID. */
int sizhu_load_preset(sizhu_preset *preset, uint16_t id);

/* Initialize once before first use. No allocator or shared mutable state. */
void sizhu_init(sizhu_voice *voice);
void sizhu_note_on(sizhu_voice *voice, const sizhu_preset *preset,
                   uint8_t midi_note, uint8_t velocity);
/* Release the gate. The host controls the release tail with the level below. */
void sizhu_note_off(sizhu_voice *voice);

/* Add one mono block to the caller's accumulator, ramping to level (0..32767).
 * Clear the buffer once before mixing voices. Render a final block at level 0
 * before retiring the voice. Apply clipping or conversion after mixing. */
void sizhu_render(sizhu_voice *voice, const sizhu_preset *preset,
                  int32_t out[SIZHU_BLOCK_FRAMES], int level);

#ifdef __cplusplus
}
#endif
#endif
