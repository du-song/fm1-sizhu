/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du */
#define UI_TEST_NO_MAIN 1
#define SZ_TEST_BOOT
#include "ui_test.c"
#include <assert.h>
static void test_mod_destinations(void)
{
    ui_power_on();
    track_t *t = TSEL;
    set_engine_of(t, ENGI_SIZHU);
    for (unsigned k = 0; k < NMSLOT_ALL; k++) {
        int at = k == NMSLOT;
        unsigned id = at ? P_ATDST : P_M1DST + 3*k;
        if (at) go_title("VOICE 3");
        else { go_page(GR_MOD); mod_ui_slot = k; }
        t->p[id] = MD_VIB;
        turn(EN_K3, 1);
        assert(t->p[id] == MD_E1 + 1);
        turn(EN_K3, -1);
        assert(t->p[id] == MD_VIB);
        assert(mom_turn(2, 1) && t->p[id] == MD_E1 + 1);
        mom_restore();
        assert(t->p[id] == MD_VIB);
    }
    mod_ui_slot = 0;
    go_page(GR_MOD);
    set_engine_of(t, 0);
    t->p[P_M1SRC] = MS_LFO;
    t->p[P_M1AMT] = 42;
    t->p[P_M1DST] = MD_VIB;
    turn(EN_K3, 1);
    assert(t->p[P_M1DST] == MD_E1);
    set_engine_of(t, ENGI_SIZHU);
    assert(!t->p[P_M1DST] && !t->p[P_M1SRC] && !t->p[P_M1AMT]);
}

/* The play values of a part: voice mode, glide, glide mode, pressure sensitivity, destination and amount. */
static int plays(const track_t *t, int voice, int glide, int glmode, int at, int amount)
{
    return t->p[P_VOICE]==voice && t->p[P_GLIDE]==glide && t->p[P_GLMODE]==glmode && t->p[P_ATSNS]==at &&
           t->p[P_ATDST]==(at?MD_E1+5:0) && t->p[P_ATAMT]==amount;
}
static void test_home_and_play_defaults(void)
{
    ui_power_on();
    frame();
    /* Power-on: zheng, erhu, dizi and the kit play as after a load from the list. */
    assert(plays(&trk[0],V_POLY,0,0,0,0));
    assert(plays(&trk[1],V_LEGATO,30,1,0,0));
    assert(plays(&trk[2],V_LEGATO,0,0,0,0));
    assert(plays(&trk[3],V_POLY,0,0,0,0));
    /* HOME: K1..K4 are the four PLAY controls. BODY's POS, TONE and RING stay. */
    for (unsigned k=0;k<4;k++) {
        track_t *t=TSEL;
        int16_t body[3]={t->p[P_E1],t->p[P_E2],t->p[P_E3]}, play=t->p[P_E4+k];
        assert(ui.home);
        turn(EN_K1+k, 3);
        assert(t->p[P_E4+k]>play);
        assert(t->p[P_E1]==body[0] && t->p[P_E2]==body[1] && t->p[P_E3]==body[2]);
    }
    /* EDIT + K2: the next sound of the list (erhu) with its play values. One undo returns the zheng. */
    ui_power_on();
    frame();
    eng_list_step(1);
    assert(TSEL->p[P_E0]==1 && plays(TSEL,V_LEGATO,30,1,0,0));
    hold(B_SAVE);
    assert(TSEL->p[P_E0]==0 && plays(TSEL,V_POLY,0,0,0,0));
    /* The list, by family. */
    static const struct { uint8_t slot, voice, glide, glmode, at, amount; } want[]={
        {4,V_POLY,0,0,0,0},                /* guqin: E6 is its vibrato */
        {11,V_POLY,0,0,0,0},                /* yangqin: E6 is the bounce of the hammers */
        {12,V_POLY,0,0,0,0},                /* bianzhong */
        {14,V_LEGATO,30,1,0,0},            /* gaohu */
        {18,V_LEGATO,0,0,0,0},             /* dongxiao */
        {22,V_POLY,0,0,0,0},               /* sheng: chords */
        {23,V_LEGATO,0,0,0,0},             /* suona */
        {27,V_POLY,0,0,0,0},                /* dagu */
        {SZ_BASS_SHENG,V_POLY,0,0,0,0}, {SZ_LUSHENG,V_POLY,0,0,0,0}, {SZ_ZHONGSHENG,V_POLY,0,0,0,0},
        {SZ_MATOU,V_LEGATO,30,1,0,0}, {SZ_BILI,V_LEGATO,0,0,0,0}, {SZ_MINRAWAP,V_POLY,0,0,0,0},
        {SZ_KOUXIAN,V_POLY,0,0,0,0}, {SZ_KHOOMEI,V_LEGATO,0,0,0,0}
    };
    for (unsigned i=0;i<NELEM(want);i++) {
        apply_preset_played(1);             /* from a bow: nothing of it stays */
        apply_preset_played(want[i].slot);
        assert(TSEL->p[P_E0]==want[i].slot);
        assert(plays(TSEL,want[i].voice,want[i].glide,want[i].glmode,want[i].at,want[i].amount));
    }
    /* Every instrument: a bow slides, the keys' pressure stays off, none routes to INST. */
    for (unsigned i=0;i<NELEM(sz_bank);i++) {
        apply_preset_played(i);
        int kind=sz_bodies[i].kind;
        assert((TSEL->p[P_GLIDE]==30)==(kind==SZ_BOW));
        assert(!TSEL->p[P_ATSNS] && !TSEL->p[P_ATDST]);
        assert(TSEL->p[P_ATDST]!=MD_E1 && !szp_sweep(TSEL->p));
    }
    /* AT turned on (VOICE 3, K2): a SiZhu instrument's pressure goes to its vibrato (E6), more on a pipe; the yangqin
     * (E6: the hammers' bounce) and percussion take the engine's CUT, as on the other engines. */
    {
        static const uint8_t slot[4]={1,18,11,27}, dst[4]={MD_E1+5,MD_E1+5,MD_CUT,MD_CUT}, amt[4]={42,46,32,32};
        for (unsigned i=0;i<4;i++) {
            ui_power_on();
            frame();
            apply_preset_played(slot[i]);
            go_title("VOICE 3");
            turn(EN_K2,1);
            assert(TSEL->p[P_ATSNS]>0 && TSEL->p[P_ATDST]==dst[i] && TSEL->p[P_ATAMT]==amt[i]);
        }
        ui_power_on();
        frame();
    }
    /* Written notes keep their chords: a MIDI Program Change and the editor's load set no play values. */
    midi_pc_load(TSEL,1);
    assert(TSEL->p[P_E0]==1 && plays(TSEL,V_POLY,0,0,0,0));
    apply_preset_played(1);
    apply_preset(2);
    assert(TSEL->p[P_E0]==2 && plays(TSEL,V_POLY,0,0,0,0));
    /* INST turned on the BODY page keeps the part's play values. */
    apply_preset_played(1);
    TSEL->p[P_E0]=5;
    assert(plays(TSEL,V_LEGATO,30,1,0,0));
    /* CLEAR ALL: as power-on. */
    assert(!project_new());
    assert(plays(&trk[0],V_POLY,0,0,0,0) && plays(&trk[1],V_LEGATO,30,1,0,0));
    assert(plays(&trk[2],V_LEGATO,0,0,0,0) && plays(&trk[3],V_POLY,0,0,0,0));
}

/* The selected part's C4 held for n blocks: the level, and how fast it changes a sample (more: brighter). */
static void sp_sound(unsigned n, double *e, double *hf)
{
    int32_t o[2u*CTL], prev=0;
    uint32_t mq=song.master_q12;
    song.master_q12=4096;
    *e=*hf=0;
    trk_note_on(TSEL, 60, 100);
    for (unsigned b=0;b<n;b++) {
        memset(o, 0, sizeof o);
        mix_block(o, CTL);
        for (unsigned i=0;i<CTL;i++) {
            double x=o[2u*i], d=x-prev;
            *e+=x*x; *hf+=d*d; prev=o[2u*i];
        }
    }
    trk_note_off(TSEL, 60);
    for (unsigned b=0;b<2000u;b++) mix_block(o, CTL);
    song.master_q12=mq;
    *hf=*e>0 ? *hf / *e : 0;
}
static void sp_blocks(unsigned n) { int32_t o[2u*CTL]; while (n--) { memset(o, 0, sizeof o); mix_block(o, CTL); } }
static int sp_sends(unsigned id, int v) { return trk[0].p[id]==v && trk[1].p[id]==v && trk[2].p[id]==v && trk[3].p[id]==v; }

static void test_space_page(void)
{
    char val[16];
    const char *unit;
    int32_t ratio;
    double e0, h0, e1, h1;
    /* One tap of FX: SPACE, the family's first page. The four knobs show what the buses have at power-on. */
    ui_power_on();
    frame();
    press(B_FX);
    assert(!ui.home && cur_page()->fam==FAM_FX && str_eq(cur_page()->title,"SPACE"));
    assert(sp_pos(SP_SPACE)==15 && sp_pos(SP_SIZE)==90 && sp_pos(SP_ECHO)==0 && sp_pos(SP_SHIM)==0);
    assert(str_eq(sp_card(SP_SIZE,val,&unit,&ratio),"SIZE") && str_eq(val,"HALL"));
    assert(str_eq(sp_card(SP_ECHO,val,&unit,&ratio),"ECHO") && str_eq(val,"OFF") && !ratio);
    /* K1 SPACE: every part's reverb send, nothing of the reverb itself. */
    turn(EN_K1, 3);
    assert(trk[0].p[P_REV]>15 && sp_sends(P_REV, trk[0].p[P_REV]) && sp_pos(SP_SPACE)==trk[0].p[P_REV]);
    assert(song.g[G_RTYPE]==2 && song.g[G_RSIZE]==90 && song.g[G_RDAMP]==60 && sp_sends(P_DLY, 0));
    /* K2 SIZE: the first detent from power-on is no jump. */
    turn(EN_K2, 1);
    assert(song.g[G_RTYPE]==2 && song.g[G_RSIZE]==91 && song.g[G_RDAMP]==60);
    /* Every position reads back, ROOM below 32 and HALL from there, each with a SIZE that never falls; darker above
     * 104. From every position one detent moves the knob. */
    for (int v=0, last=-1; v<=127; v++) {
        sp_set(SP_SIZE, v);
        assert(sp_pos(SP_SIZE)==v && song.g[G_RTYPE]==(v<32 ? 0 : 2));
        assert(v==32 || song.g[G_RSIZE]>last);
        assert(song.g[G_RDAMP]==(v<=104 ? 60 : 60+(v-104)*32/23));
        last=song.g[G_RSIZE];
        sp_card(SP_SIZE,val,&unit,&ratio);
        assert(str_eq(val, v<32 ? "ROOM" : v<=104 ? "HALL" : "TEMPLE"));
        if (v<127) { turn(EN_K2, 1); assert(sp_pos(SP_SIZE)>v); }
        if (v>0) { sp_set(SP_SIZE, v); turn(EN_K2, -1); assert(sp_pos(SP_SIZE)<v); }
    }
    sp_set(SP_SIZE, 127);
    assert(song.g[G_RSIZE]==127 && song.g[G_RDAMP]==92);
    /* SPRING (from the REVERB page) shows until SIZE turns. */
    song.g[G_RTYPE]=1; song.g[G_RSIZE]=70;
    sp_card(SP_SIZE,val,&unit,&ratio);
    assert(str_eq(val,"SPRING"));
    turn(EN_K2, 1);
    assert(song.g[G_RTYPE]==2 && song.g[G_RSIZE]>70);
    /* K3 ECHO: every part's delay send and the feedback; the delay's time, colour and level stay. */
    {
        int16_t time=song.g[G_DTIME], colr=song.g[G_DCOLOR], mix=song.g[G_DMIX];
        turn(EN_K3, 6);
        int v=trk[0].p[P_DLY];
        assert(v>0 && sp_sends(P_DLY, v) && song.g[G_DFDBK]==40+v*26/127);
        assert(song.g[G_DTIME]==time && song.g[G_DCOLOR]==colr && song.g[G_DMIX]==mix);
        sp_set(SP_ECHO, 127);
        assert(song.g[G_DFDBK]==66);
    }
    /* A sound from the panel's list keeps the part's two sends; one undo keeps them too. */
    sp_set(SP_SPACE, 100);
    sp_set(SP_ECHO, 40);
    eng_list_step(1);
    assert(TSEL->p[P_E0]==1 && TSEL->p[P_REV]==100 && TSEL->p[P_DLY]==40);
    hold(B_SAVE);
    assert(TSEL->p[P_E0]==0 && TSEL->p[P_REV]==100 && TSEL->p[P_DLY]==40);
    /* HOME: the knobs are the techniques again, the space stays. */
    press(B_HOME);
    {
        int16_t e4=TSEL->p[P_E4];
        assert(ui.home);
        turn(EN_K1, 3);
        assert(TSEL->p[P_E4]>e4 && sp_sends(P_REV, 100));
    }
    /* AUTOMATION armed and playing: the selected part records SPACE's move, the others take the value. */
    ui_power_on();
    frame();
    song.rec=1; seq_start();
    press(B_FX);
    turn(EN_K1, 4);
    assert(motion_count(TSEL)==1 && !motion_count(&trk[1]) && !motion_count(&trk[2]) && !motion_count(&trk[3]));
    assert(trk[1].p[P_REV]>15 && trk[1].p[P_REV]==trk[2].p[P_REV] && trk[2].p[P_REV]==trk[3].p[P_REV]);
    /* Stop: the selected part's send goes back to what it was (its automation plays the move), the others keep
     * the new value, and SPACE shows the highest. */
    {
        int v=trk[1].p[P_REV];
        press(B_PLAY); events_block(32);
        assert(trk[0].p[P_REV]==15 && trk[1].p[P_REV]==v && trk[3].p[P_REV]==v && sp_pos(SP_SPACE)==v);
    }
    /* K4 SHIMMER. Off: the FX layer's stage has nothing to do. */
    ui_power_on();
    frame();
    press(B_FX);
    sp_blocks(8);
    assert(!perf_shim && !perf_begin(CTL) && !perf_act && !perf_shim_on);
    sp_sound(600, &e0, &h0);
    turn(EN_K4, 2);
    assert(perf_shim>0 && sp_pos(SP_SHIM)==perf_shim);
    /* On: OCT UP runs, and the layer's KNOB 4 is still DEPTH (not the layer's own shimmer). */
    sp_set(SP_SHIM, 32);
    sp_blocks(8);
    assert(perf_begin(CTL) && (perf_act & PF_BIT(PF_OUP)) && perf_shim_on && !perf_harm_on() && perf_mod_depth()==32768);
    assert(pf.hw==32*512 && pf.hfb==0);
    /* The lower half is its level, the upper half its feedback. */
    sp_set(SP_SHIM, 64);
    sp_blocks(8);
    assert(pf.hw==32768 && pf.hfb==0);
    sp_set(SP_SHIM, 127);
    sp_blocks(80);
    assert(pf.hw==32768 && pf.hfb==100*HB_FB);
    /* It sounds: brighter than without it. */
    sp_sound(600, &e1, &h1);
    printf("SPACE > SHIMMER 127: change a sample %.5f -> %.5f of the level, level x%.2f\n", h0, h1, e1/e0);
    assert(h1>1.5*h0);
    /* The menu or a dialog (perf_kill) ends the layer's effects, not SHIMMER. */
    perf_kill=1;
    assert(perf_begin(CTL) && (perf_act & PF_BIT(PF_OUP)) && perf_shim_on);
    perf_kill=0;
    /* The layer's own OCT UP plays in full with its own KNOB 4; any other buffer effect replaces SHIMMER while held. */
    perf_press(PF_OUP, 1);
    sp_blocks(4);
    assert(perf_begin(CTL) && (perf_act & PF_BIT(PF_OUP)) && !perf_shim_on && perf_harm_on() && pf.hw==32768);
    perf_press(PF_OUP, 0);
    perf_press(PF_FRZ, 1);
    assert(perf_begin(CTL) && !(perf_act & PF_BIT(PF_OUP)) && (perf_act & PF_BIT(PF_FRZ)) && !perf_shim_on);
    perf_press(PF_FRZ, 0);
    assert(perf_begin(CTL) && (perf_act & PF_BIT(PF_OUP)) && perf_shim_on);
    /* Off again: the stage goes idle. */
    sp_set(SP_SHIM, 0);
    {
        unsigned b;
        for (b=0;b<4000u && pf.busy;b++) sp_blocks(1);
        assert(b<4000u && !perf_begin(CTL) && !perf_act);
    }
    /* Power-on: off (it is not stored). */
    perf_shim=90;
    ui_power_on();
    assert(!perf_shim);
}

int main(void)
{
    test_mod_destinations();
    test_home_and_play_defaults();
    test_space_page();
    ui_power_on();
    frame();
    for(int i=0;i<4;i++) assert(trk[i].engine==15 && trk[i].preset==i);
    assert(sz_parts==1 && !sz_solo_track);
    turn(EN_ALGO, 1);
    assert(song.sel==1 && sz_solo_track==2);
    key_down(15); frame();
    assert(kb_trk[15]==song.sel && kb_chn[15]);
    key_up(15); frame();
    turn(EN_ALGO, -1);
    assert(song.sel==0 && sz_solo_track==1);
    /* LCD label bytes and the Latin faces share one code space. */
    for (int c=128;c<256;c++) if (sz_han(c))
        assert(glyph_at(&AF_S,c)<0 && glyph_at(&AF_M,c)<0);
    assert(glyph_at(&AF_S,0xfc)>=0 && glyph_at(&AF_M,0x85)>=0);
    for (int i=0;i<(int)NELEM(sz_bank);i++) {
        assert(sz_bank[i].e[0]==i);
        trk[0].p[P_E0]=i;
        const param_desc_t *selector=track_desc(trk,P_E0);
        assert(str_eq(selector->names[i],sz_zh[i]));
        assert(str_eq(sz_active_name(trk),i==2?SZ_TX_BANG:i==6?SZ_TX_ZHONG:sz_zh[i]));
        assert(text_w(&AF_S,sz_zh[i])<=45);
        /* The footer has 75 pixels and the list rows hold 12 bytes. */
        assert(str_eq(sz_wide_name(trk),i==2?SZ_TX_BANG:i==6?SZ_TX_ZHONG:sz_full(i)));
        assert(text_w(&AF_S,sz_full(i))<=75 && str_len(sz_full(i))<13);
        for (const char *s=sz_full(i);*s;s++) assert(sz_han((uint8_t)*s));
        assert(str_eq(sz_full(i),sz_zh[i])==(i!=3 && i!=33));
        for (int j=0;j<i;j++) assert(!str_eq(sz_zh[i],sz_zh[j]));
        for (int k=0;k<8;k++) {
            const char *label=k?track_desc(trk,P_E0+k)->label:sz_zh[i];
            for (;*label;label++) if ((uint8_t)*label>=128) assert(sz_han((uint8_t)*label));
        }
    }
    trk[0].p[P_E0]=0;
    assert(str_eq(track_desc(trk,P_E4)->label,SZ_TX_YAO));
    assert(str_eq(track_desc(trk,P_E7)->label,SZ_TX_FAN));
    btn_down(B_GLO); frames(500);
    tap_k(white(11));
    btn_up(B_GLO); frames(500);
    turn(EN_ALGO, 1);
    assert(song.sel==1 && sz_solo_track==1);
    key_down(15); frame();
    assert(kb_trk[15]==2 && kb_chn[15]);
    for(int i=1;i<=4;i++) {
        btn_down(B_GLO); frames(500);
        tap_k(white(7+i));
        assert(sz_parts==i && lys.rp_dirty);
        btn_up(B_GLO); frames(500);
        assert(!lys.rp_dirty);
        if(i==1) { key_up(15); frame(); assert(!kb_chn[15]); }
        persist_t saved = {0};
        settings_export(&saved);
        sz_parts = i == 1 ? 4 : 1;
        assert(settings_import(&saved, sizeof saved) == 1 && sz_parts == i);
        assert(sz_solo_track==2);
    }
    btn_down(B_GLO); frames(500);
    tap_k(white(11));
    assert(!lys.rp_dirty);
    btn_up(B_GLO); frames(500);
    puts("SiZhu default bank, SOLO track, GLO gestures and layout recall passed");
}
