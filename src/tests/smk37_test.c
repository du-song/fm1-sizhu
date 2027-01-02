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

static void contact(unsigned id, int down) {
    unsigned mask = 1u << (id & 15);
    if (down) fm1_in.raw[id >> 4] |= mask;
    else fm1_in.raw[id >> 4] &= ~mask;
}

int main(int argc, char **argv) {
    (void)argv;
    smk_trim_defaults();
    uint8_t trim[0x22c] = {0};
    for (unsigned i = 0; i < 53 * 5; ++i) trim[8+i*2] = (i%5+1)*30;
    assert(!smk_trim_load(trim));
    for (unsigned i=0;i<8;i++) trim[0x224+i]="trimdat"[i];
    assert(smk_trim_load(trim) && smk_trim_key[36][4]==150 && smk_trim_pad[0][0]==30);
    trim[8]=27; trim[8+264*2]=1;
    assert(!smk_trim_load(trim) && smk_trim_pad[0][0]==30);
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
        assert(fm1_in.keys == (UINT64_C(1) << k));
        if (k >= 5 && k < 32) assert(fm1_in.notes == (1u << (k - 5)));
        else assert(smk_outer == (1u << (k < 5 ? k : k - 27)));
        assert(fm1_in.key_vel[k] && fm1_in.key_vel[k] <= 127);
        contact(SMK_KEYC[k][0], 0);
        contact(SMK_KEYC[k][1], 0);
        for (unsigned i = 0; i < SMK_KEY_REL; ++i) smk__keys(300000);
        assert(!fm1_in.keys && !fm1_in.notes && !smk_outer);
    }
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
    /* Mux C address 6. Test both pedal polarities in fresh processes. */
    unsigned up = argc > 1 ? 20 : 985, down = 1023 - up;
    for (unsigned i = 0; i < 100; ++i) smk__analog(20, 512);
    for (unsigned i = 0; i < 85; ++i) smk__analog(20, up);
    assert(!smk_pedal_down);
    smk__analog(20, down);
    smk__analog(20, up);
    for (unsigned i = 0; i < 2; ++i) smk__analog(20, down);
    assert(!smk_pedal_down);
    smk__analog(20, down);
    for (unsigned i = 0; i < 4; ++i) smk__analog(20, 512);
    assert(smk_pedal_down);
    for (unsigned i = 0; i < 3; ++i) smk__analog(20, up);
    assert(!smk_pedal_down);
    puts("Elite contacts, pads and pedal OK");
}
