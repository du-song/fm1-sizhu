/* SPDX-License-Identifier: GPL-3.0-only
 * A USB stick's files: felucca-bsp's USB host with flutter's mass storage (FELUCCA_USB_HOST_MSC: usb_drive_read) under
 * FatFs R0.16, read-only (firmware/fatfs). Included by felucca.c after the BSP's usb.c. Main loop only.
 *
 * The port: MENU > USB PORT (ui_stick.c) asks for the host with stick_port(1). Every power-on starts the port as a
 * device and the choice is never saved, so a computer can always reach the FM-1 (updates). While the port is a host,
 * the computer sees nothing (no MIDI, no audio, no SysEx: the BSP's docs/USB_HOST.md). The FM-1 gives the port no
 * power: the stick needs an OTG cable with a charger, or a powered hub.
 *
 * The stick: mounted when the BSP says it is ready (usb_host_drive), unmounted when it goes. The BSP's message is one
 * latest value, not a queue, so the state is read again on every pass; the messages only say what to show
 * (stick_news). Each call into FatFs waits for the stick (a command takes about 1 ms; a busy stick may hold one up to
 * 3 s); the sound plays on, as the stick's packets move in USB0's interrupt or in the wait.
 *
 * The list (stick_list): one folder at a time, its folders first, then its MIDI files (.MID .MIDI .SMF .KAR), each group
 * in name order (ASCII letters without case), at most STK_MAX entries and STK_HEAP bytes of names; the others are
 * counted (stk_more). Hidden and system entries, and names that start with "." (macOS's "._" files), are left out. */
#if SIZHU_STICK
#include "../fatfs/ff.c"
#include "../fatfs/ffunicode.c"

DSTATUS disk_status(BYTE pdrv) { return pdrv || !usb_drive_sectors() ? STA_NOINIT : 0; }
DSTATUS disk_initialize(BYTE pdrv) { return disk_status(pdrv); }

DRESULT disk_read(BYTE pdrv, BYTE *buf, LBA_t sector, UINT n)
{
    if (disk_status(pdrv))
        return RES_NOTRDY;
    return usb_drive_read((uint32_t)sector, buf, n) ? RES_ERROR : RES_OK;
}

DRESULT disk_ioctl(BYTE pdrv, BYTE cmd, void *buf)
{
    if (disk_status(pdrv))
        return RES_NOTRDY;
    switch (cmd) {
    case GET_SECTOR_COUNT:
        *(LBA_t *)buf = usb_drive_sectors();
        return RES_OK;
    case GET_SECTOR_SIZE:
        *(WORD *)buf = 512;
        return RES_OK;
    case GET_BLOCK_SIZE:
        *(DWORD *)buf = 1;
        return RES_OK;
    }
    return RES_PARERR;
}

#ifndef STK_POOL                             /* (tests/usb_stick_test.c: none) */
#define STK_POOL __attribute__((section(".pool")))
#endif
#define STK_MAX 128u                         /* entries a folder's list holds */
#define STK_HEAP 6144u                       /* bytes of their names (UTF-8, each with its 0) */
#define STK_PATH 256u                        /* the folder listed, "" the top, "A/B" below */
#define STK_DIRBIT 0x8000u                   /* stk_off: the entry is a folder */

/* the stick's state (stick_state) */
enum { STK_OFF, STK_LOOKING, STK_READY, STK_NOFS };
/* what changed, for the screen (stick_news: once) */
enum { STKN_NONE, STKN_LOOKING, STKN_READY, STKN_NOFS, STKN_REFUSED, STKN_GONE, STKN_MIDI, STKN_OTHER, STKN_LOW,
       STKN_LOST };

static FATFS stk_fs STK_POOL;
static FIL stk_file STK_POOL;
static DIR stk_dir STK_POOL;
static FILINFO stk_info STK_POOL;
static char stk_heap[STK_HEAP] STK_POOL;
static uint16_t stk_off[STK_MAX] STK_POOL;   /* entry k's name at stk_heap + (stk_off[k] & ~STK_DIRBIT) */
static char stk_path[STK_PATH] STK_POOL;
static char stk_full[STK_PATH + 260u] STK_POOL;   /* a file's path, for f_open */
static uint8_t stk_buf[4096] __attribute__((aligned(4))) STK_POOL;
static char stk_after[STK_PATH] STK_POOL;   /* the last entry of the page before (stick_next) */
static uint8_t stk_want, stk_state, stk_mounted, stk_news, stk_listed, stk_bound, stk_after_dir;
static uint16_t stk_n, stk_more, stk_page, stk_used;

static int stick_port_on(void) { return stk_want; }
static int stick_state(void) { return stk_state; }
static int stick_news(void) { int n = stk_news; stk_news = STKN_NONE; return n; }
static uint32_t stick_mb(void) { return usb_drive_sectors() >> 11; }   /* its size, MB (2048 sectors) */
static const char *stick_device(void) { return usb_drive_name(); }      /* vendor and product, ASCII */
static uint32_t stick_sectors(void) { return usb_drive_sectors(); }
static void stick_counts(uint32_t *c) { usb_drive_counts(c); }            /* c[6]: the BSP's counts since found */
static void stick_timing(uint32_t *c) { usb_drive_timing(c); }            /* c[16]: packet timing, then cleared */
static uint32_t stick_trace(const uint32_t **ev) { return usb_drive_trace(ev); }   /* the last start: events */

static void stick_unmount(void)
{
    if (stk_mounted)
        f_mount(0, "", 0);
    stk_mounted = stk_listed = 0;
    stk_n = stk_more = 0;
}

/* MENU > USB PORT: 1 the port as a host for a stick, 0 a device for the computer again */
static void stick_port(int on)
{
    on = on != 0;
    if (on == stk_want)
        return;
    stk_want = (uint8_t)on;
    if (!on)
        stick_unmount();
    stk_state = on ? STK_LOOKING : STK_OFF;
    stk_news = STKN_NONE;
    usb_host_switch((uint32_t)on);
}

/* the main loop, every pass: the host's work (docs/USB_HOST.md: before usb_retry), then the stick's state */
static void stick_poll(uint32_t now)
{
    usb_host_task(now);
    switch (usb_host_message()) {
    case UH_MSG_ON: stk_news = STKN_LOOKING; break;
    case UH_MSG_NODRIVE: stk_news = STKN_REFUSED; break;   /* other sectors than 512 B, never ready, hung */
    case UH_MSG_MIDI: stk_news = STKN_MIDI; break;         /* a USB MIDI device: it plays, as MIDI IN */
    case UH_MSG_NOMIDI: stk_news = STKN_OTHER; break;      /* neither a stick nor MIDI */
    case UH_MSG_LOW: stk_news = STKN_LOW; break;           /* a low-speed device (a keyboard, a mouse) */
    case UH_MSG_LOST: if (!stk_mounted && stk_state != STK_NOFS) stk_news = STKN_LOST; break;
    }
    if (!stk_want)
        return;
    if (usb_host_drive()) {
        if (!stk_mounted && stk_state != STK_NOFS) {       /* (no FAT file system: not tried again till it goes) */
            if (f_mount(&stk_fs, "", 1) == FR_OK) {
                stk_mounted = 1;
                stk_state = STK_READY;
                stk_news = STKN_READY;
                stk_path[0] = 0;
                stk_listed = 0;
            } else {
                stk_state = STK_NOFS;
                stk_news = STKN_NOFS;
            }
        }
    } else if (stk_state == STK_READY || stk_state == STK_NOFS) {
        stick_unmount();                                    /* pulled out: its files with it */
        stk_state = STK_LOOKING;
        stk_news = STKN_GONE;
    }
}

static uint32_t stk_len(const char *s) { uint32_t n = 0; while (s[n]) n++; return n; }
static int stk_lower(int c) { return c >= 'A' && c <= 'Z' ? c + 32 : c; }

static int stk_same(const char *a, const char *b)           /* equal, ASCII letters without case */
{
    for (;; a++, b++) {
        int x = stk_lower((uint8_t)*a), y = stk_lower((uint8_t)*b);
        if (x != y)
            return 0;
        if (!x)
            return 1;
    }
}

/* the list's order: folders first, then names by ASCII letters without case, then by their bytes (< 0: a first) */
static int stk_order(uint32_t da, const char *a, uint32_t db, const char *b)
{
    const char *p = a, *q = b;
    if (da != db)
        return da ? -1 : 1;
    for (;; p++, q++) {
        int x = stk_lower((uint8_t)*p), y = stk_lower((uint8_t)*q);
        if (x != y)
            return x - y;
        if (!x)
            break;
    }
    for (;; a++, b++)
        if (*a != *b || !*a)
            return (int)(uint8_t)*a - (int)(uint8_t)*b;
}

static int stk_is_midi(const char *n)                       /* .MID .MIDI .SMF .KAR, any case */
{
    static const char *const EXT[] = {"mid", "midi", "smf", "kar"};
    const char *dot = 0;
    uint32_t i;
    for (; *n; n++)
        if (*n == '.')
            dot = n;
    if (!dot)
        return 0;
    for (i = 0; i < sizeof EXT / sizeof EXT[0]; i++)
        if (stk_same(dot + 1, EXT[i]))
            return 1;
    return 0;
}

static const char *stick_name(uint32_t k) { return k < stk_n ? stk_heap + (stk_off[k] & ~STK_DIRBIT) : ""; }
static int stick_is_dir(uint32_t k) { return k < stk_n && (stk_off[k] & STK_DIRBIT); }
static int stick_listed(void) { return stk_listed; }                     /* 1: the folder was read */
static uint32_t stick_count(void) { return stk_listed ? stk_n : 0; }
static uint32_t stick_more(void) { return stk_listed ? stk_more : 0; }   /* entries after this page */
static uint32_t stick_page(void) { return stk_page; }                    /* 0 the folder's first page */
static const char *stick_folder(void) { return stk_path; }

static void stk_drop_last(void)                             /* the last entry out, its name's bytes closed up */
{
    uint32_t off = stk_off[stk_n - 1u] & ~STK_DIRBIT, len = stk_len(stk_heap + off) + 1u, k;
    stk_n--;
    for (k = off; k + len < stk_used; k++)                  /* (to a lower address: a forward copy is safe) */
        stk_heap[k] = stk_heap[k + len];
    stk_used -= len;
    for (k = 0; k < stk_n; k++)
        if ((stk_off[k] & ~STK_DIRBIT) > off)
            stk_off[k] = (uint16_t)(stk_off[k] - len);
    stk_more++;
}

/* stk_path's folders and MIDI files after the bound (stk_bound: stk_after) into the list, the first STK_MAX of them
 * in the list's order (a later one is counted in stk_more): 0, or FatFs's FR_* (the list: what was read before it) */
static int stk_scan(void)
{
    FRESULT r;
    stk_n = stk_more = 0;
    stk_used = 0;
    stk_listed = 0;
    if (!stk_mounted)
        return FR_NOT_READY;
    r = f_opendir(&stk_dir, stk_path);
    if (r != FR_OK)
        return r;
    for (;;) {
        const char *name = stk_info.fname;
        uint32_t len, dir, at, i;
        r = f_readdir(&stk_dir, &stk_info);
        if (r != FR_OK || !name[0])
            break;
        if ((stk_info.fattrib & (AM_HID | AM_SYS)) || name[0] == '.')
            continue;
        dir = (stk_info.fattrib & AM_DIR) != 0;
        if (!dir && !stk_is_midi(name))
            continue;
        if (stk_bound && stk_order(dir, name, stk_after_dir, stk_after) <= 0)
            continue;                                       /* on a page before this one */
        len = stk_len(name) + 1u;
        while (stk_n && (stk_n >= STK_MAX || stk_used + len > STK_HEAP) &&
               stk_order(dir, name, (stk_off[stk_n - 1u] & STK_DIRBIT) != 0, stick_name(stk_n - 1u)) < 0)
            stk_drop_last();                                /* full: the last one makes room for an earlier one */
        if (stk_n >= STK_MAX || stk_used + len > STK_HEAP) {
            stk_more++;
            continue;
        }
        memcpy(stk_heap + stk_used, name, len);
        for (at = 0; at < stk_n; at++)
            if (stk_order(dir, name, (stk_off[at] & STK_DIRBIT) != 0, stick_name(at)) < 0)
                break;
        for (i = stk_n; i > at; i--)
            stk_off[i] = stk_off[i - 1u];
        stk_off[at] = (uint16_t)(stk_used | (dir ? STK_DIRBIT : 0u));
        stk_n++;
        stk_used += len;
    }
    f_closedir(&stk_dir);
    stk_listed = 1;
    return r == FR_OK ? 0 : (int)r;
}

static int stick_list(void)                                  /* the folder's first page */
{
    stk_bound = 0;
    stk_page = 0;
    return stk_scan();
}

static int stick_next(void)                                  /* the page after this one (stick_more): 0, or FR_* */
{
    const char *last;
    if (!stk_listed || !stk_more || !stk_n)
        return FR_INVALID_PARAMETER;
    last = stick_name(stk_n - 1u);
    memcpy(stk_after, last, stk_len(last) + 1u);
    stk_after_dir = (uint8_t)stick_is_dir(stk_n - 1u);
    stk_bound = 1;
    stk_page++;
    return stk_scan();
}

/* into folder k (1), or up one (stick_up: 1; 0 at the top). The caller lists it again (stick_list) */
static int stick_enter(uint32_t k)
{
    const char *n = stick_name(k);
    uint32_t a = stk_len(stk_path), b = stk_len(n);
    if (!stick_is_dir(k) || a + b + 2u > STK_PATH)
        return 0;
    if (a)
        stk_path[a++] = '/';
    memcpy(stk_path + a, n, b + 1u);
    return 1;
}

static int stick_up(void)
{
    uint32_t a = stk_len(stk_path);
    if (!a)
        return 0;
    while (a && stk_path[a - 1] != '/')
        a--;
    stk_path[a ? a - 1 : 0] = 0;
    return 1;
}

/* file k read whole, to test the stick (step 1): its bytes and the time it took. 1 a Standard MIDI File (MThd, or a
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
#else
#if FELUCCA_USB_HOST
static void stick_poll(uint32_t now) { usb_host_task(now); }
#else
static void stick_poll(uint32_t now) { (void)now; }
#endif
void fm1_usb_irq(void) { }                 /* bsp fm1_isr.S's isr_usb (the stick's); never attached here: the linker
                                            * needs a body (weak alone fails), as main.c's fm1_spi1_irq */
#endif
