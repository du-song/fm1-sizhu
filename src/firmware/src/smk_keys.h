/* SPDX-License-Identifier: AGPL-3.0-only */
/* Only the pitch map extends beyond the FM-1 layout. Release the original
 * chord on its own part even after switching split, page or octave. */
static void smk_keys(void)
{
    static uint16_t previous;
    uint16_t now = smk_outer, changed = previous ^ now;
    previous = now;
    for (unsigned i = 0; changed; ++i, changed >>= 1) {
        if (!(changed & 1u))
            continue;
        unsigned k = 27u + i;
        if (!(now & (1u << i))) {
            if (kb_chn[k])
                key_off(k, &trk[kb_trk[k]]);
            continue;
        }
        if (kb_boot_hold || kb_asleep || song.grid || kb_lock || (fm1_in.buttons & kb_mask))
            continue;
        unsigned part = song.seq_mode ? song.sel : sz_route(i < 5 ? 0 : 26);
        kb_trk[k] = (uint8_t)part;
        kb_note[k] = (uint8_t)kb_pitch(&trk[part], smk_physical(k) - SMK_KEY_F3, song.octave);
        if (kb_note[k] != KB_SILENT)
            key_on(k, &trk[part]);
    }
}

/* Fixed pitches for the twelve semitones of the SiZhu kit. The two rolls
 * use a separate octave so a tap can overlap a roll of the same drum. */
enum { SMK_STOP = 7, SMK_ROLL = 13, SMK_ACCENT = 15 };
static uint16_t smk_last_hits;
static int smk_kit(void)
{
    return trk[3].eng_req % NENGINES == ENGI_SIZHU && trk[3].p[P_E0] == 3;
}

static void smk_drum_reset(void)
{
    smk_last_hits = smk_hits;
    for (unsigned k = SMK_PAD_BASE; k < KB_COUNT; ++k)
        if (kb_chn[k])
            key_off(k, &trk[3]);
}

static void smk_drums(uint32_t n)
{
    static const uint8_t pitch[SMK_NPAD] = {39,44,40,46,47,38,42,0,36,41,43,37,45,48,49,0};
    static uint32_t wait[2];
    uint32_t now = smk_hits, changed = now ^ smk_last_hits;
    if (!changed && !(now & (3u << SMK_ROLL)))
        return;
    smk_last_hits = now;
    track_t *t = &trk[3];
    int play = smk_drum_mode && !kb_asleep && !kb_boot_hold && smk_kit();
    if (play && (changed & now & (1u << SMK_STOP))) {
        smk_drum_reset();
        for (unsigned j = 0; j < NVOICE; ++j)
            if (t->v[j].active)
                voice_kill(&t->v[j]);
        return;
    }
    for (unsigned p = 0; p < SMK_ACCENT; ++p) {
        unsigned k = SMK_PAD_BASE + p, bit = 1u << p, x = pitch[p];
        if (!x)
            continue;
        if (!(changed & bit)) {
            if (p < SMK_ROLL || !kb_chn[k])
                continue;
            if (play && wait[p-SMK_ROLL] > n) {
                wait[p-SMK_ROLL] -= n;
                continue;
            }
        }
        if (kb_chn[k])
            key_off(k, t);
        if (!(now & bit) || !play)
            continue;
        if (p >= SMK_ROLL)
            wait[p-SMK_ROLL] = beat_samples() / 8u;
        uint32_t vel = (now & (1u << SMK_ACCENT)) ? 127u : smk_hit_vel[p];
        if (!midi_local_held(t, x)) {
            unsigned mc = trk_midi_ch(3);
            smk_note_channel[3][x] = (uint8_t)mc;
            if (!midi_note_held(t, x))
                input_on(t, x, vel);
            midi_out_event(0x09u | (0x90u | mc) << 8 | x << 16 | vel << 24);
        }
        kb_trk[k] = 3;
        kb_chord[k][0] = kb_note[k] = (uint8_t)x;
        kb_chn[k] = 1;
    }
}
