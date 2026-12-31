/* SPDX-License-Identifier: AGPL-3.0-only
 * Include in the host translation unit after its DSP and track definitions.
 * Use the host's tables, amplitude ramp and voice layout directly. */
#include "../../include/sizhu_state.h"
#include "sizhu_labels.h"

_Static_assert(FS == SIZHU_SAMPLE_RATE && CTL == SIZHU_BLOCK_FRAMES, "SiZhu requires 44.1 kHz, 32 frames");
typedef sizhu_state sz_voice;
typedef voice_t sz_note;
typedef vmod_t sz_mod;
#define sz_clamp clamp
#define sz_sine osc_sine
#define sz_amplify voice_amp
#define sz_pitch_inc pitch_inc
#include "../../src/synthesis.inc"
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
#include "../../src/presets.inc"
};
#undef SZ
static const char *const sz_names[] = {
    "ZHENG","ERHU","ZHUDI","KIT","QIN","PIPA","RUAN","LIUQ",
    "SANX","YUEQ","KONGH","YANGQ","BZHNG","BQING","GAOHU","ZHU",
    "BANHU","JINGH","XIAO","DONGDI","XUN","PAIX","SHENG","SUONA",
    "GUAN","HULU","BAWU","DAGU","BANGU","MUYU","LUO","BO",
    "DUXIAN","BRAWAP","BILI","BSHENG","PENGLING","BANGZI","PAIGU",
    "MATOU","ZHUI","LUSH","TANG","XLUO","SHOUGU",
    "YUNLUO","DAHU","RAWAP","YEHU","ERXIAN","XBO","ASHENG","KOUX","KHOO"
};
_Static_assert(NELEM(sz_names)==NELEM(sz_bodies) && NELEM(sz_zh)==NELEM(sz_bank)
               && NELEM(sz_bank)==NELEM(sz_names),"instrument count");
static const char *sz_active_name(const track_t *t)
{
    int id=t->p[P_E0], value=t->p[P_E7];
    if (id==2 && (value==0 || value==127)) return value?SZ_TX_QU:SZ_TX_BANG;
    if (id==6 && (value==0 || value==127)) return value?SZ_TX_DA:SZ_TX_ZHONG;
    return sz_zh[(uint32_t)id%NELEM(sz_zh)];
}
/* The full name of a model. The narrow places show sz_zh. */
static const char *sz_full(uint32_t id)
{
    id%=NELEM(sz_zh);
    for (uint32_t i=0;i<NELEM(sz_wide);i++)
        if (sz_wide[i].slot==id) return sz_wide[i].name;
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
    unsigned id=(uint32_t)t->p[P_E0]%NELEM(sz_bodies);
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
