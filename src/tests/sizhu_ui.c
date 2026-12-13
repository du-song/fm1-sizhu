/* SPDX-License-Identifier: GPL-3.0-only */
#define UI_TEST_NO_MAIN 1
#define SZ_TEST_BOOT
#include "ui_test.c"
#include <assert.h>
int main(void)
{
    ui_power_on();
    frame();
    for(int i=0;i<4;i++) assert(trk[i].engine==15 && trk[i].preset==i);
    assert(sz_parts==4);
    for (int i=0;i<45;i++) {
        assert(sz_bank[i].e[0]==i);
        trk[0].p[P_E0]=i;
        const param_desc_t *selector=track_desc(trk,P_E0);
        assert(str_eq(selector->names[i],sz_zh[i]));
        assert(str_eq(sz_active_name(trk),i==2?SZ_TX_BANG:i==6?SZ_TX_ZHONG:sz_zh[i]));
        assert(text_w(&AF_S,sz_zh[i])<=45);
        for (int j=0;j<i;j++) assert(!str_eq(sz_zh[i],sz_zh[j]));
        for (int k=0;k<8;k++) {
            const char *label=k?track_desc(trk,P_E0+k)->label:sz_zh[i];
            for (;*label;label++) if ((uint8_t)*label>=128) assert(sz_han((uint8_t)*label));
        }
    }
    trk[0].p[P_E0]=0;
    assert(str_eq(track_desc(trk,P_E4)->label,SZ_TX_YAO));
    assert(str_eq(track_desc(trk,P_E7)->label,SZ_TX_FAN));
    key_down(15); frame();
    assert(kb_trk[15]==2 && kb_chn[15]);
    for(int i=1;i<=4;i++) {
        btn_down(B_GLO); frames(500);
        tap_k(white(7+i));
        assert(sz_parts==i);
        btn_up(B_GLO); frames(500);
        if(i==1) { key_up(15); frame(); assert(!kb_chn[15]); }
    }
    puts("SiZhu default bank and GLO key gestures passed");
}
