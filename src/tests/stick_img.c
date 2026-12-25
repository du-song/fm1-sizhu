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

/* the player's files (firmware/src/midi_player.c; tests/ui_test.c test_stick_player): in Zeta, played in this order */
static uint8_t smf[4096];
static uint32_t smf_n;
static void smf_hdr(uint32_t fmt, uint32_t ntrk, uint32_t div)
{
    const uint8_t h[14] = {'M', 'T', 'h', 'd', 0, 0, 0, 6, 0, (uint8_t)fmt, 0, (uint8_t)ntrk, (uint8_t)(div >> 8), (uint8_t)div};
    memcpy(smf, h, sizeof h);
    smf_n = sizeof h;
}
static void smf_trk(const uint8_t *ev, uint32_t n, uint32_t claim)   /* an MTrk; claim: its length said (0: n) */
{
    uint32_t len = claim ? claim : n;
    const uint8_t h[8] = {'M', 'T', 'r', 'k', (uint8_t)(len >> 24), (uint8_t)(len >> 16), (uint8_t)(len >> 8), (uint8_t)len};
    memcpy(smf + smf_n, h, 8);
    memcpy(smf + smf_n + 8, ev, n);
    smf_n += 8u + n;
}
static void player_files(void)
{
    /* a: format 0, 96 a quarter; 120 BPM then 240 at tick 192; running status, a note-on with velocity 0 as its off */
    static const uint8_t A[] = {0, 0xFF, 0x51, 3, 0x07, 0xA1, 0x20, 0, 0xC0, 73, 0, 0x90, 72, 100, 96, 72, 0, 0, 74, 80,
                                96, 0x80, 74, 0, 0, 0xFF, 0x51, 3, 0x03, 0xD0, 0x90, 0, 0x90, 76, 100, 96, 0x80, 76, 64,
                                0, 0xFF, 0x2F, 0};
    /* b: format 1, 480 a quarter, 60 BPM in its own track; channel 2: the pedal, a bend, RPN 0 to 12 semitones;
     * channel 10: three GM drums */
    static const uint8_t B0[] = {0, 0xFF, 0x51, 3, 0x0F, 0x42, 0x40, 0, 0xFF, 0x2F, 0};
    static const uint8_t B1[] = {0, 0xC1, 0, 0, 0x91, 60, 100, 0, 0xB1, 64, 127, 0x83, 0x60, 0x81, 60, 0, 0, 0xE1, 0, 0x60,
                                 0x83, 0x60, 0xB1, 64, 0, 0, 0xB1, 101, 0, 0, 0xB1, 100, 0, 0, 0xB1, 6, 12, 0, 0xE1, 0x7F, 0x7F,
                                 0, 0xFF, 0x2F, 0};
    static const uint8_t B2[] = {0, 0x99, 36, 100, 0x83, 0x60, 0x99, 38, 100, 0x83, 0x60, 0x99, 42, 100, 0, 0x89, 42, 0,
                                 0, 0xFF, 0x2F, 0};
    /* c: format 0, 2/4, no programs: channels 1..6 with 1..6 notes, channel 10 with 2; channel 4 a line, 5 low,
     * 6 chords */
    static const uint8_t C[] = {0, 0xFF, 0x58, 4, 2, 2, 24, 8, 0, 0x90, 60, 90,
                                0, 0x91, 62, 90, 0, 62, 90,
                                0, 0x92, 64, 90, 0, 64, 90, 0, 64, 90,
                                0, 0x93, 60, 90, 24, 62, 90, 24, 64, 90, 24, 65, 90,
                                0, 0x94, 40, 90, 24, 41, 90, 24, 43, 90, 24, 45, 90, 24, 47, 90,
                                0, 0x95, 60, 90, 0, 64, 90, 24, 62, 90, 0, 65, 90, 24, 64, 90, 0, 67, 90,
                                0, 0x99, 35, 90, 0, 81, 90,
                                96, 0xFF, 0x2F, 0};
    /* d: cut short: its MTrk says 100 bytes, 12 are there, a note left on */
    static const uint8_t D[] = {0, 0x90, 60, 100, 96, 0x80, 60, 0, 0, 0x90, 62, 100};
    uint8_t riff[600];
    uint32_t n;
    check(f_mkdir("Zeta/play"), "mkdir");
    smf_hdr(0, 1, 96), smf_trk(A, sizeof A, 0);
    put("Zeta/play/a tempo.mid", smf, smf_n);
    memcpy(riff, "RIFF\0\0\0\0RMIDdata", 16);           /* i: a as a RIFF RMID, after a chunk to pass over */
    n = smf_n;
    memcpy(riff + 12, "LIST\x03\0\0\0abc\0", 12);       /* (odd length: a pad byte) */
    memcpy(riff + 24, "data", 4);
    riff[28] = (uint8_t)n, riff[29] = (uint8_t)(n >> 8), riff[30] = 0, riff[31] = 0;
    memcpy(riff + 32, smf, n);
    n += 32u;
    riff[4] = (uint8_t)(n - 8u), riff[5] = (uint8_t)((n - 8u) >> 8);
    put("Zeta/play/i riff.kar", riff, n);
    smf_hdr(1, 3, 480), smf_trk(B0, sizeof B0, 0), smf_trk(B1, sizeof B1, 0), smf_trk(B2, sizeof B2, 0);
    put("Zeta/play/b multi.mid", smf, smf_n);
    smf_hdr(0, 1, 96), smf_trk(C, sizeof C, 0);
    put("Zeta/play/c many.mid", smf, smf_n);
    smf_hdr(0, 1, 96), smf_trk(D, sizeof D, 100);
    put("Zeta/play/d cut.mid", smf, smf_n);
    smf_hdr(2, 1, 96), smf_trk(A, sizeof A, 0);
    put("Zeta/play/e format2.mid", smf, smf_n);
    smf_hdr(0, 1, 0xE728), smf_trk(A, sizeof A, 0);
    put("Zeta/play/f smpte.mid", smf, smf_n);
    put("Zeta/play/g fake.mid", (const uint8_t *)"hello, not a MIDI file", 22);
    put("Zeta/play/h empty.mid", SMF, sizeof SMF);
}

/* Zeta/dense: more events at one tick than the player's queue holds. Zeta/names: 112 names too long for one page,
 * and a short one that sorts last */
static void crowded_files(void)
{
    static uint8_t ev[2600];
    char name[160];
    uint32_t n = 0, i;
    check(f_mkdir("Zeta/dense"), "mkdir");
    for (i = 0; i < 601u; i++) {                /* 300 notes on and off at tick 0, one more a quarter later */
        ev[n++] = i == 600u ? 96 : 0;
        ev[n++] = i & 1u ? 0x80 : 0x90;
        ev[n++] = 60;
        ev[n++] = 100;
    }
    memcpy(ev + n, "\x30\x80\x3C\0\0\xFF\x2F\0", 8);
    smf_hdr(0, 1, 96), smf_trk(ev, n + 8u, 0);
    put("Zeta/dense/dense.mid", smf, smf_n);
    check(f_mkdir("Zeta/names"), "mkdir");
    for (i = 0; i < 110u; i++) {
        snprintf(name, sizeof name, "Zeta/names/a%03u%049d.mid", i, 0);
        put(name, SMF, sizeof SMF);
    }
    snprintf(name, sizeof name, "Zeta/names/y%076d.mid", 0);
    put(name, SMF, sizeof SMF);
    put("Zeta/names/z.mid", SMF, sizeof SMF);
}

/* the patterns with a file (tests/ui_test.c test_stick_lead): in Zeta/lead, format 0, 96 a quarter, channel 1 a note
 * on each quarter (an eighth long); each event (tick, bytes) sorted by tick into one MTrk */
static struct { uint32_t tick; uint8_t b[7], n; } lev[512];
static uint32_t lev_n;
static void lev_put(uint32_t tick, uint32_t n, uint8_t b0, uint8_t b1, uint8_t b2, uint8_t b3, uint8_t b4, uint8_t b5,
                    uint8_t b6)
{
    const uint8_t b[7] = {b0, b1, b2, b3, b4, b5, b6};
    lev[lev_n].tick = tick;
    lev[lev_n].n = (uint8_t)n;
    memcpy(lev[lev_n].b, b, n);
    lev_n++;
}
static void lev_tempo(uint32_t tick, uint32_t us) { lev_put(tick, 6, 0xFF, 0x51, 3, (uint8_t)(us >> 16), (uint8_t)(us >> 8), (uint8_t)us, 0); }
static void lev_file(const char *path, uint32_t quarters, int drums)
{
    static uint8_t ev[4000];
    uint32_t q, i, j, n = 0, at = 0;
    lev_put(0, 2, 0xC0, 73, 0, 0, 0, 0, 0);       /* (flute: dizi) */
    for (q = 0; q < quarters; q++) {
        lev_put(q * 96u, 3, 0x90, (uint8_t)(60u + q % 12u), 100, 0, 0, 0, 0);
        lev_put(q * 96u + 48u, 3, 0x80, (uint8_t)(60u + q % 12u), 0, 0, 0, 0, 0);
        if (drums)
            lev_put(q * 96u, 3, 0x99, 36, 100, 0, 0, 0, 0);
    }
    lev_put(quarters * 96u, 3, 0xFF, 0x2F, 0, 0, 0, 0, 0);
    for (i = 1; i < lev_n; i++)                 /* (by tick, in the order put on a tie) */
        for (j = i; j && lev[j - 1u].tick > lev[j].tick; j--) {
            lev[sizeof lev / sizeof lev[0] - 1u] = lev[j];
            lev[j] = lev[j - 1u];
            lev[j - 1u] = lev[sizeof lev / sizeof lev[0] - 1u];
        }
    for (i = 0; i < lev_n; i++) {
        uint32_t d = lev[i].tick - at, k = 0;
        uint8_t v[5];
        at = lev[i].tick;
        v[k++] = (uint8_t)(d & 0x7Fu);
        while (d >>= 7)
            v[k++] = (uint8_t)(0x80u | (d & 0x7Fu));
        while (k)
            ev[n++] = v[--k];
        memcpy(ev + n, lev[i].b, lev[i].n);
        n += lev[i].n;
    }
    smf_hdr(0, 1, 96), smf_trk(ev, n, 0);
    put(path, smf, smf_n);
    lev_n = 0;
}
static void lead_files(void)
{
    check(f_mkdir("Zeta/lead"), "mkdir");
    lev_tempo(0, 468750);                       /* a: 128 BPM (a quarter of 20671.875 samples), 4/4, the drums */
    lev_put(0, 7, 0xFF, 0x58, 4, 4, 2, 24, 8);
    lev_file("Zeta/lead/a steady.mid", 64, 1);
    lev_tempo(0, 600000);                       /* b: 100 BPM, 150 on beat 8, 90 in beat 12, 120 in beat 16 */
    lev_tempo(8u * 96u, 400000);
    lev_tempo(12u * 96u + 48u, 666667);
    lev_tempo(16u * 96u + 24u, 500000);
    lev_file("Zeta/lead/b tempo.mid", 24, 0);
    lev_file("Zeta/lead/c short.mid", 8, 0);    /* c: two bars at 120 BPM (no tempo: the default) */
}

/* WAV fixtures include an odd-sized padded metadata chunk before the audio. */
static void wav_file(const char *path, uint32_t rate, uint32_t bytes, uint32_t channels, uint32_t n)
{
    uint32_t stride = bytes * channels, size = n * stride, i, j;
    uint8_t *b = calloc(54 + size + (size & 1u), 1);
    memcpy(b, "RIFF", 4);
    st_32(b + 4, 46 + size + (size & 1u));
    memcpy(b + 8, "WAVEfmt ", 8);
    st_32(b + 16, 16);
    st_16(b + 20, 1);
    st_16(b + 22, channels);
    st_32(b + 24, rate);
    st_32(b + 28, rate * stride);
    st_16(b + 32, stride);
    st_16(b + 34, 8 * bytes);
    memcpy(b + 36, "JUNK\1\0\0\0x\0data", 14);
    st_32(b + 50, size);
    for (i = 0; i < n; i++) {
        int32_t x = (i % 80u < 40u ? 1 : -1) * (int32_t)(4096u + i % 20000u);
        for (j = 0; j < channels; j++) {
            uint8_t *p = b + 54 + i * stride + j * bytes;
            int32_t v = j ? x / 2 : x;
            if (bytes == 1u)
                *p = (uint8_t)(128 + (v >> 8));
            else
                st_16(p + bytes - 2u, (uint16_t)v);
        }
    }
    put(path, b, 54 + size + (size & 1u));
    free(b);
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
    player_files();
    crowded_files();
    lead_files();
    check(f_mkdir("Zeta/wav"), "mkdir");
    wav_file("Zeta/wav/voice.WaV", 44100, 2, 2, 8 * 44100);
    wav_file("Zeta/wav/drums.wav", 11025, 1, 1, 11025);
    wav_file("Zeta/wav/texture.WAV", 48000, 3, 2, 48000);
    wav_file("Zeta/wav/high.wav", 96000, 3, 1, 96000);
    wav_file("Zeta/wav/unsupported.wav", 48000, 4, 1, 16);
    put("Zeta/wav/broken.wav", (const uint8_t *)"RIFF\377\377\377\377WAVE", 12);
    put("Zeta/wav/beat.mid", SMF, sizeof SMF);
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
