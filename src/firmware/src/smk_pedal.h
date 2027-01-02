/* SPDX-License-Identifier: AGPL-3.0-only */
/* Audio ISR only. Defer local releases by sounding pitch, independently of
 * incoming MIDI channel pedals. A new strike takes back that pitch first. */
static uint32_t smk_sustained[NTRK][4];
static uint8_t smk_sustain;
static uint8_t smk_note_channel[NTRK][128]; /* first press to last release */
static uint32_t smk_pedal_channels;
static void input_off(track_t *t, uint32_t note);

/* SiZhu percussion shares its engine with the melodic instruments. */
static int smk_can_sustain(const track_t *t)
{
    if (t->eng_req % NENGINES == ENGI_SIZHU)
        return sz_bodies[(uint32_t)t->p[P_E0] % NELEM(sz_bodies)].kind < SZ_HIT;
    return !chord_kit(t);
}

static void smk_damp(track_t *t, uint32_t note)
{
    uint32_t *word = &smk_sustained[trk_index(t)][note >> 5], bit = 1u << (note & 31u);
    if (*word & bit) {
        *word &= ~bit;
        input_off(t, note);  /* MIDI IN may still own it */
    }
}

static void smk_pedal_channel(unsigned ch)
{
    if (!(smk_pedal_channels & (1u << ch))) {
        smk_pedal_channels |= 1u << ch;
        midi_out_event(0x0Bu | (0xB0u | ch) << 8 | 64u << 16 | 127u << 24);
    }
}

static void smk_pedal_block(void)
{
    uint32_t down = smk_pedal_down && !kb_boot_hold;
    if (down == smk_sustain)
        return;
    smk_sustain = (uint8_t)down;
    if (down) {
        for (unsigned i = 0; i < NTRK; ++i)
            if (smk_can_sustain(&trk[i]))
                smk_pedal_channel(trk_midi_ch(i));
        return;
    }
    /* Send pedal-up to the original channels even after a routing change. */
    for (unsigned ch = 0; ch < 16; ++ch)
        if (smk_pedal_channels & (1u << ch))
            midi_out_event(0x0Bu | (0xB0u | ch) << 8 | 64u << 16);
    smk_pedal_channels = 0;
    for (unsigned i = 0; i < NTRK; ++i)
        for (unsigned j = 0; j < 4; ++j) {
            uint32_t bits = smk_sustained[i][j];
            for (unsigned n = j * 32; bits; ++n, bits >>= 1)
                if (bits & 1u)
                    smk_damp(&trk[i], n);
        }
}
