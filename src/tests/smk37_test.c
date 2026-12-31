// SPDX-License-Identifier: AGPL-3.0-only
// Exercise the real contact scanner and pad ownership without touching SFRs.
#include <assert.h>
#include <stdio.h>
#include <stdint.h>
#include "fm1_gpio.h"
#undef FM1_PR
static uint32_t mock_gpio[8][16];
#define FM1_PR(p, r) mock_gpio[p][(r) / 4]
#include "smk_input.h"

typedef struct { int p[1]; } track_t;
static track_t trk[4];
static struct { unsigned sel, grid, seq_mode; int octave; } song;
static unsigned kb_boot_hold, kb_asleep, kb_lock, kb_mask, split;
enum { KB_SILENT = 255, P_LEVEL = 0 };
static struct { int force; } ui;
static int16_t smk_bend14;
static uint8_t smk_modw;
static int clamp(int n, int lo, int hi) { return n < lo ? lo : n > hi ? hi : n; }
#include "smk_controls.h"

static unsigned sz_route(unsigned k) { return split ? (k >= 14 ? 3 : 0) : song.sel; }
static unsigned trk_midi_ch(unsigned i) { return i; }
static unsigned kb_pitch(track_t *t, unsigned k, int oct) {
    (void)t;
    return 53 + (int)k + 12 * oct;
}
static int gates[4][128], messages;
static void input_on(track_t *t, unsigned n, unsigned v) {
    assert(n < 128 && v > 0 && v < 128 && !gates[t-trk][n]);
    gates[t-trk][n] = v;
}
static void input_off(track_t *t, unsigned n) {
    assert(n < 128 && gates[t-trk][n]);
    gates[t-trk][n] = 0;
}
static void midi_out_event(unsigned event) { (void)event; ++messages; }
static int midi_local_held(const track_t *, unsigned);
#include "smk_keys.h"
static int midi_local_held(const track_t *t, unsigned n) { return smk_held(t, n); }

static void contact(unsigned id, int down) {
    unsigned mask = 1u << (id & 15);
    if (down) fm1_in.raw[id >> 4] |= mask;
    else fm1_in.raw[id >> 4] &= ~mask;
}

int main(void) {
    smk_trim_defaults();
    for (unsigned id = 0; id < FM1_NBTN; ++id) {
        contact(SMK_BTNC[id], 1);
        for (unsigned j = 0; j < SMK_DEB_PRESS; ++j) smk__buttons();
        assert(fm1_in.buttons == (1u << id));
        contact(SMK_BTNC[id], 0);
        for (unsigned j = 0; j < SMK_DEB_RELEASE; ++j) smk__buttons();
        assert(!fm1_in.buttons);
    }
    for (unsigned k = 0; k < 37; ++k) {
        contact(SMK_KEYC[k][0], 1);
        smk__keys(0);
        assert(!fm1_in.notes && !smk_outer);
        contact(SMK_KEYC[k][1], 1);
        smk__keys(240000);
        smk_keys();
        assert(fm1_in.keys == (UINT64_C(1) << k));
        if (k >= 5 && k < 32) assert(fm1_in.notes == (1u << (k - 5)));
        else assert(gates[0][48 + k] == fm1_in.key_vel[k] && gates[0][48 + k]);
        song.sel = 2;
        song.octave = 1;
        contact(SMK_KEYC[k][0], 0);
        contact(SMK_KEYC[k][1], 0);
        for (unsigned i = 0; i < SMK_KEY_REL; ++i) smk__keys(300000);
        smk_keys();
        assert(!fm1_in.keys && !fm1_in.notes && !smk_outer && !gates[0][48 + k]);
        song.sel = song.octave = 0;
    }
    assert(messages == 20);
    split = 1;
    smk__key_event(36, 100);
    smk_keys();
    assert(gates[3][84] == 100);
    kb_boot_hold = 1;
    smk__key_event(36, 0);
    smk__key_event(0, 80);
    smk_keys();
    assert(!gates[3][84] && !gates[0][48]);
    kb_boot_hold = 0;
    smk__key_event(0, 0);
    smk_keys();
    assert(messages == 22);

    for (unsigned pad = 0; pad < 16; ++pad) {
        unsigned n = SMK_WHITE_NOTE[pad ^ 8], bit = 1u << n;
        smk__padq(pad, 63);
        assert(fm1_in.notes == bit && fm1_in.key_vel[5 + n] == 63);
        smk__key_event(5 + n, 84);
        smk__padq(pad, 0);
        assert(fm1_in.notes == bit);
        smk__padq(pad, 75);
        smk__key_event(5 + n, 0);
        assert(fm1_in.notes == bit);
        smk_pad_grid = 1;
        smk__padq(pad ^ 8, 70);
        smk__padq(pad, 0);
        assert(fm1_in.notes == bit);
        smk__padq(pad ^ 8, 0);
        assert(!fm1_in.notes);
        smk_pad_grid = 0;
    }
    trk[0].p[P_LEVEL] = 60;
    fm1_in.fader[0] = 12;
    smk_faders();
    fm1_in.frames = 300;
    fm1_in.fader[0] = 40;
    smk_faders();
    assert(trk[0].p[P_LEVEL] == 60);
    fm1_in.fader[0] = 63;
    smk_faders();
    assert(trk[0].p[P_LEVEL] == 63);
    trk[0].p[P_LEVEL] = 90;
    fm1_in.fader[0] = 64;
    smk_faders();
    assert(trk[0].p[P_LEVEL] == 90);
    fm1_in.wheel[0] = 510;
    fm1_in.wheel[1] = 620;
    smk_wheels();
    assert(!smk_bend14 && !smk_modw);
    fm1_in.wheel[0] = 640;
    fm1_in.wheel[1] = 470;
    smk_wheels();
    assert(smk_bend14 == 8191 && smk_modw == 127);
    puts("Elite contacts, outer notes, releases, pads, fader pickup and wheels OK");
}
