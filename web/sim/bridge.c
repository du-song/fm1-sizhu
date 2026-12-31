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
static int page_mode;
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
/* A Studio preview can preload up to three user samples before the
 * firmware scans flash. Each fresh boot starts with empty sample slots. */
static int prepared;
EXPORT uint8_t *sim_sample(unsigned slot){
    if(slot>=SMP_USER_SLOTS)return 0;
    if(!prepared)web_nor_erase();
    prepared=1;
    return nor+SMP_USER_BASE+slot*SMP_USER_SIZE;
}
static int sim_boot(int page) {
    if(!prepared)web_nor_erase();
    prepared=0;
    web_master(900);
    web_boot();
    for(int i=0;i<21;i++)web_render(1024);
    if(!proj_import(&proj_scratch,&raw,sizeof raw))return 0;
    proj_bound(&proj_scratch);
    page_mode=page>=0;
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
// Length of one preview pass, including an unpaired swung step.
EXPORT unsigned sim_frames(void){
    track_t *t=&trk[studio_clock];
    unsigned period=div_samples(t->p[P_SDIV]),frames=0;
    for(unsigned i=0;i<t->p[P_SLEN];i++)frames+=step_samples(t,period,i);
    return frames;
}
EXPORT void *sim_midi(void){
    note_count=0;
    capture_notes=1;
    return notes;
}
EXPORT int sim_midi_count(void){
    unsigned n=note_count;
    note_count=0;
    return n>NELEM(notes)?-1:(int)n;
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
    if(page_mode && !studio_page(&proj_scratch,first_step))return 0;
    for(unsigned k=0;k<G_COUNT;k++)
        if(k!=G_CLOCK && k!=G_SLOT && k!=G_LOAD && k!=G_SAVE)
            song.g[k]=clamp(proj_scratch.g[k],GP[k].min,GP[k].max);
    song.temper=proj_scratch.temper;
    song.tonic=proj_scratch.tonic;
    /* Reconstruct held values when records change, including deleted ones.
     * Keep active locks without rerolling the current step's chance. */
    int changed=memcmp(&motion,&proj_scratch.motion,sizeof motion)!=0;
    if(changed)motion=proj_scratch.motion;
    for(unsigned i=0;i<NTRK;i++){
        track_t *t=&trk[i];
        const proj_trk_t *source=&proj_scratch.t[i];
        /* Studio restarts on engine changes. Imported legacy defaults are
         * resolved at boot and do not have editable sound bytes. */
        if(source->preset>=PROJ_DEF_KEEP){
            t->p[P_MUTE]=source->p[P_MUTE];
            continue;
        }
        if(source->engine==ENGI_FM6){
            uint8_t voice[FP_SIZE+1u];
            fm6_unpack(proj_scratch.fm6[i],voice);
            if(memcmp(voice,fm6_patch[i],FP_SIZE)){
                fm6_set_patch(i,voice);
                fm6_adopt(i);
            }
        }
        memcpy(t->step,source->step,sizeof t->step);
        unsigned locked=0;
        if(changed){
            for(unsigned w=0;w<NELEM(motion_locked[i]);w++)locked|=motion_locked[i][w];
            motion_restore(t);
        }
        for(unsigned k=0;k<P_COUNT;k++){
            if(motion_base_value(t,k)==source->p[k])continue;
            /* An event that already took effect still overrides the new default. */
            if(!(motion_active[i][k/32]&(1u<<(k%32))))t->p[k]=source->p[k];
            motion_capture(t,k,source->p[k]);
        }
        if(changed && song.playing)
            for(unsigned step=0;step<=t->seq_idx && step<NSTEP;step++)
                motion_step(t,step,&motion,step==t->seq_idx && locked);
    }
    return 1;
}

/* Build-time Studio metadata. Run on a separate simulator instance so the
 * factory sound, retained settings and display values use the panel code. */
EXPORT unsigned sim_engine(unsigned id){
    if(!eng_ok(id))return 0;
    str_cpy((char*)raw.raw,ENGINES[id]->name,24);
    trk[0].eng_req=trk[0].engine=id;
    return ENGINES[id]->npresets;
}
EXPORT unsigned sim_factory(unsigned slot){
    track_t *t=&trk[0];
    const engine_t *e=ENGINES[t->engine];
    if(slot>=e->npresets || preset_orig(e,slot)!=slot)return 0;
    apply_preset_to(t,slot);
    for(unsigned k=0;k<P_COUNT;k++){
        raw.raw[k]=param_kept(k)?255:t->p[k]+64;
        raw.raw[P_COUNT+k]=ev_id_ok(t,k);
    }
    str_cpy((char*)raw.raw+2*P_COUNT,e->presets[slot].name,16);
    if(e==&ENG_FM6)fm6_pack(fm6_patch[0],raw.raw+2*P_COUNT+16);
    return e==&ENG_SIZHU?sz_ids[slot]:1;
}
/* Descriptor hooks depend on the first two engine controls (e.g. LOFI
 * chip and wave). Export only choices the hardware actually browses. */
EXPORT int sim_control(unsigned k,int first,int second){
    track_t *t=&trk[0];
    if(k>=8)return 0;
    t->p[P_E0]=first;
    t->p[P_E1]=second;
    const param_desc_t *d=track_desc(t,P_E0+k);
    if(d->min>=d->max)return 0;
    raw.raw[0]=d->min+64;
    raw.raw[1]=d->max+64;
    raw.raw[2]=d->fmt==F_ENUM || d->names==N_FM6_PATCH || d->names==N_FM6_ALG;
    str_cpy((char*)raw.raw+3,d->label,16);
    return (int)(uintptr_t)d;
}
EXPORT int sim_choice(unsigned k,int value){
    const param_desc_t *d=track_desc(&trk[0],P_E0+k);
    if(enum_skip(d,value))return 0;
    str_cpy((char*)raw.raw,d->names[value],24);
    if(d->unit)str_cpy((char*)raw.raw+24,d->unit,12);
    else raw.raw[24]=0;
    return 1;
}
/* The project of a new device, as stored bytes: the base of a compact score. */
EXPORT int sim_blank(void){
    project_capture(&proj_scratch);
    return proj_pack(&raw,&proj_scratch);
}
EXPORT int sim_display(unsigned index,int value,int insert,int sync){
    if(index>=P_COUNT+G_COUNT)return 0;
    track_t *t=&trk[0];
    t->p[P_ITYPE]=insert;
    t->p[P_ESYNC]=sync;
    const param_desc_t *d=index<P_COUNT?track_desc(t,index):&GP[index-P_COUNT];
    if(value<d->min || value>d->max || d->fmt==F_ENUM || d->fmt==F_NOTE)return 0;
    const char *unit;
    char val[16];
    param_format(d,value,val,&unit);
    char *out=(char*)raw.raw;
    str_cpy(out,val,16);
    if(unit && *unit){
        unsigned n=str_len(out);
        out[n]=' ';
        str_cpy(out+n+1,unit,12);
    }
    return 1;
}

/* The guide's demo (web/demo.js) plays a scene script on this simulator: keys and buttons go through web_keys and
 * web_buttons as from the panel; the rest of a script goes through here. A parameter value or a list load is what a
 * knob turn or the PRESETS list would set (the knob's own value, without its acceleration). Keep DEMO_P and DEMO_G
 * in the order of the internal demo's generator (gen_web.py). */
static const uint8_t DEMO_P[]={P_E0,P_E1,P_E2,P_E3,P_E4,P_E5,P_E6,P_E7,P_LEVEL,P_ATK,P_DEC,P_SUS,P_REL,P_ROOT,P_SCALE,
                               P_QUANT,P_TRANS,P_DIST,P_CHOR,P_DLY,P_REV,P_VOICE,P_GLIDE,P_PAN,P_MUTE,P_GLMODE,P_PRIO,P_SPRD};
static const uint8_t DEMO_G[]={G_RTYPE,G_RSIZE,G_RDAMP,G_BPM};
enum{DEMO_BOOT,DEMO_PARAM,DEMO_GLOBAL,DEMO_LIST,DEMO_PARTS,DEMO_SELECT,DEMO_AMBIENCE,DEMO_TUNING,DEMO_OCTAVE,DEMO_SPACE};
EXPORT int sim_demo(unsigned cmd,int a,int b,int c){
    switch(cmd){
    case DEMO_BOOT:                                    /* a new device; the power-on picture ends */
        web_nor_erase();
        web_master(900);
        web_boot();
        for(int i=0;i<70;i++)web_render(1024);
        return FS;
    case DEMO_PARAM:{                                  /* part a, DEMO_P[b] = c */
        if((unsigned)a>=NTRK || (unsigned)b>=NELEM(DEMO_P))return 0;
        track_t *t=&trk[a];
        const param_desc_t *d=track_desc(t,DEMO_P[b]);
        t->p[DEMO_P[b]]=(int16_t)clamp(c,d->min,d->max);
        break;
    }
    case DEMO_GLOBAL:
        if((unsigned)a>=NELEM(DEMO_G))return 0;
        song.g[DEMO_G[a]]=(int16_t)clamp(b,GP[DEMO_G[a]].min,GP[DEMO_G[a]].max);
        break;
    case DEMO_LIST:{                                   /* part a: SiZhu sound b, as a load from the PRESETS list */
        if((unsigned)a>=NTRK || (unsigned)b>=NELEM(sz_bank))return 0;
        track_t *t=&trk[a];
        t->eng_req=ENGI_SIZHU;
        apply_preset_to(t,(uint32_t)b);
        sz_play_defaults(t);
        break;
    }
    case DEMO_PARTS: sz_parts=(uint8_t)clamp(a,1,4); break;
    case DEMO_SELECT: if((unsigned)a>=NTRK)return 0; track_focus((uint32_t)a); break;
    case DEMO_AMBIENCE: am_scene=(uint8_t)a; am_level=(uint8_t)b; break;
    case DEMO_TUNING: song.temper=(uint8_t)a; song.tonic=(uint8_t)b; break;
    case DEMO_OCTAVE: song.octave=(int8_t)clamp(a,-3,3); break;
    case DEMO_SPACE:                                   /* SPACE page knob a (0..3) at b, its card lit */
        sp_set((uint32_t)a&3u,clamp(b,0,127));
        ui.hot_col=(uint8_t)(a&3);
        ui.hot_t=40;
        break;
    default: return 0;
    }
    ui.force=1;
    return 1;
}

/* Shared front-panel controls used by the web simulator. */
EXPORT unsigned panel_track(void){return song.sel;}
EXPORT unsigned panel_home(void){return ui.home;}
EXPORT unsigned panel_page(void){return cur_fam();}
EXPORT unsigned panel_play(void){return song.playing;}
EXPORT unsigned panel_rec(void){return (song.rec >> song.sel)&1;}
EXPORT int panel_octave(void){return song.octave;}
EXPORT int panel_load(unsigned slot){
    if(slot>=NELEM(sz_bank))return 0;
    return sim_demo(3,song.sel,slot,0);
}
