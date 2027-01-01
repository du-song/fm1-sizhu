/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du */
#include "sizhu_logo.h"

/* Six bits of length and two bits of ink. Runs wrap at the mark's edge. */
static void sz_draw_mark(const uint8_t *runs, unsigned count, int x, int y, int width, uint16_t fg)
{
    uint16_t ink[] = {T_BG, ux_mix(T_BG,fg,33), ux_mix(T_BG,fg,67), fg};
    int col = 0;
    for (unsigned i=0; i<count; ++i) {
        int n = (runs[i]&63)+1, shade = runs[i]>>6;
        while (n) {
            int span = n < width-col ? n : width-col;
            if (shade) cv_rect(x+col,y,span,1,ink[shade]);
            n -= span;
            col += span;
            if (col==width) { col=0; ++y; }
        }
    }
}

/* A distant ridge in mist, then the two banks of the river. */
static void sz_draw_bank(const uint8_t *points, int count, int water, uint16_t ink)
{
    for (int i=2; i<count; i+=2) {
        int x0=points[i-2], y0=points[i-1], dx=points[i]-x0;
        for (int j=0; j<dx; ++j) {
            int y = ((dx-j)*y0+j*points[i+1]+dx/2)/dx;
            cv_rect(x0+j,y,1,water-y,ink);
        }
    }
}

/* One letter of SIZHU in its own cell, as draw_splash draws it (boot_tone.c: each string of the power-on sound). */
static void splash_letter(uint32_t i, uint16_t c)
{
    char s[2] = {"SIZHU"[i % 5u], 0};
    cv_begin(20, 24, T_BG);
    cv_text_in(0, 0, 20, &AF_M, s, c, T_BG);
    cv_blit(70 + 20 * i, 96);
}

/* Two canvas bands, one transfer per pixel. All coordinates below the
 * wordmark are relative to the start of the lower half of the LCD.
 * letters 0: the name comes letter by letter with the power-on sound (splash_letter). */
static void draw_splash(int letters)
{
    static const uint8_t far[] = {0,38,13,37,31,24,41,29,46,28,66,39,81,31,93,36,106,27,111,30,115,29,123,35,
        144,42,158,40,169,37,175,38,189,33,198,36,219,26,240,29};
    static const uint8_t mid[] = {0,22,7,24,21,34,28,33,48,39,59,36,76,43,85,42,107,48,131,46,141,47,
        168,42,174,43,201,33,211,34,230,23,240,19};
    static const uint8_t left[] = {0,34,13,39,27,40,45,46,58,47,74,52,99,55};
    static const uint8_t right[] = {147,55,180,51,187,48,197,48,211,42,220,41,240,32};
    static const uint8_t water[][3] = {
        {1,57,52},{23,60,52},{4,66,28},{44,70,14},{80,57,7},{113,58,29},{127,62,7},
        {185,58,23},{198,62,42},{178,68,35},{221,71,14},{58,77,15},{105,74,24},
        {153,55,19},{160,57,17},{155,59,13},{152,62,8},{163,62,10},{158,65,11},
        {151,69,15},{164,72,9},{155,76,6},{160,80,5}
    };
    cv_begin(240,120,T_BG);
    sz_draw_mark(sz_wordmark,sizeof sz_wordmark,48,20,144,T_TEXT);
    for (int i=0;i<5 && letters;i++) {
        char s[2] = {"SIZHU"[i],0};
        cv_text_in(70+20*i,96,20,&AF_M,s,T_THEME,T_BG);
    }
    cv_blit(0,0);
    cv_begin(240,120,T_BG);
    for (int y=-12;y<=12;y++) {
        int r=0;
        while ((r+1)*(r+1)+y*y<=153) r++;
        cv_rect(163-r,20+y,2*r+1,1,T_ACCENT);
    }
    sz_draw_bank(far,sizeof far,51,ux_mix(T_BG,T_THEME,53));
    sz_draw_bank(mid,sizeof mid,53,ux_mix(T_BG,T_THEME,30));
    sz_draw_bank(left,sizeof left,55,ux_mix(T_BG,T_THEME,15));
    sz_draw_bank(right,sizeof right,55,ux_mix(T_BG,T_THEME,15));
    for (unsigned i=0; i<NELEM(water); ++i)
        cv_rect(water[i][0],water[i][1],water[i][2],1,i<13 ? T_LINE : T_ACCENT);
    /* Two strokes per bird. */
    cv_line(62,18,66,20,T_MID); cv_line(66,20,71,16,T_MID);
    cv_line(75,13,78,14,T_DIM); cv_line(78,14,81,12,T_DIM);
    /* One little sail, a nod to Felucca. */
    for (int i=0; i<19; i++) {
        cv_rect(92-i/2,42+i,1+i/2,1,T_TEXT);
        if(i>=6) cv_rect(95,42+i,1+(i-6)/2,1,T_THEME);
    }
    for(int i=0;i<4;i++) cv_rect(78+2*i,62+i,31-4*i,1,T_TEXT);
    cv_rect(84,68,22,1,T_DIM);
    cv_rect(91,71,9,1,T_LINE);
#ifdef SIZHU_RELEASE
    cv_text_in(0,95,240,&AF_S,FELUCCA_VERSION,T_MID,T_BG);
#else
    cv_text_in(0,95,240,&AF_S,"Felucca " FELUCCA_VERSION,T_MID,T_BG);
#endif
    cv_blit(0,120);
    lcd_sync();
}
