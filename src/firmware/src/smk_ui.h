/* SPDX-License-Identifier: AGPL-3.0-only */
static uint8_t smk_pan, smk_bank, smk_note_mode;
static const char *const SMK_FADER_NAME[] = {"SPACE", "PART FX", "LEVEL"};
static uint8_t smk_prev[NTRK], smk_ready;

static void smk_buttons(uint32_t pressed)
{
    /* Defer a single arrow to release, so staggered presses don't turn a page. */
    static uint8_t arrow;
    unsigned down = (fm1_in.buttons >> SMK_BTN_LEFT) & 3u;
    unsigned tap = (pressed >> SMK_BTN_LEFT) & 3u;
    if (tap && (down | tap) == 3u) {
        arrow = 0;
        smk_note_mode ^= 1u;
        ui_message(smk_note_mode ? "PAD NOTE" : smk_kit() ? "PAD DRUM" : "T4 NEEDS KIT");
    } else if (tap)
        arrow = (uint8_t)tap;
    if (!down && arrow) {
        page_turn(arrow == 2u ? 1 : -1);
        arrow = 0;
    }
    if (pressed & (1u << SMK_BTN_KNOB_BANK)) {
        smk_pan ^= 1u;
        ui_message(smk_pan ? "K5-8 PAN" : "K5-8 PAGE");
    }
    if (pressed & (1u << SMK_BTN_FADER_BANK)) {
        smk_bank = (smk_bank + 1u) % NELEM(SMK_FADER_NAME);
        smk_ready = 0;    /* do not count travel from the previous bank */
        ui_say("F1-4 ", SMK_FADER_NAME[smk_bank]);
    }
}

static void smk_value(unsigned part, const char *name, int value)
{
    char label[16] = "1 ";
    label[0] += part;
    fmt_int(label + 2, value);
    ui_say(name, label);
}

static void smk_pan_turn(unsigned part, int32_t steps)
{
    track_t *t = &trk[part];
    t->p[P_PAN] = (int16_t)clamp(t->p[P_PAN] + accel(EN_K1 + part, steps, 127), -64, 63);
    motion_capture(t, P_PAN, t->p[P_PAN]);
    smk_value(part, "PAN ", t->p[P_PAN]);
}

/* A fader has picked up iff its last position matches the parameter,
 * or it has just crossed it. Re-evaluate after every external edit. */
static void smk_faders(void)
{
    static const uint8_t space[] = {SP_SPACE, SP_ECHO, SP_SIZE, SP_SHIM};
    static const char *const names[] = {"REV ", "ECHO ", "SIZE ", "SHIM "};
    int enabled = fm1_in.frames >= 200u && !kb_asleep && !ui.menu && !ui.confirm && !name_on();
    for (unsigned i = 0; i < NTRK; ++i) {
        int v = fm1_in.fader[i], p = smk_prev[i];
        smk_prev[i] = (uint8_t)v;
        if (!enabled || !smk_ready || v == p)
            continue;
        panel_moved = 1;
        track_t *t = smk_bank == 1 ? TSEL : &trk[i];
        unsigned eng = eng_idx(t->eng_req), id = P_LEVEL;
        const char *name = smk_bank ? "LVL " : names[i];
        if (smk_bank == 1) {
            id = i ? P_CHOR : P_DIST;
            name = i ? "CHO " : "DRV ";
            if (i >= 2) {
                unsigned e = (MIDI_CC_ENG[eng] >> (i == 2 ? 4 : 0)) & 15u;
                if (eng == ENGI_SIZHU && i == 3)
                    e = 4; /* RING */
                if (!e) {
                    ui_message("FX N/A");
                    continue;
                }
                id = P_E0 + e - 1u;
                name = eng == ENGI_SIZHU ? (i == 2 ? "TONE " : "RING ") : (i == 2 ? "CUT " : "RES ");
            }
        }
        int target = smk_bank ? t->p[id] : sp_pos(space[i]);
        if (smk_bank == 1) {
            const param_desc_t *d = param_desc_of(eng, id);
            int span = d->max - d->min;
            if (span <= 0)
                continue;
            target = ((target - d->min) * 127 + span / 2) / span;
        }
        if ((v - target) * (p - target) > 0) {
            smk_value(i, v < target ? "UP " : "DOWN ", target);
            continue;
        }
        loan_end();
        if (!smk_bank)
            sp_set(space[i], v);
        else
            midi_cc_set(t, id, v);
        smk_value(i, name, v);
    }
    smk_ready = (uint8_t)enabled;
}

static void smk_part_lamps(uint32_t notes)
{
    static const uint8_t rgb[NTRK][3] = {{3, 19, 36}, {3, 32, 13}, {36, 18, 2}, {32, 4, 20}};
    if (smk_pad_grid) {
        smk_lamps(notes);
        return;
    }
    if (smk_drum_mode) {
        for (unsigned p = 0; p < SMK_NPAD; ++p) {
            unsigned light = (smk_hits & (1u << p)) ? 5u : 1u;
            unsigned action = p == SMK_STOP || p == SMK_ACCENT;
            padled_set(p, (action ? 10 : p < 8 ? 1 : 9) * light, (action ? 1 : 5) * light,
                       (action ? 4 : p < 8 ? 9 : 1) * light);
        }
        padled_flush();
        return;
    }
    for (unsigned w = 0; w < SMK_NPAD; ++w) {
        unsigned k = SMK_WHITE_NOTE[w], pad = SMK_PAD_OF_WHITE(w);
        unsigned part = kb_chn[k] ? kb_trk[k] : song.seq_mode ? song.sel : sz_route(k);
        const uint8_t *c = rgb[part];
        unsigned light = (notes >> k) & 1u ? 8u + (fm1_in.pad_press[pad] >> 4) : 1u;
        padled_set(pad, c[0] * light / 8, c[1] * light / 8, c[2] * light / 8);
    }
    padled_flush();
}
