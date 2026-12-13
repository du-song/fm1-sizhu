// SPDX-License-Identifier: GPL-3.0-only
#include "web_fm1.h"
static project_store_t raw;
EXPORT uint8_t *sim_bytes(void) { return raw.raw; }
EXPORT uint16_t *sim_screen(void) { return web_fb; }
EXPORT uint32_t sim_step(void) { return trk[0].seq_idx; }
EXPORT uint32_t sim_tempo(int bpm) {
    if(bpm) song.g[G_BPM]=clamp(bpm,40,240);
    return song.g[G_BPM];
}
/* Use the sequencer's clock for previews, including triplet divisions. */
EXPORT unsigned sim_step_frames(void) { return div_samples(trk[0].p[P_SDIV]); }
EXPORT void sim_transport(int start) { transport_req=start?(song.playing?3:1):2; }
/* Limit only the virtual performance to a page. Keep automation that was
 * already in effect at its start, but never carry over single-step locks. */
static unsigned first_step;
static int studio_page(project_t *p,unsigned first) {
    if(first>=NSTEP)return 0;
    for(unsigned t=0;t<NTRK;t++){
        proj_trk_t *lane=&p->t[t];
        int len=lane->p[P_SLEN]-(int)first;
        if(len<=0)return 0;
        lane->p[P_SLEN]=len>8?8:len;
        memmove(lane->step,lane->step+first,lane->p[P_SLEN]*sizeof(step_t));
    }
    motion_store_t *m=&p->motion;
    for(unsigned step=0;step<first;step++){
        for(unsigned i=0;i<m->count;i++){
            motion_event_t e=m->event[i];
            unsigned t=e.place>>6;
            if((e.place&63)==step && !(e.param&MOTION_LOCK) && (m->on&(1u<<t)))
                p->t[t].p[e.param]=e.value;
        }
    }
    unsigned n=0;
    for(unsigned i=0;i<m->count;i++){
        motion_event_t e=m->event[i];
        unsigned step=e.place&63;
        if(step<first || step>=first+8)continue;
        e.place-=first;
        m->event[n++]=e;
    }
    m->count=n;
    p->sum=proj_sum(p);
    first_step=first;
    return 1;
}
static int sim_boot(int page) {
    web_nor_erase();
    web_master(900);
    web_boot();
    for(int i=0;i<21;i++)web_render(1024);
    if(!proj_import(&proj_scratch,&raw,sizeof raw))return 0;
    proj_bound(&proj_scratch);
    first_step=0;
    if(page>=0 && !studio_page(&proj_scratch,page))return 0;
    if(project_restore_runtime(&proj_scratch))return 0;
    web_render(256);
    sim_transport(1);
    return FS;
}
EXPORT int sim_init(void) { return sim_boot(-1); }
static unsigned studio_clock;
EXPORT int sim_studio(int page) {
    int fs=sim_boot(page);
    song.g[G_CLOCK]=0;
    /* For imported parts with different lengths, finish with the longest. */
    unsigned longest=0;
    for(unsigned i=0;i<NTRK;i++){
        unsigned length=len48_of(trk[i].p[P_SLEN],trk[i].p[P_SDIV]);
        if(length>longest){longest=length;studio_clock=i;}
    }
    return fs;
}
/* Use the sequencer's own wrap counter even for one-step patterns, tempo
 * changes and live loop toggles. The dialog simulator keeps its own transport. */
EXPORT int sim_studio_render(unsigned n,int loop) {
    track_t *clock=&trk[studio_clock];
    unsigned pass=clock->cond_loop;
    int running=song.playing;
    if(!loop){
        /* Do not anticipate the next pass's first note on the final step. */
        for(unsigned i=0;i<NTRK;i++)
            if(trk[i].seq_idx+1==trk[i].p[P_SLEN])trk[i].nd_early=ND_NONE;
    }
    web_render(n);
    return !loop && running && clock->cond_loop!=pass;
}
EXPORT unsigned sim_instrument(unsigned t) {
    return t<NTRK && trk[t].engine==ENGI_SIZHU ? sz_ids[trk[t].p[P_E0]] : 0;
}
EXPORT unsigned sim_motion(void) { return motion.count; }
EXPORT int sim_param(unsigned t,unsigned k) {
    return t<NTRK && k<8 ? trk[t].p[P_E0+k] : -1;
}

/* Studio shares the firmware decoder. Change only editable fields between
 * render blocks so that envelopes, transport and recorded gestures continue. */
EXPORT unsigned sim_track_step(unsigned t) { return t<NTRK ? first_step+trk[t].seq_idx : 0; }
EXPORT int sim_edit(void) {
    if(!proj_import(&proj_scratch,&raw,sizeof raw))return 0;
    proj_bound(&proj_scratch);
    if(first_step && !studio_page(&proj_scratch,first_step))return 0;
    sim_tempo(proj_scratch.g[G_BPM]);
    for(unsigned i=0;i<NTRK;i++){
        track_t *t=&trk[i];
        const proj_trk_t *source=&proj_scratch.t[i];
        t->p[P_MUTE]=source->p[P_MUTE];
        if(source->engine!=ENGI_SIZHU || source->preset==PROJ_DEF_SOUND)continue;
        memcpy(t->step,source->step,sizeof t->step);
        if(motion_base_value(t,P_E0)!=source->p[P_E0]){
            t->p[P_E0]=source->p[P_E0];
            motion_capture(t,P_E0,t->p[P_E0]);
        }
    }
    return 1;
}
