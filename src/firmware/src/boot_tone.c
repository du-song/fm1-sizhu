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
#define BT_SPLASH_MS 650u               /* the splash's end after the note: D5 (414 ms) rings under it, HOME as it rings */
/* each letter's time after the note (ms): string i of the rake, i * sz_zheng_gap(BT_GLIS, 0) samples (tests check it) */
static const uint16_t BT_AT[5] = {0, 83, 166, 249, 332};

/* (the state in a section of its own, as voice.c's loan: the other globals' merged blocks stay as they were) */
#define BT_BSS __attribute__((section(".bss.sizhu_boot")))
static uint8_t boot_motion BT_BSS;      /* main.c boot_check: the LED sweep, the letters and the sound run */
static uint8_t boot_tone_off BT_BSS;    /* the web simulator's boot (felucca_web.c): no sound, the name at once */
static struct {
    uint32_t t0;                        /* fm1_ms at the note */
    uint8_t on, wait, held, letters;    /* the track lent; the note not yet started; D5 held; the letters running */
    uint8_t step[5];                    /* each letter drawn: 0 not yet, 1 bright, 2 at rest */
} bt BT_BSS;

/* (out of line: main.c's fm1_main keeps its own inlining, and so its size) */
static void boot_tone_start(void) __attribute__((noinline));
static void boot_letters(void) __attribute__((noinline));
static void boot_tone_tick(void) __attribute__((noinline));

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
    memcpy(loan_p, t->p, sizeof loan_p);
    for (i = 0; i < P_COUNT; i++)
        t->p[i] = TP[i].def;                            /* all of them: no slicer, arp, mute or level of the track's */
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
    bt.held = bt.letters = 0;
    memset(bt.step, 0, sizeof bt.step);
    boot_tone_note();
}

/* the splash loop (main.c, every 10 ms): each letter as its string sounds, bright (T_TEXT) for BT_FLASH_MS, then in
 * the splash's colour; each drawn twice */
static void boot_letters(void)
{
    uint32_t i, ms, st;
    boot_tone_note();
    if (!bt.letters)
        return;
    ms = fm1_ms - bt.t0;
    for (i = 0; i < 5u; i++) {
        st = ms < BT_AT[i] ? 0u : ms < BT_AT[i] + BT_FLASH_MS ? 1u : 2u;
        if (st != bt.step[i]) {
            bt.step[i] = (uint8_t)st;
            splash_letter(i, st == 1u ? T_TEXT : T_THEME);
        }
    }
}

/* the splash still up (main.c's splash loop; felucca_web.c), since: its start. 400 ms as without the sound; with the
 * sound BT_SPLASH_MS after its note (not after MIDI IN took the track back first: then its t0 is 1 s back) */
static int boot_splash_up(uint32_t since)
{
    return fm1_ms - since < 400u || (bt.letters && fm1_ms - bt.t0 < BT_SPLASH_MS);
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
        trk_note_off(t, BT_NOTE);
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
