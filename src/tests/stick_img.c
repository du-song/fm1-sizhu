/* SPDX-License-Identifier: GPL-3.0-only
 * Stick images for tests/usb_stick_test.c: FatFs (firmware/fatfs) with writing and f_mkfs turned on, here only.
 *   stick_img fat32|exfat OUT.img
 * Built by tests/usb_stick.sh with -DFF_FS_READONLY=0 -DFF_USE_MKFS=1 -DFF_FS_MINIMIZE=0 -DFF_USE_CHMOD=1. */
#define PLAT_HOST 1
#define FF_BUF_ATTR
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../firmware/fatfs/ff.c"
#include "../firmware/fatfs/ffunicode.c"

#define SECTORS (48u * 2048u)                  /* 48 MB: FAT32 at 512-byte clusters needs more than 32 MB */
static uint8_t *disk;

DSTATUS disk_status(BYTE pdrv) { return pdrv ? STA_NOINIT : 0; }
DSTATUS disk_initialize(BYTE pdrv) { return disk_status(pdrv); }
DRESULT disk_read(BYTE pdrv, BYTE *buf, LBA_t s, UINT n)
{
    if (pdrv || s + n > SECTORS)
        return RES_PARERR;
    memcpy(buf, disk + (size_t)s * 512u, (size_t)n * 512u);
    return RES_OK;
}
DRESULT disk_write(BYTE pdrv, const BYTE *buf, LBA_t s, UINT n)
{
    if (pdrv || s + n > SECTORS)
        return RES_PARERR;
    memcpy(disk + (size_t)s * 512u, buf, (size_t)n * 512u);
    return RES_OK;
}
DRESULT disk_ioctl(BYTE pdrv, BYTE cmd, void *buf)
{
    if (pdrv)
        return RES_PARERR;
    switch (cmd) {
    case CTRL_SYNC: return RES_OK;
    case GET_SECTOR_COUNT: *(LBA_t *)buf = SECTORS; return RES_OK;
    case GET_SECTOR_SIZE: *(WORD *)buf = 512; return RES_OK;
    case GET_BLOCK_SIZE: *(DWORD *)buf = 1; return RES_OK;
    }
    return RES_PARERR;
}

static void check(FRESULT r, const char *what)
{
    if (r != FR_OK) {
        fprintf(stderr, "stick_img: %s: FatFs %d\n", what, (int)r);
        exit(1);
    }
}

static const uint8_t SMF[] = {'M', 'T', 'h', 'd', 0, 0, 0, 6, 0, 0, 0, 1, 0, 96,
                              'M', 'T', 'r', 'k', 0, 0, 0, 4, 0, 0xFF, 0x2F, 0};

static void put(const char *path, const uint8_t *data, uint32_t n)
{
    FIL f;
    UINT done;
    check(f_open(&f, path, FA_WRITE | FA_CREATE_ALWAYS), path);
    check(f_write(&f, data, n, &done), path);
    if (done != n)
        check(FR_DISK_ERR, path);
    check(f_close(&f), path);
}

int main(int argc, char **argv)
{
    static FATFS fs;
    static uint8_t work[4096], big[100000], rmid[12 + sizeof SMF];
    MKFS_PARM opt = {0};
    char name[300];
    FILE *out;
    int i;
    if (argc != 3 || (strcmp(argv[1], "fat32") && strcmp(argv[1], "exfat"))) {
        fprintf(stderr, "usage: stick_img fat32|exfat OUT.img\n");
        return 2;
    }
    disk = calloc(SECTORS, 512u);
    opt.fmt = !strcmp(argv[1], "fat32") ? FM_FAT32 : FM_EXFAT;
    opt.au_size = !strcmp(argv[1], "fat32") ? 512u : 4096u;
    check(f_mkfs("", &opt, work, sizeof work), "mkfs");
    check(f_mount(&fs, "", 1), "mount");
    put("song a.MID", SMF, sizeof SMF);
    put("Song B.mid", SMF, sizeof SMF);
    put("\xE8\x8C\x89\xE8\x8E\x89\xE8\x8A\xB1.mid", SMF, sizeof SMF);   /* 茉莉花.mid */
    put("Caf\xC3\xA9 \xC3\xA9t\xC3\xA9.mid", SMF, sizeof SMF);           /* Café été.mid: a lowercase non-ASCII letter */
    put("fake.mid", (const uint8_t *)"hello", 5);
    put("notes.txt", (const uint8_t *)"text", 4);
    put("._Song B.mid", (const uint8_t *)"AppleDouble", 11);
    put("hidden.mid", SMF, sizeof SMF);
    check(f_chmod("hidden.mid", AM_HID, AM_HID), "chmod");
    check(f_mkdir("System Volume Information"), "mkdir");
    check(f_chmod("System Volume Information", AM_HID | AM_SYS, AM_HID | AM_SYS), "chmod");
    check(f_mkdir("Zeta"), "mkdir");
    check(f_mkdir("alpha"), "mkdir");
    check(f_mkdir("alpha/deep"), "mkdir");
    put("alpha/Inner.midi", SMF, sizeof SMF);
    memcpy(rmid, "RIFF\0\0\0\0RMID", 12);
    memcpy(rmid + 12, SMF, sizeof SMF);
    put("alpha/deep/x.kar", rmid, sizeof rmid);
    check(f_mkdir("many"), "mkdir");
    for (i = 0; i < 140; i++) {
        snprintf(name, sizeof name, "many/f%03d.mid", 139 - i);   /* written in reverse: the list sorts them */
        put(name, SMF, sizeof SMF);
    }
    check(f_mkdir("long"), "mkdir");
    memset(name, 0, sizeof name);
    memcpy(name, "long/", 5);
    memset(name + 5, 'n', 200);
    memcpy(name + 205, ".mid", 4);
    put(name, SMF, sizeof SMF);
    memcpy(big, SMF, sizeof SMF);
    for (i = (int)sizeof SMF; i < (int)sizeof big; i++)
        big[i] = (uint8_t)(i * 7);
    put("big.mid", big, sizeof big);
    check(f_mount(0, "", 0), "unmount");
    out = fopen(argv[2], "wb");
    if (!out || fwrite(disk, 512u, SECTORS, out) != SECTORS || fclose(out)) {
        fprintf(stderr, "stick_img: cannot write %s\n", argv[2]);
        return 1;
    }
    printf("stick_img: %s image %s\n", argv[1], argv[2]);
    return 0;
}
