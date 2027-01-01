/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * The BSP's host and stick calls that firmware/src/usb_stick.c makes, as stand-ins over a stick image in memory
 * (tests/stick_img.c makes them): for tests/usb_stick_test.c and tests/ui_test.c's SIZHU_STICK_TEST build. Include it
 * before usb_stick.c; the includer has fm1_ms and fm1_wdt_feed. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifndef PLAT_HOST
#define PLAT_HOST 1                             /* (FatFs: the C library's string.h) */
#endif
#define STK_POOL
#define FF_BUF_ATTR

enum { UH_MSG_NONE, UH_MSG_ON, UH_MSG_OFF, UH_MSG_MIDI, UH_MSG_NOMIDI, UH_MSG_LOW, UH_MSG_LOST, UH_MSG_DRIVE,
       UH_MSG_NODRIVE };
static uint8_t *img;
static uint32_t img_sectors, drive_ready, host_on, host_msg, reads;
static uint32_t usb_host_drive(void) { return drive_ready; }
static uint32_t usb_drive_sectors(void) { return drive_ready ? img_sectors : 0u; }
static const char *usb_drive_name(void) { return drive_ready ? "Test Stick" : ""; }
static int usb_drive_read(uint32_t lba, void *buf, uint32_t n)
{
    if (!drive_ready)
        return -4;
    if (lba + n > img_sectors)
        return -2;
    memcpy(buf, img + (size_t)lba * 512u, (size_t)n * 512u);
    reads++;
    fm1_ms++;
    return 0;
}
static void usb_drive_counts(uint32_t *c)
{
    c[0] = reads, c[1] = 1, c[2] = 2, c[3] = 3, c[4] = 4, c[5] = 0x052400;
}
static void usb_drive_timing(uint32_t *c)
{
    uint32_t i;
    for (i = 0; i < 16u; i++)
        c[i] = i ? i : 640u;
    c[6] = 1;
}
static const uint32_t stub_trace[2u * 12u] = {0x10000001u, 0x40u, 0x20000002u, 0x12345678u, 0x30000003u, 0xABCDEF01u};
static uint32_t usb_drive_trace(const uint32_t **ev) { *ev = stub_trace; return 12u; }
static void usb_host_switch(uint32_t on) { host_on = on; }
static void usb_host_task(uint32_t now) { (void)now; }
static uint32_t usb_host_message(void) { uint32_t m = host_msg; host_msg = UH_MSG_NONE; return m; }

static int stick_image_load(const char *path)   /* the image into img: 0, or -1 */
{
    FILE *f = fopen(path, "rb");
    long size;
    if (!f || fseek(f, 0, SEEK_END) || (size = ftell(f)) <= 0 || fseek(f, 0, SEEK_SET)) {
        if (f)
            fclose(f);
        return -1;
    }
    img = malloc((size_t)size);
    if (!img || fread(img, 1, (size_t)size, f) != (size_t)size) {
        fclose(f);
        return -1;
    }
    fclose(f);
    img_sectors = (uint32_t)(size / 512);
    return 0;
}
