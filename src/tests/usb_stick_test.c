/* SPDX-License-Identifier: GPL-3.0-only
 * firmware/src/usb_stick.c on the computer: the BSP's host and stick calls are stand-ins here, over an image that
 * tests/stick_img.c made (FAT32 or exFAT).
 *   usb_stick_test IMAGE... */
#define SIZHU_STICK 1
#include <stdint.h>
static volatile uint32_t fm1_ms;
static void fm1_wdt_feed(void) {}
#include "stick_stubs.h"
#include "../firmware/src/usb_stick.c"

static FIL stk_file;
static char stk_full[STK_PATH + 260u];
static uint8_t stk_buf[4096];

/* file k read whole, to test the stick's files (once the firmware's step 1): its bytes and the time it took. 1 a Standard MIDI File (MThd, or a
 * RIFF RMID's), 0 another file, < 0 FatFs's FR_* negated */
static int stick_read_test(uint32_t k, uint32_t *bytes, uint32_t *ms)
{
    uint32_t a = stk_len(stk_path), b, t0 = fm1_ms, total = 0;
    const char *n = stick_name(k);
    int kind = 0;
    FRESULT r;
    *bytes = *ms = 0;
    if (stick_is_dir(k) || k >= stk_n)
        return -(int)FR_INVALID_PARAMETER;
    b = stk_len(n);
    memcpy(stk_full, stk_path, a);
    if (a)
        stk_full[a++] = '/';
    memcpy(stk_full + a, n, b + 1u);
    r = f_open(&stk_file, stk_full, FA_READ);
    if (r != FR_OK)
        return -(int)r;
    for (;;) {
        UINT got = 0;
        r = f_read(&stk_file, stk_buf, sizeof stk_buf, &got);
        if (r != FR_OK)
            break;
        if (!total && got >= 4u)
            kind = (stk_buf[0] == 'M' && stk_buf[1] == 'T' && stk_buf[2] == 'h' && stk_buf[3] == 'd') ||
                   (got >= 12u && stk_buf[0] == 'R' && stk_buf[1] == 'I' && stk_buf[2] == 'F' && stk_buf[3] == 'F' &&
                    stk_buf[8] == 'R' && stk_buf[9] == 'M' && stk_buf[10] == 'I' && stk_buf[11] == 'D');
        total += got;
        if (got < sizeof stk_buf)
            break;
        fm1_wdt_feed();                                     /* (a large file: many reads) */
    }
    f_close(&stk_file);
    *bytes = total;
    *ms = fm1_ms - t0;
    return r == FR_OK ? kind : -(int)r;
}

static int failed;
#define CHECK(c) do { if (!(c)) { printf("FAIL %s:%d: %s\n", __FILE__, __LINE__, #c); failed = 1; } } while (0)

static void poll_msg(uint32_t msg)
{
    host_msg = msg;
    stick_poll(fm1_ms);
}

static int find(const char *name)
{
    uint32_t k;
    for (k = 0; k < stick_count(); k++)
        if (!strcmp(stick_name(k), name))
            return (int)k;
    return -1;
}

static void list_root_and_read(const char *what)
{
    static const char *const ROOT[] = {"alpha", "long", "many", "Zeta", "big.mid", "Caf\xC3\xA9 \xC3\xA9t\xC3\xA9.mid",
                                       "fake.mid", "song a.MID", "Song B.mid", "\xE8\x8C\x89\xE8\x8E\x89\xE8\x8A\xB1.mid"};
    uint32_t k, bytes, ms;
    CHECK(stick_list() == 0);
    CHECK(stick_count() == sizeof ROOT / sizeof ROOT[0]);
    for (k = 0; k < stick_count() && k < sizeof ROOT / sizeof ROOT[0]; k++) {
        if (strcmp(stick_name(k), ROOT[k]))
            printf("  %s: entry %u is \"%s\", not \"%s\"\n", what, k, stick_name(k), ROOT[k]);
        CHECK(!strcmp(stick_name(k), ROOT[k]));
        CHECK(stick_is_dir(k) == (k < 4u));
    }
    CHECK(stick_more() == 0);
    CHECK(stick_read_test((uint32_t)find("song a.MID"), &bytes, &ms) == 1 && bytes == 26u);
    CHECK(stick_read_test((uint32_t)find("\xE8\x8C\x89\xE8\x8E\x89\xE8\x8A\xB1.mid"), &bytes, &ms) == 1 && bytes == 26u);
    CHECK(stick_read_test((uint32_t)find("Caf\xC3\xA9 \xC3\xA9t\xC3\xA9.mid"), &bytes, &ms) == 1 && bytes == 26u);
    CHECK(stick_read_test((uint32_t)find("fake.mid"), &bytes, &ms) == 0 && bytes == 5u);
    CHECK(stick_read_test((uint32_t)find("big.mid"), &bytes, &ms) == 1 && bytes == 100000u);
    CHECK(stick_read_test((uint32_t)find("alpha"), &bytes, &ms) < 0);              /* a folder is not read */
}

static void folders(void)
{
    uint32_t bytes, ms;
    char longname[210];
    CHECK(stick_enter((uint32_t)find("alpha")) && stick_list() == 0);
    CHECK(!strcmp(stick_folder(), "alpha") && stick_count() == 2);
    CHECK(!strcmp(stick_name(0), "deep") && stick_is_dir(0) && !strcmp(stick_name(1), "Inner.midi"));
    CHECK(stick_read_test(1, &bytes, &ms) == 1);
    CHECK(stick_enter(0) && stick_list() == 0 && !strcmp(stick_folder(), "alpha/deep"));
    CHECK(stick_count() == 1 && stick_read_test(0, &bytes, &ms) == 1 && bytes == 38u);   /* the RIFF RMID */
    CHECK(stick_up() && !strcmp(stick_folder(), "alpha"));
    CHECK(stick_up() && !strcmp(stick_folder(), ""));
    CHECK(!stick_up());
    CHECK(stick_list() == 0 && stick_enter((uint32_t)find("many")) && stick_list() == 0);
    CHECK(stick_count() == STK_MAX && stick_more() == 12u && stick_page() == 0);   /* the first 128 by name */
    CHECK(!strcmp(stick_name(0), "f000.mid") && !strcmp(stick_name(STK_MAX - 1u), "f127.mid"));
    CHECK(!stick_enter(0));                                                       /* a file is no folder */
    CHECK(stick_next() == 0 && stick_page() == 1u && stick_count() == 12u && stick_more() == 0);
    CHECK(!strcmp(stick_name(0), "f128.mid") && !strcmp(stick_name(11), "f139.mid"));
    CHECK(stick_next() != 0);                                                     /* no page after the last */
    CHECK(stick_list() == 0 && stick_page() == 0 && !strcmp(stick_name(0), "f000.mid"));
    CHECK(stick_up() && stick_list() == 0 && stick_enter((uint32_t)find("long")) && stick_list() == 0);
    memset(longname, 'n', 200);
    memcpy(longname + 200, ".mid", 5);
    CHECK(stick_count() == 1 && !strcmp(stick_name(0), longname));
    CHECK(stick_read_test(0, &bytes, &ms) == 1);
    CHECK(stick_up() && stick_list() == 0);
}

/* names that fill the heap before STK_MAX entries: each file is on one page, in order */
static void long_names(void)
{
    char before[STK_PATH] = "";
    uint32_t total = 0, pages = 0, k;
    CHECK(stick_enter((uint32_t)find("Zeta")) && stick_list() == 0);
    CHECK(stick_enter((uint32_t)find("names")) && stick_list() == 0);
    CHECK(stick_more() > 0 && stick_count() < STK_MAX);
    do {
        for (k = 0; k < stick_count(); k++) {
            CHECK(strcmp(stick_name(k), before) > 0);
            snprintf(before, sizeof before, "%s", stick_name(k));
        }
        total += stick_count();
        pages++;
    } while (stick_more() && pages < 9u && stick_next() == 0);
    CHECK(total == 112u && !strcmp(before, "z.mid"));
    CHECK(stick_up() && stick_up() && stick_list() == 0);
}

static void run(const char *path)
{
    if (stick_image_load(path)) {
        printf("FAIL cannot read %s\n", path);
        failed = 1;
        return;
    }

    /* the port: off at power-on; STICK asks for the host */
    CHECK(stick_state() == STK_OFF && !stick_port_on());
    stick_port(1);
    CHECK(host_on == 1 && stick_state() == STK_LOOKING);
    poll_msg(UH_MSG_ON);
    CHECK(stick_news() == STKN_LOOKING && stick_news() == STKN_NONE);
    poll_msg(UH_MSG_LOW);
    CHECK(stick_news() == STKN_LOW && stick_count() == 0);

    /* a stick: mounted, listed */
    drive_ready = 1;
    poll_msg(UH_MSG_DRIVE);
    CHECK(stick_state() == STK_READY && stick_news() == STKN_READY);
    CHECK(stick_mb() == 48u && !strcmp(stick_device(), "Test Stick"));
    list_root_and_read(path);
    folders();
    long_names();

    /* pulled out: unmounted, the list gone */
    drive_ready = 0;
    poll_msg(UH_MSG_LOST);
    CHECK(stick_state() == STK_LOOKING && stick_news() == STKN_GONE && stick_count() == 0);
    CHECK(stick_list() != 0);

    /* a stick without a FAT file system: said once, not tried again till it goes */
    {
        uint8_t *keep = img;
        img = calloc(img_sectors, 512u);
        drive_ready = 1;
        poll_msg(UH_MSG_DRIVE);
        CHECK(stick_state() == STK_NOFS && stick_news() == STKN_NOFS);
        reads = 0;
        stick_poll(fm1_ms);
        CHECK(reads == 0 && stick_state() == STK_NOFS && stick_news() == STKN_NONE);
        drive_ready = 0;
        stick_poll(fm1_ms);
        CHECK(stick_state() == STK_LOOKING && stick_news() == STKN_GONE);
        free(img);
        img = keep;
    }

    /* back, then the port to COMPUTER: unmounted, the host off */
    drive_ready = 1;
    stick_poll(fm1_ms);
    CHECK(stick_state() == STK_READY && stick_news() == STKN_READY && stick_list() == 0 && stick_count() == 10u);
    stick_port(0);
    CHECK(host_on == 0 && stick_state() == STK_OFF && stick_count() == 0 && !stick_port_on());
    stick_poll(fm1_ms);                                                           /* (no mount while off) */
    CHECK(stick_state() == STK_OFF);
    drive_ready = 0;
    free(img);
    printf("%s: %s\n", path, failed ? "FAILED" : "ok");
}

int main(int argc, char **argv)
{
    int i;
    for (i = 1; i < argc; i++)
        run(argv[i]);
    printf("usb_stick_test %s\n", failed ? "FAILED" : "passed");
    return failed;
}
