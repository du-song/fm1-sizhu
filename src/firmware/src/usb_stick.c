/* SPDX-License-Identifier: GPL-3.0-only
 * USB stick files (SIZE TRIAL, not a feature yet): FatFs (firmware/fatfs, read-only) on felucca-bsp's USB host mass
 * storage (FELUCCA_USB_HOST_MSC: usb_drive_read). Included by felucca.c after the BSP's usb.c. Main loop only.
 * stick_trial is never set: it keeps a listing and a read in the image so the build measures their size. */
#if FELUCCA_USB_HOST && FELUCCA_USB_HOST_MSC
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

static FATFS stick_fs __attribute__((section(".pool")));
static FIL stick_file __attribute__((section(".pool")));
static DIR stick_dir __attribute__((section(".pool")));
static FILINFO stick_info __attribute__((section(".pool")));
static uint8_t stick_buf[512] __attribute__((aligned(4), section(".pool")));
static volatile uint8_t stick_trial;      /* (SIZE TRIAL) never set */
static volatile uint32_t stick_sink;

static void stick_poll(uint32_t now)
{
    usb_host_task(now);                   /* docs/USB_HOST.md: every pass, before usb_retry */
    if (!stick_trial)
        return;
    usb_host_switch(1);
    stick_sink = usb_host_message();
    if (f_mount(&stick_fs, "", 1) != FR_OK)
        return;
    if (f_opendir(&stick_dir, "") == FR_OK) {
        while (f_readdir(&stick_dir, &stick_info) == FR_OK && stick_info.fname[0]) {
            UINT got = 0;
            if (f_open(&stick_file, stick_info.fname, FA_READ) != FR_OK)
                continue;
            f_read(&stick_file, stick_buf, sizeof stick_buf, &got);
            f_lseek(&stick_file, (FSIZE_t)got / 2u);
            f_read(&stick_file, stick_buf, sizeof stick_buf, &got);
            stick_sink += got + (uint32_t)f_size(&stick_file) + (uint8_t)usb_drive_name()[0];
            f_close(&stick_file);
        }
        f_closedir(&stick_dir);
    }
    f_mount(0, "", 0);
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
