/* SPDX-License-Identifier: AGPL-3.0-only */
/* Exercise the board layout through the real UI, sequencer and MIDI queues.
 * The scanner's interrupt lock and the LCD/SPI transfers are host stubs. */
#include <assert.h>
#include <stdint.h>
#define BOARD_SMK37 1
#define SMK_HOST_TEST 1
#define SZ_TEST_BOOT
#define UI_TEST_NO_MAIN 1
#include "fm1_gpio.h"
#undef FM1_PR
static uint32_t mock_gpio[8][16];
#define FM1_PR(p, r) mock_gpio[p][(r) / 4]
#define fm1_delay_ms board_delay_ms
#include "../firmware/hal/smk37/smk_input.h"
#undef fm1_delay_ms
#include "../firmware/hal/smk37/smk_compat.h"
static uint32_t host_ticks;
#define fm1_ticks() host_ticks
static void lcd_sync(void);
static void fm1_padled_send(uint8_t *p, uint32_t n) { (void)p; (void)n; }
static void fm1_padled_done(void) {}
static void fm1_lcd_wait(void) {}
#include "../firmware/hal/smk37/pads.h"
#include "ui_test.c"
#include "smk_controls.h"

static void scan(void)
{
    host_ticks += 16000u * FM1_TICKS_PER_US;
    fm1_ms += 16u;
    ui_input();
    smk_pressure();
    smk_faders();
    ui_leds();
    events_block(CTL);
}

static void button(unsigned id)
{
    fm1_in.buttons = fm1_in.pressed = 1u << id;
    scan();
    fm1_in.buttons = 0;
    scan();
}

static void mixer(void)
{
    int bpm = song.g[G_BPM];
    button(SMK_BTN_RIGHT);
    assert(!ui.home);
    button(SMK_BTN_LEFT);
    assert(ui.home && song.g[G_BPM] == bpm);
    button(SMK_BTN_KNOB_BANK);
    assert(fm1_led[SMK_BTN_KNOB_BANK]);
    int play = trk[0].p[P_E7];
    for (unsigned i = 0; i < 4; ++i) {
        trk[i].p[P_PAN] = 0;
        fm1_in.enc_steps[4+i] = i+1;
    }
    scan();
    for (unsigned i = 0; i < 4; ++i) assert(trk[i].p[P_PAN] > 0);
    assert(trk[0].p[P_E7] == play);
    button(SMK_BTN_KNOB_BANK);
    assert(!fm1_led[SMK_BTN_KNOB_BANK]);
    fm1_in.enc_steps[7] = 1;
    scan();
    assert(trk[0].p[P_E7] != play);

    const unsigned space[] = {SP_SPACE, SP_ECHO, SP_SIZE, SP_SHIM};
    const unsigned part[] = {P_DIST, P_CHOR, P_E2, P_E3};
    for (unsigned bank = 0; bank < 3; ++bank) {
        song.sel = 1;
        for (unsigned i = 0; i < 4; ++i) {
            if (!bank) sp_set(space[i], 60);
            else if (bank == 1) trk[1].p[part[i]] = 60;
            else trk[i].p[P_LEVEL] = 60;
            fm1_in.fader[i] = 12;
            smk_ready = 0;
            scan();
            fm1_in.fader[i] = 40;
            scan();
            if (!bank && !i) assert(!strcmp(ui.msg, "UP 1 60"));
            fm1_in.fader[i] = 72;
            scan();
            int v = !bank ? sp_pos(space[i]) : bank == 1 ? trk[1].p[part[i]] : trk[i].p[P_LEVEL];
            assert(v >= 71 && v <= 73);
        }
        if (!bank) assert(trk[3].p[P_REV] == 72 && trk[2].p[P_DLY] == 72);
        button(SMK_BTN_FADER_BANK);
        assert(smk_bank == (bank + 1) % 3);
    }
    song.sel = 0;
    sp_set(SP_SPACE, 50);
    ui.menu = 1;
    button(SMK_BTN_KNOB_BANK);
    fm1_in.fader[0] = 92;
    scan();
    assert(!smk_pan && sp_pos(SP_SPACE) == 50);
    ui.menu = 0;
    scan();

    fm1_in.wheel[0] = 510;
    fm1_in.wheel[1] = 620;
    smk_wheels();
    assert(!smk_bend14 && !smk_modw);
    fm1_in.wheel[0] = 640;
    fm1_in.wheel[1] = 470;
    smk_wheels();
    scan();
    assert(smk_bend14 == 8191 && trk[0].mw == 127 && midi_bend_target[0] == 512);
    song.sel = 1;
    scan();
    assert(!trk[0].mw && !midi_bend_target[0] && trk[1].mw == 127);
    song.sel = 0;
    fm1_in.wheel[0] = 510;
    fm1_in.wheel[1] = 620;
    smk_wheels();
    scan();
}

static int gate(unsigned part, unsigned n)
{
    for (unsigned i = 0; i < NVOICE; ++i) {
        voice_t *v = &trk[part].v[i];
        if (v->active && v->gate && v->note == n)
            return 1;
    }
    return 0;
}

static void key(unsigned id, unsigned velocity)
{
    smk__key_event(id, velocity);
    events_block(CTL);
}

static int sent(unsigned status, unsigned d1, unsigned d2)
{
    for (unsigned j = mo_r; j != mo_w; ++j)
        if ((midi_out_q[j % MQ] >> 8) == (status | d1 << 8 | d2 << 16))
            return 1;
    return 0;
}

static void keys(void)
{
    sz_parts = 1;
    for (unsigned i = 0; i < 37; ++i) {
        mo_r = mo_w;
        key(i, 80+i);
        assert(gate(0, 48+i) && sent(0x90, 48+i, 80+i));
        song.sel = 2;
        song.octave = 1;
        key(i, 0);
        assert(!gate(0, 48+i) && sent(0x80, 48+i, 0));
        song.sel = song.octave = 0;
    }
    kb_boot_hold = 1;
    key(0, 80);
    kb_boot_hold = 0;
    key(0, 0);
    assert(!gate(0, 48));
    song.grid = 1;
    key(36, 78);
    assert(!kb_chn[36]);
    song.grid = 0;
    key(36, 0);
    trk[0].p[P_CHRD] = CH_MAJ;
    key(0, 92);
    assert(gate(0, 48) && gate(0, 52) && gate(0, 55));
    trk[0].p[P_CHRD] = CH_OFF;
    key(7, 82);
    key(0, 0);
    assert(!gate(0, 48) && !gate(0, 52) && gate(0, 55));
    key(7, 0);
    assert(!gate(0, 55));
    trk[0].p[P_AMODE] = AM_UP;
    key(0, 76);
    key(36, 94);
    trk[0].p[P_TRANS] = 2;
    uint32_t list[64], count;
    arp_list(&trk[0], list, &count);
    assert(count == 2 && list[0] == 50 && list[1] == 86);
    key(0, 0);
    key(36, 0);
    assert(!trk[0].nheld && !trk[0].arp_phys);
    trk[0].p[P_AMODE] = trk[0].p[P_TRANS] = 0;
    events_block(CTL);
}

static void pedal(unsigned down)
{
    for (unsigned i = 0; i < 3; ++i)
        smk__analog(20, down ? 12 : 985);
    events_block(CTL);
    assert(smk_sustain == down);
}

static void sustain(void)
{
    for (unsigned i = 0; i < 85; ++i) smk__analog(20, 985);
    sz_parts = 2;
    mo_r = mo_w;
    key(0, 90);
    key(36, 93);
    assert(gate(0, 48) && gate(1, 84));
    pedal(1);
    assert(sent(0xb0, 64, 127) && sent(0xb1, 64, 127) && !sent(0xb3, 64, 127));
    sz_parts = 1;
    key(0, 0);
    key(36, 0);
    midi_event(0xb0, 0, 123, 0);
    assert(gate(0, 48) && gate(1, 84));
    key(0, 115);
    song.g[G_ROUTE] = 2;
    pedal(0);
    assert(gate(0, 48) && !gate(1, 84) && sent(0xb0, 64, 0) && sent(0xb1, 64, 0));
    mo_r = mo_w;
    key(0, 0);
    assert(!gate(0, 48) && sent(0x80, 48, 0));
    song.g[G_ROUTE] = 0;

    /* A host and a local pedal can each be the last owner. */
    for (unsigned host_last = 0; host_last < 2; ++host_last) {
        pedal(1);
        key(12, 85);
        midi_event(0x90, 0, 60, 81);
        key(12, 0);
        if (host_last) pedal(0);
        else midi_event(0x80, 0, 60, 0);
        assert(gate(0, 60));
        if (host_last) midi_event(0x80, 0, 60, 0);
        else pedal(0);
        assert(!gate(0, 60));
    }
    pedal(1);
    key(12, 100);
    key(12, 0);
    assert(gate(0, 60));
    panic_req = 1;
    events_block(CTL);
    assert(!smk_sustained[0][1]);
    pedal(0);
}

static void pads(void)
{
    sz_parts = 2;
    scan();
    assert(padled_rgb[0] != padled_rgb[8]);
    assert(trk[1].p[P_ATSNS] == 5 && trk[1].p[P_ATDST] == MD_E1 + 5);
    mo_r = mo_w;
    smk__padq(7, 94);    /* top white key, outside the FM-1 pressure range */
    events_block(CTL);
    fm1_in.pad_press[7] = 79;
    scan();
    assert(trk[1].at == 79 && sent(0xd1, 79, 0));
    sz_parts = 1;
    smk_pad_grid = 1;
    smk_pressure();
    events_block(CTL);
    assert(trk[1].at == 79 && !trk[0].at);
    song.g[G_ROUTE] = 2;
    key(31, 85);
    smk__padq(7, 0);
    scan();
    assert(!trk[1].at && sent(0xd1, 0, 0) && gate(1, 79));
    key(31, 0);
    assert(!gate(1, 79) && sent(0x81, 79, 0));
    song.g[G_ROUTE] = 0;
    trk[0].p[P_ATSNS] = 0;
    smk__padq(8, 80);
    events_block(CTL);
    fm1_in.pad_press[8] = 100;
    scan();
    assert(!trk[0].at);
    smk__padq(8, 0);
    scan();
}

static void drums(void)
{
    /* Arm the kit while the keys play a different part. */
    assert(smk_kit() && smk_drum_mode && song.sel == 0);
    song.playing = 1;
    song.rec = 1u << 3;
    trk[3].seq_idx = trk[3].seq_pos = 0;
    memset(&trk[3].step[0], 0, sizeof trk[3].step[0]);
    key(12, 72);
    smk__padq(1, 99);
    events_block(CTL);
    assert(gate(0,60) && gate(3,44));
    assert(trk[3].step[0].n == 1 && trk[3].step[0].note[0] == 44 && trk[3].step[0].vel == 99);
    smk__padq(1, 0);
    events_block(CTL);
    assert(gate(0,60) && !gate(3,44));
    key(12, 0);
    song.rec = song.playing = 0;
    assert(smk_kit() && smk_drum_mode);
    mo_r = mo_w;
    song.octave = 2;
    smk__padq(8, 86);
    scan();
    assert(gate(3, 36) && !fm1_in.pnotes && sent(0x93,36,86));
    smk__padq(15, 85);
    smk__padq(13, 62);
    scan();
    assert(sent(0x93,48,127));
    mo_r = mo_w;
    for (unsigned i = 0; i < beat_samples()/8 + CTL; i += CTL) events_block(CTL);
    assert(sent(0x83,48,0) && sent(0x93,48,127));
    smk__padq(7, 77);
    scan();
    assert(!kb_chn[SMK_PAD_BASE+8] && sent(0x83,36,0));
    for (unsigned p = 0; p < 16; ++p) smk__padq(p, 0);
    song.octave = 0;
    scan();
    trk[3].p[P_E0] = 1;
    scan();
    assert(!smk_drum_mode && trk[3].p[P_E0] == 1);
    trk[3].p[P_E0] = 3;
    scan();
    smk__padq(0, 72);
    scan();
    fm1_in.buttons = fm1_in.pressed = 1u << SMK_BTN_LEFT;
    scan();
    fm1_in.buttons |= fm1_in.pressed = 1u << SMK_BTN_RIGHT;
    scan();
    fm1_in.buttons = 0;
    scan();
    assert(ui.home && smk_note_mode && !smk_drum_mode);
    smk__padq(0, 0);
    scan();
    assert(!fm1_in.pnotes && !smk_hits && !gate(3,39));
}

int main(void)
{
    ui_power_on();
    fm1_in.frames = 300;
    usb.config = 1;
    scan();
    mixer();
    keys();
    sustain();
    drums();
    pads();
    puts("SMK-37 Elite performance controls OK");
}
