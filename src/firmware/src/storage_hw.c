/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments */
/* The firmware side of storage.c (FELUCCA_FLASH): flash reads in short IRQ-off windows so the
 * audio keeps up, erases and writes only inside the storage areas, the audio buffer silenced
 * first. The host tests (storage_test.c) provide their own st_* on a simulated NOR. */
static uint8_t flash_ok;                 /* JEDEC id matched at boot (persist_boot) */
static int st_read(uint32_t off, void *dst, uint32_t n)   /* 256-byte IRQ-off windows: audio keeps up */
{
    uint8_t *d = dst;
    while (n) {
        uint32_t k = n > 256u ? 256u : n, f = irq_save();
        int rc = FL_FAR(fl_read_ram)(off, d, k);
        irq_restore(f);
        if (rc)
            return rc;
        off += k;
        d += k;
        n -= k;
    }
    return 0;
}
static void audio_silence(void)                 /* IRQs off: the DMA would loop stale audio (buzz) */
{
    uint32_t i;
    for (i = 0; i < sizeof abuf / sizeof abuf[0]; i++)
        abuf[i] = 0;
}
#if FELUCCA_FLASH
/* the store: fm1_flash.h FL_STORE_OK, and the FM6 voice bank (fm6_vbank.c FVB_HOME, 1.4.1): one sector at 0xE7000, the first
 * of felucca-bsp's FL_XDATA1 (a firmware's own data), which Felucca uses for nothing else */
#if BOARD_SMK37
#define ST_OK(off,n) SMK_STORE_OK(off,n)
#else
#define ST_VBANK_LO 0x000E7000u
#define ST_VBANK_HI 0x000E8000u
#define ST_OK(off, n) (FL_STORE_OK(off, n) || FL_IN(off, n, ST_VBANK_LO, ST_VBANK_HI))
#endif
static int st_erase(uint32_t off)
{
    uint32_t took, f;
    int rc;
    if (!ST_OK(off, 0x1000u))
        return -8;
    f = irq_save();
    audio_silence();
#if !BOARD_SMK37
    fm1__led_lines(0);                          /* suspend multiplexed FM-1 LEDs during the erase */
#endif
    rc = FL_FAR(fl_erase4k_ram)(off, &took);
    irq_restore(f);
    return rc;                                  /* the rows again at its next pass */
}
static int st_prog(uint32_t off, const void *src, uint32_t n)
{
    if (!ST_OK(off, n))                         /* only inside the storage areas */
        return -8;
    return fl_write(off, src, n);
}
#endif
