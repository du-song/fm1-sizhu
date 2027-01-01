/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2027 Song Du */
/* The loader runs entirely from RAM. Share the BSP's stripe and the small
 * status logo from HOME. Leave USB running if the panel stops responding. */
#define SCR_BAR 0x0965u                            /* SiZhu ink #092e26 in RGB565 */
#define SCR_FG SCR_BAR
#ifdef LDR_SCREEN_TEST
#include "../bsp/tests/ldr_screen_test.c"
static uint32_t fm1_lcd_timeouts;
#else
#include "../bsp/loader/ldr_screen.c"
#endif
#include "../src/sizhu_logo.h"

static void sz_screen_init(void)
{
    static const uint16_t ink[] = {SCR_BG, 0xADB5u, 0x5B8Du, SCR_BAR};
    uint32_t i, p = 0;
    ldr_screen_init();
    if (fm1_lcd_timeouts)
        return;
    /* Four ink levels, six bits of run length. Double each pixel on both axes. */
    _Static_assert(sizeof scr_strip >= 64 * 32 * 2, "logo fits LCD stripe");
    for (i = 0; i < sizeof sz_status; i++) {
        uint16_t c = scr_swap(ink[sz_status[i] >> 6]);
        for (uint32_t n = (sz_status[i] & 63u) + 1u; n; n--, p++) {
            uint32_t j = (p / 32u) * 128u + (p % 32u) * 2u;
            scr_strip[j] = scr_strip[j + 1] = scr_strip[j + 64] = scr_strip[j + 65] = c;
        }
    }
    scr_window(88, 14, 151, 45);
    scr_data(scr_strip, 64 * 32 * 2);
}

static void sz_screen_poll(int received)
{
    if (fm1_lcd_timeouts)
        return;
    if (received)
        ldr_screen_heard();
    else
        ldr_screen_tick();
}

static void sz_screen_progress(uint32_t done, uint32_t total)
{
    if (!fm1_lcd_timeouts)
        ldr_screen_progress(done, total);
}

static void sz_screen_done(void)
{
    if (!fm1_lcd_timeouts)
        ldr_screen_done();
}
