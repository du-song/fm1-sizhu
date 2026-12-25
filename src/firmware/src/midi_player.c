/* SPDX-License-Identifier: GPL-3.0-only
 * SiZhu: a Standard MIDI File from the USB stick (usb_stick.c), played live on the four tracks.
 *
 * What plays. Four channels of the file, one on each track: channel 10 (if it has notes) on the SiZhu percussion
 * kit (model 248, its GM drum notes on the kit's pads), the busiest other channels on the rest, in channel order,
 * the kit last. Each track gets the instrument of its channel's first Program Change, with Studio's rules
 * (web/midi.js match, mp_pick below: the GM table, a family's size by the part's median pitch, a section's chords
 * to the sheng). The other channels are silent. Notes with their velocity (x CC 7 VOLUME x CC 11 EXPRESSION),
 * CC 64 SUSTAIN, pitch bend (RPN 0 sets its range, 2 semitones else), CC 120 / 123. Not: later Program Changes,
 * other controllers, SysEx. Formats 0 and 1, ticks per quarter (format 2 and SMPTE time are refused), a RIFF
 * RMID wrapper.
 *
 * How. The main loop (mp_poll) reads the file ahead from the stick into a queue of timed events (mp_q, 2 s
 * ahead), each track of the file through its own part of mp_buf (the tracks merged by time); ticks become
 * samples there (FS, the tempo map, a noinline 64-bit helper: bsp docs/CPU.md). The audio ISR (seq.c
 * events_block, mp_block) only compares times: it plays what is due on the tracks with trk_note_on /
 * trk_note_off, never through MIDI IN's routing, chords, the arpeggiator or recording. Its clock never passes
 * mp_until (every event before it is queued): if the stick stalls, the music waits, nothing is skipped.
 *
 * The four tracks' sounds: a copy is kept when a file starts (mp_snd) and put back when playing ends, unless a
 * track's sound was changed meanwhile (a load: then it stays). The sounds are swapped as undo_swap does
 * (ui.c), never through load_begin: the user's undo and the tracks' automation are not touched. While a file
 * plays transport_busy() is true (ui.c): no flash write (saves, the autosave, settings) and the same "STOP TO
 * SAVE" answers as while the sequencer plays. PLAY (ui_input.c) stops the file; a sequencer start from
 * elsewhere (MIDI Start, the editor) stops it too (seq.c seq_start).
 *
 * REPEAT (RAM only, OFF at power-on): OFF stops at the end, FILE plays the file again without a gap, FOLDER
 * plays the next MIDI file of the folder in the list's order (a new scan of the folder: mp_next), the first
 * after the last, skipping files that do not play, and stops after a round with none.
 *
 * The patterns with the file (TRACKS, DRUMS; RAM only: every track FILE, DRUMS ON at power-on). The file's channels
 * stay assigned for the whole file. The reader queues notes even for tracks playing their patterns, and queues
 * beats even with all tracks on FILE. The ISR takes the requested routing at each beat before that beat's notes,
 * so a turn never has to wait out the read-ahead. With a PATTERN track and the internal clock the file
 * leads the sequencer: the reader queues the file's beats (MPO_TOP at tick 0, MPO_BEAT each quarter after, MPO_TEMPO
 * at a tempo change, each with the grid's rate), the ISR gives the sequencer grid units from them as an external
 * clock does (seq.c MIDI_CLOCK_GRID; mp_units): its steps fall on the file's beats, at its tempo, with no drift, and
 * wait when the file waits for the stick. beat_samples() is the file's first tempo meanwhile (fx.c lead_beat). The
 * sequencer starts at the file's first beat (mp_top; REPEAT FILE: from its first step again each round) and plays
 * only the PATTERN tracks (seq.c seq_skip: the FILE tracks' steps, MOTION and recording are not played; nothing
 * records while the file leads). The file's end, PLAY or the stick removed stop both; the sequencer stopped or
 * started from elsewhere (the editor, a project load, GLO + PLAY, a clock change) stops the file.
 * Included by felucca.c after seq.c and usb_stick.c, before ui.c. */
#if SIZHU_STICK

#define MP_TRK 32u                              /* a file's tracks read (more: the rest silent) */
#define MP_BUF 4096u                            /* the tracks' read-ahead, shared */
#define MP_Q 512u                               /* timed events queued for the ISR */
#define MP_AHEAD (FS * 2u)                      /* read this far ahead of the ISR's clock */
#define MP_LEAD (FS / 10u)                      /* a file's first event after this: the sounds switch first */
#define MP_GAP (FS / 2u)                        /* FOLDER: between two files */
#define MP_NTH 9u                               /* the median limits mp_pick asks about (MP_LIM) */
#define MP_KIT 248u                             /* the SiZhu percussion kit (web/midi.js kit) */
#define MP_NONE 0xFFu

enum { MPR_OFF, MPR_FILE, MPR_FOLDER, MPR_N };  /* REPEAT */
/* why a file stopped or did not start (mp_why), for the screen */
enum { MPE_NONE, MPE_END, MPE_STOP, MPE_READ, MPE_NOTMIDI, MPE_FORMAT2, MPE_SMPTE, MPE_EMPTY, MPE_GONE, MPE_SEQ,
       MPE_NOFILE, MPE_HALT };
/* a queued event's kind (HIT: the kit's; TOP, BEAT, TEMPO: the sequencer the file leads, k a b its grid's rate) */
enum { MPO_ON, MPO_OFF, MPO_BEND, MPO_PED, MPO_ALLOFF, MPO_HIT, MPO_TOP, MPO_BEAT, MPO_TEMPO };
#define MP_HOLD (FS / 8u)                       /* a kit hit's gate: about a 16th note at 120 BPM, as Studio's step */

typedef struct {
    uint32_t t;                                 /* when, on the ISR's clock (samples) */
    uint8_t k, op, a, b;                        /* track; kind; note and velocity, a pedal, a bend's 16 bits */
} mp_ev_t;

typedef struct {
    uint32_t start, pos, end;                   /* the chunk's data: its first byte, the next to read, its end */
    uint32_t tick;                              /* the next event's tick */
    uint16_t off, cap, at, n;                   /* its part of mp_buf: offset, size; the next byte, bytes held */
    uint8_t run, done;                          /* running status; 1: no more events */
} mp_trk_t;

typedef struct {                                /* inactive source (ui.c undo_swap's fields) */
    int16_t p[P_COUNT];
    uint8_t eng, preset, user, set;             /* set: 1 if the FILE sound is on the track */
    uint8_t my_preset;
} mp_snd_t;

static FIL mp_file STK_POOL;
static DIR mp_dir STK_POOL;                     /* FOLDER: the folder scanned for the next file */
static FILINFO mp_info STK_POOL;
static uint8_t mp_buf[MP_BUF] __attribute__((aligned(4))) STK_POOL;
static mp_trk_t mp_trk[MP_TRK] STK_POOL;
/* One USB file at a time. WAV uses the same file, path, read buffer and queue memory. */
#define WAV_RING 2048u
static union {
    mp_ev_t midi[MP_Q];
    int16_t pcm[WAV_RING][2];
} disk_queue STK_POOL;
#define mp_q disk_queue.midi
static mp_snd_t mp_snd[NTRK] STK_POOL;
static char mp_folder[STK_PATH] STK_POOL;       /* the file playing: its folder ("" the top) and name */
static char mp_name[256] STK_POOL;
static char mp_path[STK_PATH + 260u] STK_POOL;
static char mp_alt[256] STK_POOL;               /* FOLDER: the folder's first MIDI file (mp_next) */

/* the ISR's side (mp_block); the main loop writes these with the ISR off, or in the order the ring needs */
static volatile uint32_t mp_qw, mp_qr;          /* the queue: written (main loop), read (ISR) */
static volatile uint32_t mp_now;                /* the ISR's clock, samples */
static volatile uint32_t mp_until;              /* every event before it is queued (while !mp_free) */
static volatile uint8_t mp_isr_on;              /* 1: the ISR plays the queue */
static volatile uint8_t mp_free;                /* 1: the file is read to its end: the clock runs on */
static volatile uint8_t mp_seq_cut;             /* the ISR stopped the file (the sequencer started or stopped from
                                                 * elsewhere): MPE_*, the main loop's (mp_poll) */
static uint32_t mp_held[NTRK][4], mp_sus[NTRK][4];   /* the notes the player holds: by key, by the pedal */
static uint8_t mp_ped[NTRK];                   /* file controllers keep following the file during PATTERN */
static int16_t mp_bend[NTRK];
static uint32_t mp_hit_at[12];                  /* the kit's pads (notes 60..71): when each gate closes */
static uint16_t mp_hits;                        /* .. the pads whose gate is open */
static uint8_t mp_hit_k;                        /* .. the kit's track */
/* the sequencer the file leads (mp_units): the grid (MIDI_CLOCK_GRID units a quarter) mp_ga at time mp_ta (the last
 * beat or tempo change), its rate (units a sample, Q16) for mp_span samples at most (a quarter), the grid where the
 * next beat starts (the clock stays below it until that beat comes), the units given */
static uint32_t mp_ga, mp_ta, mp_rate, mp_span, mp_gnext, mp_gout;
static uint8_t mp_gnew;                         /* 1: the sequencer started in this block (no units this block) */
static uint8_t mp_self;                         /* 1: the player starts the sequencer (mp_seq_start: not from elsewhere) */
static uint8_t mp_clock;                        /* internal clock: queue beats even before the first PATTERN joins */
static volatile uint8_t mp_files = 15;          /* current FILE tracks (bit k: track k + 1) */

/* the main loop's side */
static uint8_t mp_on;                           /* 1: a file plays (transport_busy) */
static volatile uint8_t mp_wait;                /* 1: a file waits for the sequencer to stop (mp_poll starts it) */
static uint8_t mp_repeat;                       /* REPEAT: MPR_* */
static volatile uint8_t mp_pat;                 /* requested PATTERN tracks, applied on the next beat */
static uint8_t mp_nodrums;                      /* DRUMS OFF: the file's channel 10 is not played */
static uint32_t mp_btick, mp_first_tempo;       /* next quarter tick, tempo at tick 0 (from the scan) */
static volatile uint8_t mp_why;                 /* MPE_*: why the last one stopped (the screen's, once) */
static uint8_t mp_eof, mp_ntrk, mp_skipped;     /* mp_skipped: tracks past MP_TRK */
static uint8_t mp_fopen;                        /* mp_file is open (the pool is not cleared at boot) */
static volatile uint8_t mp_moved;               /* the tracks' sounds changed: the screen and the editor (ui_stick.c) */
static uint32_t mp_size, mp_ppq, mp_tempo;      /* the file's bytes; ticks a quarter; us a quarter */
static uint32_t mp_tick0, mp_t0;                /* the last tempo change: its tick, its time (samples, from mp_base) */
static uint32_t mp_base, mp_end;                /* the file's start and end on the ISR's clock */
static uint32_t mp_started;                     /* fm1_ms of its start (the screen's time) */
static int8_t mp_ch_trk[16];                    /* the track a channel plays on, -1 none */
static uint8_t mp_vol[16], mp_expr[16], mp_rpn[16][2], mp_bsemis[16], mp_bcents[16];
static uint8_t mp_inst[NTRK], mp_k4[NTRK];      /* the instruments set: sz_ids' index, K4 (MP_NONE: the preset's) */
/* the bars (the screen): the time signature from mp_mtick, the bar there (from 0); the bars' starts read ahead */
#define MP_MARKS 32u
static uint32_t mp_mtick, mp_mbar, mp_bar_ticks;
static struct { uint32_t t, bar; } mp_mark[MP_MARKS] STK_POOL;
static uint32_t mp_marks;                       /* marks written (the last MP_MARKS kept) */
static uint8_t mp_chan[NTRK] = {MP_NONE, MP_NONE, MP_NONE, MP_NONE};   /* the channel each track plays (MP_NONE:
                                                 * none; DETAILS before the first file: "CH -,-,-,-") */
/* DETAILS (ui_stick.c): the reader's margin, for a report from the FM-1 itself */
static volatile uint32_t mp_under;              /* the ISR waited for the reader (blocks) */
static uint32_t mp_low_ms = 0xFFFFFFFFu;       /* the least lead (ms) */
static uint32_t mp_gap_ms, mp_poll_ms, mp_reads;   /* the longest main-loop pass (ms); the reads */

static int param_kept(uint32_t i);              /* (ui.c) */
static int chain_busy(void);                    /* (ui.c) */

/* ---- the ISR: the queue's events, when due */

static void mp_note_off(uint32_t k, uint32_t note)   /* a note the player lets go (a key or MIDI IN may hold it) */
{
    track_t *t = &trk[k];
    if (!midi_note_held(t, note) && !midi_local_held(t, note))
        trk_note_off(t, note);
}

/* Pedal up releases sustained notes only. Leaving FILE and All Notes Off also release keys still down. */
static void __attribute__((noinline)) mp_release_notes(uint32_t k, int all)
{
    uint32_t w, b;
    for (w = 0; w < 4u; w++) {
        uint32_t m = mp_sus[k][w];
        mp_sus[k][w] = 0;
        if (all) {
            m |= mp_held[k][w];
            mp_held[k][w] = 0;
        }
        for (b = 0; m; b++, m >>= 1)
            if (m & 1u)
                mp_note_off(k, w * 32u + b);
    }
}

static void mp_silence(uint32_t k)
{
    mp_release_notes(k, 1);
    midi_bend_target[k] = 0;
    if (k == mp_hit_k)
        mp_hits = 0;
}

static void mp_release(uint32_t k)
{
    mp_silence(k);
    mp_ped[k] = 0;
    mp_bend[k] = 0;
}

static void mp_route(uint32_t files);            /* ISR, before the notes at this beat */

/* the file's first beat (MPO_TOP, the ISR): the sequencer it leads starts here, from its first step (REPEAT FILE:
 * again, without a stop). quarter: the file's first tempo. Not with an external clock or a song armed: the file
 * plays alone */
static void __attribute__((noinline)) mp_top(uint32_t quarter)
{
    if (LEAD_ON() && song.playing)
        seq_stop();
    lead_beat = 0;
    seq_skip = 0;
    if (mp_files == 15u || song.g[G_CLOCK] || chain_busy())
        return;
    lead_beat = quarter < FS * 60u / 300u ? FS * 60u / 300u : quarter > FS * 60u / 40u ? FS * 60u / 40u : quarter;
    seq_skip = mp_files;
    mp_self = 1;
    seq_start();
    mp_self = 0;
}

static uint32_t mp_grid_at(uint32_t t)          /* the sequencer's grid at time t (below the next beat's) */
{
    uint32_t d = t - mp_ta, g;
    if ((int32_t)d <= 0)
        return mp_ga;
    g = d >= mp_span ? mp_gnext : mp_ga + ((d * mp_rate) >> 16);   /* (d * mp_rate < MIDI_CLOCK_GRID << 16) */
    return (int32_t)(g - mp_gnext) >= 0 ? mp_gnext - 1u : g;
}

/* a beat or a tempo change of the file (the ISR): the grid from here, exact on a beat */
static void __attribute__((noinline)) mp_beat(const mp_ev_t *e)
{
    uint32_t rate = (uint32_t)e->k | (uint32_t)e->a << 8 | (uint32_t)e->b << 16, g;
    rate = rate ? rate : 1u;
    if (e->op != MPO_TEMPO && !song.g[G_CLOCK]) {
        uint32_t files = ~mp_pat & 15u;
        if (files != mp_files)
            mp_route(files);
    }
    if (e->op == MPO_TOP || (e->op == MPO_BEAT && !LEAD_ON() && mp_files != 15u)) {
        mp_top((MIDI_CLOCK_GRID << 16) / rate);
        g = 0;
        mp_gout = 0;
        mp_gnew = 1;
        mp_gnext = MIDI_CLOCK_GRID;
    } else if (e->op == MPO_BEAT) {
        g = mp_gnext;
        mp_gnext += MIDI_CLOCK_GRID;
    } else {
        g = mp_grid_at(e->t);
    }
    mp_ga = g;
    mp_ta = e->t;
    mp_rate = rate;
    mp_span = (MIDI_CLOCK_GRID << 16) / rate;
}

/* the grid units the sequencer moves in this block, to its end (the clock's: it waits when the reader is behind) */
static uint32_t __attribute__((noinline)) mp_units(uint32_t end)
{
    uint32_t g, n;
    if (mp_gnew) {                              /* its first step in this block (seq_tick, n 0): the units from the */
        mp_gnew = 0;                            /* beat on come with the next block */
        return 0;
    }
    if (!song.playing)
        return 0;
    g = mp_grid_at(end);
    n = (int32_t)(g - mp_gout) > 0 ? g - mp_gout : 0u;
    n = n > MIDI_CLOCK_GRID / 2u ? MIDI_CLOCK_GRID / 2u : n;
    mp_gout += n;
    return n;
}

static void mp_exec(const mp_ev_t *e)
{
    uint32_t k = e->k % NTRK, w = (uint32_t)(e->a >> 5) & 3u, bit = 1u << (e->a & 31u);
    if (e->op >= MPO_TOP) {
        mp_beat(e);
        return;
    }
    /* Keep controller state at playback time, even when the pattern owns the instrument. */
    if (e->op == MPO_PED)
        mp_ped[k] = e->a;
    else if (e->op == MPO_BEND)
        mp_bend[k] = (int16_t)(e->a | e->b << 8);
    else if (e->op == MPO_ALLOFF)
        mp_ped[k] = mp_bend[k] = 0;
    if (!(mp_files & (1u << k)))
        return;
#ifdef MP_TEST_LOG
    MP_TEST_LOG(e);                             /* (tests/ui_test.c: what played, when) */
#endif
    switch (e->op) {
    case MPO_HIT:                               /* the kit: a hit, and its gate closes MP_HOLD later (mp_block) */
        if (e->a >= 60u && e->a < 72u) {
            mp_hit_at[e->a - 60u] = e->t + MP_HOLD;
            mp_hits |= (uint16_t)(1u << (e->a - 60u));
            mp_hit_k = (uint8_t)k;
        }
        /* then as a note */
    case MPO_ON:
        if ((mp_held[k][w] | mp_sus[k][w]) & bit) {  /* the same note again: the one before ends first */
            mp_held[k][w] &= ~bit;
            mp_sus[k][w] &= ~bit;
            mp_note_off(k, e->a);
        }
        mp_held[k][w] |= bit;
        trk_note_on(&trk[k], e->a, e->b);
        break;
    case MPO_OFF:
        if (!(mp_held[k][w] & bit))
            break;
        mp_held[k][w] &= ~bit;
        if (mp_ped[k])
            mp_sus[k][w] |= bit;                 /* the pedal holds it */
        else
            mp_note_off(k, e->a);
        break;
    case MPO_PED:
        if (!e->a)
            mp_release_notes(k, 0);
        break;
    case MPO_BEND:
        midi_bend_target[k] = mp_bend[k];
        break;
    case MPO_ALLOFF:
        mp_silence(k);
        break;
    }
}

/* seq.c events_block, every block: what is due by the block's end. Out of line: its loops are not the audio ISR's
 * own (tests/target_budget.py counts it alone) */
static uint32_t __attribute__((noinline)) mp_block(uint32_t n)
{
    uint32_t end, due;
    if (!mp_isr_on)
        return 0;
    due = end = mp_now + n;
    if (!mp_free && (int32_t)(end - mp_until) >= 0) {   /* the reader is behind: wait for it */
        end = (int32_t)(mp_until - 1u - mp_now) > 0 ? mp_until - 1u : mp_now;
        due = (int32_t)(mp_until - end) > 0 ? mp_until : end;   /* (events at mp_until itself play: a queue full of
                                                 * them would hold the reader and the clock for good) */
        mp_under++;
    }
    while (mp_qr != mp_qw) {
        const mp_ev_t *e = &mp_q[mp_qr % MP_Q];
        if ((int32_t)(e->t - due) > 0)
            break;
        mp_exec(e);
        mp_qr++;
    }
    if (mp_hits) {                              /* the kit's gates that are due (its notes have no note-off) */
        uint32_t p;
        for (p = 0; p < 12u; p++)
            if (((mp_hits >> p) & 1u) && (int32_t)(mp_hit_at[p] - end) <= 0) {
                uint32_t n = 60u + p, bit = 1u << (n & 31u);
                mp_hits &= (uint16_t)~(1u << p);
                if (mp_held[mp_hit_k][n >> 5] & bit) {
                    mp_held[mp_hit_k][n >> 5] &= ~bit;
                    mp_note_off(mp_hit_k, n);
                }
            }
    }
    mp_now = end;
    return LEAD_ON() ? mp_units(end) : 0u;
}

/* seq.c seq_start: the sequencer starts (PLAY elsewhere, MIDI Start, the editor): the file stops (the ISR's; out of
 * line, as mp_block) */
static void mp_give_back(uint32_t k);

static void mp_isr_cut(uint32_t why)            /* the ISR stops the file (mp_poll then ends it: mp_seq_cut) */
{
    uint32_t k;
    if (!mp_isr_on)
        return;
    for (k = 0; k < NTRK; k++)
        mp_release(k);
    mp_qr = mp_qw;
    mp_isr_on = 0;
    lead_beat = 0;                              /* (the sequencer it led: stopped already, or starting on its own) */
    seq_skip = 0;
    for (k = 0; k < NTRK; k++)                  /* the sounds back here: seq_start's motion_begin copies the tracks */
        mp_give_back(k);                        /* next (MOTION's base), so not the player's sounds */
    mp_seq_cut = (uint8_t)why;
}

static void __attribute__((noinline)) mp_seq_start(void)
{
    if (mp_self)                                /* the file starts the sequencer it leads (mp_top) */
        return;
    if (mp_wait) {                              /* a file waiting for the sequencer to stop: not now */
        mp_wait = 0;
        mp_why = MPE_SEQ;
    }
    mp_isr_cut(MPE_SEQ);
}

/* seq.c: the sequencer stopped from elsewhere (transport_req 2: the editor, a project load, PLAY on SONG; a clock
 * change), after seq_stop: the file it leads stops too */
static void __attribute__((noinline)) mp_lead_cut(void)
{
    if (LEAD_ON())
        mp_isr_cut(MPE_HALT);
}

/* ---- the main loop: the file */

/* a * b / c (0xFFFFFFFF when it does not fit). Its own function: the 64-bit multiply away from 16-bit loads
 * (bsp docs/CPU.md); the firmware has no 64-bit divide (__udivdi3): 32 steps of shift and subtract */
static uint32_t __attribute__((noinline)) mp_muldiv(uint32_t a, uint32_t b, uint32_t c)
{
    uint64_t x = (uint64_t)a * b;
    uint32_t hi = (uint32_t)(x >> 32), lo = (uint32_t)x, q = 0, i;
    if (!c || hi >= c)
        return 0xFFFFFFFFu;
    for (i = 0; i < 32u; i++) {                 /* hi < c throughout: the remainder */
        uint32_t top = hi >> 31;
        hi = hi << 1 | lo >> 31;
        lo <<= 1;
        q <<= 1;
        if (top || hi >= c) {
            hi -= c;
            q |= 1u;
        }
    }
    return q;
}

static uint32_t mp_time(uint32_t tick)          /* a tick's time from the file's start (samples) */
{
    uint32_t us = mp_muldiv(tick - mp_tick0, mp_tempo, mp_ppq);
    return mp_t0 + mp_muldiv(us, FS, 1000000u);
}

static int mp_fail(int why)                     /* a read error ends the file */
{
    mp_why = (uint8_t)why;
    return -1;
}

/* byte of track r, -1 at its end (or a read error: mp_why) */
static int mp_get(mp_trk_t *r)
{
    UINT got = 0;
    uint32_t want;
    if (r->at < r->n)
        return mp_buf[r->off + r->at++];
    if (r->pos >= r->end)
        return -1;
    want = r->end - r->pos < r->cap ? r->end - r->pos : r->cap;
    if (f_lseek(&mp_file, r->pos) != FR_OK || f_read(&mp_file, mp_buf + r->off, want, &got) != FR_OK || !got) {
        r->done = 1;
        return mp_fail(MPE_READ);
    }
    mp_reads++;
    fm1_wdt_feed();                             /* (mp_scan reads a large file whole) */
    r->pos += got;
    r->n = (uint16_t)got;
    r->at = 1;
    return mp_buf[r->off];
}

static int32_t mp_vlq(mp_trk_t *r)              /* a variable-length number, -1 at the end or a bad one */
{
    uint32_t v = 0, i;
    for (i = 0; i < 4u; i++) {
        int c = mp_get(r);
        if (c < 0)
            return -1;
        v = v << 7 | ((uint32_t)c & 0x7Fu);
        if (!(c & 0x80))
            return (int32_t)v;
    }
    return -1;
}

static void mp_skip(mp_trk_t *r, uint32_t n)    /* n bytes of track r passed over */
{
    uint32_t in = (uint32_t)(r->n - r->at);
    if (n <= in) {
        r->at = (uint16_t)(r->at + n);
        return;
    }
    n -= in;
    r->at = r->n;
    r->pos = r->end - r->pos < n ? r->end : r->pos + n;
}

static void mp_rewind_trk(mp_trk_t *r)          /* track r from its start: its first event's tick */
{
    int32_t d;
    r->pos = r->start;
    r->at = r->n = 0;
    r->run = 0;
    r->done = 0;
    r->tick = 0;
    d = mp_vlq(r);
    if (d < 0)
        r->done = 1;
    else
        r->tick = (uint32_t)d;
}

/* one event of track r (its delta read): its kind and bytes. 0 a channel message (st, a, b), 1 the tempo (a: us
 * a quarter), 3 the time signature (a over 2^b), 2 another meta or SysEx (passed), -1 the track's end */
static int mp_event(mp_trk_t *r, uint32_t *st, uint32_t *a, uint32_t *b)
{
    int c = mp_get(r), d;
    int32_t len;
    if (c < 0)
        return -1;
    if (c & 0x80) {
        if (c < 0xF0)
            r->run = (uint8_t)c;
    } else {
        if (!r->run)
            return -1;                          /* a data byte with no status: the track is broken */
        *st = r->run;
        *a = (uint32_t)c;
        d = (r->run & 0xE0u) == 0xC0u ? 0 : mp_get(r);
        if (d < 0)
            return -1;
        *b = (uint32_t)d & 0x7Fu;
        return 0;
    }
    if (c == 0xFF) {                            /* meta */
        int type = mp_get(r);
        len = mp_vlq(r);
        if (type < 0 || len < 0 || type == 0x2F)
            return -1;                          /* End of Track */
        if (type == 0x51 && len == 3) {
            int x = mp_get(r), y = mp_get(r), z = mp_get(r);
            if (z < 0)
                return -1;
            *a = (uint32_t)x << 16 | (uint32_t)y << 8 | (uint32_t)z;
            return 1;
        }
        if (type == 0x58 && len >= 2) {         /* the time signature: its numerator, the denominator's power of 2 */
            int x = mp_get(r), y = mp_get(r);
            if (y < 0)
                return -1;
            mp_skip(r, (uint32_t)len - 2u);
            *a = (uint32_t)x;
            *b = (uint32_t)y;
            return 3;
        }
        mp_skip(r, (uint32_t)len);
        return 2;
    }
    if (c == 0xF0 || c == 0xF7) {               /* SysEx */
        len = mp_vlq(r);
        if (len < 0)
            return -1;
        mp_skip(r, (uint32_t)len);
        return 2;
    }
    if (c >= 0xF0)
        return -1;                              /* a realtime or system byte has no place in a file */
    *st = (uint32_t)c;
    if ((d = mp_get(r)) < 0)
        return -1;
    *a = (uint32_t)d & 0x7Fu;
    *b = 0;
    if ((c & 0xE0) != 0xC0) {
        if ((d = mp_get(r)) < 0)
            return -1;
        *b = (uint32_t)d & 0x7Fu;
    }
    return 0;
}

static int mp_advance(mp_trk_t *r)              /* the next event's delta: 0, or -1 (the track ends) */
{
    int32_t d = mp_vlq(r);
    if (d < 0) {
        r->done = 1;
        return -1;
    }
    r->tick += (uint32_t)d;
    return 0;
}

static uint32_t mp_be(const uint8_t *p, uint32_t n)   /* big-endian */
{
    uint32_t v = 0;
    while (n--)
        v = v << 8 | *p++;
    return v;
}

static int mp_read_at(uint32_t pos, uint8_t *b, uint32_t n)   /* n bytes at pos: 0, or -1 */
{
    UINT got = 0;
    if (pos > mp_size || mp_size - pos < n || f_lseek(&mp_file, pos) != FR_OK || f_read(&mp_file, b, n, &got) != FR_OK)
        return -1;
    mp_reads++;
    return got == n ? 0 : -1;
}

static void mp_shut(void)                       /* mp_file closed */
{
    if (mp_fopen)
        f_close(&mp_file);
    mp_fopen = 0;
}

/* the file at mp_path opened, its header read, its tracks found: 0, or MPE_* */
static int mp_open(void)
{
    uint8_t h[14];
    uint32_t base = 0, pos, fmt, ntrk, div;
    mp_shut();
    if (f_open(&mp_file, mp_path, FA_READ) != FR_OK)
        return MPE_NOFILE;
    mp_fopen = 1;
    mp_size = f_size(&mp_file);
    if (mp_read_at(0, h, 12))
        return MPE_NOTMIDI;
    if (!memcmp(h, "RIFF", 4) && !memcmp(h + 8, "RMID", 4)) {   /* RIFF RMID: its "data" chunk holds the file */
        for (pos = 12; pos + 8u <= mp_size;) {
            uint32_t len;
            if (mp_read_at(pos, h, 8))
                return MPE_NOTMIDI;
            len = h[4] | h[5] << 8 | h[6] << 16 | (uint32_t)h[7] << 24;
            if (!memcmp(h, "data", 4)) {
                base = pos + 8u;
                break;
            }
            if (len > mp_size - pos - 8u)
                return MPE_NOTMIDI;
            pos += 8u + len;
            if ((len & 1u) && pos < mp_size)   /* (the pad byte: never past the end, so no wrap to 0) */
                pos++;
        }
        if (!base)
            return MPE_NOTMIDI;
    }
    if (mp_read_at(base, h, 14) || memcmp(h, "MThd", 4) || mp_be(h + 4, 4) < 6u || mp_be(h + 4, 4) > mp_size - base)
        return MPE_NOTMIDI;
    fmt = mp_be(h + 8, 2);
    ntrk = mp_be(h + 10, 2);
    div = mp_be(h + 12, 2);
    if (fmt > 1u)
        return MPE_FORMAT2;
    if (div & 0x8000u)
        return MPE_SMPTE;
    if (!div)
        return MPE_NOTMIDI;
    mp_ppq = div;
    mp_ntrk = 0;
    mp_skipped = 0;
    for (pos = base + 8u + mp_be(h + 4, 4); pos + 8u <= mp_size && ntrk;) {
        uint8_t c[8];
        uint32_t len;
        if (mp_read_at(pos, c, 8))
            break;
        len = mp_be(c + 4, 4);
        if (len > mp_size - pos - 8u)
            len = mp_size - pos - 8u;           /* cut short: what is there */
        if (!memcmp(c, "MTrk", 4)) {
            ntrk--;
            if (mp_ntrk < MP_TRK) {
                mp_trk_t *r = &mp_trk[mp_ntrk++];
                r->start = pos + 8u;
                r->end = pos + 8u + len;
            } else {
                mp_skipped++;
            }
        }
        pos += 8u + len;
    }
    return mp_ntrk ? MPE_NONE : MPE_EMPTY;
}

static void mp_share(void)                      /* mp_buf shared while playing: each track its part, 4-byte aligned */
{
    uint32_t k, cap = (MP_BUF / (mp_ntrk ? mp_ntrk : 1u)) & ~3u;
    for (k = 0; k < mp_ntrk; k++) {
        mp_trk[k].off = (uint16_t)(k * cap);
        mp_trk[k].cap = (uint16_t)cap;
    }
}

/* ---- the instruments: Studio's rules (web/midi.js match, resolve, build's K4; tests/midi_player.sh checks the
 * same answers from midi.js itself) */

static const uint8_t MP_LIM[MP_NTH] = {48, 50, 57, 60, 64, 66, 70, 73, 75};   /* "median < limit" for these */
enum { MPF_BOWED = 250, MPF_PLUCKED, MPF_FLUTE, MPF_REED, MPF_RAWAP };   /* the families: above every model id */
/* web/midi.js gm: GM programs in runs [the last program, a model or a family (MPF_*), K4 (MP_NONE: none)] */
static const uint8_t MP_GM[][3] = {
    {5, 95, MP_NONE}, {6, 2, MP_NONE}, {7, 95, MP_NONE}, {10, 206, MP_NONE}, {11, 151, MP_NONE}, {13, 160, MP_NONE},
    {14, 151, MP_NONE}, {15, 95, MP_NONE}, {23, MPF_REED, MP_NONE}, {31, MPF_PLUCKED, MP_NONE}, {39, 16, 127},
    {42, MPF_BOWED, MP_NONE}, {43, 38, MP_NONE}, {44, MPF_BOWED, MP_NONE}, {45, MPF_PLUCKED, MP_NONE}, {46, 9, MP_NONE},
    {47, 162, MP_NONE}, {51, MPF_BOWED, MP_NONE}, {55, MPF_REED, MP_NONE}, {56, 129, MP_NONE}, {58, MPF_REED, MP_NONE},
    {59, 129, MP_NONE}, {60, MPF_REED, MP_NONE}, {61, 129, MP_NONE}, {63, MPF_REED, MP_NONE}, {64, 129, MP_NONE},
    {70, 136, MP_NONE}, {71, 128, MP_NONE}, {72, 97, 0}, {73, MPF_FLUTE, MP_NONE}, {74, 101, MP_NONE},
    {75, 110, MP_NONE}, {76, 115, MP_NONE}, {77, 109, MP_NONE}, {78, 97, 0}, {79, 115, MP_NONE},
    {80, MPF_FLUTE, MP_NONE}, {81, MPF_BOWED, MP_NONE}, {83, MPF_FLUTE, MP_NONE}, {84, MPF_PLUCKED, MP_NONE}, {85, MPF_BOWED, MP_NONE},
    {86, MPF_REED, MP_NONE}, {87, MPF_PLUCKED, MP_NONE}, {97, MPF_REED, MP_NONE}, {98, 206, MP_NONE}, {99, 2, MP_NONE},
    {103, MPF_REED, MP_NONE}, {104, MPF_RAWAP, MP_NONE}, {106, 22, MP_NONE}, {107, 2, MP_NONE}, {108, 95, MP_NONE},
    {109, 127, MP_NONE}, {110, MPF_BOWED, MP_NONE}, {111, 129, MP_NONE}, {112, 156, MP_NONE}, {113, 191, MP_NONE},
    {114, 206, MP_NONE}, {115, 225, MP_NONE}, {116, 162, MP_NONE}, {117, 167, MP_NONE}, {118, 163, MP_NONE},
    {119, 210, MP_NONE}, {127, 163, MP_NONE},
};
/* web/midi.js ladders: a family's sizes, [median below (MP_LIM's index, MP_NTH: always), model, K4] */
static const uint8_t MP_LADDER[][4][3] = {
    [MPF_BOWED - MPF_BOWED] = {{2, 38, MP_NONE}, {4, 37, MP_NONE}, {8, 33, MP_NONE}, {MP_NTH, 34, MP_NONE}},
    [MPF_PLUCKED - MPF_BOWED] = {{0, 16, 127}, {3, 16, 0}, {6, 12, MP_NONE}, {MP_NTH, 15, MP_NONE}},
    [MPF_FLUTE - MPF_BOWED] = {{4, 109, MP_NONE}, {6, 97, 127}, {MP_NTH, 97, 0}, {MP_NTH, 97, 0}},
    [MPF_REED - MPF_BOWED] = {{2, 121, MP_NONE}, {7, 120, MP_NONE}, {MP_NTH, 117, MP_NONE}, {MP_NTH, 117, MP_NONE}},
    [MPF_RAWAP - MPF_BOWED] = {{5, 26, MP_NONE}, {MP_NTH, 25, MP_NONE}, {MP_NTH, 25, MP_NONE}, {MP_NTH, 25, MP_NONE}},
};

/* what one channel's notes were (mp_scan): how many, how many below each MP_LIM, its first program, its chords */
typedef struct {
    uint32_t notes, below[MP_NTH], groups, chords, last;
    uint8_t program, size, any;                 /* program: MP_NONE none; any: a note seen (last valid) */
} mp_stat_t;
static mp_stat_t mp_stat[16] STK_POOL;

/* a note-on into its channel's numbers (web/midi.js measure: a new group after more than a 32nd note) */
static void mp_count(mp_stat_t *s, uint32_t tick, uint32_t pitch)
{
    uint32_t i;
    s->notes++;
    for (i = 0; i < MP_NTH; i++)
        s->below[i] += pitch < MP_LIM[i];
    if (!s->any || tick - s->last > mp_ppq / 8u) {
        s->groups++;
        s->last = tick;
        s->size = 1;
        s->any = 1;
    } else if (++s->size == 2u) {
        s->chords++;
    }
}

static int mp_lower(const mp_stat_t *s, uint32_t i)   /* its median is below MP_LIM[i] (MP_NTH: always) */
{
    return i >= MP_NTH || s->below[i] >= (s->notes >> 1) + 1u;
}

/* Studio's choice for a channel: its model (sz_ids' id) and K4 (MP_NONE: the preset's). order: the how-many-th
 * channel without a program this is (a guess gives each a different family). web/midi.js match, resolve, and
 * build's K4 for the sizes (dizi 97 below 70, ruan 16 below 48: 127). Not as Studio: no track names are read
 * (Studio's first rule), a part is a channel of the whole file (Studio: of one track), and order counts the
 * channels that play (Studio: every part of the file), so the lines heard get different families */
static void mp_pick(const mp_stat_t *s, uint32_t drums, uint32_t order, uint8_t *id, uint8_t *k4)
{
    uint32_t target, k = MP_NONE, i;
    if (drums) {
        *id = MP_KIT;
        *k4 = MP_NONE;
        return;
    }
    if (s->program == MP_NONE) {                /* no program (and no name read here): by its texture */
        static const uint8_t ORDER[4] = {MPF_BOWED, MPF_FLUTE, MPF_PLUCKED, MPF_REED};
        if (s->chords * 3u > s->groups) {
            target = 2;
        } else if (mp_lower(s, 1)) {
            target = 16;
            k = 127;
        } else {
            target = ORDER[order % 4u];
        }
    } else {
        for (i = 0; MP_GM[i][0] < s->program; i++)
            ;
        target = MP_GM[i][1];
        k = MP_GM[i][2];
        if (s->chords * 3u > s->groups && (target == MPF_BOWED || target == MPF_FLUTE))
            target = MPF_REED;                  /* a line instrument cannot hold a section's chords: the sheng can */
    }
    if (target >= MPF_BOWED) {                  /* a family: its size by the median */
        const uint8_t(*row)[3] = MP_LADDER[target - MPF_BOWED];
        for (i = 0; !mp_lower(s, row[i][0]); i++)
            ;
        k = row[i][2];
        target = row[i][1];
    }
    if (k == MP_NONE && target == 97u)          /* build's sizes: the lower variant below this median */
        k = mp_lower(s, 6) ? 127u : 0u;
    if (k == MP_NONE && target == 16u)
        k = mp_lower(s, 0) ? 127u : 0u;
    *id = (uint8_t)target;
    *k4 = (uint8_t)k;
}

static int szp_local(unsigned id);              /* (sizhu_project.h, in project.c: the bank's place of a model) */
static uint32_t mp_index(uint32_t id)           /* a model's place in the bank, 0 if not there (midi.js known) */
{
    int i = szp_local(id);
    return i < 0 ? 0u : (uint32_t)i;
}

/* the first pass: each channel's notes, its median's place, its chords, its first program. 0, or MPE_* */
static int mp_scan(void)
{
    uint32_t k, ch, st, a, b, total = 0;
    mp_first_tempo = 500000u;
    memset(mp_stat, 0, sizeof mp_stat);
    for (ch = 0; ch < 16u; ch++)
        mp_stat[ch].program = MP_NONE;
    for (k = 0; k < mp_ntrk; k++) {
        mp_trk_t *r = &mp_trk[k];
        for (ch = 0; ch < 16u; ch++)
            mp_stat[ch].any = 0;                /* (a chord's group: within one track, as midi.js's parts) */
        r->off = 0;                             /* one track at a time: all of mp_buf, the fewest reads */
        r->cap = MP_BUF;
        mp_rewind_trk(r);
        while (!r->done) {
            int e = mp_event(r, &st, &a, &b);
            if (e < 0)
                break;
            if (e == 1 && !r->tick && a)
                mp_first_tempo = a;
            if (!e) {
                mp_stat_t *s = &mp_stat[st & 15u];
                if ((st & 0xF0u) == 0x90u && b) {
                    mp_count(s, r->tick, a);
                    total++;
                } else if ((st & 0xF0u) == 0xC0u && s->program == MP_NONE) {
                    s->program = (uint8_t)a;
                }
            }
            if (mp_advance(r))
                break;
        }
        if (mp_why == MPE_READ)
            return MPE_READ;
    }
    return total ? MPE_NONE : MPE_EMPTY;
}

/* the channels on the FILE tracks (mp_files, in track order): channel 10 on the kit (not with DRUMS OFF), the
 * busiest others; in channel order, the kit last */
static void mp_assign(uint32_t mask)
{
    uint32_t used = 0, n = 0, k, ch, order = 0, best, slots = 0, kit;
    uint8_t pick[NTRK], to[NTRK];
    for (k = 0; k < NTRK; k++)
        if ((mask >> k) & 1u)
            to[slots++] = (uint8_t)k;
    kit = slots && !mp_nodrums && mp_stat[9].notes && mp_ch_trk[9] < 0;
    while (n < slots - kit) {
        best = 16;
        for (ch = 0; ch < 16u; ch++)
            if (ch != 9u && mp_ch_trk[ch] < 0 && mp_stat[ch].notes && !((used >> ch) & 1u) &&
                (best == 16u || mp_stat[ch].notes > mp_stat[best].notes))
                best = ch;
        if (best == 16u)
            break;
        used |= 1u << best;
        n++;
    }
    for (n = 0, ch = 0; ch < 16u; ch++)
        if ((used >> ch) & 1u)
            pick[n++] = (uint8_t)ch;
    if (kit)
        pick[n++] = 9;
    for (k = 0; k < n; k++) {
        uint8_t id, k4;
        uint32_t t = to[k];
        ch = pick[k];
        mp_pick(&mp_stat[ch], ch == 9u, order, &id, &k4);
        if (ch != 9u && mp_stat[ch].program == MP_NONE)
            order++;
        mp_chan[t] = (uint8_t)ch;
        mp_ch_trk[ch] = (int8_t)t;
        mp_inst[t] = (uint8_t)mp_index(id);
        mp_k4[t] = k4;
    }
}

/* Keep the initial FILE tracks' channel choices. Reserve any remaining channels for tracks that may join later. */
static void mp_choose(void)
{
    uint32_t k;
    for (k = 0; k < 16u; k++)
        mp_ch_trk[k] = -1;
    for (k = 0; k < NTRK; k++)
        mp_chan[k] = mp_inst[k] = mp_k4[k] = MP_NONE;
    mp_assign(mp_files);
    mp_assign(~mp_files & 15u);
}

/* ---- the four tracks' sounds */

/* Build the file's sound in the inactive slot in the main loop. During playback that slot always holds
 * the other source's sound. The mix, pattern settings and other param_kept values belong to both. */
static void mp_prepare_sound(uint32_t k)
{
    static const uint8_t FX_DEF[4] = {0, 24, 28, 36};
    mp_snd_t *s = &mp_snd[k];
    const engine_t *e = ENGINES[ENGI_SIZHU];
    uint32_t i, pick = mp_inst[k] % e->npresets;
    const preset_t *pr = &e->presets[pick];
    s->eng = ENGI_SIZHU;
    s->preset = (uint8_t)pick;
    s->user = 0;
    for (i = 0; i < P_E0; i++)
        if (!param_kept(i))
            s->p[i] = TP[i].def;
    for (i = 0; i < 8u; i++)
        s->p[P_E0 + i] = pr->e[i];
    s->p[P_ATK] = pr->env[0];
    s->p[P_DEC] = pr->env[1];
    s->p[P_SUS] = pr->env[2];
    s->p[P_REL] = pr->env[3];
    s->p[P_ED_FLT] = pr->fenv;
    s->p[P_VOICE] = pr->mono ? V_LEGATO : V_POLY;
    for (i = 0; i < 4u; i++)
        s->p[P_DIST + i] = (int16_t)(pr->fx[i] ? pr->fx[i] - 1 : FX_DEF[i]);
    if (mp_k4[k] != MP_NONE)
        s->p[P_E7] = mp_k4[k];
    s->my_preset = s->preset;
}

/* In the audio ISR or with interrupts off. Swap only the sound, including any edits since the last switch. */
static void mp_swap_sound(uint32_t k)
{
    mp_snd_t *s = &mp_snd[k];
    track_t *t = &trk[k];
    uint8_t eng = t->eng_req, preset = t->preset, user = t->user;
    uint32_t i;
    t->eng_req = s->eng;
    t->preset = s->preset;
    t->user = s->user;
    s->eng = eng;
    s->preset = preset;
    s->user = user;
    for (i = 0; i < P_COUNT; i++)
        if (!param_kept(i)) {
            int16_t v = t->p[i];
            t->p[i] = s->p[i];
            s->p[i] = v;
        }
    s->set ^= 1u;
    mp_moved = 1;
}

/* The file's borrowed instrument goes back on stop. A different preset loaded by hand stays. */
static void mp_give_back(uint32_t k)
{
    mp_snd_t *s = &mp_snd[k];
    if (s->set && trk[k].eng_req == ENGI_SIZHU && trk[k].preset == s->my_preset) {
        panic_req |= (uint8_t)(1u << k);
        mp_swap_sound(k);
    }
    s->set = 0;
}

static void mp_back_sounds(void)                /* the sounds back (the main loop) */
{
    uint32_t k;
    for (k = 0; k < NTRK; k++) {
        fm1_irq_off();
        mp_give_back(k);
        fm1_irq_on();
    }
}

static void mp_set_sounds(void)
{
    uint32_t k;
    for (k = 0; k < NTRK; k++) {
        mp_snd[k].set = 0;
        if (mp_chan[k] == MP_NONE)
            continue;
        mp_prepare_sound(k);
        if ((mp_files >> k) & 1u) {
            fm1_irq_off();
            panic_req |= (uint8_t)(1u << k);
            mp_swap_sound(k);
            fm1_irq_on();
        }
    }
}

/* A live change at a quarter boundary. Stop only the outgoing source, before any new notes are played.
 * mp_top starts the first PATTERN. Later tracks start at step 1 without restarting their neighbours. */
static void __attribute__((noinline)) mp_route(uint32_t files)
{
    uint32_t changed = mp_files ^ files, k;
    if (files == 15u && LEAD_ON()) {
        seq_stop();
        lead_beat = 0;
    }
    for (k = 0; k < NTRK; k++) {
        track_t *t = &trk[k];
        if (!((changed >> k) & 1u))
            continue;
        if ((files >> k) & 1u) {
            seq_release(t);
            motion_restore(t);
            midi_bend_target[k] = mp_bend[k];
        } else {
            mp_silence(k);
        }
        if (mp_chan[k] != MP_NONE) {
            mp_swap_sound(k);
            engine_block(t);                    /* start a crossfade before this block renders a different engine */
        }
        if (LEAD_ON()) {
            motion_rebase(t);
            midi_seq_grid[k].remainder = 0;
            seq_track_start(t);
        }
    }
    mp_files = (uint8_t)files;
    seq_skip = LEAD_ON() ? mp_files : 0;
}

/* ---- the reader: the queue filled ahead of the ISR's clock */

static void mp_controls(void)                   /* the channels' controllers as at a file's start */
{
    uint32_t ch;
    for (ch = 0; ch < 16u; ch++) {
        mp_vol[ch] = 100;
        mp_expr[ch] = 127;
        mp_rpn[ch][0] = mp_rpn[ch][1] = 127;
        mp_bsemis[ch] = 2;
        mp_bcents[ch] = 0;
    }
}

static uint32_t mp_bar(uint32_t tick)           /* the bar of a tick (from 0) */
{
    return mp_mbar + (tick - mp_mtick) / (mp_bar_ticks ? mp_bar_ticks : 1u);
}

static void mp_meter(uint32_t tick, uint32_t num, uint32_t pow)   /* a time signature from tick */
{
    mp_mbar = mp_bar(tick);
    if ((tick - mp_mtick) % (mp_bar_ticks ? mp_bar_ticks : 1u))
        mp_mbar++;                              /* (mid-bar: from the next one) */
    mp_mtick = tick;
    mp_bar_ticks = pow <= 6u && num ? (mp_ppq * 4u * num) >> pow : mp_ppq * 4u;
}

static void mp_marked(uint32_t t, uint32_t tick)   /* an event at t: a mark if it starts a bar */
{
    uint32_t bar = mp_bar(tick);
    if (mp_marks && mp_mark[(mp_marks - 1u) % MP_MARKS].bar == bar)
        return;
    mp_mark[mp_marks % MP_MARKS].t = t;
    mp_mark[mp_marks % MP_MARKS].bar = bar;
    mp_marks++;
}

static void mp_rewind(uint32_t base)            /* the file from its start, its first event at base */
{
    uint32_t k;
    for (k = 0; k < mp_ntrk; k++)
        mp_rewind_trk(&mp_trk[k]);
    mp_tempo = mp_first_tempo;
    mp_tick0 = mp_t0 = 0;
    mp_mtick = mp_mbar = 0;
    mp_bar_ticks = mp_ppq * 4u;                 /* 4/4 until the file says */
    mp_base = base;
    mp_end = base;
    mp_eof = 0;
    mp_btick = 0;                               /* (the sequencer it leads: from its first step at the file's) */
    mp_controls();
}

static int mp_put(uint32_t t, uint32_t k, uint32_t op, uint32_t a, uint32_t b)   /* 0, or -1: the queue is full */
{
    mp_ev_t *e;
    if (mp_qw - mp_qr >= MP_Q)
        return -1;
    e = &mp_q[mp_qw % MP_Q];
    e->t = t;
    e->k = (uint8_t)k;
    e->op = (uint8_t)op;
    e->a = (uint8_t)a;
    e->b = (uint8_t)b;
    RING_PUBLISH();
    mp_qw++;
    return 0;
}

static uint32_t mp_rate_now(void)               /* the sequencer's grid rate at the reader's tempo: units a sample, Q16 */
{
    uint32_t q = mp_muldiv(mp_tempo, FS, 1000u), r;   /* a quarter in 1/1000 samples */
    r = mp_muldiv(MIDI_CLOCK_GRID << 16, 1000u, q ? q : 1u);
    return r > 0xFFFFFu ? 0xFFFFFu : r ? r : 1u;
}

static void mp_put_rate(uint32_t t, uint32_t op)   /* a beat or a tempo change for the sequencer the file leads */
{
    uint32_t r = mp_rate_now();
    mp_put(t, r & 0xFFu, op, (r >> 8) & 0xFFu, r >> 16);
}

static mp_trk_t *mp_first(void)                 /* the track whose event comes next (the lowest first on a tie) */
{
    mp_trk_t *best = 0;
    uint32_t k;
    for (k = 0; k < mp_ntrk; k++)
        if (!mp_trk[k].done && (!best || mp_trk[k].tick < best->tick))
            best = &mp_trk[k];
    return best;
}

/* a channel message at time t: queued for its track (most need one slot; full: -1 and nothing is lost, the event
 * is read again: the caller rewinds nothing, so it checks the room first) */
static void mp_channel(uint32_t t, uint32_t st, uint32_t a, uint32_t b)
{
    uint32_t ch = st & 15u, kind = st & 0xF0u;
    int32_t k = mp_ch_trk[ch];
    if (k < 0)
        return;
    if (kind == 0x90u && b) {
        uint32_t v = (b * mp_vol[ch] * mp_expr[ch] + 6350u) / 12700u;   /* (VOLUME 100, EXPRESSION 127: as is) */
        if (ch == 9u) {                         /* the kit: a GM drum note on its pad (web/midi.js pads) */
            static const uint8_t PAD[47] = {      /* GM notes 35..81 -> pad; any other: 2 (wooden fish) */
                0, 0, 6, 1, 6, 1, 5, 2, 5, 2, 5, 4, 7, 7, 4, 7, 10, 8, 10, 10, 4, 8, 4, 6, 10, 9, 9, 9, 9, 9, 7, 7,
                8, 8, 2, 2, 2, 2, 2, 2, 6, 2, 2, 9, 9, 10, 10};
            uint32_t pad = a >= 35u && a <= 81u ? PAD[a - 35u] : 2u;
            a = 60u + pad;
        }
        mp_put(t, (uint32_t)k, ch == 9u ? MPO_HIT : MPO_ON, a, v > 127u ? 127u : v ? v : 1u);
    } else if (kind == 0x80u || kind == 0x90u) {
        if (ch == 9u)
            return;                             /* (the kit: its gates close MP_HOLD after a hit, mp_block) */
        mp_put(t, (uint32_t)k, MPO_OFF, a, 0);
    } else if (kind == 0xE0u) {
        int32_t bend = (int32_t)(a | b << 7) - 8192;
        int32_t range = ((int32_t)mp_bsemis[ch] * 100 + mp_bcents[ch]) * 256 / 100;
        int32_t q8 = bend * range / (bend < 0 ? 8192 : 8191);
        if (ch != 9u)
            mp_put(t, (uint32_t)k, MPO_BEND, (uint32_t)q8 & 0xFFu, ((uint32_t)q8 >> 8) & 0xFFu);
    } else if (kind == 0xB0u) {
        switch (a) {
        case 7: mp_vol[ch] = (uint8_t)b; break;
        case 11: mp_expr[ch] = (uint8_t)b; break;
        case 64: if (ch != 9u) mp_put(t, (uint32_t)k, MPO_PED, b >= 64u, 0); break;
        case 101: mp_rpn[ch][0] = (uint8_t)b; break;
        case 100: mp_rpn[ch][1] = (uint8_t)b; break;
        case 6: if (!mp_rpn[ch][0] && !mp_rpn[ch][1]) mp_bsemis[ch] = (uint8_t)(b > 24u ? 24u : b); break;
        case 38: if (!mp_rpn[ch][0] && !mp_rpn[ch][1]) mp_bcents[ch] = (uint8_t)(b > 99u ? 99u : b); break;
        case 120:
        case 123: mp_put(t, (uint32_t)k, MPO_ALLOFF, 0, 0); break;
        }
    }
}

/* the queue filled to MP_AHEAD past the ISR's clock (or full); mp_until moved on. At the file's end: mp_eof */
static void mp_fill(void)
{
    uint32_t st = 0, a = 0, b = 0, horizon = mp_now + MP_AHEAD;
    mp_trk_t *r;
    while (!mp_eof) {
        uint32_t t;
        int e;
        if (MP_Q - (mp_qw - mp_qr) < 4u)
            break;                              /* (room for any event) */
        r = mp_first();
        if (!r) {
            mp_eof = 1;
            break;
        }
        if (mp_clock && mp_btick <= r->tick) {   /* switch sources before any note at the same tick */
            t = mp_base + mp_time(mp_btick);
            if ((int32_t)(t - horizon) > 0)
                break;
            mp_put_rate(t, mp_btick ? MPO_BEAT : MPO_TOP);
            mp_btick += mp_ppq;
            continue;
        }
        t = mp_base + mp_time(r->tick);
        if ((int32_t)(t - horizon) > 0)
            break;
        if ((int32_t)(t - mp_end) > 0)
            mp_end = t;
        e = mp_event(r, &st, &a, &b);
        if (e == 0) {
            mp_marked(t, r->tick);
            mp_channel(t, st, a, b);
        } else if (e == 1 && a) {               /* the tempo from here */
            mp_t0 = mp_time(r->tick);
            mp_tick0 = r->tick;
            mp_tempo = a;
            if (mp_clock)
                mp_put_rate(t, MPO_TEMPO);
        } else if (e == 3) {
            mp_meter(r->tick, a, b);
        }
        if (e < 0)
            r->done = 1;
        else
            mp_advance(r);
        if (mp_why == MPE_READ)
            return;
    }
    r = mp_first();
    mp_until = !r ? mp_end + 1u : mp_base + mp_time(mp_clock && mp_btick < r->tick ? mp_btick : r->tick);
}

/* ---- starting and stopping */

/* the ISR stops, the player's notes let go, the queue emptied; the sequencer the file leads stops with it, in the
 * same pass (its FILE tracks' steps must never play) and before the tracks' sounds go back */
static void mp_cut(void)
{
    uint32_t k;
    fm1_irq_off();
    if (mp_isr_on)
        for (k = 0; k < NTRK; k++)
            mp_release(k);
    if (LEAD_ON() && song.playing)
        seq_stop();
    lead_beat = 0;
    seq_skip = 0;
    mp_isr_on = 0;
    mp_free = 0;
    mp_gnew = 0;
    mp_qr = mp_qw = 0;
    fm1_irq_on();
}

static void mp_stop(int why)                    /* the file ends: the sounds back */
{
    mp_wait = 0;
    if (!mp_on)
        return;
    mp_cut();
    mp_shut();
    mp_back_sounds();
    mp_on = 0;
    mp_why = (uint8_t)why;
}

static int disk_path(void)
{
    uint32_t a = str_len(mp_folder);
    if (a + str_len(mp_name) + 2u > sizeof mp_path)
        return MPE_NOFILE;
    str_cpy(mp_path, mp_folder, sizeof mp_path);
    if (a) {
        mp_path[a] = '/';
        a++;
    }
    str_cpy(mp_path + a, mp_name, sizeof mp_path - a);
    return 0;
}

/* the file mp_folder / mp_name ready to play at base: opened, scanned, its channels and instruments chosen and
 * set. 0, or MPE_* (nothing set) */
static int mp_load(uint32_t base)
{
    int r;
    if (disk_path())
        return MPE_NOFILE;
    mp_why = MPE_NONE;
    if ((r = mp_open()) || (r = mp_scan())) {
        mp_shut();
        return r;
    }
    mp_share();
    mp_clock = !song.g[G_CLOCK];
    mp_files = (uint8_t)(mp_clock ? ~mp_pat & 15u : 15u);      /* (an external clock: every track the file's) */
    mp_choose();
    mp_set_sounds();
    mp_rewind(base);
    return MPE_NONE;
}

static void mp_go(void)                         /* the ISR plays from its clock 0, the queue filled first */
{
    mp_marks = 0;
    mp_now = 0;
    mp_qr = mp_qw = 0;
    mp_free = 0;
    mp_under = 0;
    mp_fill();
    mp_low_ms = 0xFFFFFFFFu;
    mp_gap_ms = 0;
    mp_poll_ms = fm1_ms;
    mp_started = fm1_ms;
    RING_PUBLISH();
    mp_isr_on = 1;
}

static int mp_seq_busy(void) { return song.playing || chain_busy() || seq_counting() || transport_req; }

static int mp_start(void)                       /* mp_folder / mp_name from its start: 0, or MPE_* (mp_why) */
{
    int r;
    if ((r = mp_load(MP_LEAD)) != MPE_NONE) {
        mp_why = (uint8_t)r;
        return r;
    }
    mp_on = 1;
    mp_seq_cut = 0;
    mp_go();
    return MPE_NONE;
}

/* the USB DISK page: play the file `name` of folder `folder`. 0, or MPE_* (the screen says why). The sequencer
 * stops first: the file starts when it has (mp_poll), the tracks' sounds kept as MOTION gave them back */
static int mp_play(const char *folder, const char *name)
{
    if (mp_on)
        mp_stop(MPE_STOP);
    str_cpy(mp_folder, folder, sizeof mp_folder);
    str_cpy(mp_name, name, sizeof mp_name);
    if (mp_seq_busy()) {
        transport_req = 2;
        mp_wait = 1;
        return MPE_NONE;
    }
    return mp_start();
}

/* FOLDER: the next MIDI file after mp_name in mp_folder, in the list's order (stk_order), else the folder's
 * first. 1 found (mp_name set), 0 none */
static int mp_next(void)
{
    int after = 0, any = 0;
    str_cpy(mp_path, mp_name, sizeof mp_path);  /* the one that played (mp_load builds the path again) */
    if (f_opendir(&mp_dir, mp_folder) != FR_OK)
        return 0;
    while (f_readdir(&mp_dir, &mp_info) == FR_OK && mp_info.fname[0]) {
        const char *n = mp_info.fname;
        if ((mp_info.fattrib & (AM_DIR | AM_HID | AM_SYS)) || n[0] == '.' || !stk_is_midi(n))
            continue;
        if (!any || stk_order(0, n, 0, mp_alt) < 0)
            str_cpy(mp_alt, n, sizeof mp_alt);
        any = 1;
        if (stk_order(0, n, 0, mp_path) > 0 && (!after || stk_order(0, n, 0, mp_name) < 0)) {
            str_cpy(mp_name, n, sizeof mp_name);
            after = 1;
        }
    }
    f_closedir(&mp_dir);
    if (any && !after)
        str_cpy(mp_name, mp_alt, sizeof mp_name);
    return any;
}

/* the main loop, every pass (main.c, after stick_poll): the reader, the file's end, REPEAT */
static void mp_poll(void)
{
    uint32_t gap = fm1_ms - mp_poll_ms;
    if (mp_wait && (stick_state() != STK_READY || !mp_seq_busy())) {   /* the sequencer has stopped: the file */
        mp_wait = 0;
        if (stick_state() == STK_READY)
            mp_start();
        else
            mp_why = MPE_GONE;
        return;
    }
    if (!mp_on)
        return;
    mp_poll_ms = fm1_ms;
    if (gap > mp_gap_ms)
        mp_gap_ms = gap;
    if (mp_seq_cut) {                           /* the ISR stopped it (the sequencer started or stopped elsewhere) */
        int why = mp_seq_cut;
        mp_seq_cut = 0;
        mp_stop(why);
        return;
    }
    if (stick_state() != STK_READY) {
        mp_stop(MPE_GONE);
        return;
    }
    if (!mp_eof) {
        uint32_t lead = (int32_t)(mp_until - mp_now) > 0 ? (mp_until - mp_now) / (FS / 1000u) : 0u;
        if (lead < mp_low_ms)
            mp_low_ms = lead;
        mp_fill();
        if (mp_why == MPE_READ) {
            mp_stop(MPE_READ);
            return;
        }
    }
    if (!mp_eof)
        return;
    if (mp_repeat == MPR_FILE && mp_end != mp_base) {   /* FILE: again from its end, no gap */
        mp_free = 0;                            /* (REPEAT set after the end was queued: the clock waits again) */
        mp_rewind(mp_end);
        mp_fill();
        return;
    }
    mp_free = 1;                                /* the end is queued: the clock runs on to it */
    if (mp_qr != mp_qw || (int32_t)(mp_now - mp_end) < (int32_t)(FS / 4u))
        return;                                 /* the last notes still to play, a moment to ring */
    if (mp_repeat == MPR_FOLDER) {               /* the next that plays; a round with none: the end */
        uint32_t tries;
        static char first[256] STK_POOL;
        str_cpy(first, mp_name, sizeof first);
        mp_cut();
        mp_back_sounds();
        for (tries = 0; tries <= STK_MAX && mp_next(); tries++) {
            if (mp_load(MP_GAP) == MPE_NONE) {
                mp_go();
                return;
            }
            if (str_eq(mp_name, first))
                break;
        }
        mp_back_sounds();
        mp_shut();
        mp_on = 0;
        mp_why = MPE_END;
        return;
    }
    mp_stop(MPE_END);
}

static int mp_busy(void) { return mp_on || mp_wait; }   /* (ui.c transport_busy) */
static int mp_playing(const char *folder, const char *name)   /* this file plays (or waits to) */
{
    return mp_busy() && str_eq(folder, mp_folder) && str_eq(name, mp_name);
}
static uint32_t mp_seconds(void) { return mp_on ? (fm1_ms - mp_started) / 1000u : 0u; }
static uint32_t mp_bar_now(void)                /* the bar the ISR's clock is in (from 1), 0 before the first */
{
    uint32_t i, n = mp_marks < MP_MARKS ? mp_marks : MP_MARKS, now = mp_now, bar = 0, best = 0;
    for (i = 0; i < n; i++) {
        uint32_t k = (mp_marks - 1u - i) % MP_MARKS;
        if ((int32_t)(mp_mark[k].t - now) <= 0 && (!best || (int32_t)(mp_mark[k].t - best) > 0)) {
            best = mp_mark[k].t;
            bar = mp_mark[k].bar + 1u;
        }
    }
    return mp_on ? bar : 0u;
}
static int mp_take_why(void) { int w = mp_why; mp_why = MPE_NONE; return w; }
static uint32_t mp_bpm_now(void)                /* the file's tempo now, while it leads (the header's, ui_draw.c) */
{
    return (mp_muldiv(mp_rate, FS * 120u, MIDI_CLOCK_GRID << 16) + 1u) / 2u;
}

#endif
