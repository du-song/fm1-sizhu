/* SPDX-License-Identifier: GPL-3.0-only */
#define main felucca_hostsim
#include "hostsim.c"
#undef main
#include <assert.h>
#include <math.h>

static int32_t audio[CTL*2];
static void tick(void) { mix_block(audio,CTL); assert(busy_now()<=8); }
static unsigned gates(unsigned p)
{
    unsigned count=0;
    for(int i=0;i<8;i++) count+=trk[p].v[i].active && trk[p].v[i].gate;
    return count;
}
static void retriggers(void)
{
    int32_t out[CTL];
    int worst=0, affected=0;
    for (unsigned id=0;id<NELEM(sz_bank);id++) {
        host_preset(trk,ENGI_SIZHU,id);
        voice_t *v=trk->v;
        v->gate=1;
        v->vel=105;
        vmod_t m={.amp1=24000,.envq15=32767};
        int last=0, peak=0, sound=0;
        for (int k=0;k<24;k++) {
            /* Repeat, then jump in pitch. Interrupt every third attack early. */
            v->note=60+((k/2)*7)%12;
            v->age=k+1;
            m.pitch16=v->note*16;
            m.inc=pitch_inc(m.pitch16);
            sz_start(trk,v);
            for (int b=0;b<(k%3==1?2:43);b++) {
                /* A different background on each block catches leakage from other voices. */
                int background=b%2?1300:-900;
                for (int i=0;i<CTL;i++) out[i]=background;
                sz_render(trk,v,out,CTL,&m);
                if (!b) {
                    int jump=abs(out[0]-background-last);
                    if (jump>peak) peak=jump;
                }
                last=out[CTL-1]-background;
                if (k && b>=8) sound |= last!=0;
                m.amp0=m.amp1;
            }
        }
        assert(sound);
        /* A silent envelope must discard the last voice, regardless of its last sample. */
        m.amp0=0;
        sz_start(trk,v);
        memset(out,0,sizeof(out));
        sz_render(trk,v,out,CTL,&m);
        assert(out[0]==0 && !sz_slot(trk,v)->fade);
        affected+=peak!=0;
        if (peak>worst) worst=peak;
    }
    printf("Retrigger discontinuities in %d presets, largest jump %d\n",affected,worst);
    assert(!worst);
}

/* TEMPERAMENT (voice.c TEMPER_Q8). One note is rendered dry from a clean state, equal and tempered, and the
 * distance between the two fundamentals is measured: only the pitch differs between the two renders. */
#define TP_N 22050
#if defined(__SANITIZE_ADDRESS__)
#define TP_SANITIZED 1
#elif defined(__has_feature)
#if __has_feature(address_sanitizer)
#define TP_SANITIZED 1
#endif
#endif
#ifndef TP_SANITIZED
#define TP_SANITIZED 0
#endif
static float tp_a[TP_N], tp_b[TP_N];
static double tp_acr(const float *x, int n, int lag)
{
    double a=0, b=0, c=0;
    for (int i=0;i<n;i++) { a+=(double)x[i]*x[i+lag]; b+=(double)x[i]*x[i]; c+=(double)x[i+lag]*x[i+lag]; }
    return b>0 && c>0 ? a/sqrt(b*c) : 0;
}
/* The period in samples: the autocorrelation peak at 1, 4 and 16 periods, each with a parabola through it. */
static double tp_period(const float *x, int note, double *quality)
{
    double p0=FS/(440.0*pow(2,(note-69)/12.0)), p=p0;
    int n=TP_N-(int)(p0*19.5);       /* (the lags stay below 18.3 periods) */
    for (int m=1;m<=16;m*=4) {
        int c=(int)(p*m+.5), w=(int)(p*(m==1?.06:.2))+2, best=c;
        double top=-2;
        for (int lag=c-w;lag<=c+w;lag++) {
            double r=tp_acr(x,n,lag);
            if (r>top) top=r, best=lag;
        }
        double ra=tp_acr(x,n,best-1), rc=tp_acr(x,n,best+1), d=ra-2*top+rc, shift=d<0?.5*(ra-rc)/d:0;
        p=(best+(shift>1?1:shift<-1?-1:shift))/m;
        *quality=top;
    }
    return p;
}
static int tp_settle;                    /* let the effects and the master come to rest first: equal samples */
static void tp_render(float *x, unsigned engine, unsigned preset, int note, int temper, int tonic)
{
    for (int i=0;i<tp_settle;i++) mix_block(audio,CTL);
    vage=0;
    memset(trk,0,sizeof(trk[0]));
    memset(ENG_MEM(0),0,sizeof(sz_voice)*NVOICE);
    host_tracks_init();
    song.g[G_RTYPE]=GP[G_RTYPE].def;
    host_preset(trk,engine,preset);
    if (engine==ENGI_SIZHU) trk->p[P_E5]=0;
    for (int i=P_DIST;i<=P_REV;i++) trk->p[i]=0;
    song.temper=temper;
    song.tonic=tonic;
    trk_note_on(trk,note,100);
    for (int f=0,k=0;k<TP_N;f++) {
        mix_block(audio,CTL);
        if (f*CTL<FS/5) continue;
        for (int i=0;i<CTL && k<TP_N;i++) x[k++]=audio[2*i];
    }
    trk_note_off(trk,note);
    song.temper=song.tonic=0;
}
/* The distance of semitone s above the tonic from equal temperament in cents, from the definition. */
static double tp_expected(int temper, int s)
{
    static const double just[]={1,16/15.,9/8.,6/5.,5/4.,4/3.,45/32.,3/2.,8/5.,5/3.,9/5.,15/8.};
    if (temper==2) return 1200*log2(just[s])-100*s;
    int fifths=7*s%12;                   /* five fifths below the tonic to six above */
    if (fifths>6) fifths-=12;
    double c=fifths*1200*log2(1.5)-100*s;
    return c-1200*floor(c/1200+.5);
}
static double tp_cents(unsigned engine, unsigned preset, int note, int temper, int tonic)
{
    double qa, qb, pa, pb;
    tp_render(tp_a,engine,preset,note,0,0);
    tp_render(tp_b,engine,preset,note,temper,tonic);
    pa=tp_period(tp_a,note,&qa);
    pb=tp_period(tp_b,note,&qb);
    assert(qa>.8 && qb>.8);
    return 1200*log2(pa/pb);
}
static void temperaments(void)
{
    double worst=0;
    int tones=0, presets=0;
    assert(TEMPER_N==3 && fabs(tp_expected(1,5)+1.955)<.001 && fabs(tp_expected(1,6)-11.730)<.001);
    for (int t=1;t<3;t++)
        for (int s=0;s<12;s++) assert(fabs(TEMPER_Q8[t-1][s]*6.25/256-tp_expected(t,s))<=.0123);
    for (int note=0;note<128;note++) assert(note-12*((note*43)>>9)==note%12);   /* (temper_voice's pitch class) */
    /* Every pitch class and both tonic positions, on one model of each kind and on the other engines that use the
     * fine factor: PHASE, FM6, VOICE, TRIO and PHYS. The sanitizer stops on shifts of negative samples in some of
     * the other engines, so only the plain build renders the last three and the stepped ones below. */
    static const uint8_t path[][2]={{ENGI_SIZHU,0},{ENGI_SIZHU,1},{ENGI_SIZHU,2},{ENGI_SIZHU,22},{ENGI_SIZHU,12},
                                    {2,0},{ENGI_FM6,0},{5,2},{6,2},{ENGI_PHYS,4}};
    unsigned paths=NELEM(path)-(TP_SANITIZED?3:0);
    assert(sz_bodies[sz_bank[0].e[0]].kind==SZ_PICK && sz_bodies[sz_bank[1].e[0]].kind==SZ_BOW &&
           sz_bodies[sz_bank[2].e[0]].kind==SZ_AIR && sz_bodies[sz_bank[22].e[0]].kind==SZ_REED &&
           sz_bodies[sz_bank[12].e[0]].kind==SZ_HIT);
    for (unsigned k=0;k<paths;k++)
        for (int t=1;t<3;t++)
            for (int note=60;note<72;note++) {
                int tonic=k?0:7*(note&1);    /* GUZHENG: the tonic G for every second note */
                double e=fabs(tp_cents(path[k][0],path[k][1],note,t,tonic)-tp_expected(t,(note+12-tonic)%12));
                if (e>worst) worst=e;
                tones++;
            }
    /* Every plucked, bowed and blown model: a third (E) and a minor seventh (B flat) above the tonic C. */
    for (unsigned id=0;id<NELEM(sz_bank);id++) {
        int kind=sz_bodies[sz_bank[id].e[0]].kind;
        if (kind>=SZ_HIT) continue;
        presets++;
        for (int t=1;t<3;t++)
            for (int note=64;note<=70;note+=6) {
                double e=fabs(tp_cents(ENGI_SIZHU,id,note,t,0)-tp_expected(t,note%12));
                if (e>worst) worst=e;
                tones++;
            }
    }
    assert(presets==36 && worst<.35);
    /* LOFI, SAMPLE, WHEEL and ADPCM take the pitch in steps, as they do for TUNE: the nearest step, not the residual. */
    static const uint8_t stepped[][2]={{3,1},{4,0},{7,0},{14,0}};
    double coarse=0;
    for (unsigned k=0;k<(TP_SANITIZED?0:NELEM(stepped));k++)
        for (int note=64;note<=70;note+=6) {
            double e=fabs(tp_cents(stepped[k][0],stepped[k][1],note,2,0)-tp_expected(2,note%12));
            if (e>coarse) coarse=e;
        }
    assert(TP_SANITIZED || (coarse>.35 && coarse<4.5));
    /* EQUAL, and an id that this release does not know, change no sample. The tonic alone changes none. */
    tp_settle=FS*4/CTL;
    tp_render(tp_a,ENGI_SIZHU,1,64,0,0);
    tp_render(tp_b,ENGI_SIZHU,1,64,0,7);
    assert(!memcmp(tp_a,tp_b,sizeof(tp_a)));
    tp_render(tp_b,ENGI_SIZHU,1,64,TEMPER_N,0);
    assert(!memcmp(tp_a,tp_b,sizeof(tp_a)));
    tp_render(tp_b,ENGI_SIZHU,1,64,2,0);
    assert(memcmp(tp_a,tp_b,sizeof(tp_a)));
    /* A key that selects a sound keeps its sound: the percussion pads, DRUM and SLICE. The sanitizer stops on
     * shifts of negative samples in DRUM and SLICE, so only the plain build compares the samples of those two. */
    static const uint8_t keyed[][2]={{ENGI_SIZHU,3},{ENGI_DRUM,0},{13,0}};
    assert(temper_keyed(&ENG_DRUM) && temper_keyed(ENGINES[13]) && !temper_keyed(&ENG_SIZHU));
    for (unsigned k=0;k<(TP_SANITIZED?1:NELEM(keyed));k++)
        for (int note=60;note<72;note+=5) {
            tp_render(tp_a,keyed[k][0],keyed[k][1],note,0,0);
            tp_render(tp_b,keyed[k][0],keyed[k][1],note,2,0);
            assert(!memcmp(tp_a,tp_b,sizeof(tp_a)));
        }
    tp_settle=0;
    /* A glide moves the distance with the pitch: 0.8 cent each control block, then the value of the new note
     * (B flat in JUST: 721, 17.6 cents). */
    tp_render(tp_a,ENGI_SIZHU,1,60,0,0);
    for (int i=0;i<3000;i++) mix_block(audio,CTL);
    trk->p[P_GLIDE]=110;
    song.temper=2;
    trk_note_on(trk,70,100);
    int last=0, steps=0, moving=0;
    for (int i=0;i<6000;i++) {
        int now=0;
        mix_block(audio,CTL);
        for (int j=0;j<NVOICE;j++)
            if (trk->v[j].active && trk->v[j].note==70) {
                now=temper_now[0][j];
                moving|=trk->v[j].pitch_cur!=trk->v[j].pitch16;
            }
        assert(now>=last && now-last<=32 && now<=721);
        steps+=now!=last;
        last=now;
    }
    assert(moving && steps==23 && last==721);
    trk_note_off(trk,70);
    song.temper=0;
    for (int i=0;i<10000;i++) mix_block(audio,CTL);
    assert(!busy_now());
    printf("Temperaments: %d tones on %d models and %u other engines within %.2f cents, ",tones,presets,paths-5,worst);
    if (!TP_SANITIZED) printf("4 stepped engines within %.1f; ",coarse);
    printf("EQUAL and keyed sounds unchanged\n");
}

static void checks(void)
{
    assert(sz_parts==1);
    for(int a=1;a<=4;a++) for(int b=1;b<=4;b++) for(int k=0;k<27;k++) {
        song.sel=3;
        sz_parts=a;
        int owner=a==1?3:a==2?k>=14:a==3?k/9:(k>=7)+(k>=14)+(k>=22);
        fm1_in.notes=1u<<k; tick();
        assert(kb_trk[k]==owner && gates(owner)==1);
        sz_parts=b; song.sel=1; song.octave=1;
        fm1_in.notes=0; tick();
        assert(!gates(owner) && !kb_chn[k]);
        song.octave=0;
    }
    for(int i=0;i<5000;i++) tick();
    assert(!busy_now());
    fm1_in.notes=(1<<0)|(1<<7)|(1<<14)|(1<<22); tick();
    for(int p=0;p<4;p++) assert(gates(p)==1);
    sz_parts=1; fm1_in.notes=0; tick();
    for(int p=0;p<4;p++) assert(!gates(p));
    for(int i=0;i<12;i++) {
        midi_event(0x90,i%4,50+i,99); tick();
        int newest=0;
        for(int j=0;j<8;j++) {
            voice_t *v=&trk[i%4].v[j];
            newest |= v->active && v->gate && v->note==50+i;
        }
        assert(newest);
    }
    assert(busy_now()==8);
    for(int i=0;i<12;i++) midi_event(0x80,i%4,50+i,0);
    tick();
    for(int p=0;p<4;p++) assert(!gates(p));
    midi_event(0x90,1,67,110); midi_event(0xe0,1,127,127);
    midi_event(0xb0,1,64,127); midi_event(0x80,1,67,0); tick();
    assert(gates(1) && midi_bend_target[1]==512);
    midi_event(0xb0,1,64,0); tick(); assert(!gates(1));
    midi_event(0xb0,1,74,34);
    assert(trk[1].p[P_E2]==34);
    midi_event(0xb0,1,1,108);
    assert(midi_channel(1)->wheel==108);
    puts("432 layout transitions, quartet, stealing, MIDI bend and pedal passed");
    assert(NELEM(sz_bank)==52 && NELEM(sz_bodies)==52);
    /* All 128 notes, including the partial top octave. The received
     * note must survive for note-off even though the pad fixes pitch. */
    static const uint8_t expected[]={27,28,29,30,31,42,37,38,43,44,36,12};
    static const uint8_t pitches[]={35,93,76,55,72,62,89,55,76,72,98,85};
    host_preset(trk,ENGI_SIZHU,3);
    for (unsigned n=0;n<128;n++) {
        const sz_pad *pad=sz_kit_pad(n);
        assert(pad->model==expected[n%12] && pad->pitch==pitches[n%12]);
        assert(sz_bodies[pad->model].kind==SZ_HIT);
        trk_note_on(trk,n,101);
        tick();
        int found=0;
        for (int j=0;j<NVOICE;j++) {
            voice_t *v=trk->v+j;
            if (!v->active || !v->gate || v->note!=n) continue;
            assert(sz_slot(trk,v)->id==expected[n%12]);
            found++;
        }
        assert(found==1);
        trk_note_off(trk,n);
        tick();
        assert(!gates(0));
    }
    puts("12 percussion pads and 128 MIDI note routes passed");
    for(int id=0;id<(int)NELEM(sz_bank);id++) {
        assert(sz_bank[id].e[7]==0);
        assert((unsigned)sz_bank[id].e[0]<NELEM(sz_bodies));
        host_preset(&trk[0],15,id);
        for(int k=0;k<128;k++) {
            for(int j=1;j<8;j++) trk[0].p[P_E0+j]=(k>>(j-1)&1)*127;
            trk_note_on(&trk[0],k,127);
            for(int i=0;i<16;i++) tick();
            trk_note_off(&trk[0],k);
        }
    }
    printf("%d extreme parameter/note combinations passed\n",(int)NELEM(sz_bank)*128);
    for(int p=0;p<4;p++) {
        host_preset(&trk[p],15,p);
        for(int j=0;j<2;j++) trk_note_on(&trk[p],60+p*5+j,115);
    }
    for(int i=0;i<FS*30/CTL;i++) tick();
    assert(busy_now()==8);
    for(int p=0;p<4;p++)
        for(int j=0;j<2;j++) trk_note_off(&trk[p],60+p*5+j);
    for(int i=0;i<10000;i++) tick();
    assert(!busy_now());
    puts("30 s eight-voice sustain and release passed");
    retriggers();
    temperaments();
}
static void demo(int beat)
{
    /* Moon Gate, 12 bars at ~104 bpm. Round with a second, contrasting verse. */
    static const int z[]={48,55,60,64,67,64,62,55,45,52,57,60,64,60,57,52};
    static const int hu[]={64,67,69,72,71,69,67,62,60,62,64,67,64,62,60,57};
    static const int di[]={79,81,84,0,81,79,76,74,72,74,76,0,74,72,69,67};
    static const int gu[]={60,0,62,0,61,62,60,0,60,0,62,61,60,0,61,64};
    static int prev[4];
    if(beat==48 || beat==80) {
        int bank[]={32,39,34,42};
        for(int p=0;p<4;p++) host_preset(&trk[p],15,beat==48?bank[p]:p);
    }
    int notes[]={z[beat%16],hu[(beat/2)%16],di[beat%16],gu[beat%16]};
    for(int p=0;p<4;p++) {
        if(p==1 && beat%2) continue;
        if(prev[p]) trk_note_off(&trk[p],prev[p]);
        prev[p]=0;
        if(beat>=96 || beat<8*p || !notes[p] || (p==2 && beat%32<12)) continue;
        if(beat>=88) {
            int ending[]={48,64,79,63};
            if(beat>88) continue;
            notes[p]=ending[p];
        }
        trk_note_on(&trk[p],prev[p]=notes[p],(beat%4?82:108)-(p==2?15:0));
    }
}
/* A short phrase per family. Times in milliseconds, relative pitch in
 * semitones. Bend is a signed excursion in cents after a settled attack. */
typedef struct { int ms, duration, note, vel, bend; } gesture;
static const gesture zheng[]={
    {0,1450,0,108,0},{640,1300,7,89,0},{960,1150,12,95,0},
    {1180,900,14,83,0},{1380,990,16,96,0},{1570,1400,19,106,0},
    {2360,1070,21,98,98},{3540,650,24,89,0},{3660,600,21,83,0},
    {3750,650,19,77,0},{3830,650,16,71,0},{3900,660,14,83,0},
    {3980,1490,12,105,0},{4340,1260,0,86,0}};
static const gesture bow[]={
    {0,990,0,91,0},{1010,285,2,78,0},{1300,840,5,98,-97},
    {2130,310,7,83,0},{2440,1040,9,103,-150},{3510,250,7,75,0},
    {3760,360,5,91,0},{4130,1230,0,92,-67}};
static const gesture flute_phrase[]={
    {0,650,0,92,0},{765,135,7,73,0},{905,340,5,95,0},
    {1250,176,7,85,0},{1430,490,9,99,0},{1950,89,12,89,0},
    {2040,87,9,81,0},{2130,84,12,84,0},{2215,615,9,95,0},
    {3030,370,7,86,0},{3410,218,5,82,0},{3630,230,2,78,0},
    {3860,1150,0,90,0}};
static const gesture pick[]={
    {0,800,0,100,0},{742,710,7,88,0},{997,560,12,96,0},
    {1320,810,14,81,0},{1670,970,16,108,0},{2360,245,14,86,0},
    {2570,225,12,83,0},{2810,180,7,91,0},{2990,121,7,73,0},
    {3110,110,7,79,0},{3220,118,7,85,0},{3340,115,7,91,0},
    {3460,420,7,96,0},{3920,1470,0,104,0}};
static const gesture slow[]={
    {0,1380,0,97,0},{1480,1220,7,88,0},{2310,1180,12,90,0},
    {3380,1850,5,96,0}};
static const gesture kit[]={
    {0,680,0,112,0},{710,330,1,100,0},{1150,300,2,94,0},
    {1600,1350,3,103,0},{2870,1190,4,94,0},
    {4030,330,0,100,0},{4300,170,2,82,0},{4530,160,1,73,0},
    {4630,170,1,95,0},{4810,590,0,108,0},{4820,1070,3,92,0}};
static const gesture percussion[]={
    {0,1140,0,112,0},{1450,780,0,72,0},{2460,690,0,91,0},
    {3280,440,0,74,0},{3860,1460,0,115,0}};
static const gesture slide_phrase[]={
    {0,1130,0,96,0},{1260,800,5,81,0},{2140,1020,7,94,0},
    {3220,690,12,86,0},{3970,1460,7,109,0}};
static const gesture strokes[]={
    {0,750,0,109,0},{890,520,5,71,0},{1480,720,7,89,0},
    {2390,380,7,71,0},{2870,340,7,94,0},{3420,610,5,87,0},
    {4110,1260,0,107,0}};
static const gesture pipes[]={
    {0,1020,0,93,0},{1190,650,2,81,0},{1900,1010,5,89,0},
    {3120,810,0,81,0},{3120,810,7,74,0},{4040,1400,0,84,0},
    {4040,1400,7,69,0},{4040,1400,12,66,0}};
static int block_at(int ms) { return (ms*441+160)/320; }
static void phrase(int k,int block)
{
    static const uint8_t root[]={50,69,79,60,43,50,48,62,48,55,48,50,57,69,74,57,72,76,
        62,79,64,72,64,70,65,62,64,35,93,76,55,72,60,45,71,45,98,89,55,46,64,65,62,77,78,
        72,46,62,65,72,72,60};
    _Static_assert(NELEM(root)==NELEM(sz_bank),"one phrase root per instrument");
    const gesture *seq;
    int count;
    unsigned id=sz_bank[k].e[0];
#define PLAY(g) do { seq=(g); count=NELEM(g); } while(0)
    if (k==3) PLAY(kit);
    else if (id==SZ_YUNLUO) PLAY(slow);
    else if (sz_bodies[id].kind==SZ_HIT && id>=27) PLAY(percussion);
    else if (id==SZ_DUXIAN) PLAY(slide_phrase);
    else if (id==SZ_RAWAP || id==SZ_MINRAWAP) PLAY(strokes);
    else if (id==SZ_BILI) PLAY(flute_phrase);
    else if (id==SZ_LUSHENG || id==SZ_BASS_SHENG || id==SZ_ZHONGSHENG) PLAY(pipes);
    else if (id==SZ_MATOU || id==SZ_ZHUI) PLAY(bow);
    else if (k>=32 || id==12 || id==13 || id==4 || id==22) PLAY(slow);
    else if (id==0 || id==10 || id==11) PLAY(zheng);
    else if (sz_bodies[id].kind==SZ_BOW) PLAY(bow);
    else if (sz_bodies[id].kind==SZ_PICK) PLAY(pick);
    else PLAY(flute_phrase);
#undef PLAY
    int bend=0;
    for (int i=0;i<count;i++) {
        gesture g=seq[i];
        int age=block-block_at(g.ms), n=root[k]+g.note;
        if (age==block_at(g.duration)) trk_note_off(trk,n);
        if (!age) trk_note_on(trk,n,g.vel);
        if (age>=0 && age<block_at(g.duration) && g.bend) {
            int a=g.bend<0?clamp(200-age,0,200):clamp(310-abs(age-650),0,200);
            bend=g.bend*a*256/20000;
        }
    }
    midi_bend_target[0]=bend;
}

#ifdef SZ_BENCH
/* tools/bench: SZ_SEQ is a note list, one "ms note velocity length_ms" per line. It replaces
 * the built-in phrase; the preset and its effects stay. */
static struct { int on, off, note, vel; } seq_ev[512];
static int seq_n, bench_blocks;
static void bench_load(const char *path)
{
    FILE *c=fopen(path,"r"); assert(c);
    int ms, note, vel, len;
    while(fscanf(c,"%d %d %d %d",&ms,&note,&vel,&len)==4) {
        assert(seq_n<(int)NELEM(seq_ev) && note>0 && note<128 && vel>0 && vel<128 && len>0);
        int on=block_at(ms), off=block_at(ms+len);
        if(off<=on) off=on+1;
        seq_ev[seq_n].on=on; seq_ev[seq_n].off=off; seq_ev[seq_n].note=note; seq_ev[seq_n].vel=vel; seq_n++;
        if(off+block_at(1500)>bench_blocks) bench_blocks=off+block_at(1500);
    }
    fclose(c);
    assert(seq_n);
    /* A note ends before the same pitch starts again: its note-off must not stop the new note. */
    for(int i=0;i<seq_n;i++) for(int j=0;j<seq_n;j++)
        if(seq_ev[j].note==seq_ev[i].note && seq_ev[j].on>seq_ev[i].on && seq_ev[i].off>seq_ev[j].on)
            seq_ev[i].off=seq_ev[j].on;
}
static void bench_play(int block)
{
    for(int i=0;i<seq_n;i++) if(seq_ev[i].off==block) trk_note_off(trk,seq_ev[i].note);
    for(int i=0;i<seq_n;i++) if(seq_ev[i].on==block) trk_note_on(trk,seq_ev[i].note,seq_ev[i].vel);
}
#endif

int main(int argc,char **argv)
{
    host_tracks_init();
    song.g[G_RTYPE]=GP[G_RTYPE].def;
    for(int p=0;p<4;p++) host_preset(&trk[p],TRK_DEF[p][0],TRK_DEF[p][1]);
#ifdef SZ_BENCH
    /* tools/bench: replace the family colour rows or the wave cycles for a parameter search. */
    if(getenv("SZ_COLOUR")) {
        FILE *c=fopen(getenv("SZ_COLOUR"),"rb"); assert(c);
        size_t got=fread(sz_colour,1,sizeof sz_colour,c);
        assert(got==sizeof sz_colour); fclose(c);
    }
    if(getenv("SZ_AIR")) {
        FILE *c=fopen(getenv("SZ_AIR"),"rb"); assert(c);
        size_t got=fread(sz_air_amp,1,sizeof sz_air_amp,c);
        assert(got==sizeof sz_air_amp); fclose(c);
    }
    if(getenv("SZ_STRUCK")) {
        FILE *c=fopen(getenv("SZ_STRUCK"),"rb"); assert(c);
        size_t got=fread(sz_struck,1,sizeof sz_struck,c);
        assert(got==sizeof sz_struck); fclose(c);
    }
    if(getenv("SZ_ERHU")) {      /* sz_erhu_high (260 bytes), then sz_erhu_d (258 bytes) */
        FILE *c=fopen(getenv("SZ_ERHU"),"rb"); assert(c);
        size_t got=fread(sz_erhu_high,1,sizeof sz_erhu_high,c);
        got+=fread(sz_erhu_d,1,sizeof sz_erhu_d,c);
        assert(got==sizeof sz_erhu_high+sizeof sz_erhu_d); fclose(c);
    }
    if(getenv("SZ_WAVE")) {
        FILE *c=fopen(getenv("SZ_WAVE"),"rb"); assert(c);
        size_t got=fread(sz_wave,1,sizeof sz_wave,c);
        assert(got==sizeof sz_wave); fclose(c);
    }
#endif
    if(argc==1) { checks(); return 0; }
    int k=atoi(argv[1]), dry=argc>3, note=dry?atoi(argv[3]):60;
    if(k>=0) host_preset(&trk[0],15,k);
#ifdef SZ_BENCH
    /* tools/bench: other values for E1, E2 and E3 of the preset ("31,112,76"). */
    if(k>=0 && getenv("SZ_KNOBS")) {
        int e[3]={-1,-1,-1};
        sscanf(getenv("SZ_KNOBS"),"%d,%d,%d",&e[0],&e[1],&e[2]);
        if(e[0]>=0) trk[0].p[P_E1]=e[0];
        if(e[1]>=0) trk[0].p[P_E2]=e[1];
        if(e[2]>=0) trk[0].p[P_E3]=e[2];
    }
#endif
    /* A negative knob value keeps the value of the preset. */
    if(argc>4 && atoi(argv[4])>=0) trk[0].p[P_E4]=atoi(argv[4]);
    if(argc>5 && atoi(argv[5])>=0) trk[0].p[P_E7]=atoi(argv[5]);
    if(dry) {
        trk[0].p[P_E5]=argc>6?atoi(argv[6]):0;
        for(int i=P_DIST;i<=P_REV;i++) trk[0].p[i]=0;
    }
    if(argc>7 && atoi(argv[7])>=0) trk[0].p[P_E6]=atoi(argv[7]);
    int blocks=k<0?400*100:dry?4134:10400;
    int seq=0;
#ifdef SZ_BENCH
    if(k>=0 && !dry && getenv("SZ_SEQ")) { bench_load(getenv("SZ_SEQ")); seq=1; blocks=bench_blocks; }
#endif
    FILE *w=fopen(argv[2],"wb"); assert(w); wav_hdr(w,blocks*CTL);
    int peak=0;
    for(int f=0;f<blocks;f++) {
        if(k<0) { if(f%400==0) demo(f/400); }
        else if(dry) { if(!f) trk_note_on(trk,note,argc>8?atoi(argv[8]):110); }
#ifdef SZ_BENCH
        else if(seq) bench_play(f);
#endif
        else phrase(k,f);
        tick();
        for(int i=0;i<CTL*2;i+=2) {
            if(abs(audio[i])>peak) peak=abs(audio[i]);
            wav_put(w,audio[i],audio[i+1]);
        }
    }
    fclose(w);
    assert(peak>100);
    if(!dry) printf("%02d %-12s %d\n",k,k<0?"Moon Gate":sz_bank[k].name,peak);
}
