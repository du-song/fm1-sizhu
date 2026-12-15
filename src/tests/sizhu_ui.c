/* SPDX-License-Identifier: GPL-3.0-only */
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

int main(void)
{
    test_mod_destinations();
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
