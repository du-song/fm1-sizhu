/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du */
/* Plays a list of notes on SAMPLE's PIANO through the firmware's voices, effects and master, to a 16-bit stereo WAV:
 * what the device plays. tools/piano_music.py writes the list and builds this file once for each sample header
 * (PIANO with one string a note, and with unison strings).
 *   piano_music EVENTS OUT.wav REVERB
 * EVENTS: a line "SAMPLE NOTE VELOCITY" for each event, in time order; VELOCITY 0 ends the note; the last line
 * gives the end of the file (NOTE 0). REVERB: the track's send to the ROOM reverb, 0 .. 127. */
#define main felucca_hostsim
#include "../tests/hostsim.c"
#undef main

int main(int argc, char **argv)
{
    static int32_t audio[CTL * 2];
    long at = 0, pos = 0, end = 0;
    int note = 0, vel = 0, more, peak = 0;
    FILE *ev, *w;
    if (argc != 4) {
        fprintf(stderr, "piano_music EVENTS OUT.wav REVERB\n");
        return 2;
    }
    ev = fopen(argv[1], "r");
    w = fopen(argv[2], "wb");
    if (!ev || !w) {
        fprintf(stderr, "piano_music: cannot open %s\n", ev ? argv[2] : argv[1]);
        return 2;
    }
    while (fscanf(ev, "%ld %d %d", &at, &note, &vel) == 3)
        end = at;
    rewind(ev);
    end = (end + CTL - 1) / CTL * CTL;
    host_tracks_init();                               /* (the reverb is ROOM, at its default SIZE and DAMP) */
    host_preset(&trk[0], ENGI_SAMPLE, 0);             /* SET PIANO */
    for (int i = P_DIST; i <= P_REV; i++)
        trk[0].p[i] = 0;
    trk[0].p[P_REV] = (int16_t)atoi(argv[3]);
    wav_hdr(w, (uint32_t)end);
    more = fscanf(ev, "%ld %d %d", &at, &note, &vel) == 3;
    for (; pos < end; pos += CTL) {
        for (; more && at <= pos; more = fscanf(ev, "%ld %d %d", &at, &note, &vel) == 3) {
            if (!note)
                continue;
            if (vel)
                trk_note_on(&trk[0], (uint32_t)note, (uint32_t)vel);
            else
                trk_note_off(&trk[0], (uint32_t)note);
        }
        mix_block(audio, CTL);
        for (int i = 0; i < CTL * 2; i += 2) {
            if (abs(audio[i]) > peak)
                peak = abs(audio[i]);
            wav_put(w, audio[i], audio[i + 1]);
        }
    }
    fclose(w);
    fclose(ev);
    printf("%s %d\n", ENGINES[ENGI_SAMPLE]->presets[0].name, peak);
    return 0;
}
