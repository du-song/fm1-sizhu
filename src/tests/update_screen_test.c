/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2027 Song Du */
/* Reuse the BSP's LCD model and read the actual SPI pixels back. */
#define LDR_SCREEN_TEST 1
#define main bsp_screen_test
#include "../firmware/loader/update_screen.c"
#undef main

int main(void)
{
    if (bsp_screen_test())
        return 1;
    reset();
    sz_screen_init();
    unsigned ink = 0;
    for (unsigned y = 14; y < 46; y++)
        for (unsigned x = 88; x < 152; x++)
            ink += frame[y][x] == SCR_BAR;
    CHECK(ink > 0, "missing SiZhu logo");
    uint16_t logo[32][240];
    memcpy(logo, frame[14], sizeof logo);

    for (unsigned i = 0; i < SCR_SWEEP_POLLS; i++)
        sz_screen_poll(0);
    CHECK(sweep_x() == SCR_BAR_X, "no waiting sweep");
    sz_screen_progress(0, 1);
    screen("UPDATING", "DO NOT UNPLUG", "0%", 0, __LINE__);
    sz_screen_progress(42, 100);
    for (unsigned i = 0; i < SCR_LOST_POLLS; i++)
        sz_screen_poll(0);
    screen("USB LOST", "RECONNECT THE CABLE", "42%", 42 * SCR_BAR_W / 100, __LINE__);
    sz_screen_poll(1);
    sz_screen_progress(1, 100);
    screen("UPDATING", "DO NOT UNPLUG", "42%", 42 * SCR_BAR_W / 100, __LINE__);
    sz_screen_done();
    screen("DONE", "RESTARTING", "100%", SCR_BAR_W, __LINE__);
    CHECK(!memcmp(logo, frame[14], sizeof logo), "logo changed");

    reset();
    sz_screen_init();
    fm1_lcd_timeouts = 1;
    sent = 0;
    for (unsigned i = 0; i < SCR_SWEEP_POLLS; i++)
        sz_screen_poll(0);
    sz_screen_progress(1, 2);
    sz_screen_done();
    CHECK(!sent, "panel traffic after timeout");
    printf("%s: SiZhu update screen\n", fails ? "FAIL" : "ok");
    return fails != 0;
}
