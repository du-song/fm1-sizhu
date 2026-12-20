// SPDX-License-Identifier: GPL-3.0-only
// The browser export follows the sequencer's decisions (including ties,
// swing, nudges, conditions and drum lanes). The hardware build is unchanged.
static int capture_notes;
static unsigned note_count;
static struct { uint32_t frame; uint8_t track, pitch, velocity, reserved; } notes[256];
static void capture_note(track_t *t, uint32_t pitch, uint32_t velocity)
{
    unsigned i=(unsigned)(t-trk);
    if(!capture_notes || i>=NTRK || t->p[P_MUTE])return;
    unsigned at=note_count++;
    if(at>=NELEM(notes))return; // reported to the caller as overflow
    notes[at].frame=song.tick*CTL;
    notes[at].track=i;
    notes[at].pitch=pitch;
    notes[at].velocity=velocity;
}
#define trk_note_on(t,n,v) (capture_note(t,n,v),trk_note_on(t,n,v))
#define trk_note_off(t,n) (capture_note(t,n,0),trk_note_off(t,n))
#include "seq.c"
#undef trk_note_on
#undef trk_note_off
