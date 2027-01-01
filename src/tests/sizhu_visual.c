/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du */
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
/* the name under the drawing (x 5..60, so not the note strip) */
static uint32_t name_art(void)
{
    uint32_t h=2166136261u;
    for (int y=Y_GRAPH+94;y<Y_GRAPH+H_GRAPH;y++) h=fnv(h,host_screen+y*240+5,55*2);
    return h;
}
/* the note strip right of the name */
static uint32_t strip_art(void)
{
    uint32_t h=2166136261u;
    for (int y=Y_GRAPH+94;y<Y_GRAPH+H_GRAPH;y++) h=fnv(h,host_screen+y*240+60,140*2);
    return h;
}
static void silence(void)
{
    for (int j=0;j<NPART;j++)
        for (int n=0;n<128;n++) trk_note_off(trk+j,n);
    advance(9000);
    assert(!sz_sounding());
}
/* HOME draws the selected part only. A split layout's keys of another part show in the note strip only. */
static void check_split(void)
{
    start_plate(0);
    for (int j=0;j<NPART;j++) assert(trk[j].engine==ENGI_SIZHU);
    uint32_t idle=art(), name=name_art(), strip=strip_art();
    sz_parts=4;
    key_down(15); advance(64);                      /* T3 */
    assert(sz_lead(trk)<0 && sz_lead(trk+2)>=0 && sz_sounding());
    assert(art()==idle && name_art()==name && strip_art()!=strip);
    key_down(8); advance(64);                       /* T2 too */
    assert(sz_lead(trk+1)>=0 && art()==idle && name_art()==name);
    key_down(2); advance(64);                       /* T1, the selected part: its drawing moves */
    assert(sz_lead(trk)>=0 && art()!=idle && name_art()==name);
    key_up(2); key_up(8); key_up(15);
    sz_parts=1;
    silence();
    assert(art()==idle && name_art()==name && strip_art()==strip);
    go_home(); frame();
    menu_put(MI_HOME,HV_SCOPE);
    ui.force=1; frame();
    uint32_t scope=art();
    menu_put(MI_HOME,HV_AUTO);
    ui.force=1; frame();
    assert(scope!=art());
    printf("split layout: the selected part's drawing only, other parts in the note strip passed\n");
}
/* The other parts play a note each frame, as a pattern and a MIDI file do. With part 1, 2 or 4 selected, the drawing
 * keeps the selected part's instrument and name in every frame. The kit keeps its own drawing. */
static void check_steady(void)
{
    static const int sel[]={0,1,3};
    for (int k=0;k<3;k++) {
        start_plate(0);
        for (int n=0;n<8 && song.sel!=(uint32_t)sel[k];n++) turn(EN_ALGO,1);
        go_home(); frames(100);
        track_t *t=trk+sel[k];
        assert(TSEL==t && t->engine==ENGI_SIZHU && sz_lead(t)<0);
        ui.force=1; frame();
        uint32_t idle=art(), name=name_art(), moved=0;
        for (int f=0;f<240;f++) {
            track_t *o=trk+(sel[k]+1+f%3)%NPART;
            trk_note_on(o,48+(f*7)%24,100);
            if (f%4==0) trk_note_on(t,55+(f*5)%24,100);
            advance(2);
            assert(name_art()==name);
            moved+=art()!=idle;
            if (f%3==2) for (int j=0;j<NPART;j++) for (int n=48;n<80;n++) trk_note_off(trk+j,n);
        }
        assert(moved>0);
        silence();
        ui.force=1; frame();
        assert(art()==idle && name_art()==name);
        /* MENU > SCENE: the landscape only while all four parts are silent */
        menu_put(MI_SCENE,AMB_BAMBOO);
        ui.force=1; frame(); frame();
        uint32_t scene=art();
        assert(scene!=idle);
        trk_note_on(trk+(sel[k]+1)%NPART,60,100);       /* another part: the selected part's drawing, still */
        advance(4);
        assert(art()==idle && name_art()==name);
        for (int f=0;f<60;f++) {                        /* the selected part's rests show no landscape */
            if (f%10==0) trk_note_on(t,62,100);
            if (f%10==3) trk_note_off(t,62);
            advance(2);
            assert(art()!=scene && name_art()==name);
        }
        trk_note_off(trk+(sel[k]+1)%NPART,60);
        silence();
        ui.force=1; frame(); frame();
        assert(art()!=idle);
        menu_put(MI_SCENE,AMB_OFF);
        ui.force=1; frame();
    }
    printf("steady drawing of parts 1, 2 and 4 under other parts' notes and with a scene passed\n");
}
static uint16_t foot_px(int col, int y)
{
    return swap16(host_screen[(Y_FOOT+y)*240+bar_x(col)+4]);
}
/* Each bank has one note in a different column. Check both the bars and the moving underline. */
static void check_footer(void)
{
    start_plate(0);
    track_t *t=TSEL;
    const int len=52;
    t->p[P_SLEN]=len;
    for (int bank=0;bank<4;bank++) {
        step_t *s=&t->step[bank*16+bank];
        s->time=ST_NOTE; s->n=1; s->note[0]=60;
    }
    cursor_set(18);
    song.playing=1;
    for (int page=0;page<2;page++) {
        if (page) go_title("SPACE");
        ui.help_t=0;
        for (int i=0;i<=len;i++) {
            t->seq_idx=i%len;
            frame();
            assert(ui.bank==1 && ui.cursor==18);
            for (int col=0;col<16;col++) {
                assert(foot_px(col,5)==(col==t->seq_idx/16 ? T_THEME : T_BG));
                assert(foot_px(col,14)==(col==t->seq_idx%16 ? T_TEXT : T_BG));
            }
        }
    }
    go_title("STEP");
    ui.help_t=0;
    follow_hold();
    frame();
    assert(foot_px(1,5)==T_THEME && foot_px(2,14)==T_ACCENT);
    go_home();
    ui.help_t=0;
    frame();
    assert(foot_px(0,14)==T_TEXT);
    song.playing=0;
    frame();
    assert(foot_px(1,5)==T_THEME && foot_px(0,14)==T_BG);
    puts("Footer follows playback on HOME and SPACE, preserves step editing and returns on stop");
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
/* Sample four separate strips across the wide part of the fan, away from
 * the note label and meters. Only the struck tongue should change. */
static uint32_t reed_art(int leaf)
{
    int mid=16*leaf-24;
    uint32_t h=2166136261u;
    for (int y=sz_y(mid-7);y<=sz_y(mid+7);y++)
        h=fnv(h,host_screen+(graph_y()+y)*240+sz_x(144),(sz_x(161)-sz_x(144))*2);
    return h;
}

static void check_kouxian(void)
{
    for (int large=0;large<2;large++) {
        for (int k=0;k<4;k++) {
            start_plate(SZ_KOUXIAN);
            ui_prefs=large?PREF_LARGE:0;
            ui.force=1; frame();
            assert(sz_small==large);
            uint32_t rest[4];
            for (int j=0;j<4;j++) rest[j]=reed_art(j);
            trk_note_on(trk,60+k,110);
            advance(45);
            for (int j=0;j<4;j++) assert((reed_art(j)!=rest[j])==(k==j));
            ui_prefs|=PREF_ANIM_OFF;
            ui.force=1; frame();
            for (int j=0;j<4;j++) assert(reed_art(j)==rest[j]);
        }
    }
    ui_prefs=0;
    puts("Four kouxian reeds move independently in both layouts and stay still with motion off");
}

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
    /* The kit keeps its own drawing for every pad, even an octave up. A pad rings its drum of the five (the
     * changed pixels centre on it); without the rings the drawing is the kit's at rest. */
    static uint16_t rest[240*94];
    start_plate(3);
    memcpy(rest,host_screen+Y_GRAPH*240,sizeof rest);
    for (int k=0;k<24;k++) {
        start_plate(3);
        trk_note_on(trk,60+k,108);
        advance(12);
        int lead=sz_lead(trk);
        assert(lead>=0 && sz_slot(trk,trk->v+lead)->id==sz_kit_pad(60+k)->model);
        long sx=0, n=0;
        for (int i=0;i<240*94;i++)
            if (host_screen[Y_GRAPH*240+i]!=rest[i]) { sx+=i%240; n++; }
        int drum=40+40*SZ_KIT_DRUM(60+k);
        assert(n>0 && sx/n>drum-14 && sx/n<drum+14);
        trk->v[lead].env_out=0;
        sz_slot(trk,trk->v+lead)->clock=16000;
        ui.force=1; frame(); frame();
        assert(art()==idle[3]);
        trk_note_off(trk,60+k);
    }
    puts("Two octaves of percussion pads on the kit's own drawing passed");
    fclose(fp);
    check_split();
    check_steady();
    check_footer();
    check_expression();
    check_kouxian();
    printf("%d",(int)NELEM(sz_bank));
    puts(" distinct drawings, note attacks, motion, release, reduced motion, PLAY, large UI, selected-part drawing and scope passed");
}
#endif
