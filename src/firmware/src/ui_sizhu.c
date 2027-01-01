/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * SiZhu performance view. All work stays on the UI thread. No history buffer:
 * voices carry the note, articulation clock, and decay across page changes. */
#include "sizhu_art.h"
_Static_assert(NELEM(sz_plates_offset)==NELEM(sz_bodies),"one drawing per model");

static int sz_small;
static int sz_x(int x) { return (x>>sz_small)+60*sz_small; }
static int sz_y(int y) { return ((52+y)>>sz_small)+5*sz_small; }

static void sz_line(int x,int y,int u,int v,uint16_t ink)
{
    cv_line(sz_x(x),sz_y(y),sz_x(u),sz_y(v),ink);
}

static int sz_sin(uint32_t phase,int radius)
{
    return (osc_sine(phase)*radius+16384)>>15;
}

static void sz_oval(int x,int y,int w,int h,uint16_t ink)
{
    int a=x, b=y+h;
    unsigned step=w+h<24?8:2;
    for (unsigned k=step;k<=128;k+=step) {
        int u=x+sz_sin(k<<25,w), v=y+sz_sin((k+32)<<25,h);
        sz_line(a,b,u,v,ink);
        a=u; b=v;
    }
}

static void sz_plate(unsigned id)
{
    const uint16_t inks[]={T_LINE,T_DIM,T_MID,T_THEME};
    const uint8_t *parts=sz_plates+sz_plates_offset[id];
    while (*parts) {
        const uint8_t *p=sz_paths+sz_paths_offset[*parts++-1];
        int x=0, y=0;
        uint16_t ink=T_MID;
        while (*p) {
            int op=*p++;
            if (op<240) {
                int v=(*p&127)-64;
                if (*p++<128) sz_line(x,y,op,v,ink);
                x=op; y=v;
            } else if (op<244) ink=inks[op-240];
            else {
                if (op==244) sz_oval(p[0],p[1]-64,p[2],p[3],ink);
                else cv_rect(sz_x(p[0]),sz_y(p[1]-64),(p[2]+sz_small)>>sz_small,
                             (p[3]+sz_small)>>sz_small,ink);
                p+=4;
            }
        }
    }
}

/* HOME and EDIT draw the selected part only, as K1..K4 and the name at the bottom: the notes of the other parts
 * (the keys of a split layout, the sequencer, MIDI IN, a MIDI file) never change the drawing. The lead: the part's
 * newest held note, then its release; -1 when it is silent (or the power-on sound's lent track, voice.c loan). */
static int sz_lead(const track_t *t)
{
    int lead=-1;
    uint32_t best=0, now=vage;
    if (t->engine!=ENGI_SIZHU || t->eng_req!=ENGI_SIZHU || (uint32_t)(t-trk)==loan.k) return -1;
    for (unsigned i=0;i<NVOICE;i++) {
        const voice_t *v=t->v+i;
        uint32_t rank=((uint32_t)v->gate<<31) | (0x7fffffff-((now-v->age)&0x7fffffff));
        if (v->active && rank>best) { best=rank; lead=i; }
    }
    return lead;
}

/* a SiZhu part sounds: the landscape (MENU > SCENE) waits until all four are silent, not only the selected one */
static int sz_sounding(void)
{
    for (unsigned j=0;j<NPART;j++)
        if (sz_lead(&trk[j])>=0) return 1;
    return 0;
}

#if !defined(SIZHU_SZ40) && !defined(SIZHU_SZ41)
/* The kit keeps its own drawing (大鼓 板鼓 木鱼 大锣 钹, left to right). A pad rings the drum nearest to it:
 * 堂鼓 手鼓 on the 大鼓, 排鼓 on the 板鼓, 南梆子 on the 木鱼, 小锣 编钟 on the 大锣, 碰铃 on the 钹. */
static const uint8_t sz_kit_drum[12]={0,1,2,3,4,0,2,1,3,0,4,3};
#define SZ_KIT_DRUM(note) sz_kit_drum[(note)%12u]

/* The narrow tongue and the struck end move in opposite directions about
 * the waist (Wang et al., fig. 2). Project the flex into the plane of the LCD. */
static void sz_kouxian_reed(int leaf,int bend,int power,int mouth,int tongue)
{
    int outer=leaf==0 || leaf==3, side=leaf<2?-1:1;
    int x=outer?108:118, y=side*(outer?16:6)+bend;
    int end=side*(outer?33:11)-bend/2;
    uint16_t ink=power?ux_mix(T_DIM,T_ACCENT,clamp(35+power*2,0,100)):T_THEME;
    sz_line(x,y,x+70,end-4,ink);
    sz_line(x,y,x+70,end+4,ink);
    if (power) {
        int a=12+mouth/5, b=44+tongue/5;
        int ya=y+(end-y)*a/70, yb=y+(end-y)*b/70;
        sz_oval(x+b,yb,2,2,T_TEXT);
        sz_oval(x+a,ya,3,3,T_TEXT);
        cv_rect(sz_x(x+a)-1,sz_y(ya)-1,3,3,T_ACCENT);
    }
}
#else
#define SZ_KIT_DRUM(note) ((note)%5u)
#endif

#include "ui_landscape.c"

static void graph_sizhu(const track_t *t)
{
    int lead=sz_lead(t);
    if (ui.home && am_scene && !sz_sounding()) {
        graph_landscape(am_scene);
        return;
    }
    const volatile sz_voice *voices=ENG_MEM(t-trk);
    const int16_t *p=t->p+P_E0;
    unsigned id=sz_model((unsigned)p[0]);
    int kind=sz_bodies[id].kind, hit=kind>=SZ_HIT;
    int latest=-1;
#if !defined(SIZHU_SZ40) && !defined(SIZHU_SZ41)
    int8_t reed_power[4]={0}, reed_bend[4]={0};
#endif

    sz_small=cv_h==LG_H_GRAPH;
    cv_oy=0;
    sz_plate(id);
    int base=sz_small?23:99;
    cv_text(13,base,&AF_S,sz_active_name(t),T_TEXT);
    if (!sz_small) {
        for (int k=0;k<25;k++) cv_rect(64+5*k,k%12?106:104,1,k%12?3:7,k%12?T_DIM:T_MID);
        /* HOME: the other parts' notes, dim, under the selected part's */
        for (unsigned j=0;ui.home && j<NPART;j++) {
            const track_t *o=&trk[j];
            if (o==t || j==loan.k) continue;
            for (int i=0;i<NVOICE;i++) {
                const voice_t *v=o->v+i;
                int power=clamp(v->env_out,0,32767)>>10;
                if (v->active) cv_rect(63+(v->note+12)%24*5,110-(power>>1),3,3+(power>>1),T_DIM);
            }
        }
    }

    for (int i=0;i<NVOICE;i++) {
        const voice_t *v=t->v+i;
        if (!v->active || t->engine!=ENGI_SIZHU) continue;
        unsigned note=v->note;
        const volatile sz_voice *s=voices+i;
#if defined(SIZHU_SZ40) || defined(SIZHU_SZ41)
        if (s->id!=(id==3?27+note%5:id)) continue;
#else
        if (s->id!=(id==3?sz_kit_pad(note)->model:id)) continue;
#endif
        if (i==lead) latest=note;
        int level=clamp(v->env_out,0,32767);
        if (kind==SZ_PICK || hit) level=level*clamp(s->level[0],0,32767)>>15;
        int clock=clamp((int)s->clock,0,65536);
        int pulse=clamp(20-clock/420,0,20);
        int power=level>>10;
        /* Very short drum modes can die between display frames. Keep a
         * velocity-scaled ripple through the first 190 ms of each stroke. */
        if (hit) power=clamp(power,(pulse*v->vel)>>7,31);
        int key=(note+12)%24;
        if (!sz_small) cv_rect(63+key*5,110-(power>>1),3,3+(power>>1),v->gate?T_ACCENT:T_MID);
        if (!power || (ui_prefs & PREF_ANIM_OFF)) continue;
        /* Draw every attack, but only one full trace in a sustained chord. */
        if (i!=lead && !hit && s->clock>5500) continue;
        unsigned phase=s->lfo;
        int tool=p[6], depth=p[7], vib=p[5];
        int amp=2+((power*(32+tool+(p[2]>>1)))>>8)+(pulse>>1);
        int x=60+key*5, y=sz_sin(phase,vib>>4);
        uint16_t ink=ux_mix(T_DIM,T_ACCENT,clamp(30+power*3,0,100));
        if (hit) {
            static const uint8_t drums[]={51,84,125,174};
            x=id==3?40+40*SZ_KIT_DRUM(note):id==38?drums[note%4]:id==31?77+86*(note%2):id==50?87+66*(note%2):
                id==45?92+28*(note%3):
                id==36?83+74*(note%2):id==12 || id==13?56+32*(note%5):120;
            x+=(id==12?s->strike:vib)>>4; y=0;
            for (int j=0;j<3;j++) {
                int r=3+((clock/370+j*9)%26)*(128-depth)/128;
                sz_oval(x,y,r,r,j?ink:T_TEXT);
            }
#if !defined(SIZHU_SZ40) && !defined(SIZHU_SZ41)
        } else if (id==SZ_KOUXIAN) {
            /* Adjacent keys light successive leaves. One trace per leaf,
             * even when several notes of a chord share it. */
            int leaf=note%4;
            int pluck=(power*(95+p[4])+127)>>7;
            if (pluck>reed_power[leaf]) {
                reed_power[leaf]=pluck;
                reed_bend[leaf]=sz_sin(s->phase[0],clamp(1+(pluck+pulse)/20,1,3));
            }
            continue;
        } else if (id==SZ_KHOOMEI) {
            /* The lower trace follows glottal pressure. The marker on
             * the upper trace follows the harmonic actually sounding. */
            int h=clamp(s->lp>>8,1,16);
            x=122+h*5;
            y=-3-(h>>1)-(tool>>4);
            sz_oval(75,26,5+(power>>3),3+(depth>>4),ink);
            for (int j=0;j<2;j++) {
                int centre=j?y:13, last=centre, size=j?2+(tool>>4):3+(p[4]>>4);
                for (int k=1;k<=48;k++) {
                    int a=centre+sz_sin(phase+k*(j?h:3)*44739242u,size);
                    sz_line(118+2*k,last,120+2*k,a,ink);
                    last=a;
                }
            }
#endif
        } else {
            int pick=kind==SZ_PICK, bow=kind==SZ_BOW;
            int fan=id==0 || id==4 || id==10 || id==32 || id==39;
            int slide=id==4 || id==32?p[4]:bow || id==8 || id==9 || id==33 || id==47?depth:0;
            x-=slide*pulse>>6;
            if (id==0 || id==5 || id==7) {
                int sweep=id?depth:tool;
                y+=sweep*(pulse-10)>>6;
            }
            /* The flute and lute change response across the K4 morph. */
            if (id==2) x=94+15*(note%6);
            if (id==6 && depth) sz_oval(65,0,39+(depth>>5),39+(depth>>5),ink);
            if (id==20) x=99+(note%4)*14;
            if (id==21) x=47+(note%13)*12;
            if (id==22 || id==35 || id==41 || id==51) {
                int n=id==22?13:id==35?9:id==51?11:6, step=id==22?7:id==35?10:id==51?8:7;
                x=120-n*step/2+(note%n)*step+step/2-2;
                for (int j=-depth/50;j<=depth/50;j++)
                    sz_line(x+j*step,20,x+j*step,-power,ink);
            }
            if (kind==SZ_AIR || kind==SZ_REED) {
                if (id==25 || id==26) y+=sz_sin(phase*2,depth>>4);
                else if (id!=22 && id!=35 && id!=41 && id!=51) x-=depth*pulse>>7;
            }
            x=clamp(x,32,207);
            amp=clamp(amp,2,37-(y<0?-y:y));
            if (bow) {
                int a=sz_sin(ui.frame*(21000000u+p[4]*700000u),10);
                sz_line(x-13,y-27+a,x+12,y+27+a,T_TEXT);
                sz_line(x-10,y-27+a,x+15,y+27+a,ink);
            }
            /* Standing waves have fixed ends. The moving phase of a breath
             * travels down the bore. Harmonics add nodes to the string. */
            int cycles=1+note/36+(fan?depth>>5:id==2?depth>>6:0);
            if (id==2 || id==19 || id==23 || id==24)
                phase+=sz_sin(phase*5,tool)*4200000u; /* flutter tongue */
            if (id==21) amp+=sz_sin(phase*3,depth>>5);
            for (int j=-1;j<=1;j+=2) {
                int last=0;
                for (int k=1;k<=64;k++) {
                    unsigned pos=(uint32_t)k<<25;
                    int a=sz_sin(pos,amp);
                    int wave=sz_sin(pos*cycles+(pick?0:phase*j),a);
                    if (pick) wave=sz_sin(phase+j*0x18000000u,wave);
                    int h=sz_sin(pos,y)+j*wave;
                    sz_line(21+3*k,last,24+3*k,h,ink);
                    last=h;
                }
            }
            if (pulse) sz_oval(x,y,22-pulse,22-pulse,ink);
        }
        int r=2+(amp>>3);
        sz_oval(x,y,r+2,r+2,T_TEXT);
        cv_rect(sz_x(x)-2,sz_y(y)-2,5,5,T_ACCENT);
    }
#if !defined(SIZHU_SZ40) && !defined(SIZHU_SZ41)
    if (id==SZ_KOUXIAN)
        for (int k=0;k<4;k++) sz_kouxian_reed(k,reed_bend[k],reed_power[k],p[5],p[6]);
#endif
    if (latest>=0) {
        char label[8];
        note_name(label,latest);
        cv_text_r(226,base,&AF_S,label,T_TEXT,T_SURF);
    }
}
