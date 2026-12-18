/* SPDX-License-Identifier: GPL-3.0-only */
/* SiZhu's power-on sound (2026-12-18): a slow guzheng rake, D4 E4 F#4 A4 B4 into D5, under the splash. Each string
 * lights one letter of SIZHU (ui_logo.c splash_letter) while the LED sweep crosses the keys; D5 comes as HOME appears.
 * Only where the LED sweep runs (boot_motion: a clean boot, MENU > ANIM ON); no setting of its own. The level is the
 * MASTER knob's from the first sample (master_boot, #137).
 * It lends a track that is not the selected one (voice.c loan): its sound, mix and steps' parameters kept and given back
 * when the sound has rung out, or at once on the first input of any kind. Nothing is saved meanwhile: the autosave waits
 * for 10 s without a change (project.c AS_IDLE_MS). */
#define BT_PRESET 0u                    /* SiZhu's GUZHENG (eng_sizhu.c sz_bank) */
#define BT_GLIS 1                       /* its E6, the rake: sz_zheng_gap, 3655 samples (83 ms) a string */
#define BT_NOTE 74u                     /* D5 */
#define BT_VEL 96u
#define BT_HOLD_MS 1400u                /* the key let go */
#define BT_END_MS 3000u                 /* given back at the latest (the tail is below -60 dB) */
#define BT_FLASH_MS 180u                /* a letter: T_TEXT, then T_THEME */

static uint8_t boot_motion;             /* main.c boot_check: the LED sweep, the letters and the sound run */
static uint8_t boot_tone_off;           /* the web simulator's boot (felucca_web.c): no sound, the name at once */
static struct {
    uint32_t t0;                        /* fm1_ms at the note */
    uint8_t on, wait, held, letters, lit;   /* the track lent; the note not yet started; D5 held; the letters running;
                                         * the letters at rest (bits) */
    uint8_t step[5];                    /* each letter's flash step drawn (0: none yet) */
} bt;

/* the note, once the project's load has released its tracks (autosave_boot leaves panic_req for the next block, which
 * would let go of a note started before it, still silent) */
static void boot_tone_note(void)
{
    if (bt.wait && loan.k >= NTRK) {                    /* given back before its note (MIDI IN): the name at once */
        bt.wait = 0;
        bt.letters = 1;
        bt.t0 = fm1_ms - 1000u;
        return;
    }
    if (!bt.wait || (panic_req >> loan.k) & 1u)
        return;
    fm1_irq_off();
    loan.self = 1;
    trk_note_on(&trk[loan.k], BT_NOTE, BT_VEL);         /* (another engine: after its switch, the next block) */
    loan.self = 0;
    fm1_irq_on();
    bt.t0 = fm1_ms;
    bt.wait = 0;
    bt.held = bt.letters = 1;
}

static int boot_tone_wanted(void) { return boot_motion && !boot_tone_off; }

/* main.c, after autosave_boot (the project and the selected track known), the splash loop next */
static void boot_tone_start(void)
{
    static const uint8_t FX_DEF[4] = {0, 24, 28, 36};   /* as apply_preset_to's sends */
    const preset_t *pr = &ENGINES[ENGI_SIZHU]->presets[BT_PRESET];
    uint32_t k = song.sel == NTRK - 1u ? NTRK - 2u : NTRK - 1u, i;   /* track 4, or 3 when 4 is selected */
    track_t *t = &trk[k];
    if (!boot_tone_wanted())
        return;
    fm1_irq_off();
    loan.eng = t->eng_req;
    loan.preset = t->preset;
    loan.user = t->user;
    for (i = 0; i < P_COUNT; i++) {
        loan.p[i] = t->p[i];
        t->p[i] = TP[i].def;                            /* all of them: no slicer, arp, mute or level of the track's */
    }
    t->eng_req = ENGI_SIZHU;
    t->preset = (uint8_t)BT_PRESET;
    t->user = 0;
    for (i = 0; i < 8u; i++)
        t->p[P_E0 + i] = pr->e[i];
    t->p[P_ATK] = pr->env[0];
    t->p[P_DEC] = pr->env[1];
    t->p[P_SUS] = pr->env[2];
    t->p[P_REL] = pr->env[3];
    t->p[P_ED_FLT] = pr->fenv;
    t->p[P_VOICE] = pr->mono ? V_LEGATO : V_POLY;
    for (i = 0; i < 4u; i++)
        t->p[P_DIST + i] = (int16_t)(pr->fx[i] ? pr->fx[i] - 1 : FX_DEF[i]);
    t->p[P_E6] = BT_GLIS;
    loan.k = (uint8_t)k;
    fm1_irq_on();
    bt.on = bt.wait = 1;
    bt.held = bt.letters = bt.lit = 0;
    for (i = 0; i < 5u; i++)
        bt.step[i] = 0;
    boot_tone_note();
}

/* the splash loop (main.c, every 10 ms): each letter as its string sounds, a short flash in five steps, then the
 * splash's colour; a letter is drawn again only at its next step */
static void boot_letters(void)
{
    uint32_t i, ms, gap = sz_zheng_gap(BT_GLIS, 0);
    boot_tone_note();
    if (!bt.letters)
        return;
    ms = fm1_ms - bt.t0;
    for (i = 0; i < 5u; i++) {
        uint32_t at = (i * gap * 1000u + FS / 2u) / FS, dt, step;
        if (ms < at || ((bt.lit >> i) & 1u))
            continue;
        dt = ms - at;
        step = dt >= BT_FLASH_MS ? 6u : 1u + dt * 5u / BT_FLASH_MS;   /* 1..5 the flash, 6 at rest */
        if (step == bt.step[i])
            continue;
        bt.step[i] = (uint8_t)step;
        if (step == 6u)
            bt.lit |= (uint8_t)(1u << i);
        splash_letter(i, step == 6u ? T_THEME : ux_mix(T_TEXT, T_THEME, (int32_t)((step - 1u) * 20u)));
    }
}

/* the main loop, every pass: the key let go, then the track back when the sound has rung out (an input ends it sooner:
 * voice.c loan) */
static void boot_tone_tick(void)
{
    track_t *t;
    uint32_t ms, i, any = 0;
    boot_tone_note();
    bt.letters = 0;                                     /* (the splash is gone) */
    if (!bt.on)
        return;
    if (loan.k >= NTRK) {                               /* given back already */
        bt.on = bt.wait = 0;
        return;
    }
    if (bt.wait)                                        /* (still the project's release) */
        return;
    t = &trk[loan.k];
    ms = fm1_ms - bt.t0;
    if (bt.held && (ms >= BT_HOLD_MS || song.playing)) {
        fm1_irq_off();
        loan.self = 1;
        trk_note_off(t, BT_NOTE);
        loan.self = 0;
        fm1_irq_on();
        bt.held = 0;
    }
    for (i = 0; i < NVOICE; i++)
        any |= t->v[i].active;
    if (song.playing || (!bt.held && (!any || ms >= BT_END_MS))) {
        loan_end();
        bt.on = 0;
    }
}
