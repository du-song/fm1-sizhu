/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments
 * SMK-37 Pro port: Copyright (C) 2026 M. Geisler (genkigenki/makkuro) */
static volatile int16_t smk_bend14;
static volatile uint8_t smk_modw;
/* SMK-37 Pro: the wheels (main.c smk_wheels) as the selected track's own MIDI controllers, as if played on its
 * channel: the pitch wheel its pitch bend (the channel's bend range, RPN 0: 2 semitones unless set; a DRUM track
 * ignores it, as it ignores MIDI bend), the mod wheel its CC1, the mod matrix's MODW source (mod.c). Both go to MIDI
 * OUT too. Another track selected: the one before is left unbent, its MODW at 0. Audio ISR, before the MIDI IN of
 * the block (an incoming bend or CC1 for the same track wins until the wheel moves again) */
static void smk_wheels_block(void)
{
    static uint8_t prev = 0xFF, channel = 0xFF, lm = 0xFF;
    static int32_t lb = 0x7FFFFFFF;
    uint32_t sel = song.sel % NTRK, mc = trk_midi_ch(sel), m = smk_modw;
    int32_t b = smk_bend14;
    if (sel != prev || mc != channel) {
        if (channel < 16u && mc != channel) {
            if (lb)
                midi_out_event(0x0Eu | (0xE0u | channel) << 8 | 64u << 24);
            if (lm)
                midi_out_event(0x0Bu | (0xB0u | channel) << 8 | 1u << 16);
        }
        channel = (uint8_t)mc;
        if (prev < NTRK) {
            midi_bend_target[prev] = 0;
            trk[prev].mw = 0;
        }
        prev = (uint8_t)sel;
        lb = 0x7FFFFFFF;
        lm = 0xFF;
    }
    if (b != lb) {
        const midi_channel_t *c = midi_channel(mc);
        int32_t range = ((int32_t)c->semis * 100 + c->cents) * 256 / 100;
        uint32_t u = (uint32_t)(b + 8192);
        lb = b;
        if (!drum_track(&trk[sel]))
            midi_bend_target[sel] = b * range / (b < 0 ? 8192 : 8191);
        midi_out_event(0x0Eu | (0xE0u | mc) << 8 | (u & 0x7Fu) << 16 | ((u >> 7) & 0x7Fu) << 24);
    }
    if (m != lm) {
        lm = (uint8_t)m;
        trk[sel].mw = (uint8_t)m;
        midi_out_event(0x0Bu | (0xB0u | mc) << 8 | 1u << 16 | m << 24);
    }
}
