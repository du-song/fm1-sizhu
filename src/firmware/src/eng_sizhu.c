/* SPDX-License-Identifier: MPL-2.0
 * Copyright (C) 2026 Song Du
 * Include in the host translation unit after its DSP and track definitions.
 * Use the host's tables, amplitude ramp and voice layout directly. */
/* SPDX-License-Identifier: MPL-2.0
 * Copyright (C) 2026 Song Du */
#ifndef SIZHU_STATE_H
#define SIZHU_STATE_H
#include <stdint.h>
enum { SIZHU_SAMPLE_RATE = 44100, SIZHU_BLOCK_FRAMES = 32 };

/* Storage layout for static allocation. Fields are private to the renderer. */
typedef struct {
    uint32_t phase[8], lfo, slow, age, rng, clock;
    int32_t level[8], burst, bright, drift, lp, bp, hiss, smooth, last;
    uint8_t id, wheel, technique, strike, fade, bass_pick;
} sizhu_state;
#endif
#include "sizhu_labels.h"

_Static_assert(FS == SIZHU_SAMPLE_RATE && CTL == SIZHU_BLOCK_FRAMES, "SiZhu requires 44.1 kHz, 32 frames");
typedef sizhu_state sz_voice;
typedef voice_t sz_note;
typedef vmod_t sz_mod;
#define sz_clamp clamp
#define sz_sine osc_sine
#define sz_amplify voice_amp
#define sz_pitch_inc pitch_inc
/* SPDX-License-Identifier: MPL-2.0
 * Copyright (C) 2026 Song Du
 * SiZhu. Five registers of synthetic harmonic spectra, interpolated between
 * soft and bright excitation. Separate inharmonic modes for struck bodies.
 * Phase Q32, signal Q15, exponential envelopes updated at the block rate.
 */
#include "sizhu_waves.h"

/* Both front ends supply note and modulation inputs and the four DSP
 * primitives. Keep block timing fixed even if the device buffer is larger. */
#define SZ_COUNT(a) (sizeof(a) / sizeof((a)[0]))
#define SZ_BLOCK_SHIFT 5
_Static_assert(SIZHU_BLOCK_FRAMES == (1 << SZ_BLOCK_SHIFT), "block timing");
#if defined(__GNUC__) || defined(__clang__)
#define SZ_NOINLINE __attribute__((noinline))
#else
#define SZ_NOINLINE
#endif
static inline int sz_abs(int x) { return x < 0 ? -x : x; }

enum { SZ_PICK, SZ_BOW, SZ_AIR, SZ_REED, SZ_HIT, SZ_KIT };
/* DSP model numbers stay fixed, including the percussion kit dependencies. */
enum { SZ_DUXIAN=32, SZ_RAWAP, SZ_BILI, SZ_BASS_SHENG, SZ_PENGLING, SZ_BANGZI,
       SZ_PAIGU, SZ_MATOU, SZ_ZHUI, SZ_LUSHENG, SZ_TANGGU, SZ_XIAOLUO, SZ_SHOUGU,
       SZ_YUNLUO, SZ_DAHU, SZ_MINRAWAP, SZ_YEHU, SZ_ERXIAN, SZ_XIAOBO, SZ_ZHONGSHENG, SZ_KOUXIAN, SZ_KHOOMEI };
typedef struct {
    uint8_t kind, rate, edge, band, spread;
    int8_t scoop;
} sz_body;
/* Vibrato in tenths of Hz, transient noise, noise band, detuning in
 * 1/16384, signed attack pitch excursion in approx. cents. */
static const sz_body sz_bodies[] = {
    {SZ_PICK,52,66,42,19,12}, {SZ_BOW,56,44,56,0,-46},
    {SZ_AIR,61,44,83,0,-23}, {SZ_KIT,0,0,0,0,0},
    {SZ_PICK,44,38,22,13,6}, {SZ_PICK,63,104,81,12,21},
    {SZ_PICK,47,64,33,11,12}, {SZ_PICK,68,100,93,16,15},
    {SZ_PICK,49,97,48,9,26}, {SZ_PICK,56,80,65,11,13},
    {SZ_PICK,48,29,30,15,7}, {SZ_PICK,56,85,69,43,5},
    {SZ_HIT,50,57,86,0,0}, {SZ_HIT,50,87,109,0,0},
    {SZ_BOW,65,48,75,0,-38}, {SZ_BOW,47,51,36,0,-42},
    {SZ_BOW,58,72,85,0,-37}, {SZ_BOW,69,56,72,0,-55},
    {SZ_AIR,45,67,46,0,-18}, {SZ_AIR,53,62,76,0,-15},
    {SZ_AIR,38,27,30,0,-27}, {SZ_AIR,55,90,74,0,-41},
    {SZ_REED,46,18,32,0,-8}, {SZ_REED,64,56,94,0,-74},
    {SZ_REED,52,38,68,0,-39}, {SZ_REED,51,24,37,0,-18},
    {SZ_REED,57,32,43,0,-20}, {SZ_HIT,50,253,38,0,0},
    {SZ_HIT,50,117,91,0,0}, {SZ_HIT,50,92,105,0,0},
    {SZ_HIT,50,39,115,0,0}, {SZ_HIT,50,127,87,0,0},
    {SZ_PICK,48,31,49,5,1}, {SZ_PICK,53,101,52,26,18},
    {SZ_REED,64,75,66,0,-29}, {SZ_REED,44,52,31,0,-13},
    {SZ_HIT,51,105,146,0,0}, {SZ_HIT,51,167,103,0,0},
    {SZ_HIT,51,90,43,0,0},
    {SZ_BOW,43,62,31,0,-18}, {SZ_BOW,62,52,48,0,-78},
    {SZ_REED,42,22,45,0,-9}, {SZ_HIT,50,142,61,0,0},
    {SZ_HIT,50,96,160,0,0}, {SZ_HIT,51,171,95,0,0},
    {SZ_HIT,50,70,128,0,0}, {SZ_BOW,44,55,28,0,-30},
    {SZ_PICK,58,104,74,22,16}, {SZ_BOW,52,40,44,0,-40},
    {SZ_BOW,62,66,92,0,-45}, {SZ_HIT,50,120,108,0,0},
    {SZ_REED,45,34,38,0,-10}, {SZ_PICK,0,0,0,0,0}, {SZ_AIR,0,0,0,0,0}
};
_Static_assert(SZ_COUNT(sz_index)==SZ_COUNT(sz_bodies)+3,"cycle map");

/* Translate a compact preset slot exactly once at the DSP boundary. */
#ifdef SIZHU_BANK_CORE
enum { SZ_BANK_COUNT = SZ_COUNT(sz_core_models) };
static inline unsigned sz_model(unsigned slot) { return sz_core_models[slot % SZ_BANK_COUNT]; }
#else
enum { SZ_BANK_COUNT = SZ_COUNT(sz_bodies) };
static inline unsigned sz_model(unsigned slot) { return slot % SZ_BANK_COUNT; }
#endif
static inline int sz_jinghu(unsigned id) { return SZ_HAS_JINGHU && id==17; }
static inline int sz_yueqin(unsigned id) { return SZ_HAS_YUEQIN && id==9; }

static void sz_core_start(sizhu_state *s, int model, const sz_note *v)
{
    /* The Jinghu string is still moving on a same-key bow change.
     * Keep its phase and filter history. A fresh contact impulse
     * articulates the stroke without holding a single sample. */
    if (v->env_out && !s->fade && sz_jinghu(s->id) && sz_jinghu(sz_model(model)) && s->strike==v->note) {
        int prior=s->phase[3] ? (int)s->phase[2] : v->env_out;
        s->phase[1]=s->phase[2]=prior;
        s->phase[3]=8;
        s->burst=sz_clamp(s->burst,4096+(((1<<24)-v->env)>>10),32767);
        s->clock=0;
        return;
    }
    s->id=255;
}

static inline int sz_read(const int8_t *wave, uint32_t phase, unsigned half)
{
    phase>>=half;
    unsigned k=phase>>25;
    int a=wave[k], f=(phase>>17)&255;
    return a*256+(wave[k+1]-a)*f;
}

/* Each row is a group of modes, with frequency ratios Q10 and relative
 * strike weights. Metal has closely spaced pairs and a long wash. */
typedef struct {
    uint16_t ratio[8]; /* Q10, except fixed body slots 6 and 7 in Hz */
    uint8_t amp[8];
    uint16_t decay, slope;
} sz_modes;
static const sz_modes sz_struck[] = {
    /* Bianzhong: anchor the first three modes to replica a-4
     * (1099, 1376, 2851 Hz). Other modes add a short metallic onset. */
    {{1024,1282,2656,3096,4094,5303,5890,6239},{118,20,50,58,40,24,17,12},61,97},
    /* Stone, with a close high pair and a harder initial edge. */
    {{1024,1874,2464,3673,3630,4742,6894,8502},{82,86,106,67,32,18,10,5},94,44},
    /* Dagu, bangu, muyu. The upper two slots are contact/body modes in Hz. */
    {{1020,2166,3127,4174,1895,5016,1070,1710},{95,66,28,36,30,37,21,13},424,83},
    {{1096,1877,1804,1184,1001,2004,1910,3420},{83,41,38,30,20,27,32,33},990,20},
    {{1024,906,982,1102,2018,2629,1318,2870},{108,36,39,16,14,10,11,5},1060,64},
    /* Large gong. Unbent plate doublets above the falling boss. */
    {{1024,2042,3200,3241,3951,7098,10089,16460},{91,64,65,33,40,28,23,9},58,12},
    /* Cymbal, tanggu and small gong. */
    {{4629,7697,5874,5216,4562,11023,1024,14931},{40,26,22,18,36,28,29,23},98,15},
    {{1024,1211,1709,2640,2201,3340,974,1271},{81,51,52,43,37,26,49,24},554,116},
    /* Small gong. Let the upper plate settle before the central pitch. */
    {{1024,2048,4020,4730,2480,3000,5440,8950},{22,16,28,38,75,43,46,36},114,35},
    /* Pengling, bangzi, paigu and shougu. */
    {{1024,1045,2822,2852,5124,5164,3072,5097},{34,22,71,62,127,92,21,40},134,65},
    {{1024,1194,866,1002,965,908,2390,3620},{96,70,46,29,34,29,38,13},1510,118},
    {{1024,1612,712,2375,3180,3536,1154,1840},{119,37,35,36,17,14,19,10},395,93},
    {{1024,581,1242,1448,878,1106,1072,1674},{85,75,62,45,55,29,37,25},450,58},
    /* Yunluo. No recording was available. The modes are closer together
     * than those of a clamped round plate, which gives a darker ring.
     * This set was selected in a listening comparison. */
    {{1024,1334,1720,2285,2756,3367,3968,4462},{124,26,30,34,24,22,16,12},120,42},
    /* Small cymbals, a higher and thinner set of plate modes. */
    {{5595,8022,6489,5748,5680,11814,1607,16130},{40,24,30,22,34,36,16,26},92,13}
};
static inline int sz_fall(int x, int rate)
{
    return x-((x*rate+65535)>>16);
}

/* Glide from a lower pitch into the played note. Smooth endpoints.
 * Offsets are fractions of phase increment in units of 1/16384. */
static int sz_curve(uint32_t age, int duration, int depth, int shape)
{
    if ((int)age>=duration) return 0;
    int t=256-(int)age*256/duration;
    /* Keep the endpoints and halfway point. On narrow guqin
     * slides the stopped finger lingers in the middle. */
    t+=((t-128)*t*(256-t)*shape+1048576)>>21;
    return -(depth*((t*t*(768-2*t))>>16)>>8);
}

static int sz_slide(uint32_t age, int duration, int depth)
{
    return sz_curve(age,duration,depth,0);
}

static SZ_NOINLINE int sz_attack(sizhu_state *s,unsigned id,int tone)
{
    if (id==11 && tone) return (sz_sine(s->lfo*4u)*tone)>>15;
    return 0;
}

/* Guqin: the last quarter of stopped pressure shortens the shift.
 * Capture at contact so changing the control cannot pull an ongoing
 * slide backwards. Use one clock for the pitch and finger noise. */
static inline int sz_qin_time(const sizhu_state *s, int pos)
{
    int span=4608+pos*72;
    return span-((span*(int)s->strike*3)>>7);
}

/* Once per control block. Keep the pitch calculations separate from
 * the oscillator loop, where the register pressure is highest. */
static SZ_NOINLINE int sz_gesture_pitch(const sizhu_state *s,
    unsigned id, int qin_slide, int depth, int pos, int lfo)
{
    int bend=0;
    if (id==4 && qin_slide) {
        /* Pluck, then move the stopped string, with a short finger scrape. */
        bend+=sz_curve(s->age>2304?s->age-2304:0,sz_qin_time(s,pos),(1802*qin_slide)>>7,qin_slide<64 ? ((qin_slide-64)*3)>>2 : 0);
    }
    if ((sz_bodies[id].kind==SZ_BOW && id!=SZ_MATOU) || id==8 || sz_yueqin(id) || id==18 || id==19 || id==20 || id==23 || id==24 || id==33 || id==34 || id==SZ_MINRAWAP) bend+=sz_slide(s->age,2880+pos*54,(2628*depth)>>7);
    if (id==25 && depth) {
        /* A finger trill opens the next hole. Brief transitions avoid clicks. */
        int open=sz_clamp((-lfo+2400)>>4,0,256);
        bend+=((open*sz_clamp(((int)s->age-3660)>>2,0,256)*depth)>>12);
    }

    if (id==SZ_DUXIAN && qin_slide) bend+=sz_slide(s->age,10400,(2390*qin_slide)>>7);
    /* Membrane tension relaxes at a different rate on each drum. */
    if (id==SZ_TANGGU) bend+=(s->burst>>4)+(s->bright>>5);
    if (id==SZ_PAIGU) bend+=(s->burst>>6)+(s->bright>>7);
    if (id==SZ_SHOUGU) bend+=s->burst>>5;
    if (id==27) bend+=(s->burst>>4)+(s->bright>>5);
    if (id==28) bend+=(s->burst>>7)-300;
    return bend;
}

typedef struct {
    const int8_t *wave;
    unsigned half;
    int mix;
} sz_wave_pair;

static inline sz_wave_pair sz_pair(unsigned id, unsigned z, int mix)
{
    unsigned off=z>=3 ? 774+(z-3)*130 : z*258;
    return (sz_wave_pair){sz_wave[sz_index[id]]+off,z>=3,mix};
}

static inline int sz_draw(sz_wave_pair p, uint32_t ph)
{
    int a=sz_read(p.wave,ph,p.half);
    int b=sz_read(p.wave+(p.half?65:129),ph,p.half);
    return a+(((b-a)*p.mix)>>8);
}

/* Sample both registers on the same clock. The int8 tables have
 * coincident partials, including across the 128/64 sample boundary. */
static SZ_NOINLINE void sz_wave_source(int16_t *dst, unsigned n,
    uint32_t ph, uint32_t inc, sz_wave_pair a, sz_wave_pair b, int part)
{
    if (part<=0 || part>=256) {
        if (part>=256) a=b;
        for (unsigned i=0;i<n;i++,ph+=inc) dst[i]=sz_draw(a,ph);
    } else {
        for (unsigned i=0;i<n;i++,ph+=inc) {
            int x=sz_draw(a,ph), y=sz_draw(b,ph);
            dst[i]=x+(((y-x)*part)>>8);
        }
    }
}


/* Q4 pitch, Q8 interpolation. Both sides advance on the same phase.
 * Never average coefficients by table offset: the last two rows are shorter. */
typedef struct { sz_wave_pair a,b; int part; } sz_register;

static inline sz_register sz_position(unsigned id,int key,int mix)
{
    unsigned z=(key>=65*16)+(key>=76*16)+(key>=87*16);
    int part=sz_clamp((key-(56+11*(int)z)*16)*2,0,256);
    return (sz_register){sz_pair(id,z,mix),sz_pair(id,z+1,mix),part};
}

/* The second string detunes the soft component on zheng and pipa,
 * the hard component on shorter lutes. Keep both components continuous. */
static inline int sz_course(sz_wave_pair p,uint32_t ph,uint32_t other,
                            int soft,int amount,int high,int pure)
{
    const int8_t *firm=p.wave+(p.half?65:129);
    int a=sz_read(p.wave,ph,p.half), b=sz_read(firm,ph,p.half);
    int y=a+(((b-a)*p.mix)>>8);
    int u=sz_read(soft?p.wave:firm,other,p.half);
    return pure+(((y-pure)*high)>>8)+(((u-(soft?a:b))*amount)>>8);
}

static SZ_NOINLINE void sz_courses(int32_t *dst,unsigned n,
    sizhu_state *s,uint32_t inc,uint32_t other,sz_register reg,int amount,int high)
{
    int soft=s->id==0 || s->id==5;
    uint32_t ph=s->phase[0], detune=s->phase[1];
    if (reg.part==256) { reg.a=reg.b; reg.part=0; }
    for (unsigned i=0;i<n;i++,ph+=inc,detune+=other) {
        int pure=soft?sz_sine(ph)>>1:0;
        int x=sz_course(reg.a,ph,detune,soft,amount,high,pure);
        if (reg.part) {
            int y=sz_course(reg.b,ph,detune,soft,amount,high,pure);
            x+=((y-x)*reg.part)>>8;
        }
        dst[i]=x;
    }
}

/* Shared H2 phase keeps the pluck and stretched tail aligned during slides.
 * The upper partials separate into fast and slow losses. Keep the fractional
 * remainder of the main decay so quiet strings do not lose a whole LSB per
 * control tick. Only level[0:5] and phase[0:4] are used. */
static SZ_NOINLINE void sz_qin(sizhu_state *s, const sz_note *v, int32_t *out,
    uint32_t n, const sz_mod *m, uint32_t inc, int pos, int tone, int ring,
    int slide, int press, int fan, int mix, int key16)
{
    if (!s->age) {
        s->phase[1]=0x1f000000u;
        s->level[4]=0;
    }
    int loss=128-ring;
    /* D3, high RING: ~5 dB/s once the attack has settled. */
    /* K3: open at zero, hard termination at light contact, fingertip
     * at deep contact. The extra loss relaxes with the fast modes. */
    press=sz_clamp(press,0,127);
    int flesh=press>38?press-38:0;
    int rate=25+sz_clamp((int)v->note-42,0,84)/3+loss*loss/76+press/5+fan/20;
    rate+=(s->level[1]*flesh)>>13;
    int fast=s->level[1], slow=s->level[2];
    int high=(fast*3+slow)>>2;
    /* The long courses keep several upper modes after the pluck.
     * Crossfade the two decay rates, tapering towards E4 and under
     * firm fingertip pressure. Preserve the initial spectrum. */
    int bodyMix=sz_clamp((65-(int)v->note)*16,0,128);
    bodyMix=(bodyMix*(128-press))>>7;
    high+=((slow-fast)*bodyMix)>>8;
    int wood=(s->level[3]*(1200+v->vel*9))>>15;
    int tail=32767-high;
    int base=(tail*(13700+pos*9))>>15;
    int second=(tail*(3200+tone*14))>>15;
    int shimmer=(slow*(850+tone*7))>>15;
    /* Below D3 the body contributes less of the third mode.
     * Ease the long decay on the wound strings. Full harmonics
     * retain their original envelope and independent mode gains. */
    int wound=sz_clamp(50-(int)v->note,0,12);
    shimmer-=(slow*wound)>>6;
    /* Let the second and third modes build more gradually after a
     * light pluck on a wound string. Follow the contact envelope
     * so the correction fades out before the sustained portion. */
    int contact=((s->burst*wound)>>4)*(128-(int)v->vel);
    second-=contact>>9;
    shimmer-=contact>>10;
    /* Bring in the wound-string colour continuously over the octave
     * below D3. Keep the velocity and brightness contribution. */
    mix+=((256-mix)*wound*21)>>8;
    int bass=(sz_clamp((64-(int)v->note)*32,0,256)*sz_clamp(8-fan,0,8))>>3;
    rate-=(bass+64)>>7;
    /* Fan yin. Preserve the played pitch. A low touch excites the third
     * and fourth modes, the middle register favours the second. Blend
     * mode gains at control rate so the partials can ring separately.
     * Use the open-string phases throughout a live K4 sweep. */
    int fourth=0;
    if (fan) {
        int wet=fan+(fan==127), dry=128-wet;
        int key=v->note;
        int low=sz_clamp((64-key)*22,0,128);
        int mid=sz_clamp((74-key)*13,0,128);
        int bell=sz_clamp((78-key)*15,0,128);
        int edge=sz_clamp((fast*(180+(int)v->vel))>>8,0,32767);
        /* A firmer touch keeps more of the second mode at the attack.
         * Leave the high register sparse, even at maximum velocity. */
        int body=128-(key<63?63-key:key-63)*15;
        if (body<0) body=0;
        int f1=19500-mid*25-low*70-body*19;
        int f2=1550+mid*48-low*25+body*19+((edge*(700+mid*26))>>15);
        int f3=300+low*96+((edge*(bell*38+low*4))>>15);
        int f4=(edge*(bell*14+sz_clamp(60-key,0,5)*3830))>>15;
        high=(high*dry)>>7;
        wood=(wood*dry)>>7;
        base=(base*dry+f1*wet)>>7;
        second=(second*dry+f2*wet)>>7;
        shimmer=(shimmer*dry+f3*wet)>>7;
        fourth=(f4*wet)>>7;
    }
    int freq=(int)(inc>>20);
    second=(second*sz_clamp(912-freq,0,256))>>8;
    shimmer=(shimmer*sz_clamp(608-freq,0,256))>>8;
    fourth=(fourth*sz_clamp((448-freq)*2,0,256))>>8;
    /* A heavier pluck excites the wound string more strongly.
     * Lower the initial noise band without changing the ringing modes. */
    int nail=(bass*wound)>>8;
    int grain=(((s->burst>>7)*(62+v->vel+press+((nail*v->vel*3)>>5)))*(256+7*bass))>>13;
    /* The finger speeds up and slows down with the smooth slide curve. */
    int travel_time=sz_qin_time(s,pos);
    if (slide && s->age>2304 && s->age<2304u+(unsigned)travel_time) {
        int u=((int)s->age-2304)*256/travel_time;
        /* On the long strings, nail noise already overlaps the glide.
         * Let the sliding finger speak more on the shorter courses. */
        int rub=((u*(256-u))*(slide*(press+128-((bass*120)>>8))))>>16;
        /* Scale friction with finger speed from D3 up. Lower wound
         * strings already have a strong contact transient.
         * Keep the original pluck and the end of travel unchanged. */
        if (!wound) rub+=(rub*s->strike)>>4;
        grain+=rub;
        /* On the wound strings the nail transient overlaps the stopped
         * note. Let the finger move quietly for short shifts, with a
         * smooth return to the original noise at each end of travel. */
        if (bass && slide<64 && press) {
            int travel=sz_clamp(slide,0,8)*sz_clamp(64-slide,0,8);
            int contact=sz_clamp(press,0,32);
            int w=(u*(256-u)*travel*contact)>>17;
            w=sz_clamp(w*3,0,256);
            grain-=(grain*((w*176*bass)>>16))>>8;
        }
    }
    grain=(grain*(256-fan*2))>>8;
    int band=22+(pos>>3)+((((bass*s->burst)>>8)*(32-wound))>>13);
    int cutoff=tone>110?255:34+tone*2;
    int gain=s->level[0];
    int16_t source[SIZHU_BLOCK_FRAMES];
    sz_register r=sz_position(4,key16,mix);
    sz_wave_source(source,n,s->phase[0],inc,r.a,r.b,r.part);
    uint32_t step2=inc*2u+(inc>>10), step3=inc*3u+(inc>>8);
    for (unsigned i=0;i<n;i++) {
        uint32_t ph=s->phase[0];
        int attack=source[i];
        int y=(attack*high+sz_sine(ph)*base)>>15;
        y+=(sz_sine(s->phase[1])*second)>>15;
        y+=(sz_sine(s->phase[2])*shimmer)>>15;
        y+=(sz_sine(s->phase[3])*wood)>>15;
        s->phase[0]+=inc;
        s->phase[1]+=step2;
        s->phase[2]+=step3;
        s->phase[3]+=26600000u;
        if (fourth) y+=(sz_sine(ph*4u)*fourth)>>15;
        if (inc>0x0b000000u)
            y+=(((sz_sine(ph)>>1)-y)*sz_clamp((int)(inc>>20)-176,0,256))>>8;
        s->rng=1664525u*s->rng+1013904223u;
        int noise=(int)(s->rng>>16)-32768;
        s->lp+=(s->bp*band)>>8;
        s->bp+=((noise-s->lp-((s->bp*5)>>3))*band)>>8;
        y+=(sz_clamp(s->bp,-64000,64000)*grain)>>16;
        s->smooth+=((y-s->smooth)*cutoff)>>8;
        y=(sz_clamp(s->smooth,-32767,32767)*gain)>>15;
        out[i]+=sz_amplify((y*32767)>>15,m,i)*2;
    }
    int decrement=gain*rate+s->level[4];
    s->level[4]=decrement&65535;
    s->level[0]-=decrement>>16;
    s->level[1]=sz_fall(fast,77+loss+press/3+flesh*2);
    s->level[2]=sz_fall(slow,15+loss/4);
    s->level[3]=sz_fall(s->level[3],198+loss*3);
    s->burst=sz_fall(s->burst,3150-((2650*bass)>>8));
    s->bright=sz_fall(s->bright,310+loss*4);
    s->age=s->age<65536?s->age+n:s->age;
}

static SZ_NOINLINE int sz_bow_friction(int grain,int key)
{
    /* Shorter stopped lengths expose more bow friction. Scale the
     * existing pressure envelope before the release and safety sz_clamp. */
    grain+=(grain*sz_clamp((key-66*16)*2,0,192))>>8;
    return sz_clamp(grain,0,32760);
}

/* Continuous register for the pitched cycle voices. Phase[6]
 * is free here. Settle small pitch steps over a few control ticks. */
static int sz_wave_key(sizhu_state *s, int pitch16)
{
    int target=sz_clamp(pitch16,0,127*16)*256;
    int prev=s->age?(int)s->phase[6]:target;
    int key=prev+((target-prev)>>2);
    s->phase[6]=key;
    return (key+128)>>8;
}

/* Additional neck colour only for a partially pressed middle course. */
static SZ_NOINLINE void sz_neck_blend(int16_t *y,unsigned n,
        uint32_t ph,uint32_t inc,sz_wave_pair from,sz_wave_pair to,int amount)
{
    for (unsigned i=0;i<n;i++,ph+=inc)
        y[i]+=((sz_draw(to,ph)-sz_draw(from,ph))*amount)>>8;
}

/* Erhu: independently evolve bow speed, finger position and bridge load.
 * Reuse modal levels for the body filters and bow memory.
 * Pos and pressure are MIDI controls. The bridge pass band stays in Hz
 * when the string moves. Two broad peaks favour different harmonics
 * on the inner and outer strings. No sample streaming or extra voices. */
static SZ_NOINLINE void sz_erhu(sizhu_state *s, const sz_note *v,
    int32_t *out, uint32_t n, const sz_mod *m, const int16_t *p, int tone)
{
    int pos=p[1], ring=p[3], trem=p[4], vib=p[5], pressure=p[6], slide=s->technique;
    int vel=v->vel;
    /* Smooth changes in left-hand depth, including the gain trim. */
    if (!s->age) s->level[7]=vib*128;
    s->level[7]+=(vib*128-s->level[7])>>4;
    vib=(s->level[7]+64)>>7;
    int inner=sz_clamp(((69*16-m->pitch16)*24)>>4,0,256);
    if (!s->age) {
        s->level[0]=s->level[1]=s->level[2]=s->level[4]=s->level[5]=0;
        /* Latch the bow gesture only. Pitch selects the course continuously. */
        s->phase[3]=sz_clamp((76-pressure)*8,0,256);
        s->level[3]=(int)(s->rng>>28)-8;
        s->slow=s->rng;
    }
    /* A slide takes time to arrive. Delay vibrato and swell through
     * the note, leaving grace notes relatively straight. */
    int duration=2944+pos*48+slide*18;
    /* The finger can start rocking as the bow grips. Ramp quickly to
     * a partial width, then ease into the full travel. Leave the
     * beginning of an upward slide clear of the left-hand pulse. */
    int wait=1470+(116-vel)*19+slide*49;
    /* Strong strokes establish the string before the first full pulse. */
    wait+=sz_clamp(vel-100,0,22)*76;
    int elapsed=sz_clamp((int)s->age-wait,0,16384);
    int open=sz_clamp(elapsed*5,0,16768)+sz_clamp((elapsed*3)>>1,0,15999);
    int slow=sz_sine(s->slow);
    int wave=sz_sine(s->lfo);
    int high=sz_clamp((m->pitch16-76*16)>>1,0,58);
    int speed=410+vel+s->level[3]*3+(open>>10)+(slow>>10)+high;
    s->lfo+=974u*speed*n;
    s->slow+=n*(69200u+(uint32_t)vel*91u);
    s->drift+=(((int)(s->rng>>16)-32768)-s->drift)>>6;
    int rock=wave+(sz_sine(s->lfo*2u)>>3);
    int depth=(vib*open)>>15;
    depth=(depth*(222+(slow>>10)+(vel>>2)-(inner>>3)))>>8;
    if (!v->gate) depth=(depth*m->envq15)>>15;
    int motion=(rock*depth)>>12;
    int bend=motion+(s->drift>>7);
    bend-=((s->burst*(120+pressure))>>15);
    bend+=sz_slide(s->age,duration,(2628*slide)>>7);
    uint32_t inc=m->inc+(m->inc>>14)*(uint32_t)bend;

    /* Bow reversal changes grip and excites the string again, without
     * resetting oscillator phase or restarting the left-hand slide. */
    int contact=256;
    if (trem && v->gate) {
        unsigned period=8890u-trem*51u;
        /* Alternate bow direction with a small, per-stroke variation.
         * hiss is reset at note-on and is unused by the erhu filters. */
        period=(period*(1024+s->hiss))>>10;
        if (s->clock>=period) {
            s->clock=0;
            s->phase[2]^=1;
            s->hiss=(int)(s->rng>>25)-64+(s->phase[2]?53:-53);
            s->burst=23500+s->hiss*32;
        }
        unsigned left=period-s->clock;
        /* Slow near the turn, then grip the string on the return.
         * Soft contact keeps the bow change legato at low K1. */
        int travel=sz_clamp((int)(left<s->clock?left:s->clock)>>2,0,256);
        int lift=sz_clamp(116+trem-(pressure>>3)+(s->hiss>>4),80,227);
        contact=256-((lift*(65536-travel*travel))>>16);
    }
    if (s->clock<65536) s->clock+=n;
    int draw=sz_sine(s->phase[1]);
    s->phase[1]+=n*(43500u+vel*118u+((slow+32768)>>3));
    int swell=(draw>>4)+(slow>>5)+(s->drift>>2);
    int load=sz_clamp(pressure+((vel-90)>>1)+(swell>>8),0,127);
    int mix=sz_clamp(tone*2+load-77+(vel-96)/2+(pos-72)/3
        -(s->burst>>8)-(s->bright>>10)+(motion>>4)+(swell>>7)-(inner>>2),0,256);
    /* Bow speed and finger pressure move on different time scales.
     * Let the sound release between pulses even high on the outer
     * string where the body response alone stays nearly constant. */
    int shifted=sz_sine(s->lfo+0x36000000u)>>4;
    int pulse=shifted+(draw>>4)+(slow>>5);
    int weight=sz_clamp(depth,0,66);
    int bowing=(pulse*weight)>>5;
    bowing+=((pulse-1800)*(weight*high))>>13;
    int gain=sz_clamp(19200+ring*63+load*25+swell+(motion*3)+bowing
        -(s->bright>>3),9000,32760);
    /* Allow room for the upper string to swell without running
     * straight into the limiter at medium velocities. */
    int reserve=sz_clamp((m->pitch16-76*16)>>1,0,32);
    reserve=(reserve*sz_clamp(125-vel,0,46)*sz_clamp(vib,0,48))>>10;
    gain=(gain*(256-reserve))>>8;
    gain=(gain*contact)>>8;
    /* The bow catches briefly before the pitched modes dominate.
     * Reuse the grip envelope on reversals, independent of vibrato. */
    int bite=sz_clamp(load+vel+12,40,248);
    int grip=s->burst>>7;
    int grain=115+load*5+((grip*(grip+14)*bite)>>8);
    int band=49+(pos>>2);
    int centre=124, bridge=203+(pos>>1);
    int lp2=s->level[4], bp2=s->level[5];
    int body=42+(load>>3);
    /* The second partial carries many low sustained notes. Let it come
     * forward as bow speed rises, without adding a pitch-independent drone.
     * Both low registers use the same second-mode phase (-0.27 radians). */
    int key=sz_wave_key(s,m->pitch16+((bend*18)>>10));
    inner=sz_clamp(((69*16-key)*24)>>4,0,256);
    int second=(inner*sz_clamp(1450+(swell>>1)+motion*2+(load-64)*14,0,4200))>>8;
    /* Keep H2 at the same phase throughout the fingerboard. */
    int upper=sz_clamp(((int)(inc>>18)-210)*5>>2,0,214);
    second+=(upper*sz_clamp(key-68*16,0,64))>>1;
    second=(second*sz_clamp(912-(int)(inc>>20),0,256))>>8;
    uint32_t offset=0xf5000000u;
    /* The low D string carries a strong second mode. Taper the
     * response into the body resonance around G4. */
    int low=sz_clamp((key-59*16)*7,0,256);
    low=(low*sz_clamp(((69*16-key)*5)>>1,0,256))>>8;
    if (low) {
        int neck=sz_clamp(66*16-key,0,32);
        second+=low*(41+((load-72)>>3)-(neck>>1));
        /* Compensate the added H2 energy, including partially open
         * positions, without moving the original project fader. */
        gain=(gain*(1024-((low*270)>>8)))>>10;
    }
    /* The sustained and firmer bow spectra diverge near A4 and E5.
     * Preserve normal mid-velocity contact and expose the brighter
     * response on K3. Smooth changes of pressure over several blocks. */
    int target=pressure*128;
    if (!s->age) s->level[6]=target;
    s->level[6]+=(target-s->level[6])>>4;
    int contactPressure=(s->level[6]+64)>>7;
    int firm=sz_clamp(contactPressure-78,0,49);
    /* The upper string brightens gradually as the bow bears down.
     * Preserve the attack and the direct pressure and tremolo controls.
     * Only change the velocity response of the sustained colour. */
    int contactZone=sz_clamp((key-71*16)*7,0,256);
    contactZone=(contactZone*sz_clamp((86*16-key)*8,0,256))>>8;
    int takeup=trem?0:((contactZone*(256-(s->bright>>8)))>>8);
    int colourVel=vel-((sz_clamp(vel-96,0,31)*takeup*7)>>11);
    /* Avoid counting a forceful attack twice on a short string.
     * Saturate only the sustained spectral pressure. K3 still drives
     * bow noise, level, attack pitch and the body response directly. */
    int colourFirm=firm-((firm*takeup*224)>>16);
    /* Above the usual playing range of the pressure control, let the
     * body resonance around 1.9 kHz emerge on the outer string.
     * Taper across the neighbouring positions. At higher velocity
     * the third partial already has a stronger attack. */
    int side=key-(75*16+8);
    int region=sz_clamp(29-(side<0?-side:side),0,21);
    int excess=sz_clamp(contactPressure-105,0,22);
    int push=sz_clamp(234-vel,108,136);
    colourFirm+=(excess*region*takeup*push)>>20;
    int ease=sz_clamp((110-colourVel)*8+(78-contactPressure)*2-firm
                   +3*(firm-colourFirm)-(swell>>7),0,122);
    ease=(ease*(256-(s->burst>>7)))>>8;
    int center=sz_clamp((key-65*16)*3,0,256);
    int top=sz_clamp((key-75*16)*3,0,256);
    int shoulder=sz_clamp((key-74*16)*6,0,128);
    shoulder=(shoulder*firm)>>5;
    if (top>shoulder) shoulder=top;
    int focus=(((center*(256-shoulder))>>8)*ease)>>8;
    upper+=((256-upper)*focus)>>8;
    if (inc<0x26000000u)
        second+=(((top*ease)>>8)*62*sz_clamp((87*16-key)*4,0,256))>>8;
    /* Radiation shifts between H3 and H2 as the stopped length
     * shortens. Preserve the strong higher modes under a firm bow.
     * Follow the sounding position during a slide or a wide vibrato. */
    int finger=m->pitch16+((bend*18)>>10);
    int highString=sz_clamp((finger-66*16)*4,0,192);
    int crest=sz_clamp((finger-75*16)*2,0,128);
    int softBow=sz_clamp((110-colourVel)*8-colourFirm*5,0,96);
    int color=((highString*softBow)>>8)+crest;
    int dip=sz_clamp(64-((finger>72*16)?finger-72*16:72*16-finger)*3,0,64);
    color=sz_clamp(color-dip,0,176);
    /* Keep the bite of the first contact and of a bow reversal. */
    color=(color*(256-(s->bright>>8)))>>8;
    int end=sz_clamp((finger-78*16)>>1,0,32);
    color=(color*(32-end))>>5;
    upper+=((256-upper)*color)>>8;
    int taper=sz_clamp(158-(int)(inc>>20),0,32);
    upper-=((upper*end*taper)>>13);
    if (inc<0x26000000u) {
        int bridgePeak=sz_clamp(96-((finger>79*16)?finger-79*16:79*16-finger)*2,0,96);
        int throat=sz_clamp(finger-81*16,0,32);
        second+=bridgePeak*58+throat*38;
        second-=((second*sz_clamp((finger-84*16)*3,0,150))>>8);
    }
    /* A stopped-string shoulder near E5. Ease the second harmonic near
     * A5 on lighter draws. Both move with the finger, including slides. */
    takeup=(takeup*sz_clamp(256-firm*8,0,256))>>8;
    if (takeup) {
        int e=finger-76*16, a=finger-81*16;
        int rise=sz_clamp(19-(e<0?-e:e),0,19);
        int hollow=sz_clamp(19-(a<0?-a:a),0,19);
        second+=((rise*53-((hollow*sz_clamp(110-vel,0,12)*64)>>4))*takeup)>>8;
    }
    /* Short strings expose bow hair between the pitched modes.
     * Accent changes of grip, then follow the draw and pressure. */
    int hair=sz_clamp((finger-78*16)*3,0,200);
    int rub=sz_clamp(192+load+(draw>>9)+(motion>>3),96,510);
    /* A narrow reduction in sustained friction at B5. */
    int edge=finger-83*16;
    int recess=sz_clamp(102-(edge<0?-edge:edge)*8-firm*3,0,102);
    grain+=((rub*(250+(hair-recess)*4))>>6);
    /* The string loses its pitched core briefly before the hair
     * grips again. Keep some friction through this transition. */
    grain+=((256-contact)*(256-contact))>>1;
    /* Vary the string spectrum with the draw. Keep the fundamental
     * crossfade within its original range at the top of the neck. */
    if (trem) {
        int direction=s->hiss;
        upper+=((upper<128?upper:256-upper)*direction)>>8;
        second-=(second*direction)>>9;
    }
    /* At the top of the outer string the bridge changes colour over
     * the draw. Offset its response from peak pitch with the existing
     * shifted pulse. Keep some independent drift on straight notes. */
    int pull=0;
    if (!trem && key>78*16 && key<87*16) {
        /* Let the fundamental speak first around Bb5. As the bow
         * settles, return to the sustained response. Hard attacks
         * already have a stronger fundamental. */
        int delta=key-82*16;
        int ridge=sz_clamp(32-(delta<0?-2*delta:delta),0,32);
        int onset=sz_clamp((7900-(int)s->age)>>4,0,256);
        int touch=sz_clamp(114-vel,0,18);
        second-=(ridge*onset*touch)>>5;
        int arch=sz_clamp((key-78*16)*5,0,256);
        arch=(arch*sz_clamp((87*16-key)*4,0,256))>>8;
        arch=(arch*(256-(s->bright>>8)))>>8;
        int rockTone=sz_clamp((s->drift>>1)-motion-((shifted*weight*35)>>10),-5100,5100);
        int swing=(rockTone*arch)>>9;
        second+=(swing*11)>>3;
        int brush=sz_clamp(105+(rockTone>>4)+(s->drift>>4),-120,340);
        /* Let bow hair through on light draws. At full pressure the
         * upper string already has enough friction. */
        int brushWeight=sz_clamp((key-80*16)>>1,0,16)*sz_clamp((87*16-key)>>1,0,16);
        brush+=(140*sz_clamp(127-load,0,50)*brushWeight)>>13;
        grain+=(grain*((brush*arch)>>8))>>8;
        /* The bow seats quietly below C6. Bring the hair back
         * across the draw, sooner and stronger on the shortest string.
         * Fade continuously through the adjacent semitones. */
        int seat=sz_clamp(((int)s->age-3650)>>4,0,256);
        int mid=sz_clamp(key-82*16,0,16);
        int neck=sz_clamp((key-82*16)>>1,0,16);
        int span=sz_clamp((key-80*16)>>1,0,16)*sz_clamp((87*16-key)/3,0,16);
        int catchGain=-36-((mid*3)>>1)+neck*9;
        int bowGain=(((mid-neck)*sz_clamp(157-load,32,94))>>4)+neck*12;
        int extra=catchGain+(((bowGain-catchGain)*seat)>>8);
        grain+=(grain*((extra*span)>>8))>>8;
        /* Focus contact noise closer to the low partials, compensating
         * for the energy lost as the filter bandwidth narrows. */
        band+=((36+((pos-72)>>3)-(hair>>4)-band)*span)>>8;
        grain+=(grain*((span*5)>>3))>>8;
        /* Near B5 the bow noise crests just after a pressed attack.
         * Ease that crest without suppressing the catch or the tail. */
        int peak=sz_clamp(vel-98,0,16)*sz_clamp(contactPressure-78,0,16);
        peak=(peak*(mid-neck))>>4;
        int fade=sz_clamp(((int)s->age-7400)>>5,0,256);
        int pulseGain=(fade*sz_clamp((34400-(int)s->age)>>5,0,256))>>8;
        int hold=(peak*pulseGain)>>8;
        grain-=(grain*((hold*72)>>8))>>8;
        second+=hold*4;
        upper=sz_clamp(upper+(swing>>8),0,256);
        /* Restore some of the draw lost when the two partials trade
         * strength. Leave the attack alone and ease off on light bows. */
        int drive=sz_clamp(vel-78,8,36);
        int force=sz_clamp(s->drift+(draw>>4)+((shifted*weight*drive)>>11),-5800,4800);
        int amount=(arch*sz_clamp(((int)s->age-1800)>>4,0,256))>>8;
        amount=(amount*sz_clamp((key-79*16)*16,0,256))>>8;
        /* The upper string can hit the gain ceiling while the bow
         * accelerates. Make room for the first pressure pulses, then
         * hand the level back to the natural draw as the bow slows. */
        int room=sz_clamp((25400-(int)s->age)>>5,0,256);
        int relief=(amount*sz_clamp(vel-98,0,22)*room)>>8;
        pull=((amount*force)>>9)-(relief+((relief*sz_clamp(weight-40,0,24))>>6));
    }
    /* Smooth the signed gain offset across
     * audio blocks, including the transition back to tremolo. */
    int follow=(int32_t)s->phase[7];
    follow+=(pull-follow)>>3;
    if (!pull && follow>=-7 && follow<0) follow=0;
    s->phase[7]=(uint32_t)follow;
    if (follow) gain=sz_clamp(gain+follow,4500,32760);
    grain=sz_bow_friction(grain,key);
    /* Reduce continuous hiss while retaining the contact transient. */
    grain=(grain*(170+((s->burst*86)>>15)))>>8;
    band+=8+(hair>>4)+(draw>>12)+(grip>>3);
    int cutoff=sz_clamp(55+tone+load/3-((inner*92)>>8),42,234);
    if (!v->gate) {
        grain=(grain*m->envq15)>>15;
        cutoff=(cutoff*(160+(m->envq15>>8)))>>8;
        mix=(mix*(110+(m->envq15>>8)))>>8;
    }
    /* Overlap successive positions. At each handoff the outgoing
     * right endpoint is exactly the incoming left endpoint. */
    sz_wave_pair left,right,neck={sz_erhu_neck,0,0};
    int part, blend=0;
    if (key<74*16) {
        int lower=sz_clamp((key-56*16)*4,0,256);
        int stop=sz_clamp((key-62*16)*3,0,256);
        int outer=sz_clamp((key-68*16)*3,0,256);
        int light=((stop-outer)*(int)s->phase[3])>>8;
        sz_wave_pair d={sz_erhu_d,0,(mix*sz_clamp((66*16-key)*4,48,256))>>8};
        sz_wave_pair mid=sz_pair(1,1,mix);
        if (s->phase[3]) {
            int fall=sz_clamp((key-69*16)*8,0,240);
            int force=sz_clamp((load-52)*2+(vel-96)+(swell>>8),-60,64);
            neck.mix=sz_clamp(226-((fall*245)>>8)+force+(s->bright>>9),8,256);
            if (s->phase[3]==256) mid=neck;
            else blend=light;
            second-=((second*((256-sz_clamp((69*16-key)*6,0,256))*light))>>16);
            gain-=((gain*24*light)>>16);
        }
        if (vel<32) gain+=((32760-gain)*(32-vel)*(lower-stop))>>15;
        gain-=((gain*28*(256-lower))>>16);
        if (key<62*16) {
            left=sz_pair(1,0,mix); right=d; part=lower;
        } else if (key<68*16) {
            left=d; right=mid; part=stop;
        } else {
            left=mid; right=sz_pair(1,2,mix); part=outer;
        }
    } else {
        sz_wave_pair high={sz_erhu_high,1,mix}, tip={sz_erhu_high+130,1,mix};
        if (key<82*16) {
            left=sz_pair(1,2,mix); right=high; part=(key-78*16)*4;
        } else if (key<84*16) {
            left=high; right=tip; part=(key-82*16)*8;
        } else if (key<88*16) {
            left=tip; right=sz_pair(1,3,mix); part=(key-84*16)*4;
        } else {
            left=sz_pair(1,3,mix); right=sz_pair(1,4,mix); part=(key-88*16)*2;
        }
    }
    int16_t cycle[SIZHU_BLOCK_FRAMES];
    sz_wave_source(cycle,n,s->phase[0],inc,left,right,part);
    if (blend) sz_neck_blend(cycle,n,s->phase[0],inc,sz_pair(1,1,mix),neck,blend);
    int lp=s->level[0], bp=s->level[1], friction=s->level[2];
    for (unsigned i=0;i<n;i++) {
        uint32_t ph=s->phase[0];
        s->phase[0]+=inc;
        int y=cycle[i];
        y+=(((sz_sine(ph)>>1)-y)*upper)>>8;
        y+=(sz_sine(ph*2u+offset)*second)>>15;
        /* Grain is strongest as the bow catches and is weakly modulated
         * by the oscillating string throughout the stroke. */
        s->rng=1664525u*s->rng+1013904223u;
        int noise=(int)(s->rng>>16)-32768;
        s->lp+=(s->bp*band)>>8;
        s->bp+=((noise-s->lp-((s->bp*5)>>3))*band)>>8;
        friction+=((sz_clamp(s->bp,-60000,60000)-friction)>>2);
        int rasp=((s->bp-friction)*(16384+(y>>2)))>>15;
        y+=(sz_clamp(rasp,-60000,60000)*grain)>>15;
        /* Parallel soundbox and bridge responses, Q10 frequency, damping 0.5. */
        lp+=(bp*centre)>>10;
        bp+=((y-lp-(bp>>1))*centre)>>10;
        lp2+=(bp2*bridge)>>10;
        bp2+=((y-lp2-(bp2>>1))*bridge)>>10;
        y=((y*204+bp*body+bp2*38)>>8);
        s->smooth+=((y-s->smooth)*cutoff)>>8;
        out[i]+=sz_amplify((sz_clamp(s->smooth,-32767,32767)*gain)>>15,m,i)*2;
    }
    s->level[0]=lp; s->level[1]=bp; s->level[2]=friction;
    s->level[4]=lp2; s->level[5]=bp2;
    s->age=s->age<65536?s->age+n:s->age;
    s->burst=sz_fall(s->burst,1180+vel*5);
    s->bright=sz_fall(s->bright,224+vel);
}

/* Extra bridge and wound-string responses have the same partial phases
 * as the main rows. Blend by sounding pitch even if a note was bent. */
static SZ_NOINLINE sz_register sz_strings(int pi,int pitch,int mix)
{
    static const uint8_t zheng[][2]={{53,0},{57,5},{59,6},{64,7},{66,1},{70,8},{73,9},{76,2}};
    static const uint8_t pipa[][2]={{45,5},{50,6},{54,7},{58,0},{65,1},{76,2}};
    if (pitch>=76*16) return sz_position(pi?5:0,pitch,mix);
    const uint8_t (*nodes)[2]=pi?pipa:zheng;
    unsigned i=0;
    while (pitch>=nodes[i+1][0]*16) i++;
    int x=nodes[i][0], span=nodes[i+1][0]-x;
    int a=nodes[i][1], b=nodes[i+1][1];
    const int8_t (*extra)[258]=pi?sz_pipa_low:sz_zheng;
    const int8_t *base=sz_wave[sz_index[pi?5:0]];
    const int8_t *l=a<5?base+a*258:extra[a-5];
    const int8_t *r=b<5?base+b*258:extra[b-5];
    static const int scale[]={0,0,2048,1366,1024,820,0,586,0,0,0,373};
    int part=(sz_clamp(pitch-x*16,0,span*16)*scale[span])>>8;
    return (sz_register){{l,0,mix},{r,0,mix},part};
}

static SZ_NOINLINE int sz_pluck_loss(const sz_note *v,const sizhu_state *s,const int16_t *p)
{
    int pi=s->id==5, loss=128-p[3];
    int key=v->note, bright=s->bright;
    int fall=(pi?67+loss*loss/60:22+loss*loss/105)+key/5;
    /* Two stages: rapid soundboard loss, then a slower string tail.
     * Keep wound bass strings ringing and let RING scale both stages. */
    if (!pi) {
        int lift=sz_clamp((key-48)*14,0,128);
        int slope=sz_clamp((key-58)*3,0,35);
        int rate=9+slope+((bright*(378+slope*4))>>15);
        /* B4 and E5 lose less energy to the bridge just after the
         * attack. Interpolate over the neighbouring semitones and
         * follow the original string during pressure bends. */
        if (key>=70 && key<=77 && !p[4] && !p[6] && !p[7] &&
            s->age==s->clock && s->age>=1024 && s->age<32768 && v->gate) {
            int b=sz_abs(key-71);
            int e=sz_abs(key-76);
            int sustain=2-(b<e?b:e);
            /* Leave the nail contact alone. Hard strokes already
             * carry further into the sustained part of the note. */
            int carry=144-sz_clamp((int)v->vel-98,0,24)*2;
            rate-=(bright*(sustain*carry))>>15;
        }
        fall+=(((rate*lift)>>7)*sz_clamp(loss+92,92,160))>>7;
        /* A stopped tremolo leaves the string free. The voice release
         * already damps it. Ease the extra loss only after a repeat,
         * retaining the player's short RING settings and last accent. */
        if (!v->gate && p[4] && s->clock<s->age)
            fall-=(fall*sz_clamp(92-loss,0,56))>>6;
    }
    return fall;
}

/* Fit the initial sweep before the first repeated stroke. Use the
 * nominal speed so alternating stroke lengths cannot move the attacks. */
static inline unsigned sz_zheng_gap(int tool,int roll)
{
    unsigned gap=3680-25*tool;
    unsigned limit=(8010-46*roll)>>3;
    return roll && gap>limit?limit:gap;
}

static SZ_NOINLINE int sz_thumb_pressure(sizhu_state *s,int roll,int energy)
{
    /* Keep the thumb pressure across strokes. Use a separate
     * byte from the timing jitter and leave the ringing string
     * free to decay under a softer stroke. */
    int pressure=(int)((s->rng>>8)&255);
    s->strike=(s->strike+pressure+1)>>1;
    /* Let successive strokes vary in strength while the previous
     * string motion rings on. Narrow the range for faster rolls. */
    int depth=244-sz_clamp(roll-103,0,24)*2;
    return sz_clamp(energy+((int)s->strike-128)*depth,12000,32767);
}

/* Share pressure across each five-finger cycle. The accent uses
 * separate random bits from the timing of the next stroke. */
static SZ_NOINLINE int sz_wheel_pressure(sizhu_state *s,int weight,int point)
{
    /* A middle-course stroke begins at the new finger's displacement. */
    if (s->wheel) {
        uint32_t target=(uint32_t)(128+point)<<22;
        int32_t diff=(int32_t)(target-s->phase[0]);
        s->phase[0]+=(uint32_t)((diff>>7)*s->wheel);
    }
    /* Steady pressure between rotations on the middle course. Retain each
     * finger's accent and the independent jitter on each stroke. */
    if (s->slow==0 || !s->strike) {
        int width=104-((24*s->wheel)>>7);
        int pressure=100-width/2+(((s->rng>>12)&127)*width>>7);
        /* The first four fingers follow the opening pick. Keep a
         * light rotation from dropping away before the thumb returns. */
        if (!s->strike) pressure-=((pressure-100)*3*s->wheel)>>9;
        s->strike=pressure;
    }
    return sz_clamp(weight*(int)s->strike*2+(int)(s->rng&4095)-2048,9000,32767);
}

/* Resolve the gesture once per control tick, before the string bank. */
typedef struct { int pos, elapsed, main_age; unsigned gap; } sz_stroke;
static SZ_NOINLINE sz_stroke sz_pick_stroke(sizhu_state *s,const sz_note *v,const int16_t *p)
{
    int pi=s->id==5, pos=p[1], roll=p[4], tool=p[6];
    static const uint8_t length[]={145,108,100,109,178,124,132};
    static const uint8_t weight[]={125,101,110,72,119,124,108};
    /* Each digit strikes at its own contact point. The last two
     * impacts ring independently in phases 6 and 7 on the pipa.
     * On the guzheng those slots belong to the pentatonic rake. */
    static const int8_t point[]={-9,13,28,41,-22,0,16};
    if (!s->age) {
        s->level[4]=s->level[5]=s->level[6]=s->level[7]=0;
        s->slow=pi?0:5;
        s->strike=pi?0:128;
        /* Restrain only a wheel that starts with the note. No sudden
         * gain change when wheel is engaged over a ringing string. */
        if (pi && roll && !s->technique)
            s->level[0]=s->level[2]=32767-((4095*s->wheel)>>7);
        s->level[3]=0;
    }
    /* Five-finger wheel. Recover after the thumb, keep slow
     * passages steadier and scale the jitter with the current
     * speed so a live rate change cannot invert the interval. */
    int period, spacing=0;
    if (pi) {
        /* Continuous at 64 and 94, with less travel per step at speed. */
        spacing=roll<64?8890-70*roll:roll<94?7354-46*roll:6038-32*roll;
        int spread=sz_clamp(roll-27,24,64);
        int offset=length[s->slow]-128+(s->level[7]>>2);
        period=(spacing*(128+((offset*spread)>>6)))>>7;
    } else period=(((8010-46*roll)*length[s->slow])>>7);
    int next=period+(pi?0:s->level[7]);
    if (roll && v->gate) {
        /* Lightly stop the zheng string on both thumb passes. */
        if ((unsigned)(next-1-s->clock)<440u) {
            int damping=pi?1900+((6300*s->wheel)>>7):4000;
            s->level[0]=sz_fall(s->level[0],damping);
            s->level[2]=sz_fall(s->level[2],damping);
        }
        else if ((int)s->clock>=next) {
            s->clock=0;
            s->level[7]=(int)(s->rng>>24)-128;
            /* Thumb turns vary within a stroke pair. Scale the timing
             * with the chosen rate, keeping the pipa wheel independent. */
            if (!pi) s->level[7]=(s->level[7]*(int)period)>>9;
            if (++s->slow==(pi?5:7)) s->slow=pi?0:5;
            int w=weight[s->slow];
            int energy=pi?sz_wheel_pressure(s,w,point[s->slow]):
                sz_thumb_pressure(s,roll,w*224+(s->rng>>20));
            s->burst=s->bright=s->level[1]=s->level[2]=energy;
            if (pi) {
                int slot=(s->level[6]^=1);
                s->level[4+slot]=s->burst>>2;
                s->phase[6+slot]=0;
            }
        }
    }
    if (roll) pos=sz_clamp(pos+point[s->slow],0,127);
    /* Rake through five pentatonic strings, or brush the other three
     * pipa strings. Each sounds on through subsequent attacks. */
    unsigned gap=pi?(unsigned)(192+pos*5):sz_zheng_gap(tool,roll);
    /* Keep all three brush strings ahead of the shortest wheel interval. */
    if (pi && roll && gap>(unsigned)spacing/6) gap=(unsigned)spacing/6;
    int rake=!pi && tool;
    int elapsed=(int)(pi && roll && v->gate?s->clock:s->age);
    int main_age=elapsed-(rake?5*(int)gap:0);
    if (rake && main_age>=0 && main_age<SIZHU_BLOCK_FRAMES)
        s->burst=s->bright=s->level[1]=s->level[2]=32767;
    return (sz_stroke){pos,elapsed,main_age,gap};
}

/* Prepare the auxiliary strings once per block, only during a
 * zheng rake or pipa brush. */
static SZ_NOINLINE void sz_pick_strings(sizhu_state *s,uint32_t inc,int depth,
        sz_stroke pick,unsigned count,uint32_t *step,int *amp)
{
    int pi=s->id==5, elapsed=pick.elapsed;
    unsigned gap=pick.gap;
    static const uint16_t ratio[]={2048,2299,2580,3069,3444,5468,6137,8192};
    for (unsigned j=0;j<count;j++) {
        int t=elapsed-(int)((j+pi)*gap);
        if (t>=0 && t<SIZHU_BLOCK_FRAMES && j+pi) s->burst=pi?depth*160:18900;
        step[j]=(inc>>12)*ratio[j+5*pi];
        /* One sparse row for the full sweep. Fade at the band edge. */
        amp[j]=t<=0 || step[j]>=0x38000000u?0:
            pi?(sz_clamp(t>>1,0,112)*depth)>>7:sz_clamp(165-(t>>6),0,165);
        if (amp[j]) amp[j]=(amp[j]*sz_clamp((0x38000000u-step[j])>>20,0,256))>>8;
    }
}

/* Guzheng and pipa. level[0..3] hold string energy, upper modes,
 * stroke strength and a Q16 remainder for quiet tails. slow indexes
 * the next stroke pattern. The mid-course wheel resets only the main string. */
static SZ_NOINLINE void sz_pluck(sizhu_state *s,const sz_note *v,int32_t *out,
        uint32_t n,const sz_mod *m,const int16_t *p,int tone)
{
    int pi=s->id==5, roll=p[4], tool=p[6], depth=s->technique;
    int fan=pi?0:depth;
    /* Latch a single bass stroke separately from the five-finger wheel.
     * On bends stay with the string selected at the initial contact. */
    if (pi && !s->age) s->bass_pick=v->note<56 && !roll && !depth;
    int key=v->note;
    int bass=sz_clamp((59-key)*37,0,256)*(pi & !(roll|depth));
    int course=(key>=49)+(key>=54);
    const int8_t *touch=sz_touch+387;
    const int8_t *soft=sz_pair(s->id,4,0).wave;
    sz_stroke pick=sz_pick_stroke(s,v,p);
    int pos=pick.pos;
    int rake=!pi && tool;
    int main_mix=pi?256-depth:sz_clamp(pick.main_age,0,256);
    int lfo=sz_sine(s->lfo);
    s->lfo+=n*(pi?614000u:493000u);
    int hand=sz_clamp(((int)s->age-2300)*5,0,32767);
    int bend=(((lfo+(pi?0:16384))*p[5]>>14)*hand)>>15;
    bend+=(s->burst*(pi?156:100))>>15;
    uint32_t inc=m->inc+(m->inc>>14)*(uint32_t)bend;
    uint32_t other=inc+(inc>>14)*(pi?12+5*tool:18);
    unsigned count=rake?5:pi && depth?3:0;
    uint32_t step[5];
    int amp[5];
    if (count) sz_pick_strings(s,inc,depth,pick,count,step,amp);
    int color=sz_clamp(tone+v->vel/3-34+(pos-64)/3,0,127);
    int mix=(color*(s->bright+4800))>>14;
    if (mix>256) mix=256;
    int wound=sz_clamp((62-key)*32,0,128);
    int floor=97+wound;
    int high=pi?156+((s->level[1]*3)>>10):floor+(((246-floor)*s->level[1])>>15);
    high-=sz_clamp((int)(inc>>20)-176,0,high);
    /* Finger contact excites a short, position-dependent band of
     * soundboard noise. The pitched modes live much longer. */
    int nail=(s->burst*((pi?57:36)+(color>>2)+(pi?tool>>3:0)))>>8;
    /* Vary the brief fingernail click on mid-course wheel
     * reattacks. Leave the opening pluck and string modes alone. */
    if (pi && s->strike && s->wheel) {
        /* Use the wheel's signed spacing offset for the contact as well.
         * Give the nail a little more edge before a longer interval. */
        nail+=(((s->burst*(192+s->level[7]))>>7)*s->wheel)>>7;
    }
    int band=(pi?92:54)+(pos>>2);
    /* Only the returning zheng thumb catches the edge of the nail.
     * Leave the ringing string and the opening pluck untouched. */
    if (s->slow==6 && roll) {
        nail+=s->burst>>3;
        band+=36;
    }
    if (bass) {
        high+=((256-high)*178*bass)>>16;
        nail+=(s->burst*120*bass)>>16;
        band+=(28*bass)>>8;
        mix-=(mix*92*bass)>>16;
    }
    int edge_mix=0;
    /* Low zheng strings. As a sustained tremolo settles, alternate the
     * bright edge of the returning nail and the softer outward contact.
     * Keep the opening, glissandi and harmonics unchanged. */
    if (!pi && roll && !rake && !fan && key<63 && s->slow>=5) {
        /* On release keep the last contact depth. A short note must
         * not start changing colour after the thumb leaves the string.
         * Only the pipa uses this slot for a decaying brush string. */
        if (v->gate) s->level[5]=sz_clamp((int)(s->age>>6)-320,0,96);
        int fade=(s->level[5]*sz_clamp(63-key,0,6))/6;
        edge_mix=fade;
        int back=s->slow==6;
        int touch_gain=(fade*(back?208:112))>>7;
        nail+=(s->burst*touch_gain)>>7;
        band+=(fade*104)>>7;
        if (back) {
            int lift=((s->bright-s->burst)*fade)>>15;
            mix-=(mix*lift)>>7;
        }
    }
    /* Keep the zheng contact short and lighter than the pipa pick. */
    int snap=s->burst>>(pi?1:4);
    int mode=(s->bright*(pi?-4100:2600))>>15;
    /* Drive the lower zheng and pipa soundboards from the string.
     * Fade out the extra zheng resonance by F4. Above it, keep the
     * previous short attack mode. */
    int board=pi?124:85;
    int wet=pi?84:sz_clamp((65-(int)v->note)*16,0,48);
    int dry=pi?208:256-wet;
    int wood=pi?0:(s->bright*((48-wet)*3400/48))>>15;
    uint32_t phase=(uint32_t)s->level[6];
    int box=s->lp, vel=s->drift;
    int level=s->level[0];
    int target=s->level[2];
    int cutoff=sz_clamp(58+tone*2,40,255);
    int amount=(pi?tool:40)*high>>8;
    /* Keep the leading edge present as the middle courses decay faster.
     * A repeated stroke or a rake already carries energy across attacks. */
    uint32_t ring1=inc*2u+(inc>>9), ring2=inc*3u+(inc>>8);
    if (bass && !roll && !depth) {
        /* Reuse idle wheel oscillators for two stretched string modes.
         * The higher mode dephases faster and loses energy first. */
        unsigned lo=course==0?7u:course==1?6u:4u;
        unsigned hi=course==0?11u:course==1?8u:6u;
        if (inc<0x09000000u) {
            ring1=inc*lo+(inc>>12)*34u;
            ring2=inc*hi+(inc>>12)*97u;
            if (!s->age) {
                /* Let each auxiliary mode go quiet at the course
                 * boundary before introducing its new frequency. */
                int spread=sz_clamp(64*sz_abs(key-49),0,256);
                spread=sz_clamp(spread,0,64*sz_abs(key-54));
                spread=sz_clamp(spread,0,128*sz_clamp(56-key,0,2));
                int weight=s->bass_pick?(spread*bass)>>8:0;
                s->level[4]=(4107*weight)>>8;
                s->level[5]=(6926*weight)>>8;
            }
            int top=sz_clamp((144-(int)(inc>>20))*6,0,256);
            s->level[4]=(s->level[4]*top)>>8;
            s->level[5]=(s->level[5]*top)>>8;
        } else s->level[4]=s->level[5]=0;
        mode-=(mode*144*bass)>>16;
        other=inc+(inc>>14)*(12+5*tool+(((7-4*tool)*bass)>>8));
        amount+=(((s->bright*37)>>15)*bass)>>8;
        /* More headroom for the heavy string to rise out of the
         * contact. The next course responds more immediately. */
        if (!course) {
            int grip=(sz_clamp(217-((int)s->age>>3),0,217)*sz_clamp(49-key,0,4))>>2;
            snap-=((snap*grip)>>8);
        }
    }
    int boost=sz_clamp(28+(key-53)*8,24,130);
    /* Restore power lost to the short finger stops. The opening
     * attack and single plucks retain their gain. A brush already
     * adds three strings, so taper the correction with its depth. */
    int trim=pi?(s->strike?356-(depth*3>>2):256):256+(roll || rake?boost/2:boost);

    mode=(mode*sz_clamp(640-(int)(inc>>20),0,256))>>8;
    int32_t source[SIZHU_BLOCK_FRAMES];
    sz_register reg=sz_strings(pi,m->pitch16,mix);
    sz_courses(source,n,s,inc,other,reg,amount,high);
    for (unsigned i=0;i<n;i++) {
        uint32_t ph=s->phase[0];
        int y=source[i];
        if (mode) y+=(sz_sine(s->phase[2])*mode)>>15;
        s->phase[0]+=inc;
        s->phase[1]+=other;
        s->phase[2]+=3u*inc+(inc>>8);
        if (fan) y+=((sz_read(touch,ph,1)-y)*(fan+(fan==127)))>>7;
        if (count) {
            int chord=y*main_mix;
            for (unsigned j=0;j<count;j++) if (amp[j]) {
                uint32_t u=s->phase[3+j];
                int part=sz_read(soft,u,1);
                chord+=part*amp[j];
                s->phase[3+j]+=step[j];
            }
            y=chord>>8;
        }
        s->rng=1664525u*s->rng+1013904223u;
        int noise=(int)(s->rng>>16)-32768;
        s->hiss+=(s->bp*band)>>8;
        s->bp+=((noise-s->hiss-((s->bp*5)>>3))*band)>>8;
        int tip=s->bp+(((s->hiss-s->bp)*edge_mix)>>7);
        y+=((tip>>2)*nail)>>14;
        y+=((y>>2)*snap)>>13;
        if (pi && inc<0x28000000u) {
            y+=(sz_sine(s->phase[6])*s->level[4]+sz_sine(s->phase[7])*s->level[5])>>15;
            s->phase[6]+=ring1;
            s->phase[7]+=ring2;
        }
        box+=(vel*board)>>10;
        vel+=((y-box-(vel>>1))*board)>>10;
        y=((y*dry+vel*wet)>>8);
        if (wood) {
            y+=(sz_sine(phase)*wood)>>15;
            phase+=34380000u;
        }
        s->smooth+=((y-s->smooth)*cutoff)>>8;
        if (level<target) level+=(target-level+63)>>6;
        out[i]+=sz_amplify((sz_clamp(s->smooth,-32767,32767)*((level*trim)>>8))>>15,m,i)*2;
    }
    int fall=sz_pluck_loss(v,s,p);
    if (bass && !roll) {
        /* Let the nail impact recede into a quieter string tail. */
        int lower=sz_clamp((key-46)*43,0,256);
        int initial=144+((lower*156)>>8);
        fall+=((((s->bright*initial)>>15)-((fall*(34+((38*lower)>>8)))>>8))*bass)>>8;
    }
    int dec=level*fall+s->level[3];
    s->level[3]=dec&65535;
    if (!pi) s->level[6]=(int32_t)phase;
    s->lp=box; s->drift=vel;
    s->level[4]=sz_fall(s->level[4],430-((336*bass)>>8));
    if (pi) s->level[5]=sz_fall(s->level[5],490-((186*bass)>>8));
    s->level[0]=level-(dec>>16);
    s->level[2]=sz_fall(target,fall);
    s->level[1]=sz_fall(s->level[1],pi?180:65);
    s->bright=sz_fall(s->bright,(pi?540:395)+(128-p[3])*2);
    s->burst=sz_fall(s->burst,pi?3170:5000);
    if (s->age<65536) s->age+=n;
    if (s->clock<65536) s->clock+=n;
}

/* Linear crossfade over two semitones on either side of the mode.
 * The pitch offset is bounded by the 36-semitone register table. */
static inline int sz_reed_zone(int offset)
{
    int distance=offset<0?-offset:offset;
    return sz_clamp(128-(distance>>1),0,128);
}

/* Dizi, sheng, bawu. Group additive model. Independent envelopes for
 * the fundamental, even / odd low modes and upper reed or dimo band.
 * Use the common sine table for H1-H4, one short cycle for H5-H11. */
static SZ_NOINLINE void sz_wind(sizhu_state *s,const sz_note *v,int32_t *out,
        uint32_t n,const sz_mod *m,const int16_t *p,int tone)
{
    int di=s->id==2, sh=s->id==22, reed=SZ_HAS_BAWU && !di && !sh;
    int pos=p[1], ring=p[3], tongue=p[4], vibrato=p[5], tool=p[6], depth=s->technique;
    int vel=v->vel;
    int contact=256;
    if (tongue && v->gate) {
        unsigned period=8890u-51u*tongue;
        if (s->clock>=period) {
            s->clock=0;
            s->burst=28500;
            s->bright=21000;
        }
        unsigned left=period-s->clock;
        contact=43+sz_clamp((int)(left<s->clock?left:s->clock)/4,0,213);
    }
    /* The slower breath swell and faster pitch vibrato are offset.
     * Both start after the tongue transient. */
    int vibr=sz_sine(s->lfo), swell=sz_sine(s->slow);
    s->lfo+=n*((di?492000u:sh?448000u:550000u)+(uint32_t)vel*362u);
    s->slow+=n*(82900u+pos*161u);
    s->drift+=(((int)(s->rng>>16)-32768)-s->drift)>>5;
    int onset=sz_clamp(((int)s->age-2850)*4,0,32767);
    int depthV=(onset*vibrato)>>15;
    int flutter=0, ripple=0, shade=0;
    if (di) {
        /* Breath and rolling tongue are independent. A broad fluctuation
         * of the air jet changes the speed and reach of both gestures. */
        int flow=sz_sine(s->phase[2]);
        s->phase[2]+=n*(51700u+vel*59u);
        /* Keep the slower pulse of a sustained phrase through K2=77.
         * A deeper gesture also increases its rate, independently of K1. */
        int lift=vibrato>77?(vibrato-77)*2300:0;
        s->lfo+=n*(uint32_t)(18000+lift+flow+(swell>>1));
        depthV=(depthV*(256+(swell>>9)+(flow>>10)))>>8;
        /* Centre bangdi flutter at K3=80. Taper the rate change
         * across the bore blend so the qudi keeps its own speed. */
        int rate=(6096-depth*48)*tool;
        /* Let the tongue follow small irregularities of the air jet.
         * The step stays positive even at the lowest possible drift. */
        s->phase[1]+=n*(uint32_t)(2575820+vel*1920+depth*1000+swell*3+flow*2+s->drift*64+rate);
        int roll=sz_sine(s->phase[1]);
        flutter=((32767-roll)*tool)>>16;
        /* A stronger roll still pulses the level and pitch. Let the
         * bright air column carry through the troughs at high K3.
         * Scale the depth before modulation to avoid flattening peaks. */
        int reach=80-sz_abs(80-tool);
        /* Floor division by three for 0..80, shared by both paths. */
        shade=((((32767-roll)*reach)>>16)*171)>>9;
        ripple=(roll*tool)>>14;
    }
    /* Sheng pressure pulses affect level much more than reed pitch.
     * Slow abdominal pulsation, moving into faster throat accents. */
    if (sh) {
        s->lfo+=n*(uint32_t)(sz_clamp(vibrato-84,0,43)*3920-74000+(swell>>2));
        vibr>>=3;
    }
    int bend=((vibr*depthV)>>14)+(s->drift>>7)+ripple;
    bend-=(s->burst*(di?121:sh?54:156))>>15;
    int open=0;
    if (reed) {
        bend+=sz_slide(s->age,7000,tool*14);
        /* Track the open hole in the bore table below. Do not attenuate H3 twice. */
        open=(sz_clamp((2400-vibr)>>4,0,256)*sz_clamp(((int)s->age-3660)>>2,0,256)*depth)>>15;
        bend+=open*8;
    }
    uint32_t inc=m->inc+(m->inc>>14)*(uint32_t)bend;

    /* On dizi the pressure crest follows the pitch crest by about
     * 1/18 cycle. Keep the reed instruments' phase lead. */
    uint32_t breathPhase=0x36000000u;
    /* A strong pulse can bend farther without pumping the level. */
    int response=40;
    if (di) {
        breathPhase=0xf2000000u;
        response=65;
        if (depthV>80) depthV=80;
    }
    int breath=sz_sine(s->lfo+breathPhase);
    int motion=((breath*depthV)>>15)+(swell>>10)+(s->drift>>8);
    int pressure=sz_clamp(tone+(vel-100)/2+(pos-55)/4+(motion>>1)-shade,0,127);
    int gain=sz_clamp(20600+ring*65+motion*response-flutter*90-open*10,1024,32767);
    gain=(gain*contact)>>8;
    if (sh) {
        int trough=((32767-breath)*depthV)>>16;
        gain=(gain*(256-trough-(sz_clamp(depthV-84,0,43)*trough>>7)))>>8;
        /* Give soft attacks more time for the reed to catch. */
        gain=(gain*sz_clamp(18+(((int)s->age*(130+vel+(vel>>1)))>>10),18,256))>>8;
    }
    int family=di?0:sh?2:3;
    int bore=sz_clamp(m->pitch16-60*16,0,36*16);
    int key=bore>>4;
    /* Follow the sounding bore through slides and finger changes.
     * Approximate the local ratio change as 1024 units per semitone. */
    int frac=0, resonance=0, zone=0;
    if (reed) {
        int pitch=sz_clamp((m->pitch16-960)*8+((bend+4)>>3),0,36*128);
        key=pitch>>7;
        frac=pitch&127;
        resonance=sz_reed_zone(pitch-7*128);
        zone=sz_clamp((12*128-pitch)>>1,0,128);
    }
    const uint8_t *base=sz_air_amp[family][key];
    const uint8_t *altAmp=sz_air_amp[1][key];
    int mix=di?depth+(depth==127):0;
    if (reed) {
        altAmp=sz_air_amp[3][key+(key<36)];
        mix=frac;
    }
    int amp[5];
    for (int j=0;j<5;j++) {
        int value=base[j]+(((altAmp[j]-base[j])*mix)>>7);
        if (!reed && (bore&15)) {
            int next=sz_air_amp[family][key+1][j];
            next+=((sz_air_amp[1][key+1][j]-next)*mix)>>7;
            value+=((next-value)*(bore&15)+8)>>4;
        }
        /* Ease spectral changes on bends and live flute morphs. */
        if (!s->age) s->level[j]=value*256;
        s->level[j]+=(value*256-s->level[j])>>3;
        amp[j]=(s->level[j]+128)>>8;
    }
    int soft=s->bright>>8, onsetLoss=s->burst>>8;
    int fade=v->gate?256:136+(m->envq15>>8);
    /* Ease the shift from ringing dimo to the softer flutter tail.
     * While the key is held, both paths retain unity gain. */
    if (di && tool<32) fade=256+(((fade-256)*tool)>>5);
    /* Pressure and soft are 0..127. Only the top of the even
     * range and the bottom of the odd range can cross their limits. */
    int even=194+pressure-(sh?soft:soft/2);
    if (even>320) even=320;
    /* The pipe and free reed speak at slightly different rates.
     * Hold back the sheng fourth partial and the bawu nasal band. */
    int pipe=sh?256-soft+(swell>>10):256;
    int odd=184+pressure-(reed?soft+onsetLoss/2:soft/2);
    if (odd<46) odd=46;
    /* pressure <= 127, so edge cannot exceed 352. */
    int edge=98+pressure*2-soft-onsetLoss/2-shade;
    if (edge<20) edge=20;
    if (reed) {
        /* Stronger pressure brings out H3 below the high register. */
        int drive=vel-109+(motion>>3);
        int focus=sz_reed_zone(key*128+frac-11*128);
        int load=sz_clamp(drive+((drive*focus)>>5),-52,68);
        int delta=(sz_clamp(load,-28,24)*zone)>>7;
        delta+=((load*focus)>>8);
        odd=sz_clamp(odd+delta,38,395);
        amp[0]=(amp[0]*(256-delta))>>8;
        /* Let the upper resonance lock in only under pressure. */
        int unloaded=sz_clamp(110-vel,0,40)*resonance;
        edge=sz_clamp(edge-(unloaded>>5),20,370);
        amp[0]+=(amp[0]*(unloaded>>6))>>8;
        resonance-=unloaded>>6;
    }
    /* Suppress upper groups before they reach Nyquist. */
    int freq=(int)(inc>>20);
    amp[1]=(amp[1]*even*fade)>>16;
    amp[2]=(amp[2]*odd*fade)>>16;
    amp[3]=(((amp[3]*even*fade)>>16)*pipe)>>8;
    amp[4]=(amp[4]*edge*fade)>>16;
    amp[4]=(amp[4]*sz_clamp((181-freq)*6,0,256))>>8;
    amp[3]=(amp[3]*sz_clamp((490-freq)*4,0,256))>>8;
    amp[2]=(amp[2]*sz_clamp((640-freq)*3,0,256))>>8;
    amp[1]=(amp[1]*sz_clamp((972-freq)*2,0,256))>>8;
    int drone=sh?(depth*(256-soft)*sz_clamp((610-freq)*2,0,256))>>16:0;
    int band=(di?93:sh?61:53)+(pos>>2);
    /* Keep ordinary dizi attacks clear. Add turbulent air as
     * the player raises the flutter tongue control. */
    int air=sh?tool:di?53+(tool>>2):39;
    int hiss=air*(di?13:6)+((air*(s->burst+s->bright))>>10);
    hiss+=((air*motion)>>5);
    /* Bring out the lower breath band as the tongue releases.
     * Taper more gradually from E5 to E6 as the bore shortens. */
    if (di) {
        int body=sz_clamp(32-key,0,16);
        band-=body;
        hiss+=((256-soft-onsetLoss)*body*28)>>8;
    }
    int buzz=di?pressure+101-(mix>>1)+flutter/4:0;
    if (buzz>236) buzz=236;
    int cutoff=111+tone+(pos>>2);
    if (cutoff>255) cutoff=255;
    const int8_t *top=sz_air_upper[family];
    const int8_t *alt=sz_air_upper[reed?4:1];
    int upperMix=reed?resonance:mix;
    for (unsigned i=0;i<n;i++) {
        uint32_t ph=s->phase[0];
        s->phase[0]+=inc;
        int upper=sz_read(top,ph,1);
        if (upperMix) upper+=((sz_read(alt,ph,1)-upper)*upperMix)>>7;
        int y=sz_sine(ph)*amp[0]+sz_sine(ph*2u+0x38000000u)*amp[1]
             +sz_sine(ph*3u+0x16000000u)*amp[2]+sz_sine(ph*4u+0xb8000000u)*amp[3]
             +upper*amp[4];
        y>>=8;
        if (drone) {
            uint32_t h=s->phase[4];
            s->phase[4]+=inc+(inc>>1);
            y=((y*(512-drone))>>9)+(((sz_sine(h)+(sz_sine(h*2u)>>1))*drone)>>10);
        }
        s->rng=1664525u*s->rng+1013904223u;
        int noise=(int)(s->rng>>16)-32768;
        s->lp+=(s->bp*band)>>8;
        s->bp+=((noise-s->lp-((s->bp*5)>>3))*band)>>8;
        int breathNoise=sz_clamp(s->bp,-61000,61000);
        /* The membrane is driven by the periodic air column. */
        y+=(breathNoise*(hiss+((y*buzz)>>12)))>>15;
        s->smooth+=((y-s->smooth)*cutoff)>>8;
        out[i]+=sz_amplify((sz_clamp(s->smooth,-32767,32767)*gain)>>15,m,i)*2;
    }
    s->burst=sz_fall(s->burst,di?2190:sh?1460:1690);
    s->bright=sz_fall(s->bright,di?720:sh?2100+vel*18:1100+vel*15);
    if (s->age<65536) s->age+=n;
    if (s->clock<65536) s->clock+=n;
}

/* Calculate the eight modes once per block, outside the sample loop. */
static SZ_NOINLINE void sz_strike(sizhu_state *s,uint32_t *step,int *amp,
        uint32_t inc,uint32_t unbent,int kit,int ring,int rim,int pos,int color,int damp)
{
    unsigned id=s->id;
    static const uint8_t rows[SZ_COUNT(sz_bodies)]={[13]=1,[27]=2,[28]=3,[29]=4,[30]=5,[31]=6,
        [SZ_TANGGU]=7,[SZ_XIAOLUO]=8,[SZ_PENGLING]=9,[SZ_BANGZI]=10,[SZ_PAIGU]=11,
        [SZ_SHOUGU]=12,[SZ_YUNLUO]=13,[SZ_XIAOBO]=14};
    unsigned index=rows[id];
    /* Opera gong for the D# kit pad. The boss falls while the paired
     * plate modes build and beat. Keep the standalone large gong. */
    static const sz_modes opera={
        {1670,3200,4890,4650,9200,9630,14200,20100},
        {118,36,48,40,34,37,26,29},80,2
    };
    const sz_modes *bank=kit && id==30 ? &opera : &sz_struck[index];
    int rate=bank->decay*(kit?203-ring:212-ring);
    /* A glancing cymbal contact sustains the dispersed modes. */
    rate-=rim*54*((id==31)|(id==SZ_XIAOBO));
    /* Dagu: extend the open head above RING 95. Fade the extra sustain
     * across the first sixteen steps of hand damping. */
    if (id==27 && damp<16) rate-=(16-damp)*(1024+(ring>95?(ring-95)*12:0));
    /* Bangu: open skin rings between strokes. The hand on the
     * head brings back a short, dry sound at high damping. */
    if (id==28) {
        rate+=damp*3072;
        inc-=(inc>>11)*damp;
    }
    int fixed=(index>=2 && index<=4) || index==7 || (index>=10 && index<=12);
    unsigned body=fixed?6:8;
    unsigned plate=id==30?1:id==SZ_XIAOLUO?2:8;
    unsigned main=id==12?2:1;
    for (unsigned j=0;j<8;j++) {
        uint32_t r=bank->ratio[j];
        /* The two fixed head and wood modes are in Hz even at the top
         * of the keyboard. Check the actual frequency before multiplying. */
        uint32_t clock=j>=body?97392u:(j>=plate?unbent:inc)>>10;
        step[j]=clock<0x78000000u/r?clock*r:0;
        int weight=bank->amp[j];
        /* A side strike excites the same bell. Complementary
         * weights swap the main pitches without pitching the tail. */
        if (id==12 && j<main) {
            int side=(rim*101)>>7;
            weight=j?18+side:118-side;
        } else if (rim) weight=(weight*(j?128+(rim>>1):128-(rim*3>>2)))>>7;
        if (j>=main) weight=(weight*(color+35+(sz_sine(j*pos*16777216u)>>10)))>>7;
        if (!kit && step[j]>0x58000000u)
            weight=(weight*((0x78000000u-step[j])>>21))>>8;
        amp[j]=step[j] ? (weight*s->level[j])>>8 : 0;
        s->level[j]=sz_fall(s->level[j],(rate>>7)+(j<main?j*6:j*bank->slope)+damp*9);
    }
}

/* A repeated stroke is a control event. Keep its reset out of the
 * oscillator loop and decay calculations. */
static SZ_NOINLINE void sz_restrike(sizhu_state *s,int hit)
{
    s->clock=0;
    s->burst=26000;
    s->bright=29500;
    if (hit) {
        /* Keep clapper rolls clear as more of each stroke survives. */
        int attack=s->id==28?19300:27100;
        if (s->id==SZ_XIAOLUO) {
            attack=22400+(s->rng>>20);
            s->strike=(s->strike<<4)|(s->rng>>28);
        }
        for (unsigned j=0;j<8;j++) s->level[j]=attack+(s->rng>>20);
    } else {
        s->level[0]=26000+(s->rng>>20);
        if (s->id==SZ_MINRAWAP && (s->strike^=1)) s->level[0]-=3800;
    }
}

/* Update both decay slopes once per control block. Fractional remainders
 * keep the quiet bridge response from stalling near zero. */
static SZ_NOINLINE int sz_yang_gain(sizhu_state *s,int pitch,int ring,int damp)
{
    int gain=(3*s->level[0]+s->level[1])>>2;
    int loss=128-ring;
    int slow=18+loss*loss/70+damp*9;
    int fast=98+loss*loss/35+damp*7+sz_clamp((pitch-64*16)>>1,0,114);
    int residual=s->level[1]*slow+s->level[2];
    s->level[1]-=residual>>16;
    s->level[2]=residual&65535;
    int dec=s->level[0]*fast+s->level[3];
    s->level[0]-=dec>>16;
    s->level[3]=dec&65535;
    return gain;
}

/* Jinghu. Integrate bow contact separately from finger pitch. All persistent
 * state here is private to this bowed model and is reset on its first block.
 * Each coefficient is updated at control rate, never per audio sample. */
static SZ_NOINLINE int sz_jinghu_contact(sizhu_state *s, int pitch,
        int pressure, int velocity, int *amp)
{
    int *q=s->level;
    if (!s->age) {
        q[0]=pitch*256;
        q[1]=pressure*256;
        q[2]=0;
        q[3]=0;
        q[4]=0;
    }
    /* Rapid position changes and re-application of pressure displace the
     * bridge. A long smooth glide should not retrigger the whole envelope. */
    int movement=sz_clamp(pitch-(q[0]>>8),-64,64);
    int load=sz_clamp(pressure-(q[1]>>8),-60,60);
    q[0]+=(pitch*256-q[0])>>4;
    q[1]+=(pressure*256-q[1])>>5;
    int attack=sz_clamp(2*(movement<0?-movement:movement)+3*load,0,100);
    int contact=sz_clamp((s->burst>>8)+attack,0,135);
    q[2]+=(contact*256-q[2])>>(contact*256>q[2]?2:5);
    int catchUp=q[2]>>8;

    /* Two time scales for stick/slip and the slower pressure response of
     * the skin. Do not use the varying load to detune the oscillator. */
    int force=sz_clamp(s->drift,-5400,5400)>>4;
    q[3]+=(force-q[3])>>3;
    q[4]+=(q[3]-q[4])>>6;
    int pressureWave=sz_clamp((q[3]-q[4])>>4,-112,112);
    int body=sz_clamp((q[4]>>4)+(velocity-95)/2+load,-85,85);
    int colour=sz_clamp(pressureWave+(movement>>1)+(load>>1),-100,100);
    /* Wind up the bridge during the first stroke. Relative motion changes
     * the strength of adjacent modes in opposite directions. */
    int low=sz_clamp((78*16-pitch)>>1,0,80);
    int upper=sz_clamp((pitch-79*16)>>1,0,64);
    int relax=sz_clamp((72-pressure)*2+(low>>1),-24,56);
    int middle=sz_clamp(100-((pitch>76*16?pitch-76*16:76*16-pitch)>>1),0,100);
    int seat=sz_clamp(35-(pitch-72*16>0?pitch-72*16:72*16-pitch),0,35);
    amp[0]=(amp[0]*(253+relax-(colour>>2)-(catchUp>>3)-seat-(upper>>1))+128)>>8;
    amp[1]=(amp[1]*(244+upper+body-(colour>>1)-seat*2)+128)>>8;
    amp[2]=(amp[2]*(254+(colour>>1)-low/3+catchUp/3)+128)>>8;
    amp[3]=(amp[3]*(245+upper+body-colour/2+catchUp/2)+128)>>8;
    amp[4]=(amp[4]*(204+colour+catchUp/2-low/3)+128)>>8;
    amp[5]=(amp[5]*(232+body-(colour>>1)+catchUp-(middle>>1))+128)>>8;
    amp[6]=(amp[6]*(202+(colour>>1)+(catchUp>>1)-low/3)+128)>>8;
    amp[7]=(amp[7]*(236+body-colour/2+catchUp-(middle>>2))+128)>>8;
    return catchUp;
}

/* Register-dependent resonances. A shared oscillator bank, separate excitation
 * laws for picks/hammers, bowed strings and air columns. No sampled audio. */
static SZ_NOINLINE void sz_family(sizhu_state *s,const sz_note *v,int32_t *out,
        uint32_t n,const sz_mod *m,const int16_t *p,int tone)
{
    int id=s->id, pos=p[1], ring=p[3], roll=p[4], vib=p[5], tool=p[6], depth=s->technique;
    const sz_body *b=&sz_bodies[id];
    int pick=b->kind==SZ_PICK, bow=b->kind==SZ_BOW, hammer=id==11;
    int mix=id==6?depth+(depth==127):0, fan=id==10?depth:0;
    int damp=hammer?depth:(id==6?tool:0);
    int contact=256;
    if (!s->age) {
        s->level[3]=0;
        if (hammer) s->level[4]=-24;
        if (sz_yueqin(id)) s->level[4]=0;
    }
    if (roll && v->gate) {
        unsigned period=8890u-51u*roll;
        /* The two sticks trade a little time within each pair. */
        if (hammer) period=(period*(256+s->level[4]))>>8;
        if (sz_yueqin(id)) period+=s->level[4];
        if (s->clock>=period) {
            s->clock=0;
            s->burst=29300;
            s->bright=pick?31200:20700;
            s->level[0]=27500+(s->rng>>20);
            if (sz_yueqin(id)) {
                /* Alternate the returning pick with the firmer downstroke. */
                int back=s->level[4]<=0;
                int shift=36+(int)((s->rng>>13)&63);
                s->level[4]=back?shift:-shift;
                if (back) {
                    s->level[0]-=3850;
                    s->bright-=4000;
                    s->burst-=5500;
                }
            }
            if (hammer) {
                s->level[1]+=(32767-s->level[1])>>1;
                s->level[4]=s->level[4]<0?-s->level[4]:-8-(int)(s->rng>>27);
                if (s->level[4]>0) s->level[0]-=2400;
            }
            s->level[3]=0;
        }
        unsigned left=period-s->clock;
        int low=pick?170:bow?104:36;
        contact=low+sz_clamp((int)(left<s->clock?left:s->clock)/3,0,256-low);
    }
    int lfo=sz_sine(s->lfo), sway=sz_sine(s->slow);
    s->lfo+=n*(9739u*b->rate+((uint32_t)v->vel<<7));
    s->slow+=n*(80000u+pos*164u);
    s->drift+=(((int)(s->rng>>16)-32768)-s->drift)>>5;
    int delayed=(sz_clamp(((int)s->age-2400)*4,0,32767)*vib)>>15;
    if (id==18) {
        /* Air vibrato builds after the pipe speaks. A slower breath
         * fluctuation changes its depth and timing independently. */
        int flow=sz_sine(s->phase[4]);
        s->phase[4]+=n*(49000u+v->vel*77u);
        s->lfo+=n*(uint32_t)(36200+vib*584+v->vel*146+flow+sway);
        delayed=(delayed*(256+(flow>>9)+(sway>>9)))>>8;
    }
    int bend=hammer?0:((lfo*delayed)>>(bow?13:14));
    bend+=(b->scoop*s->burst)>>13;
    int motion=0, flutter=0;
    if (!pick) {
        motion=((sz_sine(s->lfo+0x3e000000u)*delayed)>>15)+(sway>>10)+(s->drift>>8);
        bend+=s->drift>>7;
        if (id==23) {
            /* Deep breath pulses are slower and broader. Keep the
             * tongue independent, even while changing K2 mid-note. */
            int height=sz_clamp(m->pitch16-71*16,0,12*16);
            s->lfo-=n*(uint32_t)(vib*1580+38300-((height*2940)>>4)-(sway>>1));
            s->phase[4]+=n*(3100000u+v->vel*730u+(sway*4));
            flutter=((32767-sz_sine(s->phase[4]))*tool)>>16;
            int push=(lfo*delayed)>>15;
            int weight=sz_clamp(vib-65,0,62)*2;
            int width=256+((weight*(32+sz_clamp(height,0,80)))>>5);
            bend+=(push*(width-256+(sway>>9)))>>7;
            motion+=(push*(128+weight))>>8;
        }
        if (id==25) {
            int open=(sz_clamp((2400-lfo)>>4,0,256)*sz_clamp(((int)s->age-3660)>>2,0,256)*depth)>>15;
            bend+=open*8;
            motion-=open>>2;
        }
    }
    if (bow || sz_yueqin(id) || id==18 || id==23)
        bend+=sz_slide(s->age,2880+pos*54,(2628*depth)>>7);
    if (sz_jinghu(id)) {
        /* The short string follows small variations in bow force
         * before the player's delayed vibrato takes over. */
        int draw=sz_clamp(s->drift,-5400,5400)>>3;
        /* At the lower end the same pitch jitter smears several upper
         * modes. Let contact pressure move their levels instead. */
        int pitchFollow=sz_clamp((m->pitch16-70*16)*3,44,256);
        int pull=((draw*(160-delayed))>>13)*sz_clamp(4+2*tool,4,256)/256;
        bend+=((pull+(s->drift>>7))*pitchFollow>>8)-(s->drift>>7);
        /* Let the slowly varying hand pressure steer the bridge. The
         * faster random component remains in the friction signal. */
        motion-=(s->drift>>8);
        motion+=draw>>7;
        /* The bridge responds over a different time scale from the finger.
         * Keep this state local to Jinghu. The first stroke has no history. */
        if (!s->age) s->level[6]=0;
        s->level[6]+=(draw-s->level[6])>>4;
        motion+=s->level[6]>>7;
    }
    uint32_t inc=m->inc+(m->inc>>14)*(uint32_t)bend;
    /* Follow the sounding pitch through a slide. At high breath
     * depth the balance of upper modes shifts with pressure too. */
    int index=m->pitch16;
    if (sz_jinghu(id)) index+=sz_clamp(bend>>6,-42,42);
    if (id==23) {
        int pressure=sz_clamp(delayed-84,0,43);
        index+=((bend*18)>>10)+((motion*vib)>>10);
        index+=(pressure*sz_clamp(m->pitch16-66*16,0,160))>>7;
    }
    int key=sz_clamp(index-38*16,0,54*16-1);
    int zone=key>>5, frac=key&31;
    const uint8_t (*a)[10]=sz_colour[-sz_index[id]-1];
    int burst=s->burst>>8, shine=s->bright>>8;
    int color=tone-84+((int)v->vel-103)/2+(pos-60)/5;
    if (bow) color+=(tool-72)/2;
    if (hammer) color+=tool/3;
    /* Yueqin: use pick depth to separate a light brush from a
     * hard attack. Let the high partials fade before the string. */
    if (sz_yueqin(id)) {
        color+=(tool-77)*3;
        /* A light touch should soften H4 and H5 in the top octave too. */
        int gentle=sz_clamp(80-tool,0,24);
        color-=(gentle*sz_clamp(index-72*16,0,96))>>5;
    }
    if (id==10) color+=(tool-60)/2;
    /* The attack radiates from the pick / bridge. The high group dies
     * first. In bowed and blown notes it grows as excitation stabilizes. */
    int edge=pick?shine+burst-78:motion/2-shine-burst/2-flutter/2;
    /* Keep the bridge audible after the initial pick transient. */
    if (sz_yueqin(id)) edge=(edge*5)>>3;
    if (sz_jinghu(id)) {
        if (!s->age) s->level[5]=edge*256;
        s->level[5]+=(edge*256-s->level[5])>>3;
        edge=s->level[5]>>8;
    }
    int tint=sz_clamp(256+color+edge,54,372);
    /* A soft xiao is nearly sinusoidal. Breath pressure excites the
     * second and third modes. Taper them in the upper register. */
    int jet=256, speak=256;
    if (id==18) {
        /* The jet arrives before the column locks. Soft and low notes
         * take longer. Pulsed tonguing has its own contact envelope. */
        int speed=32+((v->vel*v->vel)>>7)+sz_clamp((m->pitch16-960)>>3,0,32);
        speak=sz_clamp(20+(((int)s->age*speed)>>10),20,256);
        int drive=sz_clamp(((int)v->vel-76)*7+(tone-49)*2,0,256);
        int taper=sz_clamp(256-(m->pitch16-71*16)*7,24,256);
        /* Keep pressure shading at moderate velocity, with a clearer
         * second register. Full pressure still reaches the old table. */
        int pressure=(drive*(96+((160*drive)>>8)))>>8;
        jet=(((pressure*taper)>>8)*speak)>>8;
    }
    /* Softer hammer strokes and high unison courses settle onto the
     * fundamental. Preserve the initial metallic attack and the bass. */
    int settle=0, second=27;
    if (hammer || mix) {
        int height=sz_clamp(m->pitch16-(hammer?59:56)*16,0,14*16);
        int light=sz_clamp((110-(int)v->vel)*3,0,134);
        int tail=sz_clamp(72-shine,0,72);
        settle=sz_clamp(((height*(hammer?7:13))>>4)+light+tail-burst,0,232);
        if (hammer) {
            /* After the bamboo strike, treble courses radiate a much
             * stronger fundamental. Retain the attack of the hard face. */
            int treble=sz_clamp(m->pitch16-67*16,0,80);
            int released=sz_clamp(36-shine-tool/10,0,36);
            settle=sz_clamp(settle+((treble*released)>>5),0,248);
            second-=(sz_clamp(treble,0,32)*sz_clamp(36-shine,0,32))>>6;
        }
        /* Keep the large ruan's low modes ringing together. The
         * brightness envelope still follows velocity and damping. */
        if (mix) settle=(settle*mix*sz_clamp(index-42*16,24,256))>>15;
    }
    /* Changing contact pressure transfers energy between the fundamental
     * and the upper modes on the short string. Excite the bridge at attack. */
    int bowDrive=0;
    if (sz_jinghu(id)) {
        bowDrive=sz_clamp((motion>>1)+(s->level[6]>>6)+((tool-70)>>1)+(burst>>1),-74,86);
        /* Bow force changes more slowly than the excitation itself. */
        if (!s->age) s->level[7]=bowDrive*256;
        s->level[7]+=(bowDrive*256-s->level[7])>>4;
        bowDrive=s->level[7]>>8;
        if (tool<70) bowDrive=(bowDrive*(14+tool*3))>>8;
    }
    int amp[10], freq=inc>>16;
    for (int j=0;j<10;j++) {
        int h=a[zone][j]*32+(a[zone+1][j]-a[zone][j])*frac;
        if (sz_jinghu(id)) {
            int response=j<2 ? -(bowDrive>>1) : j<6 ? bowDrive : (bowDrive*3)>>1;
            h=(h*(256+response))>>8;
        }
        if (jet<256) {
            static const uint8_t quiet[10]={110,14,7,4,2,1,1,0,0,0};
            h+=((quiet[j]*32-h)*(256-jet))>>8;
            h=(h*speak)>>8;
        }
        if (mix) {
            const uint8_t (*d)[10]=sz_colour[-sz_index[SZ_COUNT(sz_bodies)+2]-1];
            int alt=d[zone][j]*32+(d[zone+1][j]-d[zone][j])*frac;
            h+=((alt-h)*mix)>>7;
        }
        if (settle) {
            int body=j==0?108:j==1?second:j==2?12:3;
            h+=((body*32-h)*settle)>>8;
        }
        int slope=j==0?256:j<3?(256+tint)/2:j<5?tint:sz_clamp(2*tint-256,26,416);
        if (!v->gate && j>1) slope=(slope*(155+(m->envq15>>9)))>>8;
        if (fan && j!=1) slope=(slope*(256-2*fan))>>8;
        /* Fade each partial independently approaching Nyquist. */
        int limit=sz_clamp((32000-freq*(j+1))>>4,0,256);
        amp[j]=(h*slope*limit+1048576)>>21;
    }
    if (fan) amp[1]+=((104-amp[1])*fan*sz_clamp((32000-freq*2)>>4,0,256))>>15;
    int catchUp=0;
    if (sz_jinghu(id)) catchUp=sz_jinghu_contact(s,index,tool,v->vel,amp);
    int gain=pick?s->level[0]:sz_clamp(21300+ring*63+motion*43-flutter*90,4000,32767);
    /* The fast string motion couples to the bridge first. A weaker,
     * slowly decaying component keeps ringing between hammer strokes. */
    if (hammer) gain=sz_yang_gain(s,m->pitch16,ring,damp);
    gain=(gain*contact)>>8;
    /* Retain mix levels of existing projects. Apply headroom limits
     * after the dynamic envelope so light strokes preserve their shape. */
    int trim=pick?(hammer?18:id==10?30:50):id==23?48:id==14 || sz_jinghu(id)?68:95;
    gain+=(gain*trim)>>8;
    int band=b->band+(pos>>3);
    int noise=pick?((b->edge+((hammer)?tool:0))*burst)>>2:
        bow?240+tool*5+((burst*tool)>>3):
        (id==18?tool:44)*(id==18?16:7)+burst*7;
    if (id==18) {
        /* Air precedes the pitch. The remaining hiss follows pressure. */
        noise=tool*9+((tool*motion)>>5)+((tool*(256-speak))>>4)+burst*2;
    }
    if (sz_jinghu(id)) {
        /* Jinghu: bow hair drives a higher, broader band on the small
         * skin. Keep the rasp coupled to the string and to bow pressure. */
        int high=sz_clamp((m->pitch16-67*16)>>1,0,128);
        /* The initial catch relaxes into a quieter, finer rasp. */
        band+=32-(shine>>2)+(motion>>4);
        noise+=(tool*(high+32+shine))>>3;
        noise+=(motion*noise)>>9;
        /* More contact on a fresh stroke and less steady hiss at rest. */
        noise+=(noise*sz_clamp(shine+burst+(tool-70),-42,180))>>8;
        noise+=((tool*sz_clamp(81*16-m->pitch16,0,12*16))>>5);
        noise=(noise*sz_clamp(105+tool*2,120,342))>>8;
    }
    if (sz_jinghu(id)) {
        band+=sz_clamp((catchUp>>2)+(s->level[3]>>8),-15,38);
        /* A change of grip briefly adds friction before the next oscillation settles. */
        int slide=sz_clamp(index-(s->level[0]>>8),-48,48);
        int moving=slide<0?-slide:slide;
        /* A bow change lifts the hair for an instant. Keep its
         * friction at the catch, then ease the static hiss. */
        noise+=((noise*catchUp)>>8)+moving*64+catchUp*15;
        noise=(noise*(218+((catchUp*44)>>7)))>>8;
        noise+=sz_clamp(88-tool,0,48)*7;
        /* Leave headroom for overlapping bridge and string transients. */
        gain=(gain*(242-(catchUp>>3)))>>8;
        /* Counter the loss of body during a fast bow reversal. */
        gain=sz_clamp(gain+((gain*sz_clamp((int)(s->burst>>7),0,210)*44)>>16),0,32767);
    }
    if (hammer) noise+=((tool*shine)>>4);
    if (sz_yueqin(id)) {
        /* Contact excites a short, higher band with a firm pick. */
        band+=tool>>1;
        noise+=((tool+32)*burst)>>1;
    }
    /* Friction and breath follow the sounding register, including
     * bends. The lower hu bodies favour the long-string end instead.
     * Keep the existing grip envelope and per-voice noise source. */
    if (id==14 || id==23 || id==25 || id==SZ_YEHU || id==SZ_ERXIAN)
        noise+=(noise*sz_clamp(index-60*16,0,160))>>7;
    if (id==15 || id==SZ_DAHU)
        noise+=(noise*sz_clamp(77*16-index,0,160))>>7;
    /* The bowed carrier can reach 66621 after amplitude modulation.
     * Bound the combined grain product to signed 32-bit headroom. */
    if (sz_jinghu(id)) {
        /* Limit the initial friction peak, leave sustained bow pressure
         * and the pitched modes intact. */
        int onset=sz_clamp((s->burst>>7)+(catchUp>>1),0,256);
        noise=(noise*(204-((onset*100)>>8)))>>8;
    }
    if (bow) noise=sz_clamp(noise,0,32000);
    int drone=id==25?tool:0;
    uint32_t harmony=drone?sz_pitch_inc(67*16):0;
    int cut=sz_clamp(113+tone+(pos>>2),75,255);
    /* Unison choir. Independent beating of string fundamentals and an
     * upper stretched mode, with bamboo hardness on K2. */
    int pair=hammer?42+(vib>>2)-(sz_clamp(78-shine,0,72)>>2):id==10?29:id==6?18:sz_yueqin(id)?24:0;
    if (fan) pair=(pair*(128-fan))>>7;
    uint32_t delta=(inc>>14)*(hammer?24+(vib>>2):b->spread);
    uint32_t lower=inc-delta;
    if (hammer) lower+=delta>>2;
    int high=hammer?((24+vib/5)*shine*sz_clamp((9400-freq)>>3,0,256))>>15:0;
    /* Slightly stretched third partial of the second string. On each
     * stroke the two courses excite the bridge out of phase. */
    if (sz_yueqin(id)) high=((8+(tool>>3))*shine*sz_clamp((8800-freq)>>3,0,256))>>15;
    for (unsigned i=0;i<n;i++) {
        uint32_t ph=s->phase[0];
        s->phase[0]+=inc;
        int root=sz_sine(ph);
        int y=root*amp[0];
#define SZ_PART(j) y+=sz_sine(ph*((j)+1)+(j)*(j)*0x15555555u)*amp[j]
        SZ_PART(1); SZ_PART(2); SZ_PART(3); SZ_PART(4); SZ_PART(5);
        SZ_PART(6); SZ_PART(7); SZ_PART(8); SZ_PART(9);
#undef SZ_PART
        if (pair) {
            s->phase[1]+=inc+delta;
            s->phase[2]+=lower;
            int sides=((sz_sine(s->phase[1])+sz_sine(s->phase[2]))>>1)-root;
            y+=sides*((pair*amp[0])>>7);
            if (high) {
                s->phase[3]+=inc*3u+(inc>>8);
                y+=sz_sine(s->phase[3])*high;
            }
        }
        if (drone) {
            s->phase[7]+=harmony;
            y+=(sz_sine(s->phase[7])+(sz_sine(2u*s->phase[7])>>1))*(drone>>2);
        }
        s->rng=1664525u*s->rng+1013904223u;
        s->lp+=(s->bp*band)>>8;
        s->bp+=(((int)(s->rng>>16)-32768-s->lp-((s->bp*5)>>3))*band)>>8;
        int grain=sz_clamp(s->bp,-60000,60000);
        /* Continuous bow friction follows the driven string. */
        if (bow) grain=(grain*(8192+sz_clamp(y>>10,-10000,10000)))>>14;
        int sound=(y>>8)+((grain*noise)>>15);
        s->smooth+=((sound-s->smooth)*cut)>>8;
        int sample=(sz_clamp(s->smooth,-32767,32767)*gain)>>15;
        out[i]+=sz_amplify(sz_clamp(sample,-32767,32767),m,i)*2;
    }
    if (pick && !hammer) {
        int loss=128-ring;
        int fall=34+loss*loss/35+damp*7;
        if (id==6) fall-=(mix*fall)>>9;
        if (sz_yueqin(id)) fall-=(fall*tool)>>9;
        int dec=s->level[0]*fall+s->level[3];
        s->level[0]-=dec>>16;
        s->level[3]=dec&65535;
    }
    s->burst=sz_fall(s->burst,pick?(hammer?5100:3700):bow?1200:1660);
    s->bright=sz_fall(s->bright,pick?240+(128-ring)*4+damp*3:bow?490:670);
    if (s->age<65536) s->age+=n;
    if (s->clock<65536) s->clock+=n;
}

/* A harder stroke stretches the plate. Its central mode drops
 * rapidly at first, then follows the slower loss of tension.
 * The other modes keep the frequencies set by sz_strike. */
static SZ_NOINLINE int sz_gong_pitch(const sizhu_state *s,int vel,int force)
{
    int drive=(3*vel+force+2)>>2;
    int slow=s->bright;
    int fast=(slow*slow)>>15;
    fast=(fast*fast)>>15;
    fast=(fast*fast)>>15;
    int pull=sz_clamp(drive-53,0,70);
    return ((slow*(200+drive*6)+fast*(pull*35))>>15)-232;
}

/* One control tick per block. A heavy strike stretches the boss
 * more strongly. A slower, opposite motion colours the plate. */
static SZ_NOINLINE void sz_kit_gong(const sizhu_state *s,
        uint32_t *step,int *amp,int *grain,int vel)
{
    int relax=(s->bright*s->bright)>>15;
    relax=(relax*relax)>>15;
    int stretch=(relax*(900+vel*28))>>15;
    step[0]+=((step[0]>>14)*stretch);
    step[1]-=((step[1]>>14)*((relax*840)>>15));
    step[3]+=((step[3]>>14)*((relax*850)>>15));
    int bloom=256-(relax>>7);
    amp[0]=(amp[0]*(32+((s->bright*224)>>15)))>>8;
    amp[1]=(amp[1]*(22+bloom))>>8;
    amp[2]=(amp[2]*(135-(bloom>>4)))>>8;
    amp[3]=(amp[3]*(66+(bloom>>1)))>>8;
    amp[4]=(amp[4]*(50+(bloom>>1)))>>8;
    amp[5]=(amp[5]*(24+(bloom>>1)))>>8;
    amp[6]=(amp[6]*(18+(bloom>>1)))>>8;
    amp[7]=(amp[7]*(18+(bloom>>1)))>>8;
    int wash=(s->level[1]*(6+((bloom*126)>>8)))>>8;
    *grain=sz_clamp((*grain>>1)+wash,0,30000);
}

/* The midpoint of K2 favours the boss. At the far end the rim
 * takes over. Limit the upper modes from the actual plate pitch,
 * independent of the octave that triggered a kit pad. */
static SZ_NOINLINE void sz_luo_contact(int *amp,int rim,uint32_t inc)
{
    int boss=128-sz_abs(128-rim*2);
    int low=128+((boss*108)>>7);
    int mid=128-((boss*80)>>7);
    int high=sz_clamp((int)(inc>>19)-130,0,112);
    int top=(mid*(128-((high*112)>>7)))>>7;
    amp[0]=(amp[0]*low)>>7;
    amp[1]=(amp[1]*low)>>7;
    amp[2]=(amp[2]*mid)>>7;
    amp[3]=(amp[3]*mid)>>7;
    amp[4]=(amp[4]*(128-((boss*58)>>7)))>>7;
    amp[5]=(amp[5]*top)>>7;
    amp[6]=(amp[6]*top)>>7;
    amp[7]=(amp[7]*top)>>7;
}

/* Control rate. A short strike excites the rim or the plate. Decay,
 * pitch and the roll clock remain separate from the contact envelope. */
static SZ_NOINLINE int sz_contact(const sizhu_state *s,int *amp,
        int strength,int vel,int rim,int *airMix)
{
    unsigned id=s->id;
    int bo=id==31 || id==SZ_XIAOBO;
    if (id==30 || bo || id==SZ_XIAOLUO) {
        int spread=id==30 ? 177-(s->burst>>8) :
                   bo ? 145-(s->burst>>9) : 134-(s->burst>>9);
        for (unsigned j=2;j<8;j++) amp[j]=(amp[j]*spread)>>7;
    } else if (id!=12 && id!=13 && id!=SZ_PENGLING && id!=SZ_YUNLUO) {
        int impact=49+vel+(rim>>1);
        amp[6]=(amp[6]*impact)>>7;
        amp[7]=(amp[7]*impact)>>7;
    }
    /* Dagu: harder blows excite a brief noisy skin response after
     * contact. Keep the faster tension drop on its own envelope. */
    int contact=s->burst;
    if (id==27) contact+=((s->bright-contact)*(11+(vel>>2)))>>7;
    if (id==SZ_BANGZI || id==12 || id==SZ_PENGLING || id==SZ_YUNLUO)
        contact=(contact*(contact>>7))>>8;
    if (id==SZ_SHOUGU || id==SZ_TANGGU || id==SZ_PAIGU || id==13)
        contact+=((s->bright-contact)*(vel+rim))>>9;
    int grain=(strength*(contact>>7))>>9;
    /* Follow the sixth mode so K4 stops the diffuse sound too. */
    if (id==SZ_XIAOLUO) {
        grain+=(strength*(s->level[5]>>8))>>6;
        int boss=128-sz_abs(128-rim*2);
        grain=(grain*(128-((boss*76)>>7)))>>7;
        /* The lower plate mode speaks first. The higher partials
         * bloom as contact relaxes. Reset the timing with each roll. */
        int rise=sz_clamp(((int)s->clock-1408)>>4,0,256);
        int drive=sz_clamp(vel-40,0,72);
        int wash=(rise*(s->bright>>7))>>8;
        int body=160-((rise*(20+drive))>>8);
        amp[4]=(amp[4]*body)>>7;
        int edge=128+wash;
        amp[6]=(amp[6]*edge)>>7;
        amp[7]=(amp[7]*edge)>>7;
    }
    /* On a hard gong stroke the upper plate mode and its diffuse
     * band build after contact. Follow the damped mode on release. */
    if (id==30) {
        int wash=(6+sz_clamp((int)vel-84,0,43))*(s->level[7]-s->burst);
        grain+=(strength*(s->bright>>8))>>9;
        grain+=wash>>7;
        if (amp[7]) amp[7]+=wash>>9;
    }
    /* Metal contact dies quickly. Let a quieter diffuse band follow
     * the plate modes, including on muted and repeated strokes. */
    if (bo) {
        /* Keep the diffuse metal sound coupled to a damped mode.
         * The faster contact widens the noise band on impact.
         * Worst product: (127*127) * (15+255) * (64+3*127). */
        int splash=(s->bright>>11)+(s->level[1]>>7);
        grain+=(strength*splash*(64+vel*3))>>16;
        /* The wash blooms after the initial contact. Use the gap
         * between the bright and slow modes even on a re-strike. */
        int wash=sz_clamp((s->level[1]-s->bright)>>7,0,255);
        grain+=((strength>>2)*rim*wash)>>15;
        *airMix+=(s->bright>>9)+(((s->bright-4096)*rim)>>15);
        grain=sz_clamp(grain,0,31000);
    }
    if (id==29 || id==SZ_BANGZI) grain+=(strength*(s->level[2]>>8))>>10;
    if (id==28) grain=(strength*(s->level[0]>>7))>>8;
    if (bo) grain=(grain*(128-(s->burst>>9)))>>7;
    /* The stick leaves the head before the body stops vibrating.
     * Derive the remaining skin noise from a damped body mode. At
     * high rim force sz_clamp before multiplying by the Q15 texture. */
    if (id==27) {
        grain+=(strength*(s->level[6]>>9))>>9;
        grain=sz_clamp(grain,0,31000);
    }
    /* Bangu: diffuse skin grain masks the hard, narrow resonances.
     * On the clapper the initial wood knock precedes this grain. */
    if (id==28) grain+=grain>>2;
    if (id==SZ_BANGZI) grain=(grain*(160-(s->burst>>8)))>>7;
    /* Tanggu: let the head pair ring while the upper modes lose
     * their initial edge. Reuse the mallet envelope on every roll. */
    if (id==SZ_TANGGU) {
        int tilt=64+(s->burst>>9);
        for (unsigned j=2;j<8;j++) amp[j]=(amp[j]*tilt)>>7;
    }
    return grain;
}

static SZ_NOINLINE void sz_cycles(sizhu_state *s,const sz_note *v,int32_t *out,
        uint32_t n,const sz_mod *m,const int16_t *p,int tone,uint32_t inc,int kit)
{
    unsigned id=s->id,j,i;
    const sz_body *b=&sz_bodies[id];
    int pick=b->kind==SZ_PICK, hit=b->kind==SZ_HIT;
    int pos=p[1], ring=p[3], trem=p[4], vib=p[5], air=p[6];
    int tool=air;
    /* K3 on these instruments has a dedicated gesture. Retain the
     * original amount of attack noise with the gesture turned off. */
    static const uint8_t attack[SZ_COUNT(sz_bodies)]={[0]=91,[2]=53,[4]=58,[5]=102,[6]=68,[7]=88,
        [8]=64,[11]=87,[19]=48,[23]=75,[24]=72,[25]=43,[26]=59};
    if (attack[id]) air=attack[id];
    int depth=s->technique;
    int bow=b->kind==SZ_BOW;
    int wind=!pick && !hit && !bow;
    int fan=(id==4 || id==SZ_MATOU || id==SZ_DUXIAN)?depth:0;
    int sweep=(SZ_HAS_LIUQIN && id==7) ? depth : 0;
    int qin_slide=(id==4 || id==SZ_DUXIAN) ? trem : 0;
    if (id==4 && !s->age)
        s->strike=(qin_slide && !fan) ? sz_clamp(tool-96,0,31) : 0;
    int roll=(!qin_slide && trem && v->gate);
    unsigned period=8890-trem*51;
    if (id==SZ_XIAOLUO) {
        /* The nibbles hold offsets in control blocks. Taking their
         * difference keeps successive strokes close to the roll grid. */
        if (!s->age) s->strike=0x88;
        period+=((s->strike&15)-(s->strike>>4))*SIZHU_BLOCK_FRAMES;
    }
    if (roll && s->clock>=period) sz_restrike(s,hit);
    int damp=hit ? depth : ((SZ_HAS_LIUQIN && id==7) ? tool : 0);
    if (damp) ring=(ring*(128-damp))>>7;
    int rim=hit ? vib : 0;
    /* Capture the mallet position on contact, including roll strokes.
     * Turning K2 prepares the next strike without retuning a ringing bell. */
    if (id==12) {
        if (!s->age || (roll && !s->clock)) s->strike=rim;
        rim=s->strike;
    }
    if (hit) { pos=sz_clamp(pos+(rim>>1),0,127); tone=sz_clamp(tone+(rim>>2),0,127); vib=0; }
    if (id==4) { ring=sz_clamp(ring-(tool>>2),0,127); tone=sz_clamp(tone+(tool>>2)-sz_clamp(tool-38,0,89),0,127); }
    if (id==8) pos=sz_clamp(pos+(tool>>1),0,127);
    if (bow) tone=sz_clamp(tone+((air-70)>>1),0,127);
    trem=0;
    int lfo=sz_sine(s->lfo);
    s->lfo+=9739u*b->rate*n;
    s->slow+=3021u*b->rate*n;
    int onset=sz_clamp(((int)s->age-2700)*5,0,32767);
    s->drift+=(((int)(s->rng>>16)-32768)-s->drift)>>5;
    int bend=(b->scoop*s->burst)>>12;
    bend+=((((lfo*vib)>>12)*onset)>>15);
    if (!hit && !pick) {
        bend+=(s->drift*air)>>(bow?14:13);
        /* A slow fluctuation of bow pressure or the air column changes
         * pitch, spectral balance and loudness together. */
        bend+=((sz_sine(s->slow)*vib)>>16);
    }
    bend+=sz_gesture_pitch(s,id,qin_slide,depth,pos,lfo);
    bend+=sz_attack(s,id,vib);
    if (id==30 && !kit) bend+=sz_gong_pitch(s,v->vel,tool);
    /* Light taps settle close to the played note. Stronger strokes
     * approach it from below while the upper modes stay in place. */
    if (id==SZ_XIAOLUO) {
        /* A light tap gives little initial deflection. The quick
         * rebound and the slower approach to pitch share the drive. */
        int drive=sz_clamp((int)v->vel-40,0,87);
        /* Scale K3 with the strike so a very soft tap stays level. */
        int pull=(drive*(442+tool))>>5;
        bend+=25-((s->bright*pull+s->burst*drive*34)>>15);
    }
    if (id==4) {
        /* Let the pitch settle before the left hand starts to rock.
         * Reduce regular vibrato under a lightly touched harmonic. */
        int rock=(sz_sine(s->slow*3u)*vib)>>14;
        bend+=((rock*onset)>>15);
        bend-=((((lfo*vib)>>12)*onset)>>15)*fan/160;
    }
    uint32_t unbent=inc;
    inc+=(inc>>14)*(uint32_t)bend;
    uint32_t step[8];
    int amp[8];
    step[0]=inc;
    step[1]=inc+(inc>>14)*b->spread;
    const int8_t *alt=sz_touch+387;
    int blend=fan;
    int color=sz_clamp(tone+(int)v->vel/3-34+(pos-64)/5,0,127);
    int mix=pick ? (color*(s->bright+3600))>>14 :
        color*2-((s->burst*(b->kind==SZ_BOW?120:75))>>15)+((lfo*trem)>>15);
    if (id==8) mix+=tool>>1;
    if (!pick && !hit) mix+=((lfo*vib)>>16)+(s->drift>>(bow?9:8));
    mix=sz_clamp(mix,0,256);
    if (id==4) {
        sz_qin(s,v,out,n,m,inc,pos,tone,ring,qin_slide,tool,fan,mix,m->pitch16+((bend*18)>>10));
        return;
    }
    int damping=128-ring;
    int fall=22+damping*damping/36+(int)v->note/4;
    if (id==SZ_DUXIAN) fall=(fall*3)>>2;
    if (id==SZ_MINRAWAP) fall+=sz_clamp((m->pitch16-60*16)>>2,0,84);
    if (damp) fall+=damp*6;
    /* The four strings start a fourth, fifth and octave above
     * the played root. Keep all four inside one allocator voice. */
    unsigned gap=192+pos*5;
    int sweep_gain[3]={0};
    if (sweep) {
        static const uint16_t ratio[3]={5468,6137,8192};
        for (j=0;j<3;j++) {
            uint32_t off=(j+1)*gap;
            step[j+1]=(inc>>12)*ratio[j];
            int elapsed=(int)(roll && v->gate?s->clock:s->age)-(int)off;
            if (elapsed>0 && step[j+1]<0x77000000u) {
                sweep_gain[j]=sz_clamp(elapsed>>1,0,112)+(int)j*sz_clamp(elapsed>>4,0,10);
                sweep_gain[j]=(sweep_gain[j]*sweep*sz_clamp((0x77000000u-step[j+1])>>21,0,256))>>15;
                if (elapsed<SIZHU_BLOCK_FRAMES) s->burst=29000;
            }
        }
    }
    int drone=id==35 || id==41 || id==SZ_ZHONGSHENG?depth:0;
    uint32_t harmony=inc+(inc>>1);
    drone=(drone*sz_clamp(1152-(int)(inc>>20),0,256))>>8;
    if (hit) {
        int edge=id==SZ_XIAOLUO?sz_clamp(2*rim-127,0,127):rim;
        if (kit && id==30) ring=(ring*198)>>8;
        sz_strike(s,step,amp,inc,unbent,kit,ring,edge,pos,color,damp);
        if (id==SZ_XIAOLUO) sz_luo_contact(amp,rim,unbent);
    }
    /* Bring out the stick outside the middle of the dagu skin.
     * At full K3 the noise gain stays below 32768. */
    if (id==27 && rim>64) air=(air*rim)>>6;
    int strength=air*b->edge;
    if (id==8) strength+=tool*44;
    if (fan) strength=(strength*(256-fan*2))>>8;
    /* Continuous noise component per family, from pick to reed. */
    static const uint8_t noise_shift[][2]={{9,16},{10,3},{10,2},{10,4},{9,16},{9,16}};
    int airMix=16;
    int grain=hit ? sz_contact(s,amp,strength,v->vel,rim,&airMix) :
        ((strength*(s->burst>>7))>>noise_shift[b->kind][0])+(strength>>noise_shift[b->kind][1]);
    if (kit && id==30) sz_kit_gong(s,step,amp,&grain,v->vel);
    int gain=32767;
    if ((id==19 || id==24) && tool)
        gain-=((32767-sz_sine(s->lfo*5u))*tool)>>9;
    if (id==21 && depth) gain-=((32767-sz_sine(s->lfo*3u))*depth)>>9;
    int level=pick?s->level[0]:(hit?32767:23200+ring*72);
    int band=b->band+(pos>>3);
    if (kit && id==30) band=sz_clamp(band+48,1,160);
    int bo=id==31 || id==SZ_XIAOBO;
    if (bo) band-=(rim>>3);

    /* A second, stretched string mode beats against the third partial.
     * The wooden soundboard rings at the same pitch across the keyboard. */
    uint32_t third=inc<0x28aaaaaau ? inc*3u+(inc>>8) : 0;
    int body=(s->bright*1600)>>15;
    if (id==SZ_MINRAWAP) {
        /* The plectrum excites a short drumhead resonance. Keep the
         * quieter return stroke distinct without resetting string phase. */
        grain+=(air*s->bright)>>11;
        band-=32;
        if (roll && (s->strike&1)) mix=(mix*3)>>2;
    }
    int resonance=(s->bright*2100)>>15;
    if (hit) level=(level*(70+(tool>>1)))>>7;
    /* Longer metal and clapper tails need headroom inside the kit. */
    if (bo) level=(level*(148-(rim>>1)))>>8;
    if (id==28) level=(level*141)>>8;
    if (roll) {
        unsigned remain=period-s->clock;
        int edge=bow?1152:wind?896:256;
        int ramp=sz_clamp((int)(remain<s->clock?remain:s->clock),0,edge);
        /* Keep the plate ringing between strokes of a small gong roll. */
        int floor=bow?100:wind?20:id==SZ_XIAOLUO?184:0;
        level=(level*(floor+(256-floor)*ramp/edge))>>8;
    }
    if (!pick && !hit) level+=((lfo*vib)>>11)+(s->drift>>3);
    int cutoff=sz_clamp(34+tone*2,30,255);
    union {int16_t single[SIZHU_BLOCK_FRAMES];int32_t pair[SIZHU_BLOCK_FRAMES];} cycle;
    if (!hit) {
        int key=sz_wave_key(s,m->pitch16+((bend*18)>>10));
        sz_register r=sz_position(id,key,mix);
        if (pick) sz_courses(cycle.pair,n,s,inc,step[1],r,sweep?0:24,256);
        else sz_wave_source(cycle.single,n,s->phase[0],inc,r.a,r.b,r.part);
    }
    for (i=0;i<n;i++) {
        uint32_t ph=s->phase[0];
        s->rng=1664525u*s->rng+1013904223u;
        int noise=(int)(s->rng>>16)-32768;
        /* Damped band-pass: excited by pick, bow hair, air jet, or stick. */
        s->lp+=(s->bp*band)>>8;
        s->bp+=((noise-s->lp-((s->bp*5)>>3))*band)>>8;
        s->hiss+=(noise-s->hiss)>>2;
        int texture=s->bp>>1, y;
        if (hit) {
            y=0;
            for (j=0;j<8;j++) {
                y+=(sz_sine(s->phase[j])*amp[j])>>15;
                s->phase[j]+=step[j];
            }
            if (bo) texture=s->bp+(((noise-s->hiss)*airMix+s->bp*rim)>>7);
            if (id==28) texture+=((noise-s->hiss)*5)>>4;
            if (id==30 || bo || id==SZ_XIAOLUO) y+=((y>>1)*(s->hiss>>2))>>15;
        } else {
            y=pick?cycle.pair[i]:cycle.single[i];
            if (sweep) {
                int chord=y*(256-sweep);
                /* Three extra strings with fixed indices. */
#define SZ_STRUM(j) do { \
    if (sweep_gain[j]) { \
        uint32_t u=s->phase[(j)+1]; \
        int part=sz_read(sz_wave[sz_index[7]]+969,u,1); \
        chord+=part*sweep_gain[j]; \
        s->phase[(j)+1]+=step[(j)+1]; \
    } \
} while (0)
                SZ_STRUM(0); SZ_STRUM(1); SZ_STRUM(2);
#undef SZ_STRUM
                y=chord>>8;
            } else if (pick) {
                s->phase[1]+=step[1];
                if (third) y+=(sz_sine(s->phase[2])*resonance)>>15;
                s->phase[2]+=third;
                y+=(sz_sine(s->phase[3])*body)>>15;
                s->phase[3]+=26600000u;
            } else {
                /* Pitch-locked rasp and membrane buzz. */
                if (b->kind==SZ_BOW) texture=(texture*(y>>2))>>13;
                if (drone) {
                    y+=(sz_sine(s->phase[4])*drone)>>9;
                    s->phase[4]+=harmony;
                }
            }
            if (inc>0x0b000000u) {
                int pure=sz_sine(ph)>>1;
                y+=((pure-y)*sz_clamp((int)(inc>>20)-176,0,256))>>8;
            }
            s->phase[0]+=inc;
        }
        y+=(sz_clamp(texture,-64000,64000)*grain)>>15;
        if (blend) {
            int a=sz_read(alt,ph,1);
            y+=((a-y)*(blend+(blend==127)))>>7;
        }
        s->smooth+=((y-s->smooth)*cutoff)>>8;
        y=(sz_clamp(s->smooth,-32767,32767)*level)>>15;
        out[i]+=sz_amplify((y*gain)>>15,m,i)*2;
    }
    s->age=s->age<65536?s->age+n:s->age;
    if (s->clock<65536) s->clock+=n;
    if (pick) s->level[0]=sz_fall(s->level[0],fall);
    s->burst=sz_fall(s->burst,pick?3600:hit?2400:b->kind==SZ_BOW?1090:1780);
    s->bright=sz_fall(s->bright,id==30?88:bo?1120+damp*10:id==SZ_XIAOLUO?285:310+damping*4);
}
/* Kouxian. One plucked metal tongue drives both resonances of the mouth.
 * Each resonance selects two adjacent harmonics of the same phase. Move at
 * most 1/8 of a harmonic per control block, stopping exactly on crossings
 * so a partial can be exchanged at zero weight. Indices are Q8. */
typedef struct { uint32_t harmonic; int mix, delta; } sz_focus;
static sz_focus sz_focus_move(int *state, int target, int limit, int slew)
{
    target=sz_clamp(target,256,limit);
    int from=*state?sz_clamp(*state,256,limit):target;
    int h=(from-(target<from))>>8;
    int to=sz_clamp(from+sz_clamp(target-from,-slew,slew),h*256,(h+1)*256);
    *state=to;
    return (sz_focus){h,(from-h*256)*SIZHU_BLOCK_FRAMES,to-from};
}
static inline int sz_focus_sample(sz_focus *f, uint32_t phase)
{
    uint32_t a=phase*f->harmonic;
    int y=sz_sine(a), z=sz_sine(a+phase);
    int sample=y+(((z-y)*f->mix)>>(8+SZ_BLOCK_SHIFT));
    f->mix+=f->delta;
    return sample;
}

/* Match the generated 32, 16, 8, 3 and 1 partial sources to the
 * instantaneous pitch, including bends. Keep a margin below Nyquist. */
static SZ_NOINLINE void sz_oral_source(int16_t *dst,unsigned n,
    const int8_t (*waves)[129],uint32_t phase,uint32_t inc,int top)
{
    /* top is Q8. At the handoff the outgoing partial group is silent. */
    static const unsigned edge[]={32,16,8,3};
    unsigned z=(top<32*256)+(top<16*256)+(top<8*256)+(top<3*256);
    int part=z==4?256:sz_clamp(((top-(int)edge[z]*256)*(z==3?256:16*(1<<z)))>>8,0,256);
    const int8_t *a=waves[z],*b=waves[z+(z<4)];
    if (part==256) {
        for (unsigned i=0;i<n;i++,phase+=inc) dst[i]=sz_read(a,phase,0);
    } else {
        for (unsigned i=0;i<n;i++,phase+=inc) {
            int x=sz_read(b,phase,0);
            dst[i]=x+(((sz_read(a,phase,0)-x)*part)>>8);
        }
    }
}

static inline int sz_headroom(uint32_t inc)
{
    return inc>0x02800000u?0x78000000u/(inc>>8):48*256;
}

static SZ_NOINLINE void sz_kouxian(sizhu_state *s, int32_t *out, uint32_t n, const sz_mod *m,
                       const int16_t *p, int tone)
{
    /* K2 opens the lower band (H3..13), K3 moves the upper (H14..30).
     * Leave room below Nyquist even on high keys and during pitch bends. */
    uint32_t inc=m->inc;
    int top=sz_headroom(inc);
    int force=p[4], damp=s->technique;
    /* The first few oscillations open more on a hard pluck. Reserve
     * two sidebands for the pulse from the tongue passing the frame. */
    int pulse=sz_clamp((top-6*256)>>1,0,256);
    int limit=sz_clamp(top-3*256,256,30*256);
    int snap=(s->level[1]*force)>>12;
    sz_focus mouth=sz_focus_move(&s->lp,3*256+p[5]*20+snap,limit,32);
    sz_focus tongue=sz_focus_move(&s->bp,14*256+p[6]*32,limit,32);
    int gain=(s->level[0]*(95+force))>>8;
    int16_t reed[SIZHU_BLOCK_FRAMES];
    sz_oral_source(reed,n,sz_reed,s->phase[0],inc,top);
    int lower=10500-p[1]*31;
    /* The high band loses energy ahead of the body of the pluck. */
    int upper=650+tone*10+p[1]*8+((s->bright*(32+force))>>10);
    int edge=(s->burst*(20+force))>>9;
    /* Reduce a resonance as its original mode leaves the audible band. */
    lower=(lower*sz_clamp((top-6*256-p[5]*20)>>2,0,256))>>8;
    upper=(upper*sz_clamp((top-17*256-p[6]*32)>>3,0,256))>>8;
    int leak=60+(force>>1);
    uint32_t phase=s->phase[0];
    for (uint32_t i=0;i<n;i++,phase+=inc) {
        int y=reed[i];
        int resonances=(sz_focus_sample(&mouth,phase)*lower+sz_focus_sample(&tongue,phase)*upper)>>15;
        if (pulse) {
            /* Two passages through the frame per cycle favour H +/- 2.
             * An asymmetric opening also feeds the adjacent partials. */
            int c=sz_sine(phase+0x40000000u)>>8;
            resonances=(resonances*(16384+(((c*c+((c*leak)>>1)-8192)*pulse)>>8)))>>14;
        }
        y+=resonances;
        /* The fingernail click and bright edge die away before the reed. */
        s->rng=1664525u*s->rng+1013904223u;
        int noise=(int)(s->rng>>16)-32768;
        s->hiss+=(noise-s->hiss)>>2;
        y+=((noise-s->hiss)*edge)>>16;
        y+=(sz_sine(s->phase[1])*edge)>>15;
        s->phase[1]+=105200000u+(s->burst*1370u);
        out[i]+=sz_amplify((sz_clamp(y,-32767,32767)*gain)>>15,m,i)*2;
    }
    s->phase[0]=phase;
    s->level[0]=sz_fall(s->level[0],25+((127-p[3])>>1)+((damp*damp)>>4));
    if (s->clock<65536) s->clock+=n;
    s->level[1]=sz_fall(s->level[1],945);
    s->bright=sz_fall(s->bright,142+damp*2);
    s->burst=sz_fall(s->burst,6150);
}

/* Khoomei. The sung source and both resonances use the very same
 * glottal clock. K2 selects an integer partial. K3 trades the low vowel
 * for a narrow, bright focus. The second focus stays near 2.6 kHz.
 * K4 brings out alternate glottal cycles via an odd-only half-rate source.
 * Neither moving the whistle nor fading in the low register retunes a key. */
static SZ_NOINLINE void sz_khoomei(sizhu_state *s, int32_t *out, uint32_t n, const sz_mod *m,
                       const int16_t *p, int tone)
{
    /* Slew sudden pressure and vowel changes from automation. */
    for (int k=0;k<2;k++) {
        int target=p[4+2*k];
        s->level[k]=s->clock?s->level[k]+sz_clamp(target-s->level[k],-3,3):target;
    }
    int pressure=s->level[0], shape=s->level[1], depth=s->technique;
    /* Slightly irregular breath. Vary the clock once for all partials. */
    s->lfo+=n*112000u;
    s->slow+=n*39700u;
    int swell=(sz_sine(s->slow)>>10)+(sz_sine(s->lfo)>>11);
    int tremor=(sz_sine(s->lfo*4u)>>11)+(sz_sine(s->slow*15u)>>12);
    s->drift+=(((int)(s->rng>>23)-256)-s->drift)>>5;
    uint32_t inc=m->inc+(int)(m->inc>>15)*(swell+s->drift+tremor);
    int top=sz_headroom(inc);
    int target=sz_clamp(4+(p[5]+5)/10,4,16);
    int limit=sz_clamp(top-2*256,256,24*256);
    sz_focus whistle=sz_focus_move(&s->lp,target*256,limit,10);
    int air=253200000u/((inc>>8)+1);
    sz_focus vowel=sz_focus_move(&s->bp,air,sz_clamp(top-256,256,24*256),32);
    int16_t throat[SIZHU_BLOCK_FRAMES], low[SIZHU_BLOCK_FRAMES];
    sz_oral_source(throat,n,sz_throat,s->phase[0]*2u,inc,top);
    if (depth) sz_oral_source(low,n,sz_undertone,s->phase[0],inc>>1,top*2);
    /* The whistle coalesces over the first few glottal cycles. The
     * remaining shoulder is a pair of phase-locked neighbouring lines. */
    int bloom=32767-s->bright;
    int focus=((1950+shape*86+tone*21+(tremor+s->drift)*12)*bloom)>>15;
    int width=((190-shape)*sz_clamp(top-3*256,0,256))>>8;
    int alternate=(depth*sz_clamp(top-3*256,0,256))>>8;
    focus=(focus*sz_clamp((top-target*256-512)>>2,0,256))>>8;
    int source=((143+pressure+(pressure>>1))*(174-shape))>>7;
    int colour=((tone*31+500)*(186-shape))>>7;
    int anchor=((1350+(p[1]<<4))*(153-shape))>>7;
    int breath=1340-pressure*8+(s->burst>>4);
    int gain=201+(swell>>2)+(tremor>>2)-(depth>>2);
    uint32_t half=s->phase[0];
    for (uint32_t i=0;i<n;i++,half+=inc>>1) {
        uint32_t phase=half*2u;
        int y=(throat[i]*source+(depth?low[i]*(depth*2):0))>>8;
        y+=(sz_sine(phase)*anchor+sz_focus_sample(&vowel,phase)*colour)>>15;
        int a=(sz_focus_sample(&whistle,phase)*focus)>>15;
        int c=sz_sine(phase+0x40000000u)>>7;
        /* Alternating pulse strength makes half-spaced sidebands at
         * the whistle, so the low register colours the whole vowel. */
        int opening=(c*width)>>8;
        opening+=(sz_sine(half)*alternate)>>15;
        y+=a+((a*opening)>>8);
        s->rng=1664525u*s->rng+1013904223u;
        int noise=(int)(s->rng>>16)-32768;
        s->hiss+=(noise-s->hiss)>>2;
        /* The air noise swells with each opening of the glottis. */
        s->smooth+=(s->hiss-s->smooth)>>4;
        y+=((s->hiss-s->smooth)*(breath+((c*breath)>>9)))>>15;
        out[i]+=sz_amplify((sz_clamp(y,-32767,32767)*gain)>>8,m,i)*2;
    }
    s->phase[0]=half;
    if (s->clock<65536) s->clock+=n;
    s->burst=sz_fall(s->burst,590);
    s->bright=sz_fall(s->bright,200+p[3]*4);
}

/* One chromatic octave, repeated from every C. These are DSP model numbers,
 * independent of the selected preset bank. The second field is the fixed sounding pitch. */
typedef struct { uint8_t model, pitch; } sz_pad;
static const sz_pad sz_kit[] = {
    {27,35}, {28,93}, {29,76}, {30,55}, {31,72},  /* C through E */
    {SZ_TANGGU,62}, {SZ_BANGZI,89}, {SZ_PAIGU,55}, {SZ_XIAOLUO,76},
    {SZ_SHOUGU,72}, {SZ_PENGLING,98}, {12,85}
};
_Static_assert(SZ_COUNT(sz_kit)==12,"one pad per semitone");
static inline const sz_pad *sz_kit_pad(unsigned note)
{
    return &sz_kit[note%12u];
}

static SZ_NOINLINE void sz_restart(sizhu_state *s, const sz_note *v, int32_t *out,
    uint32_t n, const sz_mod *m, unsigned id, int gesture)
{
    s->id=id;
    s->technique=gesture;
    s->strike=sz_jinghu(id) ? v->note : 0;
    s->age=s->clock=s->lfo=s->slow=0;
    s->lp=s->bp=s->hiss=s->drift=s->smooth=0;
    s->rng=v->age*2654435761u+v->note*97u+1u;
    s->burst=s->bright=32767;
    s->fade=0;
    if (m->amp0) {
        /* The envelope survived a retrigger, but the oscillators and
         * filters restart. Taper only this voice's last sample over
         * one block while the new attack rises from zero. */
        int32_t last=s->last, tail=last*SIZHU_BLOCK_FRAMES;
        for (uint32_t i=0;i<n;i++,tail-=last)
            out[i]+=tail>>SZ_BLOCK_SHIFT;
        s->fade=8;
        /* A moving string needs less bow noise than a cold attack. */
        if (sz_bodies[id].kind==SZ_BOW) s->burst=14336;
    }
    int key=m->pitch16;
    /* Pressure memory of the middle courses, not an oscillator index. */
    s->wheel=id==5?sz_clamp(160-sz_abs(key-65*16),0,128):0;
    for (unsigned j=0;j<8;j++) {
        s->phase[j]=0;
        s->level[j]=32767;
    }
}

static void sz_core_render(sizhu_state *s, const int16_t *p, const sz_note *v,
                           int32_t *out, uint32_t n, const sz_mod *m)
{
    if (!n) return;
    if (n>SIZHU_BLOCK_FRAMES) n=SIZHU_BLOCK_FRAMES;
    uint32_t id=sz_model((uint32_t)p[0]), inc=m->inc;
    int tone=sz_clamp(p[2]+(m->cutoff>>8),0,127);
    int morph=p[7];
    int kit=id==3;
    int gesture=morph;
    if (kit) {
        const sz_pad *pad=sz_kit_pad(v->note);
        id=pad->model;
        inc=sz_pitch_inc(pad->pitch*16);
    }
    int32_t mixed=out[n-1];
    if (s->id!=id) sz_restart(s,v,out,n,m,id,gesture);
    s->technique+=sz_clamp(gesture-s->technique,-6,6);
    sz_mod attack;
    if (sz_jinghu(id) && s->phase[3]) {
        /* Only phase[0] oscillates on Jinghu. Use idle unison slots
         * for the initial and previous gains and blocks remaining.
         * A light re-bow can follow a loud note or vice versa. */
        /* The host can retire this voice after a zero target. Ramp from
         * the actual re-bow gain and discard the remaining transition. */
        if (!m->amp1) s->phase[3]=1;
        int left=--s->phase[3];
        attack=*m;
        attack.amp0=(int)s->phase[2];
        attack.amp1=((int)s->phase[1]*left+m->amp1*(8-left))>>3;
        s->phase[2]=attack.amp1;
        m=&attack;
    } else if (s->fade) {
        /* Keep the leading edge of plucks and strikes (one block).
         * Bows and winds take eight blocks, about 6 ms, to re-engage. */
        int kind=sz_bodies[id].kind;
        attack=*m;
        attack.amp0=(m->amp0*(8-s->fade))>>3;
        s->fade-=(kind==SZ_PICK || kind==SZ_HIT)?8:1;
        attack.amp1=(m->amp1*(8-s->fade))>>3;
        m=&attack;
    }
    if (id==1)
        sz_erhu(s,v,out,n,m,p,tone);
    else if (id==SZ_KOUXIAN)
        sz_kouxian(s,out,n,m,p,tone);
    else if (id==SZ_KHOOMEI)
        sz_khoomei(s,out,n,m,p,tone);
    else if (sz_index[id]<0)
        sz_family(s,v,out,n,m,p,tone);
    else if (id==2 || id==22 || id==26)
        sz_wind(s,v,out,n,m,p,tone);
    else if (id==0 || id==5)
        sz_pluck(s,v,out,n,m,p,tone);
    else
        sz_cycles(s,v,out,n,m,p,tone,inc,kit);
    s->last=out[n-1]-mixed;
}

#undef SZ_COUNT
#undef SZ_BLOCK_SHIFT
#undef SZ_NOINLINE
#undef sz_pitch_inc
#undef sz_amplify
#undef sz_sine
#undef sz_clamp

ENG_MEM_FITS("SIZHU",sizeof(sz_voice)*NVOICE);
static sz_voice *sz_slot(track_t *t, voice_t *v)
{
    return (sz_voice *)ENG_MEM(t-trk) + (v-t->v);
}
static void sz_start(track_t *t, voice_t *v)
{
    sz_core_start(sz_slot(t,v), t->p[P_E0], v);
}
static void sz_render(track_t *t, voice_t *v, int32_t *out, uint32_t n, const vmod_t *m)
{
    sz_core_render(sz_slot(t,v), t->p+P_E0, v, out, n, m);
}

/* Instrument, position, brilliance, ring, tremolo, vibrato, excitation,
 * technique depth, attack, release. ASCII names for editor MIDI. */
#define SZ(n,uid,id,p,b,d,t,v,a,m,r,l) \
    {n,{id,p,b,d,t,v,a,m},{r,90,127,l},0,0,FX(0,(m)/5,(m)/4,15+(m)/5)}
static const preset_t sz_bank[] = {
/* SPDX-License-Identifier: MPL-2.0
 * Copyright (C) 2026 Song Du
 * Generated by tools/sizhu_index.py. */
#ifdef SIZHU_BANK_CORE
#define SZ_SLOT(full,core) core
#else
#define SZ_SLOT(full,core) full
#endif
    SZ("GUZHENG",2,SZ_SLOT(0,0),74,78,92,0,0,0,0,0,98),
    SZ("ERHU",33,SZ_SLOT(1,1),82,97,86,0,50,78,0,71,60),
    SZ("ZHUDI",97,SZ_SLOT(2,2),57,91,85,0,25,0,0,38,47),
    SZ("MIN KIT",248,SZ_SLOT(3,3),34,96,75,0,0,98,0,0,100),
    SZ("GUQIN",1,SZ_SLOT(4,4),108,46,115,0,6,0,0,3,106),
    SZ("PIPA",12,SZ_SLOT(5,5),34,127,63,0,0,28,0,0,76),
    SZ("RUAN",16,SZ_SLOT(6,6),105,63,77,0,0,0,0,0,81),
#ifndef SIZHU_BANK_CORE
    SZ("LIUQIN",15,7,26,124,51,0,0,0,0,0,41),
    SZ("SANXIAN",22,8,48,103,64,0,3,0,0,0,43),
    SZ("YUEQIN",19,9,57,87,62,0,0,84,0,0,39),
#endif
    SZ("KONGHOU",9,SZ_SLOT(10,7),99,82,104,0,0,38,0,7,106),
    SZ("YANGQIN",95,SZ_SLOT(11,8),27,95,115,0,0,0,0,0,92),
    SZ("BIANZHONG",151,SZ_SLOT(12,9),42,77,102,0,0,36,0,0,100),
#ifndef SIZHU_BANK_CORE
    SZ("BIANQING",160,13,73,88,75,0,0,57,0,0,70),
    SZ("GAOHU",34,14,98,68,115,0,46,77,0,21,35),
#endif
    SZ("ZHONGHU",37,SZ_SLOT(15,10),65,58,82,0,62,81,0,35,46),
#ifndef SIZHU_BANK_CORE
    SZ("BANHU",39,16,108,78,91,0,37,86,0,44,33),
    SZ("JINGHU",42,17,34,112,79,0,64,69,0,9,29),
#endif
    SZ("DONGXIAO",109,SZ_SLOT(18,11),44,49,62,0,28,90,0,40,51),
#ifndef SIZHU_BANK_CORE
    SZ("DONGDI",101,19,69,90,80,0,23,0,0,13,52),
#endif
    SZ("XUN",115,SZ_SLOT(20,12),16,42,49,0,12,54,0,32,48),
#ifndef SIZHU_BANK_CORE
    SZ("PAIXIAO",110,21,84,51,41,0,14,110,0,10,34),
#endif
    SZ("SHENG",117,SZ_SLOT(22,13),28,65,105,0,4,28,0,24,49),
    SZ("SUONA",129,SZ_SLOT(23,14),106,118,92,0,72,0,0,8,31),
#ifndef SIZHU_BANK_CORE
    SZ("GUANZI",136,24,47,66,75,0,36,21,0,12,28),
    SZ("HULUSI",127,25,29,59,86,0,22,0,0,25,45),
    SZ("BAWU",128,26,39,67,67,0,43,0,0,18,41),
#endif
    SZ("DAGU",162,SZ_SLOT(27,15),96,89,64,0,0,114,0,0,82),
#ifndef SIZHU_BANK_CORE
    SZ("BANGU",166,28,27,61,73,0,0,127,0,0,32),
#endif
    SZ("MUYU",225,SZ_SLOT(29,16),62,88,77,0,0,58,0,0,28),
#ifndef SIZHU_BANK_CORE
    SZ("DALUO",190,30,28,124,98,0,0,73,0,1,106),
    SZ("BO",210,31,31,91,112,0,0,113,0,0,97),
    SZ("DUXIANQIN",8,32,71,91,107,0,15,53,0,1,96),
#endif
    SZ("BASS RAWAP",26,SZ_SLOT(33,17),65,108,72,0,0,93,0,0,70),
#ifndef SIZHU_BANK_CORE
    SZ("XIAO BILI",138,34,76,72,84,0,46,116,0,18,59),
#endif
    SZ("BASS SHENG",121,SZ_SLOT(35,18),62,62,98,0,6,47,0,51,74),
#ifndef SIZHU_BANK_CORE
    SZ("PENGLING",156,36,51,86,96,0,0,63,0,0,99),
    SZ("BANGZI",226,37,48,92,54,0,0,104,0,0,43),
    SZ("PAIGU",167,38,58,91,78,0,0,91,0,0,74),
#endif
    SZ("MATOUQIN",47,SZ_SLOT(39,19),66,75,106,0,30,69,0,56,71),
#ifndef SIZHU_BANK_CORE
    SZ("ZHUIHU",43,40,75,89,85,0,58,92,0,39,56),
#endif
    SZ("LUSHENG",123,SZ_SLOT(41,20),49,91,95,0,5,30,0,40,54),
    SZ("TANGGU",163,SZ_SLOT(42,21),38,63,84,0,0,107,0,0,77),
#ifndef SIZHU_BANK_CORE
    SZ("XIAOLUO",191,43,26,75,87,0,0,93,0,0,97),
    SZ("SHOUGU",169,44,44,86,66,0,0,92,0,0,72),
    SZ("YUNLUO",206,45,46,92,94,0,0,58,0,0,98),
    SZ("DAHU",38,46,60,64,84,0,52,78,0,44,52),
    SZ("RAWAP",25,47,58,112,72,0,0,96,0,0,62),
    SZ("YEHU",45,48,62,60,84,0,56,70,0,30,44),
    SZ("ERXIAN",91,49,84,85,88,0,48,109,0,16,34),
    SZ("XIAOBO",211,50,34,116,70,0,0,108,0,0,90),
    SZ("ALTO SHENG",120,51,56,56,100,0,5,40,0,71,64),
#endif
    SZ("KOUXIAN",249,SZ_SLOT(52,22),64,84,95,88,44,64,0,0,89),
    SZ("KHOOMEI",250,SZ_SLOT(53,23),64,81,96,78,40,83,0,56,71),
#undef SZ_SLOT
};
#undef SZ
_Static_assert(NELEM(sz_names)==SZ_BANK_COUNT && NELEM(sz_zh)==NELEM(sz_bank)
               && NELEM(sz_bank)==NELEM(sz_names),"instrument count");
static const char *sz_active_name(const track_t *t)
{
    unsigned slot=(uint32_t)t->p[P_E0]%NELEM(sz_zh);
    int id=sz_model(slot), value=t->p[P_E7];
    if (id==2 && (value==0 || value==127)) return value?SZ_TX_QU:SZ_TX_BANG;
    if (id==6 && (value==0 || value==127)) return value?SZ_TX_DA:SZ_TX_ZHONG;
    return sz_zh[slot];
}
/* The full name of a model. The narrow places show sz_zh. */
static const char *sz_full(uint32_t id)
{
    id%=NELEM(sz_zh);
    for (uint32_t i=0;i<NELEM(sz_wide);i++)
        if (sz_wide[i].slot==sz_model(id)) return sz_wide[i].name;
    return sz_zh[id];
}
static const char *sz_wide_name(const track_t *t)
{
    uint32_t id=(uint32_t)t->p[P_E0]%NELEM(sz_zh);
    const char *name=sz_active_name(t);
    return name==sz_zh[id] ? sz_full(id) : name;
}
static const param_desc_t *sz_desc(const track_t *t, uint32_t k)
{
    unsigned id=sz_model((uint32_t)t->p[P_E0]);
    static const param_desc_t inst={"INST",F_ENUM,0,NELEM(sz_zh)-1,0,sz_zh,0};
    enum { YAO,LUN,FAN,HUA,ROU,SAO,CHAN,QI,GUA,YIN,AN,JIAO,MEN,QIN,GUN,TAN,LUNY,
           ZHU,FZ,ZHI,BO,GONG,YA,TU,SHE,DI,AIR,FU,HE,BIAN,LI,DIAN,TREM,BOLI,KOU,SHEWEI,ZUNI,HOUYA,DIYIN };
#define TECH(x) [x]={SZ_TX_##x,F_PCT,0,127,0,0,0}
    static const param_desc_t controls[]={
        TECH(YAO),TECH(LUN),TECH(FAN),TECH(HUA),TECH(ROU),TECH(SAO),TECH(CHAN),TECH(QI),
        TECH(GUA),TECH(YIN),TECH(AN),TECH(JIAO),TECH(MEN),TECH(QIN),TECH(GUN),TECH(TAN),
        TECH(LUNY),TECH(ZHU),TECH(FZ),TECH(ZHI),TECH(BO),TECH(GONG),TECH(YA),TECH(TU),
        TECH(SHE),TECH(DI),TECH(AIR),TECH(FU),TECH(HE),TECH(BIAN),TECH(LI),TECH(DIAN),TECH(TREM),
        TECH(BOLI),TECH(KOU),TECH(SHEWEI),TECH(ZUNI),TECH(HOUYA),TECH(DIYIN)
    };
#undef TECH
    if (!k) return &inst;
    if (k<4 || k>7) return 0;
    if (id==SZ_KOUXIAN) return &controls[BOLI+k-4];
    if (id==SZ_KHOOMEI) {
        static const uint8_t sung[]={HOUYA,FAN,KOU,DIYIN};
        return &controls[sung[k-4]];
    }
    unsigned kind=sz_bodies[id].kind;
    if (k==4) {
        if (kind==SZ_BOW) return &controls[GONG];
        if (kind==SZ_REED || kind==SZ_AIR) return &controls[TU];
        return &controls[id==0?YAO:id==4 || id==32?HUA:id==11?LUNY:
                         id==5 || id==6 || id==7 || id==9?LUN:GUN];
    }
    if (kind==SZ_KIT || kind==SZ_HIT)
        return &controls[k==7?ZHI:k==6?LI:id==27 || id==28 || id==38 || id==42 || id==44?BIAN:DIAN];
    if (k==5) return &controls[id==4?YIN:id==11?ZHU:kind==SZ_BOW || kind==SZ_PICK?ROU:QI];
    if (k==6) return &controls[id==0?GUA:id==4?AN:id==5?JIAO:id==6 || id==7?MEN:
        id==8?TAN:id==11?FZ:kind==SZ_PICK?BO:kind==SZ_BOW?YA:id==25?FU:id==26?HUA:
        id==2 || id==19 || id==23 || id==24?SHE:AIR];
    return &controls[id==0 || id==4 || id==10 || id==32 || id==39?FAN:
        id==5 || id==7?SAO:id==6?QIN:id==2?DI:id==25 || id==26?CHAN:
        id==22 || id==35 || id==41 || id==SZ_ZHONGSHENG?HE:id==11?ZHI:id==21?TREM:HUA];
}
static const engine_t ENG_SIZHU = {
    .name="SIZHU", .page_title={"BODY","PLAY"},
    .edit={
        {"INST",F_ENUM,0,NELEM(sz_names)-1,0,sz_names,0}, {"POS",F_PCT,0,127,74,0,0},
        {"TONE",F_PCT,0,127,104,0,0}, {"RING",F_PCT,0,127,89,0,0},
        {"TREM",F_PCT,0,127,0,0,0}, {"VIB",F_PCT,0,127,0,0,0},
        {"AIR",F_PCT,0,127,78,0,0}, {"MORPH",F_PCT,0,127,0,0,0}
    },
    .presets=sz_bank, .npresets=NELEM(sz_bank),
    .desc=sz_desc, .note_on=sz_start, .render=sz_render, .knob={P_E4,P_E5,P_E6,P_E7},
    .mem=sizeof(sz_voice)*NVOICE
};
