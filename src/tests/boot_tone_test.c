/* SPDX-License-Identifier: GPL-3.0-only */
/* SiZhu's power-on sound (firmware/src/boot_tone.c) through the web emulator's boot, which follows main.c: the notes,
 * the letters, HOME, the lent track given back unchanged, every early end, the gates. Each case runs in its own
 * process (a fresh device). */
#include "../web/emu/felucca_web.c"
#include <sys/wait.h>

static int fails;
#define CHECK(c, ...) do { if (!(c)) { printf("FAIL %s:%d: ", __FILE__, __LINE__); printf(__VA_ARGS__); \
    printf("\n"); fails++; } } while (0)

static float peak;
static void run_ms(uint32_t ms)                 /* the device for ms milliseconds, its audio rendered */
{
    uint32_t n = ms * 441u / 10u, k, i;
    while (n) {
        k = n > 441u ? 441u : n;
        web_render(k);
        for (i = 0; i < k; i++) {
            float a = out_l[i] < 0 ? -out_l[i] : out_l[i];
            if (a > peak) peak = a;
        }
        n -= k;
    }
}

static uint32_t since;                          /* fm1_ms at power-on */
static void boot(int tone)
{
    web_nor_erase();
    web_master(820);
    web_boot_tone((uint32_t)tone);
    web_boot();
    since = fm1_ms;
}
static uint32_t now(void) { return fm1_ms - since; }
static void run_to(uint32_t ms) { if (now() < ms) run_ms(ms - now()); }

static int held_velocity(const track_t *t, uint32_t note)
{
    for (unsigned i = 0; i < NVOICE; i++)
        if (t->v[i].active && t->v[i].gate && t->v[i].note == note) return t->v[i].vel;
    return 0;
}
static int voice_act(const track_t *t, uint32_t note)
{
    for (unsigned i = 0; i < NVOICE; i++)
        if (t->v[i].active && t->v[i].note == note) return 1;
    return 0;
}
static int voices(const track_t *t)
{
    int n = 0;
    for (unsigned i = 0; i < NVOICE; i++) n += t->v[i].active != 0;
    return n;
}
static int letter_shown(unsigned i)             /* a pixel of letter i's cell that is not the background */
{
    uint16_t bg = web_fb[100 * 240 + 5];
    for (unsigned y = 96; y < 120; y++)
        for (unsigned x = 70 + 20 * i; x < 90 + 20 * i; x++)
            if (web_fb[y * 240 + x] != bg) return 1;
    return 0;
}

static int16_t own[P_COUNT];
static uint8_t own_eng, own_preset, own_user;
static void keep_own(void)                      /* the lent track's own sound, as the loan keeps it */
{
    memcpy(own, loan_p, sizeof own);
    own_eng = loan.eng; own_preset = loan.preset; own_user = loan.user;
}
static int is_own(const track_t *t)
{
    return !memcmp(t->p, own, sizeof own) && t->eng_req == own_eng && t->preset == own_preset && t->user == own_user;
}

/* a clean boot: the notes, the letters with the strings, HOME without the lent track, the track back as it was */
static void clean_boot(void)
{
    static const unsigned at[] = {0, 80, 160, 350, 420};
    static const unsigned notes[] = {69, 71, 74, 76, 74};
    static const unsigned velocities[] = {75, 62, 86, 42, 99};
    boot(1);
    CHECK(boot_motion && loan.k == 3u, "the loan: motion %u, track %u", boot_motion, loan.k);
    keep_own();
    track_t *t = &trk[3];
    CHECK(t->eng_req == ENGI_SIZHU && t->preset == BT_PRESET && !t->p[P_E6] && t->p[P_REL] == 54 &&
          !t->p[P_MUTE] && t->p[P_LEVEL] == TP[P_LEVEL].def, "the power-on sound's values");
    for (unsigned i = 0; i < 5u; i++) {
        if (i) {
            run_to(at[i] - 5u);
            CHECK(held_velocity(t, notes[i - 1]), "previous note held before pluck %u", i);
        }
        CHECK(!letter_shown(i), "letter %u before its pluck", i);
        run_to(at[i] + 15u);
        CHECK(letter_shown(i) && held_velocity(t, notes[i]) == velocities[i],
              "letter %u with note %u at velocity %u", i, notes[i], velocities[i]);
        if (i) CHECK(!held_velocity(t, notes[i - 1]), "previous note released at pluck %u", i);
    }
    run_to(700);                                        /* (the splash ends BT_SPLASH_MS after the note) */
    CHECK(ui.home && sz_lead(t) < 0 && !sz_sounding(), "HOME shows the lent track");
    CHECK(loan.k == 3u && held_velocity(t, 74), "still ringing at 0.7 s");
    run_to(870);
    CHECK(!held_velocity(t, 74), "last D5 released");
    CHECK(peak > 0.02f, "the sound is heard: peak %.3f", peak);
    run_to(BT_END_MS + 100u);
    CHECK(loan.k == 0xFFu && !bt.on, "given back by %u ms", BT_END_MS + 100u);
    CHECK(is_own(t), "track 4's sound and mix as before");
    CHECK(!voices(t), "no voice left on track 4");
}

/* the project after the sound, as after a boot without it: the same signature and flash writes at 15 s */
static void project_same(int tone, uint32_t *sig, uint32_t *writes)
{
    boot(tone);
    run_to(15000);
    *sig = autosave_sig();
    *writes = web_flash_writes_count();
}

/* a key on track 1 during the ring: the panel's first input gives the track back before the UI acts */
static void key_ends(void)
{
    boot(1);
    keep_own();
    run_to(800);
    web_keys(1u << 12);                                 /* F4, on the selected track 1 */
    run_ms(20);
    CHECK(loan.k == 0xFFu, "a key gives the track back");
    CHECK(is_own(&trk[3]), "track 4 as before after a key");
    run_ms(10);
    CHECK(!voice_act(&trk[3], 74), "the power-on note faded after a key");
    CHECK(voices(&trk[0]) > 0, "the key plays track 1");
    web_keys(0);
}

/* a MIDI note on the lent track: its own sound plays it, the power-on note fades first */
static void midi_ends(void)
{
    boot(1);
    keep_own();
    run_to(200);                                        /* before the E5 and the second D5 */
    web_midi(0x93, 62, 100);                            /* track 4 hears channel 4 */
    run_ms(6);
    CHECK(loan.k == 0xFFu, "MIDI IN gives the track back");
    CHECK(is_own(&trk[3]), "track 4 as before after MIDI IN");
    run_ms(15);
    CHECK(!voice_act(&trk[3], 74), "the power-on note faded after MIDI IN");
    run_to(500);
    CHECK(!voice_act(&trk[3], 76) && !voice_act(&trk[3], 74), "no more plucks after MIDI IN");
    CHECK(voice_act(&trk[3], 62) && trk[3].engine == own_eng && trk[3].p[P_E0] == own[P_E0],
          "the MIDI note plays with track 4's own sound");
}

/* MIDI IN under the splash, before the note: the track back, the name still shown */
static void midi_first(void)
{
    boot(1);
    keep_own();
    web_midi(0x90, 60, 90);                             /* track 1, at once */
    run_to(400);
    CHECK(loan.k == 0xFFu && !bt.wait, "MIDI IN before the note gives the track back");
    CHECK(is_own(&trk[3]) && !voices(&trk[3]), "no power-on note after an early MIDI IN");
    for (unsigned i = 0; i < 5u; i++) CHECK(letter_shown(i), "early MIDI IN: letter %u", i);
}

/* a note of the UI on the lent track once the ring has died away: the track's own VOICE mode, not the loan's */
static void mono_own(void)
{
    track_t *t = &trk[3];
    boot(1);
    run_to(800);
    CHECK(loan.k == 3u && t->engine == ENGI_SIZHU, "the loan is on track 4");
    loan.eng = ENGI_SIZHU;
    loan_p[P_VOICE] = V_MONO;
    for (unsigned i = 0; i < NVOICE; i++) {
        t->v[i].active = t->v[i].gate = t->v[i].stage = 0;
    }
    trk_note_on(t, 62, 100);
    trk_note_on(t, 65, 100);
    CHECK(loan.k == 0xFFu && t->p[P_VOICE] == V_MONO, "a note gives the track back");
    unsigned held = 0;
    for (unsigned i = 0; i < NVOICE; i++) held += t->v[i].active && t->v[i].gate;
    CHECK(held == 1u, "MONO: one voice for two keys (%u)", held);
}

/* a knob during the ring: the loan ends before its turn acts (panel_enc) */
static void knob_ends(void)
{
    boot(1);
    keep_own();
    run_to(800);
    web_enc(EN_ALGO, 3);                                /* ALGORITHM: the track, T1 -> T4, the lent one */
    run_ms(20);
    CHECK(loan.k == 0xFFu, "a knob gives the track back");
    CHECK(is_own(&trk[3]), "track 4 as before after a knob");
}

/* a sequencer start in the audio ISR (MIDI Start, the count-in): the track back before motion_begin copies it */
static void start_ends(void)
{
    boot(1);
    keep_own();
    run_to(700);
    seq_start();
    CHECK(loan.k == 0xFFu && is_own(&trk[3]), "seq_start gives the track back first");
    seq_stop();
    boot_tone_off = 0;
    boot_motion = 1;
    song.sel = 3;                                       /* track 4 selected: track 3 is lent */
    run_ms(20);
    memcpy(own, trk[2].p, sizeof own);
    own_eng = trk[2].eng_req; own_preset = trk[2].preset; own_user = trk[2].user;
    boot_tone_start();
    CHECK(loan.k == 2u, "track 4 selected: track 3 lent (%u)", loan.k);
    run_ms(BT_END_MS + 200u);
    CHECK(loan.k == 0xFFu && is_own(&trk[2]), "track 3 back as before");
}

/* PLAY (here the transport, as an external start) during the ring: the note let go, the track back */
static void play_ends(void)
{
    boot(1);
    keep_own();
    run_to(800);
    transport_req = 1;
    run_ms(40);
    CHECK(song.playing && loan.k == 0xFFu, "PLAY gives the track back");
    CHECK(is_own(&trk[3]), "track 4 as before after PLAY");
}

/* a project load during the ring: the loaded sound stays (no later give-back over it) */
static void load_ends(void)
{
    boot(1);
    run_to(200);
    project_capture(&proj_scratch);
    memcpy(proj_scratch.t[3].p, loan_p, sizeof loan_p);  /* the track's own sound, with one change */
    proj_scratch.t[3].engine = loan.eng;
    proj_scratch.t[3].preset = loan.preset;
    proj_scratch.t[3].p[P_LEVEL] = 77;
    proj_scratch.sum = proj_sum(&proj_scratch);
    CHECK(!project_restore_runtime(&proj_scratch), "the load");
    CHECK(loan.k == 0xFFu, "a load gives the track back");
    run_to(BT_END_MS + 500u);
    CHECK(trk[3].p[P_LEVEL] == 77 && trk[3].p[P_REL] == proj_scratch.t[3].p[P_REL],
          "the loaded track 4 stays: level %d", trk[3].p[P_LEVEL]);
}

/* the gates: MENU > ANIM OFF, a crash, the panel setup, the simulator's default */
static void gates(void)
{
    boot(0);                                            /* the simulator's default: no sound, the name at once */
    CHECK(loan.k == 0xFFu && !bt.on, "web_boot_tone(0): no sound");
    for (unsigned i = 0; i < 5u; i++) CHECK(letter_shown(i), "web_boot_tone(0): letter %u at once", i);
    run_to(500);
    boot_tone_off = 0;
    ui_prefs |= PREF_ANIM_OFF;
    boot_check();
    CHECK(boot_clean && !boot_motion && !boot_tone_wanted(), "ANIM OFF: no motion");
    boot_tone_start();
    CHECK(loan.k == 0xFFu, "ANIM OFF: no sound");
    ui_prefs &= ~PREF_ANIM_OFF;
    fm1_crash.magic = FM1_CRASH_MAGIC;
    fm1_crash.count = crash_seen + 1u;
    boot_check();
    CHECK(!boot_clean && !boot_motion, "after a crash: no motion");
    boot_tone_start();
    CHECK(loan.k == 0xFFu, "after a crash: no sound");
}

/* the letters drawn one by one end as the splash draws them all */
static void letters_exact(void)
{
    static uint16_t full[240 * 24];
    boot(0);
    draw_splash(1);
    memcpy(full, web_fb + 96 * 240, sizeof full);
    draw_splash(0);
    for (unsigned i = 0; i < 5u; i++) CHECK(!letter_shown(i), "draw_splash(0): letter %u", i);
    for (unsigned i = 0; i < 5u; i++) splash_letter(i, T_THEME);
    CHECK(!memcmp(full, web_fb + 96 * 240, sizeof full), "splash_letter: the splash's own pixels");
}

static int child(void (*f)(void))
{
    fflush(stdout);
    pid_t pid = fork();
    if (!pid) {
        f();
        fflush(stdout);
        _exit(fails ? 1 : 0);
    }
    int st = 0;
    waitpid(pid, &st, 0);
    return WIFEXITED(st) && !WEXITSTATUS(st);
}

int main(void)
{
    static void (*const cases[])(void) = {clean_boot, key_ends, midi_ends, midi_first, mono_own, knob_ends, start_ends,
                                                play_ends, load_ends, gates, letters_exact};
    static const char *const names[] = {"clean boot", "a key", "MIDI IN", "MIDI IN first", "a MONO track's own mode", "a knob",
                                                "a sequencer start, track 3", "PLAY", "a load", "the gates",
                                                "the letters"};
    int bad = 0;
    for (unsigned i = 0; i < sizeof cases / sizeof cases[0]; i++)
        if (!child(cases[i])) { printf("FAIL boot tone: %s\n", names[i]); bad++; }
    {
        int fd[2];
        uint32_t r[2][2];
        for (int tone = 0; tone < 2; tone++) {
            if (pipe(fd)) return 1;
            fflush(stdout);
            pid_t pid = fork();
            if (!pid) {
                uint32_t v[2];
                project_same(tone, &v[0], &v[1]);
                if (write(fd[1], v, sizeof v) != (ssize_t)sizeof v) _exit(1);
                _exit(0);
            }
            close(fd[1]);
            if (read(fd[0], r[tone], sizeof r[tone]) != (ssize_t)sizeof r[tone]) r[tone][0] = r[tone][1] = 1u;
            close(fd[0]);
            waitpid(pid, 0, 0);
        }
        if (r[0][0] != r[1][0] || r[0][1] != r[1][1]) {
            printf("FAIL boot tone: the project at 15 s differs (sig %08x/%08x, flash writes %u/%u)\n",
                   r[0][0], r[1][0], r[0][1], r[1][1]);
            bad++;
        }
    }
    printf("boot tone: %s\n", bad ? "FAIL" : "all passed");
    return bad != 0;
}
