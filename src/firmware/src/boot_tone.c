/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du */
/* SiZhu's power-on sound: 回澜, five guzheng notes under the splash. Each pluck
 * lights one letter of SIZHU (ui_logo.c splash_letter) while the LED sweep crosses the keys; the last D5 rings into HOME.
 * Only where the LED sweep runs (boot_motion: a clean boot, MENU > ANIM ON); no setting of its own. The level is the
 * MASTER knob's from the first sample (master_boot, #137).
 * It lends a track that is not the selected one (voice.c loan): its sound, mix and steps' parameters kept and given back
 * when the sound has rung out, or at once on the first input of any kind. Nothing is saved meanwhile: the autosave waits
 * for 10 s without a change (project.c AS_IDLE_MS). */
#define BT_PRESET 0u                    /* SiZhu's GUZHENG (eng_sizhu.c sz_bank) */
#define BT_HOLD_MS 830u                 /* release the last D5, measured from the first pluck */
#define BT_END_MS 3000u                 /* given back at the latest (the tail is below -60 dB) */
#define BT_FLASH_MS 180u                /* a letter: T_TEXT, then T_THEME */
#define BT_SPLASH_MS 650u               /* HOME opens while the last note rings */
static const struct {
    uint16_t ms;                       /* from the first pluck, also when this letter lights */
    uint8_t note, vel;
} BT_PHRASE[5] = {
    {0, 69, 75}, {80, 71, 62}, {160, 74, 86}, {350, 76, 42}, {420, 74, 99}
};

/* (the state in a section of its own, as voice.c's loan: the other globals' merged blocks stay as they were) */
#define BT_BSS __attribute__((section(".bss.sizhu_boot")))
static uint8_t boot_motion BT_BSS;      /* main.c boot_check: the LED sweep, the letters and the sound run */
static uint8_t boot_tone_off BT_BSS;    /* the web simulator's boot (felucca_web.c): no sound, the name at once */
static struct {
    uint32_t t0;                        /* fm1_ms at the note */
    uint8_t on, wait, held, letters;    /* the track lent; waiting to start; held note (1..5, 0 none); letters running */
    uint8_t step[NELEM(BT_PHRASE)];                    /* each letter drawn: 0 not yet, 1 bright, 2 at rest */
} bt BT_BSS;

/* (out of line: main.c's fm1_main keeps its own inlining, and so its size) */
static void boot_tone_start(void) __attribute__((noinline));
static void boot_letters(void) __attribute__((noinline));
static void boot_tone_tick(void) __attribute__((noinline));

/* Start after autosave_boot's panic_req has released the project's tracks. On later passes play only the
 * note due now, so a slow splash draw cannot bunch several attacks together. */
static void boot_tone_note(void)
{
    uint32_t i = bt.held, ms = fm1_ms - bt.t0;
    if (!bt.wait) {
        if (!i || i == NELEM(BT_PHRASE) || ms < BT_PHRASE[i].ms)
            return;
        while (i + 1u < NELEM(BT_PHRASE) && ms >= BT_PHRASE[i + 1u].ms)
            i++;
    }
    fm1_irq_off();                                     /* MIDI IN may have taken the track back between plucks */
    if (loan.k >= NTRK) {
        if (bt.wait) {
            bt.wait = 0;
            bt.letters = 1;
            bt.t0 = fm1_ms - 1000u;                    /* before the first note: show the whole name at once */
        }
        bt.held = 0;
    } else if (!bt.wait || !((panic_req >> loan.k) & 1u)) {
        track_t *t = &trk[loan.k];
        if (bt.held)
            trk_note_off(t, BT_PHRASE[bt.held - 1u].note);
        else {
            bt.t0 = fm1_ms;
            bt.wait = 0;
            bt.letters = 1;
        }
        loan.self = 1;
        trk_note_on(t, BT_PHRASE[i].note, BT_PHRASE[i].vel);
        loan.self = 0;
        bt.held = (uint8_t)(i + 1u);
    }
    fm1_irq_on();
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
    t->p[P_REL] = 54;                                   /* damp the brief E5 before returning to D5 */
    t->p[P_ED_FLT] = pr->fenv;
    t->p[P_VOICE] = pr->mono ? V_LEGATO : V_POLY;
    for (i = 0; i < 4u; i++)
        t->p[P_DIST + i] = (int16_t)(pr->fx[i] ? pr->fx[i] - 1 : FX_DEF[i]);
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
    for (i = 0; i < NELEM(BT_PHRASE); i++) {
        st = ms < BT_PHRASE[i].ms ? 0u : ms < BT_PHRASE[i].ms + BT_FLASH_MS ? 1u : 2u;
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
    fm1_irq_off();
    if (loan.k >= NTRK) {                               /* given back already */
        fm1_irq_on();
        bt.on = bt.wait = 0;
        return;
    }
    if (bt.wait) {                                      /* still the project's release */
        fm1_irq_on();
        return;
    }
    t = &trk[loan.k];
    ms = fm1_ms - bt.t0;
    if (bt.held && (ms >= BT_HOLD_MS || song.playing)) {
        trk_note_off(t, BT_PHRASE[bt.held - 1u].note);
        bt.held = 0;
    }
    fm1_irq_on();
    for (i = 0; i < NVOICE; i++)
        any |= t->v[i].active;
    if (song.playing || (!bt.held && (!any || ms >= BT_END_MS))) {
        loan_end();
        bt.on = 0;
    }
}
