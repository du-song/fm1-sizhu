/* SPDX-License-Identifier: AGPL-3.0-only */
/* The ten outer keys extend the pitch map without indexing 27-key tables.
 * A key owns its original pitch and track until physical release, even
 * across splits, octave changes or entry into a grid. */
static uint8_t smk_note[10], smk_part[10]; /* note + 1, or 0 if silent */

static int smk_held(const track_t *t, uint32_t note)
{
    for (unsigned i = 0; i < 10; ++i)
        if (smk_note[i] == note + 1 && &trk[smk_part[i]] == t)
            return 1;
    return 0;
}

static void smk_keys(void)
{
    static uint16_t previous;
    uint16_t now = smk_outer & 0x3ffu, changed = previous ^ now;
    previous = now;
    for (unsigned i = 0; changed; ++i, changed >>= 1) {
        if (!(changed & 1u))
            continue;
        if (!(now & (1u << i))) {
            if (!smk_note[i])
                continue;
            uint32_t part = smk_part[i], n = smk_note[i] - 1u;
            smk_note[i] = 0;
            if (!midi_local_held(&trk[part], n)) {
                input_off(&trk[part], n);
                midi_out_event(0x08u | (0x80u | trk_midi_ch(part)) << 8 | n << 16);
            }
            continue;
        }
        if (kb_boot_hold || kb_asleep || song.grid || kb_lock || (fm1_in.buttons & kb_mask))
            continue;
        unsigned key = i < 5 ? i : i + 27;
        unsigned part = song.seq_mode ? song.sel : sz_route(i < 5 ? 0 : 26);
        uint32_t n = kb_pitch(&trk[part], key - SMK_KEY_F3, song.octave);
        if (n == KB_SILENT)
            continue;
        int held = midi_local_held(&trk[part], n);
        smk_part[i] = (uint8_t)part;
        smk_note[i] = (uint8_t)(n + 1);
        if (!held) {
            uint32_t v = fm1_in.key_vel[key];
            input_on(&trk[part], n, v);
            midi_out_event(0x09u | (0x90u | trk_midi_ch(part)) << 8 | n << 16 | v << 24);
        }
    }
}
