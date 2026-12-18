/* SPDX-License-Identifier: GPL-3.0-only
 * SiZhu performance view. All work stays on the UI thread. No history buffer:
 * voices carry the note, articulation clock, and decay across page changes. */
#include "sizhu_art.h"
_Static_assert(NELEM(sz_plates_offset)==NELEM(sz_bank),"one drawing per instrument");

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

/* Prefer the newest held note, then its release. HOME follows split parts
 * without changing the editor selection. EDIT always shows its own track. */
static const track_t *sz_focus(const track_t *selected, int *lead)
{
    const track_t *focus=selected;
    uint32_t best=0, now=vage;
    for (unsigned j=0;j<NPART;j++) {
        const track_t *t=&trk[j];
        if ((!ui.home && t!=selected) || t->engine!=ENGI_SIZHU || t->eng_req!=ENGI_SIZHU) continue;
        if (j==loan.k) continue;    /* the power-on sound's lent track (voice.c loan): not the music */
        for (unsigned i=0;i<NVOICE;i++) {
            const voice_t *v=t->v+i;
            uint32_t rank=((uint32_t)v->gate<<31) | (0x7fffffff-((now-v->age)&0x7fffffff));
            if (v->active && rank>best) { best=rank; focus=t; *lead=i; }
        }
    }
    return focus;
}

#include "ui_landscape.c"

static void graph_sizhu(const track_t *selected)
{
    int lead=-1;
    const track_t *t=sz_focus(selected,&lead);
    if (ui.home && am_scene && lead<0) {
        graph_landscape(am_scene);
        return;
    }
    const volatile sz_voice *voices=ENG_MEM(t-trk);
    const int16_t *p=t->p+P_E0;
    unsigned id=(unsigned)p[0]%NELEM(sz_bank);
    int kind=sz_bodies[id].kind, hit=kind>=SZ_HIT;
    int latest=-1;

    sz_small=cv_h==LG_H_GRAPH;
    cv_oy=0;
    unsigned plate=id;
#if !defined(SIZHU_SZ40) && !defined(SIZHU_SZ41)
    /* A chord keeps every key marker, with one drawing for the lead pad. */
    if (id==3 && lead>=0) plate=sz_kit_pad(t->v[lead].note)->model;
#endif
    sz_plate((ui_prefs & PREF_ANIM_OFF) ? id : plate);
    int base=sz_small?23:99;
    cv_text(13,base,&AF_S,plate!=id ? sz_zh[plate] : sz_active_name(t),T_TEXT);
    if (!sz_small)
        for (int k=0;k<25;k++) cv_rect(64+5*k,k%12?106:104,1,k%12?3:7,k%12?T_DIM:T_MID);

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
            /* Draw ripples only on the instrument currently pictured. */
            if (plate!=id && i!=lead) continue;
            static const uint8_t drums[]={51,84,125,174};
#if defined(SIZHU_SZ40) || defined(SIZHU_SZ41)
            if (plate==3) x=40+40*(note%5);
            else
#else
            if (id==3) note=sz_kit_pad(note)->pitch;
#endif
            x=plate==38?drums[note%4]:plate==31?77+86*(note%2):plate==50?87+66*(note%2):
                plate==45?92+28*(note%3):
                plate==36?83+74*(note%2):plate==12 || plate==13?56+32*(note%5):120;
            x+=(plate==12?s->strike:vib)>>4; y=0;
            for (int j=0;j<3;j++) {
                int r=3+((clock/370+j*9)%26)*(128-depth)/128;
                sz_oval(x,y,r,r,j?ink:T_TEXT);
            }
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
    if (latest>=0) {
        char label[8];
        note_name(label,latest);
        cv_text_r(226,base,&AF_S,label,T_TEXT,T_SURF);
    }
}
