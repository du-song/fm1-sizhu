/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * USB DISK (SiZhu): the USB port's mode and the stick's MIDI and WAV files (usb_stick.c). A page
 * of SAVE's, after PROJECT (params.c PAGES, GR_STICK): the page's header and footer as any page's (ui_draw.c), its
 * band between them drawn here (stick_page_body); ui_input.c gives it SELECT, K1..4 and OCT+ / OCT- (stick_here).
 *   row 0     USB PORT: COMPUTER or STICK (OCT+ switches; never saved: every power-on is COMPUTER)
 *   row 1     REPEAT, while the port is STICK: OFF, FILE, FOLDER (midi_player.c; RAM only: OFF at power-on)
 *   row 2     DETAILS, while the port is STICK: the BSP's counters, packet timing and the stick's last start, step by
 *             step (usb_drive_counts, _timing, _trace), and the player's reader, for a report from the FM-1 itself
 *   row 3     TRACKS, while a stick is ready and DETAILS closed: each track FILE (the file's channels) or PATTERN
 *             (its own pattern, with the sequencer the file leads); KNOB 1..4 set them from any row (right:
 *             PATTERN, left: FILE). During playback the change takes effect on the next beat.
 *   row 4     DRUMS, likewise: ON plays the file's channel 10 on the kit, OFF never (OCT+ switches)
 *   then      FIRST PAGE (on a later page), the folder's folders and MIDI files, NEXT PAGE (more after this page)
 * SELECT moves, PRESETS changes the sound. OCT+ switches the port / REPEAT / DRUMS, opens a folder or plays a file
 * (midi_player.c; OCT+ on the file playing stops it), OCT- goes up a folder (at the top: nothing). DRUMS
 * stays fixed while a file plays (it chose its channels at its start). Another page or HOME: the port stays as it
 * is and the file plays on (PLAY stops it).
 * Names are drawn in ASCII: the screen's bytes 0x80 and up are SiZhu's Han glyphs (gfx.c sz_han), so each other
 * character of a UTF-8 name shows as "?" (stick_show).
 * The page has its own status line (a play's time and bar, a file that did not play); the stick's news is a message
 * too (stick_ui_tick), as on any page. Included by felucca.c with SIZHU_STICK, after ui_draw.c, before ui_input.c. */
#define SU_ROW0 46                              /* the first list row's y */
#define SU_ROWS 8u                              /* list rows shown */
#define SU_SPLIT 148                            /* the two canvas bands: 24..148, 148..Y_FOOT (the footer's) */
#define SU_KEYS_Y 185                           /* the key hints, above the footer */

enum { SUR_PORT, SUR_REPEAT, SUR_DETAILS, SUR_TRACKS, SUR_DRUMS, SUR_FIRST, SUR_DIR, SUR_FILE, SUR_NEXT };
#define SU_DIAG_HEAD 10u                        /* DETAILS: its lines before the trace's */
#define SU_DIAG_Y (SU_ROW0 + 3 * 17 + 6)        /* .. the first one's y, 14 px apart */
#define SU_DIAG_N ((uint32_t)(SU_KEYS_Y - 4 - SU_DIAG_Y) / 14u)

static struct {
    uint16_t cur;                               /* the row picked */
    uint8_t news;                               /* the last news (stick_news), for the notes */
    uint8_t want;                               /* 1: list the folder at the next tick (a stick found, the page opened) */
    char result[40];                            /* a read's result, on the status line until the cursor moves */
    uint8_t diag;                               /* 1: DETAILS shown in place of the list */
    uint16_t scroll;                            /* DETAILS: its first line shown */
} su;
static uint32_t su_tm[16];                       /* the packet timing when DETAILS opened (usb_drive_timing clears it) */
static const char *su_why(int why);
static char su_from[STK_PATH] STK_POOL;          /* the folder left by OCT- (its row picked once listed) */

static void stick_show(const char *s, char *d, uint32_t cap)   /* a name as the screen can draw it */
{
    uint32_t n = 0;
    while (*s && n + 1u < cap) {
        uint8_t c = (uint8_t)*s++;
        if (c >= 0x80u) {                       /* a UTF-8 character: its lead byte, the rest skipped */
            while (((uint8_t)*s & 0xC0u) == 0x80u)
                s++;
            c = '?';
        } else if (c < 0x20u || c == 0x7Fu) {
            c = '?';
        }
        d[n++] = (char)c;
    }
    d[n] = 0;
}

static uint32_t su_top(void)                    /* USB PORT; REPEAT, DETAILS on STICK; TRACKS, DRUMS with a stick */
{
    return !stick_port_on() ? 1u : !su.diag && stick_state() == STK_READY ? 5u : 3u;
}
static int stick_here(void) { return !ui.home && !ui.menu && cur_page()->graph == GR_STICK; }   /* the page is shown */
static uint32_t su_first_entry(void) { return su_top() + (stick_page() ? 1u : 0u); }
static int su_listing(void) { return !su.diag && stick_state() == STK_READY && stick_listed(); }
static uint32_t su_rows(void)                   /* the page's rows */
{
    if (!su_listing())
        return su_top();
    return su_first_entry() + stick_count() + (stick_more() ? 1u : 0u);
}
static uint32_t su_kind(uint32_t k, uint32_t *entry)
{
    uint32_t f = su_first_entry();
    *entry = 0;
    if (!k)
        return SUR_PORT;
    if (k == 1u && stick_port_on())
        return SUR_REPEAT;
    if (k == 2u && stick_port_on())
        return SUR_DETAILS;
    if (k == 3u && su_top() == 5u)
        return SUR_TRACKS;
    if (k == 4u && su_top() == 5u)
        return SUR_DRUMS;
    if (stick_page() && k == f - 1u)
        return SUR_FIRST;
    if (k - f < stick_count()) {
        *entry = k - f;
        return stick_is_dir(*entry) ? SUR_DIR : SUR_FILE;
    }
    return SUR_NEXT;
}

static const char *stick_word(int state)        /* the stick's state in a word (DETAILS) */
{
    switch (state) {
    case STK_LOOKING: return "LOOKING";
    case STK_READY: return "READY";
    case STK_NOFS: return "NO FAT";
    }
    return "OFF";
}

static void su_cat(char *b, uint32_t cap, const char *s) { uint32_t n = str_len(b); str_cpy(b + n, s, cap - n); }
static void su_cat_int(char *b, uint32_t cap, uint32_t v)
{
    char t[12];
    fmt_int(t, (int32_t)v);
    su_cat(b, cap, t);
}
static void su_cat_hex(char *b, uint32_t cap, uint32_t v, uint32_t digits)
{
    char t[9];
    uint32_t i;
    for (i = 0; i < digits; i++)
        t[i] = "0123456789ABCDEF"[(v >> (4u * (digits - 1u - i))) & 15u];
    t[digits] = 0;
    su_cat(b, cap, t);
}
static uint32_t su_diag_n(void)                 /* DETAILS: its lines */
{
    const uint32_t *ev;
    return SU_DIAG_HEAD + stick_trace(&ev);
}
static void su_diag_line(uint32_t i, char *b, uint32_t cap)   /* DETAILS: line i */
{
    static const char *const WHO[3] = {"MAIN LOOP", "INTERRUPT", "MAIN LOOP, NO IRQ"};
    uint32_t c[6];
    const uint32_t *ev;
    char d[32];
    b[0] = 0;
    stick_counts(c);
    switch (i) {
    case 0:
        stick_show(stick_device(), d, sizeof d);
        su_cat(b, cap, "DEVICE ");
        su_cat(b, cap, d[0] ? d : "-");
        return;
    case 1:
        su_cat(b, cap, "SECTORS ");
        su_cat_int(b, cap, stick_sectors());
        su_cat(b, cap, "  ");
        su_cat(b, cap, stick_word(stick_state()));
        return;
    case 2:
        su_cat(b, cap, "CMDS ");
        su_cat_int(b, cap, c[0]);
        su_cat(b, cap, "  RETRIES ");
        su_cat_int(b, cap, c[1]);
        su_cat(b, cap, "  RESETS ");
        su_cat_int(b, cap, c[2]);
        return;
    case 3:
        su_cat(b, cap, "STALLS ");
        su_cat_int(b, cap, c[3]);
        su_cat(b, cap, "  TIMEOUTS ");
        su_cat_int(b, cap, c[4]);
        su_cat(b, cap, "  SENSE ");
        su_cat_hex(b, cap, c[5], 6);
        return;
    case 4:
        su_cat(b, cap, "PACKETS ");
        su_cat_int(b, cap, su_tm[0]);
        su_cat(b, cap, " BY ");
        su_cat(b, cap, WHO[su_tm[6] < 3u ? su_tm[6] : 0u]);
        su_cat(b, cap, "  IRQS ");
        su_cat_int(b, cap, su_tm[7]);
        return;
    case 7:                                     /* the player's reader (midi_player.c) */
        su_cat(b, cap, "PLAYER WAITS ");
        su_cat_int(b, cap, mp_under);
        su_cat(b, cap, "  LEAD ");
        if (mp_low_ms != 0xFFFFFFFFu)
            su_cat_int(b, cap, mp_low_ms), su_cat(b, cap, " MS");
        else
            su_cat(b, cap, "-");
        return;
    case 8:
        su_cat(b, cap, "LONGEST PASS ");
        su_cat_int(b, cap, mp_gap_ms);
        su_cat(b, cap, " MS  READS ");
        su_cat_int(b, cap, mp_reads);
        return;
    case 9:
        su_cat(b, cap, "TRACKS ");
        su_cat_int(b, cap, mp_ntrk);
        if (mp_skipped)
            su_cat(b, cap, " +"), su_cat_int(b, cap, mp_skipped);
        su_cat(b, cap, "  CH ");
        {
            uint32_t k;
            for (k = 0; k < NTRK; k++) {
                su_cat(b, cap, k ? "," : "");
                if (mp_chan[k] == MP_NONE)
                    su_cat(b, cap, "-");
                else
                    su_cat_int(b, cap, mp_chan[k] + 1u);
            }
        }
        return;
    case 5:
    case 6: {
        static const char *const W[8] = {"<60US ", " <80 ", " <100 ", " <150 ", "<300US ", " <1MS ", " <3MS ", " MORE "};
        uint32_t k;
        for (k = (i - 5u) * 4u; k < (i - 5u) * 4u + 4u; k++) {
            su_cat(b, cap, W[k]);
            su_cat_int(b, cap, su_tm[8u + k]);
        }
        return;
    }
    }
    i -= SU_DIAG_HEAD;
    if (i < stick_trace(&ev)) {                 /* the last start's events: two words each (usb_host.c usb_drive_trace) */
        su_cat(b, cap, "T");
        su_cat_int(b, cap, i);
        su_cat(b, cap, " ");
        su_cat_hex(b, cap, ev[2u * i], 8);
        su_cat(b, cap, " ");
        su_cat_hex(b, cap, ev[2u * i + 1u], 8);
    }
}

static void su_list(int find)                   /* the folder listed now; find: su_from's row picked */
{
    uint32_t k;
    int r = stick_list();
    su.want = 0;
    su.cur = (uint16_t)(stick_count() ? su_first_entry() : 0u);
    if (r) {
        str_cpy(su.result, "COULD NOT READ THE FOLDER", sizeof su.result);
    } else if (find) {
        for (k = 0; k < stick_count(); k++)
            if (stick_is_dir(k) && str_eq(stick_name(k), su_from)) {
                su.cur = (uint16_t)(su_first_entry() + k);
                break;
            }
    }
    ui.force = 1;
}

#include "ui_wav.c"

/* the main loop, every pass (main.c, after stick_poll): the news, and the list of a stick just found */
static void stick_ui_tick(void)
{
    static const char *const SAY[] = {0, 0, "DISK READY", "DISK: NOT FAT/EXFAT", "DISK DID NOT START",
                                      "DISK REMOVED", "USB MIDI DEVICE", "NOT A USB DISK", "LOW-SPEED DEVICE", 0};
    int n = stick_news();
    if (n) {
        su.news = (uint8_t)n;
        su.result[0] = 0;
        if (n == STKN_READY)
            su.want = 1, su.cur = 0;
        if (n == STKN_GONE || n == STKN_LOOKING)
            su.cur = 0;
        if (!ui.menu && n < (int)(sizeof SAY / sizeof SAY[0]) && SAY[n])
            ui_message(SAY[n]);
        ui.force = 1;
    }
    {
        static uint8_t was;                     /* the page shown at the last tick */
        uint8_t here = (uint8_t)stick_here();
        if (here && !was) {                     /* the page entered: a stick ready and not listed is listed */
            su.result[0] = 0;
            su.diag = 0;
            if (stick_state() == STK_READY && !stick_listed())
                su.want = 1;
        }
        was = here;
        if (here && su.want && stick_state() == STK_READY)
            su_list(0);
    }
    if (wav.edit && !stick_here())
        wav_close();
    if (wav.open) {
        const char *err = wav_poll();
        if (err) {
            str_cpy(su.result, err, sizeof su.result);
            ui.force = 1;
        }
    }
    if (mp_moved) {                              /* the player set or gave back the tracks' sounds */
        mp_moved = 0;
        sync_reload = 1;
        ui.force = 1;
    }
    if (!mp_busy() && mp_why != MPE_NONE) {    /* a file stopped by itself: the end, the stick, an error */
        const char *w = su_why(mp_take_why());
        if (w && stick_here())
            str_cpy(su.result, w, sizeof su.result);
        else if (w && !ui.menu)
            ui_message(w);
        ui.force = 1;
    }
}

static const char *const SU_REPEAT[MPR_N] = {"OFF", "FILE", "FOLDER"};

static const char *su_why(int why)              /* why a file stopped or did not start (midi_player.c MPE_*) */
{
    switch (why) {
    case MPE_READ: return "READ ERROR: STOPPED";
    case MPE_NOTMIDI: return "NOT A STANDARD MIDI FILE";
    case MPE_FORMAT2: return "MIDI FORMAT 2: NOT PLAYED";
    case MPE_SMPTE: return "SMPTE TIME: NOT PLAYED";
    case MPE_EMPTY: return "NO NOTES IN THE FILE";
    case MPE_GONE: return "DISK REMOVED: STOPPED";
    case MPE_SEQ: return "THE SEQUENCER STARTED";
    case MPE_NOFILE: return "COULD NOT OPEN THE FILE";
    case MPE_END: return "END OF THE FILE";
    case MPE_HALT: return "THE SEQUENCER STOPPED";
    }
    return 0;
}

static void su_play(uint32_t entry)             /* OCT+ on a file: it plays, or (the one playing) stops */
{
    const char *w;
    if (stk_is_wav(stick_name(entry))) {
        if (wav_playing(stick_folder(), stick_name(entry))) {
            wav_close();
            return;
        }
        w = wav_open(stick_folder(), stick_name(entry), 0);
        if (!w && !wav_start())
            w = "WAV READ ERROR";
        if (w)
            str_cpy(su.result, w, sizeof su.result);
        return;
    }
    wav_close();
    if (mp_playing(stick_folder(), stick_name(entry))) {
        mp_stop(MPE_STOP);
        mp_take_why();
        return;
    }
    if (mp_play(stick_folder(), stick_name(entry)) != MPE_NONE && (w = su_why(mp_take_why())) != 0)
        str_cpy(su.result, w, sizeof su.result);
}

static void su_tracks(char *b, uint32_t cap)     /* TRACKS' value: "FILE 1 2 3  PATTERN 4" */
{
    uint32_t pat, k;
    b[0] = 0;
    if (song.g[G_CLOCK] || (mp_on && !mp_clock)) {
        str_cpy(b, song.g[G_CLOCK] ? "ALL FILE (CLK IS EXT)" : "ALL FILE (RESTART FILE)", cap);
        return;
    }
    for (pat = 0; pat < 2u; pat++) {
        int any = 0;
        for (k = 0; k < NTRK; k++)
            if (((mp_pat >> k) & 1u) == pat) {
                if (!any)
                    su_cat(b, cap, pat ? (b[0] ? "  PATTERN" : "PATTERN") : "FILE");
                any = 1;
                su_cat(b, cap, " ");
                su_cat_int(b, cap, k + 1u);
            }
    }
}

static void su_route(uint32_t k, int32_t s)     /* track k FILE (left) or PATTERN (right) */
{
    uint32_t was = mp_pat;
    char m[24];
    if (wav.edit) {
        su_wav_turn(k, s);
        return;
    }
    if (stick_state() != STK_READY)
        return;
    if (song.g[G_CLOCK] || (mp_on && !mp_clock)) {
        ui_message(song.g[G_CLOCK] ? "CLK IS EXT: ALL FILE" : "RESTART FILE FOR TRKS");
        return;
    }
    mp_pat = (uint8_t)(s > 0 ? mp_pat | 1u << k : mp_pat & ~(1u << k));
    if (mp_pat == was)
        return;
    su.result[0] = 0;
    str_cpy(m, "TRACK ", sizeof m);
    su_cat_int(m, sizeof m, k + 1u);
    su_cat(m, sizeof m, s > 0 ? ": PATTERN" : ": FILE");
    ui_message(m);
    ui.force = 1;
}

static uint32_t su_pending(void)
{
    return mp_on && mp_clock && !song.g[G_CLOCK] ? (mp_pat ^ ~mp_files) & 15u : 0u;
}

static void stick_page_input(int32_t s, uint32_t up, uint32_t dn)
{
    uint32_t n, entry, kind;
    if (wav.edit) {
        su_wav_input(s, up, dn);
        return;
    }
    if (su.diag) {                               /* DETAILS: SELECT scrolls, OCT+ or OCT- closes it */
        uint32_t lines = su_diag_n();
        if (s)
            su.scroll = (uint16_t)clamp((int32_t)su.scroll + s, 0,
                                        lines > SU_DIAG_N ? (int32_t)(lines - SU_DIAG_N) : 0);
        if (up || dn || !stick_port_on())
            su.diag = 0;
        ui.force = 1;
        return;
    }
    n = su_rows();
    if (s) {
        su.cur = (uint16_t)clamp((int32_t)su.cur + s, 0, (int32_t)n - 1);
        su.result[0] = 0;
    }
    if (su.cur >= n)
        su.cur = (uint16_t)(n - 1u);
    if (dn) {                                    /* OCT-: up a folder, or back to the tabs */
        const char *f = stick_folder();
        uint32_t a = str_len(f), i = a;
        su.result[0] = 0;
        if (stick_state() == STK_READY && a) {  /* (at the top: nothing) */
            while (i && f[i - 1u] != '/')
                i--;
            str_cpy(su_from, f + i, sizeof su_from);
            stick_up();
            su_list(1);
        }
        ui.force = 1;
        return;
    }
    if (!up)
        return;
    kind = su_kind(su.cur, &entry);
    su.result[0] = 0;
    switch (kind) {
    case SUR_PORT:
        stick_port(!stick_port_on());
        su.news = 0;
        break;
    case SUR_REPEAT:
        mp_repeat = (uint8_t)((mp_repeat + 1u) % MPR_N);
        break;
    case SUR_TRACKS:                             /* (KNOB 1..4 set them) */
        break;
    case SUR_DRUMS:
        if (mp_busy())
            str_cpy(su.result, "STOP THE FILE TO CHANGE", sizeof su.result);
        else
            mp_nodrums = (uint8_t)!mp_nodrums;
        break;
    case SUR_DETAILS:
        stick_timing(su_tm);
        su.diag = 1;
        su.scroll = 0;
        break;
    case SUR_FIRST:
        su_list(0);
        break;
    case SUR_NEXT:
        if (!stick_next())
            su.cur = (uint16_t)su_first_entry();
        break;
    case SUR_DIR:
        if (stick_enter(entry))
            su_list(0);
        else
            str_cpy(su.result, "FOLDER TOO DEEP", sizeof su.result);
        break;
    default:
        su_play(entry);
        break;
    }
    ui.force = 1;
}

static uint32_t stick_page_sig(void)            /* stick_page_body: redraw when it changes */
{
    uint32_t h = stick_state() * 7u + stick_port_on() * 3u + su.cur * 131u + stick_count() * 8191u + stick_more() * 127u +
                 stick_page() * 524287u + su.news * 31u + (uint32_t)stick_listed() * 65537u + su.diag * 92821u +
                 su.scroll * 2053u + mp_repeat * 37u + (uint32_t)mp_busy() * 7919u + mp_seconds() * 104729u +
                 mp_bar_now() * 1299709u + mp_pat * 524309u + su_pending() * 8191u + mp_nodrums * 13u + (uint32_t)song.g[G_CLOCK] * 15485863u;
    const char *p;
    for (p = su.result; *p; p++)
        h = h * 33u + (uint8_t)*p;
    for (p = stick_folder(); *p; p++)
        h = h * 33u + (uint8_t)*p;
    if (wav.edit)
        h += 173u + wav.scanned / 4096u + wav_rd / 2205u +
             (wav.scanned == wav.end - wav.start ? 10007u : 0u);
    if (wav_running)
        h += 131071u + wav_rd / FS;
    if (mp_busy() || wav_running)
        for (p = mp_name; *p; p++)
            h = h * 33u + (uint8_t)*p;
    if (su.diag)
        h += mp_under * 3u + mp_reads * 5u + mp_gap_ms * 11u;
    return h;
}

static void su_status(char *b, uint32_t cap)    /* the line under the header */
{
    if (su.result[0]) {
        str_cpy(b, su.result, cap);
        return;
    }
    if (su_pending()) {
        str_cpy(b, "NEXT BEAT  ", cap);
        su_tracks(b + str_len(b), cap - str_len(b));
        return;
    }
    if (mp_busy() || wav_running) {
        uint32_t t = wav_running ? wav_rd / FS : mp_seconds();
        char d[8];
        b[0] = 0;
        su_cat(b, cap, "> ");
        su_cat_int(b, cap, t / 60u);
        su_cat(b, cap, ":");
        fmt_int(d, (int32_t)(t % 60u + 100u));
        su_cat(b, cap, d + 1);
        if (mp_bar_now()) {
            su_cat(b, cap, "  BAR ");
            su_cat_int(b, cap, mp_bar_now());
        }
        su_cat(b, cap, "  ");
        stick_show(mp_name, b + str_len(b), cap - str_len(b));
        return;
    }
    switch (stick_state()) {
    case STK_OFF: str_cpy(b, "THE PORT IS FOR THE COMPUTER", cap); return;
    case STK_LOOKING: str_cpy(b, "LOOKING FOR A DISK", cap); return;
    case STK_NOFS: str_cpy(b, "NO FAT32 OR EXFAT ON THE DISK", cap); return;
    }
    if (stick_folder()[0]) {                     /* in a folder: its path */
        b[0] = '/';
        stick_show(stick_folder(), b + 1, cap - 1u);
        return;
    }
    {
        char gb[12];
        uint32_t mb = stick_mb();
        stick_show(stick_device(), b, cap);
        if (mb >= 1024u)
            fmt_fix(gb, (int32_t)(mb * 10u / 1024u), 1), str_cpy(gb + str_len(gb), " GB", 4);
        else
            fmt_int(gb, (int32_t)mb), str_cpy(gb + str_len(gb), " MB", 4);
        if (str_len(b) + str_len(gb) + 2u < cap) {
            str_cpy(b + str_len(b), "  ", cap - str_len(b));
            str_cpy(b + str_len(b), gb, cap - str_len(b));
        }
    }
}

static void su_notes(int32_t y)                 /* below the port row while there is no list */
{
    static const char *const OFF[] = {"SET THE PORT TO DISK TO PLAY", "MIDI AND WAV FROM A USB DISK.",
                                      "THE COMPUTER CANNOT SEE THE", "FM-1 WHILE IT IS SET.",
                                      "THE DISK NEEDS POWER: AN OTG", "Y CABLE WITH A CHARGER, OR A", "POWERED HUB.", 0};
    static const char *const LOOK[] = {"PLUG IN A DISK (FAT32 OR EXFAT)", "WITH POWER: AN OTG Y CABLE WITH",
                                       "A CHARGER, OR A POWERED HUB.", 0};
    static const char *const NOFS[] = {"FORMAT THE DISK ON A COMPUTER", "AS FAT32 OR EXFAT, WITH THE",
                                       "MASTER BOOT RECORD SCHEME.", 0};   /* (GPT: FatFs FF_LBA64 0) */
    static const char *const EMPTY[] = {"NO FOLDERS, MIDI OR WAV FILES.", 0};
    const char *const *t = OFF;
    const char *news = 0;
    switch (stick_state()) {
    case STK_LOOKING:
        t = LOOK;
        news = su.news == STKN_REFUSED ? "THE DISK DID NOT START." :
               su.news == STKN_GONE ? "THE DISK WAS REMOVED." :
               su.news == STKN_OTHER ? "THAT DEVICE IS NOT A DISK." :
               su.news == STKN_LOW ? "A LOW-SPEED DEVICE: NOT USED." :
               su.news == STKN_MIDI ? "USB MIDI DEVICE: IT PLAYS." :
               su.news == STKN_LOST ? "THE DEVICE WAS REMOVED." : 0;
        break;
    case STK_NOFS: t = NOFS; break;
    case STK_READY: t = EMPTY; break;
    }
    if (news) {
        GFX_HOOK_ALIGN(0, 0, 240, 0, AL_H, "stick note centred");
        cv_text_in(0, y, 240, &AF_S, news, T_TEXT, T_BG);
        y += 22;
    }
    for (; *t; t++, y += 15) {
        GFX_HOOK_ALIGN(0, 0, 240, 0, AL_H, "stick note centred");
        cv_text_in(0, y, 240, &AF_S, *t, T_MID, T_BG);
    }
}

static void stick_page_draw(void)               /* between the page's header and footer: the status line, the rows,
                                                 * the keys */
{
    uint32_t n = su_rows(), first, row, pass, entry;
    int32_t top;
    char status[48], name[48];
    if (wav.edit) {
        su_wav_draw();
        return;
    }
    first = n > SU_ROWS ? (uint32_t)clamp((int32_t)su.cur - 4, 0, (int32_t)(n - SU_ROWS)) : 0u;
    su_status(status, sizeof status);
    for (pass = 0; pass < 2u; pass++) {
        top = pass ? SU_SPLIT : H_HEAD;
        cv_begin(240, pass ? (uint32_t)(Y_FOOT - SU_SPLIT) : (uint32_t)(SU_SPLIT - H_HEAD), T_BG);
        cv_oy = -top;
        if (!pass) {
            cv_free_text(14, 28, &AF_S, status, su.result[0] ? T_TEXT : T_MID, T_BG, 218);
        }
        if (!ux.style)                           /* FLAT: the rows' panel */
            cv_rrect(4, SU_ROW0 - 3, 232, (int32_t)((n < SU_ROWS ? n : SU_ROWS) * 17u) + 5, 8, T_SURF, T_BG);
        for (row = 0; row < SU_ROWS && first + row < n; row++) {
            int32_t y = SU_ROW0 + 17 * (int32_t)row;
            uint32_t k = first + row, kind = su_kind(k, &entry);
            const char *tag = "";
            if (y + 17 <= top || y >= top + (int32_t)cv_h)
                continue;
            switch (kind) {
            case SUR_PORT:
                tag = "PORT";
                str_cpy(name, stick_port_on() ? "DISK" : "COMPUTER", sizeof name);
                break;
            case SUR_REPEAT:
                tag = "MODE";
                str_cpy(name, "REPEAT ", sizeof name);
                str_cpy(name + str_len(name), SU_REPEAT[mp_repeat % MPR_N], sizeof name - str_len(name));
                break;
            case SUR_DETAILS:
                tag = "INFO";
                str_cpy(name, su.diag ? "DETAILS (OPEN)" : "DETAILS", sizeof name);
                break;
            case SUR_TRACKS:
                tag = "TRKS";
                su_tracks(name, sizeof name);
                break;
            case SUR_DRUMS:
                tag = "DRUM";
                str_cpy(name, mp_nodrums ? "OFF" : "ON (CHANNEL 10)", sizeof name);
                break;
            case SUR_FIRST:
                tag = "<<";
                str_cpy(name, "FIRST PAGE", sizeof name);
                break;
            case SUR_NEXT: {
                char b[8];
                tag = ">>";
                str_cpy(name, "NEXT PAGE (", sizeof name);
                fmt_int(b, (int32_t)stick_more());
                str_cpy(name + str_len(name), b, sizeof name - str_len(name));
                str_cpy(name + str_len(name), " MORE)", sizeof name - str_len(name));
                break;
            }
            default:
                tag = kind == SUR_DIR ? "DIR" :
                      wav_playing(stick_folder(), stick_name(entry)) || mp_playing(stick_folder(), stick_name(entry)) ?
                      "PLAY" : stk_is_wav(stick_name(entry)) ? "WAV" : "MID";
                stick_show(stick_name(entry), name, sizeof name);
                break;
            }
            list_row(y, k == su.cur, tag, kind == SUR_DIR || (tag[0] == 'P' && tag[1] == 'L') ? T_THEME : T_MID, name,
                     T_TEXT, 232);
        }
        if (su.diag) {                           /* DETAILS: its lines in place of the list */
            uint32_t i;
            for (i = 0; i < SU_DIAG_N && su.scroll + i < su_diag_n(); i++) {
                int32_t y = SU_DIAG_Y + 14 * (int32_t)i;
                if (y + 14 <= top || y >= top + (int32_t)cv_h)
                    continue;
                su_diag_line(su.scroll + i, name, sizeof name);
                cv_free_text(14, y, &AF_S, name, su.scroll + i < SU_DIAG_HEAD ? T_TEXT : T_MID, T_BG, 218);
            }
        } else if (stick_state() != STK_READY ||
                   (stick_listed() && !stick_count() && !stick_page())) {
            su_notes(SU_ROW0 + 17 * (int32_t)su_top() + 16);
        }
        if (pass) {
            uint32_t kind = su_kind(su.cur, &entry);
            khint_t keys[3] = {{KC_SELECT, su.diag ? "SCROLL" : "ROW"},
                               {KC_OCTUP, su.diag ? "CLOSE" : kind == SUR_PORT || kind == SUR_REPEAT ||
                                          kind == SUR_DRUMS ? "SWITCH" :
                                          kind == SUR_FILE ? (mp_playing(stick_folder(), stick_name(entry)) ? "STOP" :
                                                              "PLAY") : "OPEN"},
                               {KC_K14, "TRKS"}};
            if (!su.diag && kind == SUR_TRACKS)
                keys[1] = (khint_t){KC_K14, "FILE / PATTERN"};
            if (kind == SUR_FILE && stk_is_wav(stick_name(entry))) {
                keys[0] = (khint_t){KC_OCTUP, wav_playing(stick_folder(), stick_name(entry)) ? "STOP" : "PLAY"};
                keys[1] = (khint_t){KC_EDIT, "IMPORT"};
                cv_key_row(8, 232, SU_KEYS_Y, keys, 2u, 3u, T_BG);
            } else {
                cv_key_row(8, 232, SU_KEYS_Y, keys, mp_on && kind == SUR_FILE ? 3u : 2u, 7u, T_BG);
            }
        }
        cv_oy = 0;
        cv_blit(0, (uint32_t)top);
    }
}

static void stick_page_body(void)               /* ui_draw.c, the page shown: its band, drawn again when it changed */
{
    static uint32_t last;
    uint32_t sig = stick_page_sig() + (uint32_t)ux.style * 7u;
    if (!ui.force && sig == last)
        return;
    last = sig;
    stick_page_draw();
}
