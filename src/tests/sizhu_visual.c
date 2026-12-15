/* SPDX-License-Identifier: GPL-3.0-only */
#define UI_TEST_NO_MAIN 1
#define SZ_TEST_BOOT
#include "ui_test.c"
#include <assert.h>
static void start_plate(int id)
{
    ui_power_on();
    host_preset(trk,ENGI_SIZHU,id);
    palette_set(1);
    frame();
}
static void advance(int n)
{
    int32_t block[2*CTL];
    for(int j=0;j<n;j++) mix_block(block,CTL);
    frame(); frame();
}
static void dump(FILE *out)
{
    assert(fwrite(host_screen,2,240*240,out)==240*240);
}
/* Hash only the drawing. Labels and meter changes cannot pass these checks. */
static uint32_t art(void)
{
    return fnv(2166136261u,host_screen+Y_GRAPH*240,240*94*2);
}
static void check_split(void)
{
    start_plate(0);
    sz_parts=4;
    int lead=-1;
    key_down(15); advance(64);
    assert(sz_focus(trk,&lead)==trk+2 && lead>=0);
    key_down(8); advance(64);
    assert(sz_focus(trk,&lead)==trk+1);
    key_up(8); advance(64);
    assert(sz_focus(trk,&lead)==trk+2);
    press(B_EDIT); frames(500);
    assert(sz_focus(trk,&lead)==trk);
    key_up(15); advance(64);
    go_home(); frame();
    menu_put(MI_HOME,HV_SCOPE);
    ui.force=1; frame();
    uint32_t scope=art();
    menu_put(MI_HOME,HV_AUTO);
    ui.force=1; frame();
    assert(scope!=art());
}
static uint32_t play_once(int id, int key, int vel, int param, int blocks)
{
    start_plate(id);
    trk->p[param]=118;
    trk_note_on(trk,key,vel);
    advance(blocks);
    return art();
}
static void check_expression(void)
{
    for (int k=P_E4;k<=P_E7;k++) {
        int blocks=k==P_E4?140:55;
        start_plate(0);
        trk_note_on(trk,62,98);
        advance(blocks);
        uint32_t plain=art();
        assert(plain!=play_once(0,62,98,k,blocks));
    }
    uint32_t quiet=play_once(1,66,44,P_E6,190);
    assert(quiet!=play_once(1,66,116,P_E6,190));
    assert(quiet!=play_once(1,71,44,P_E6,190));
    for (int id=0;id<(int)NELEM(sz_bank);id++) {
        start_plate(id);
        for (int k=P_E1;k<=P_E7;k++) trk->p[k]=127;
        for (int i=0;i<8;i++) trk_note_on(trk,50+3*i,127);
        for (int pal=0;pal<NPALETTES;pal++) {
            palette_set(pal);
            ui_prefs=pal%2?PREF_LARGE:0;
            ui.force=1;
            advance(25);
            assert(graph_h()==(pal%2?LG_H_GRAPH:H_GRAPH));
        }
    }
    ui_prefs=0;
    printf("PLAY K1-K4, velocity, pitch and %d eight-note palette/layout cases passed\n",(int)NELEM(sz_bank)*NPALETTES);
}
#ifndef SCENE_TEST
int main(void)
{
    FILE *fp=fopen("build/plates.raw","wb");
    assert(fp);
    uint32_t idle[NELEM(sz_bank)];
    for(int id=0;id<(int)NELEM(sz_bank);id++) {
        start_plate(id);
        dump(fp);
        idle[id]=art();
        for (int i=0;i<id;i++) assert(idle[id]!=idle[i]);
        trk_note_on(trk,64,110);
        advance(45);
        assert(idle[id]!=art());
        uint32_t start=art();
        advance(65);
        assert(start!=art());
        ui_prefs|=PREF_ANIM_OFF;
        ui.force=1; frame();
        assert(idle[id]==art());
        ui_prefs&=~PREF_ANIM_OFF;
        ui.force=1; frame();
        dump(fp);
        trk[0].p[P_E4]=95;
        trk[0].p[P_E5]=85;
        trk[0].p[P_E6]=98;
        trk[0].p[P_E7]=80;
        press(B_EDIT); frames(500); press(B_EDIT); frames(500);
        assert(!ui.layer && cur_page()->id[0]==P_E4);
        advance(430);
        dump(fp);
        ui_prefs|=PREF_LARGE;
        ui.force=1; frame();
        dump(fp);
        assert(graph_h()==LG_H_GRAPH);
        ui_prefs&=~PREF_LARGE;
        trk_note_off(trk,64);
        advance(8000);
        assert(art()==idle[id]);
    }
    /* Isolate the plate from attack rings, including long gong tails. It
     * should then match the corresponding solo model, even an octave up. */
    for (int k=0;k<24;k++) {
        start_plate(3);
        trk_note_on(trk,60+k,108);
        advance(90);
        int lead=-1;
        assert(sz_focus(trk,&lead)==trk && lead>=0);
        assert(sz_slot(trk,trk->v+lead)->id==sz_kit_pad(60+k)->model);
        trk->v[lead].env_out=0;
        sz_slot(trk,trk->v+lead)->clock=16000;
        ui.force=1; frame(); frame();
        assert(art()==idle[sz_kit_pad(60+k)->model]);
        trk_note_off(trk,60+k);
    }
    puts("Two octaves of percussion plates passed");
    fclose(fp);
    check_split();
    check_expression();
    printf("%d",(int)NELEM(sz_bank));
    puts(" distinct drawings, note attacks, motion, release, reduced motion, PLAY, large UI, split routing and scope passed");
}
#endif
