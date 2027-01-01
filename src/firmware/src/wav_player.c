/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * USB DISK WAV reader. Only the main loop touches FatFs. Like MIDI, the audio interrupt consumes
 * a published queue and waits at an underrun. The disk's MIDI and WAV readers never run together.
 * The edit view holds the same file open for the envelope, auditions and import. */
#define WAV_RATE 22050u
#define WAV_SECONDS 7u                 /* leave the last sector free for manual slice markers */
#define WAV_COLS 212u
typedef struct { int32_t l, r; } wav_pair_t;
static struct {
    uint32_t rate, offset, frames, stride, bytes;
    uint32_t start, end;               /* edit range in source frames, end exclusive */
    uint32_t left, at, count, phase, weight;
    wav_pair_t a, b;
    uint8_t eof, open, edit, confirm, slot, engine, root;
    uint32_t scanned, wait_ms;
    uint8_t peak[WAV_COLS];
} wav;
static volatile uint32_t wav_wr, wav_rd;


static void __attribute__((noinline)) wav_mix(uint32_t n)
{
    uint32_t i, r = wav_rd, avail = wav_wr - r;
    if (n > avail)
        n = avail;
    for (i = 0; i < n; i++, r++) {
        const int16_t *p = disk_queue.pcm[r & (WAV_RING - 1u)];
        mix_l[i] += p[0];
        mix_r[i] += p[1];
    }
    RING_PUBLISH();
    wav_rd = r;
}

static void wav_stop(void)
{
    wav_running = 0;
    RING_PUBLISH();
    if (wav.open && !wav.edit) {
        mp_shut();
        wav.open = 0;
    }
}

static void wav_close(void)
{
    wav.edit = wav.confirm = 0;
    wav_stop();
}

static int wav_playing(const char *folder, const char *name)
{
    return wav_running && str_eq(folder, mp_folder) && str_eq(name, mp_name);
}

static uint32_t wav_u16(const uint8_t *p) { return p[0] | (uint32_t)p[1] << 8; }
static uint32_t wav_u32(const uint8_t *p) { return wav_u16(p) | wav_u16(p + 2) << 16; }

static int wav_read(void *dst, uint32_t n)
{
    UINT got;
    fm1_wdt_feed();
    return f_read(&mp_file, dst, n, &got) == FR_OK && got == n;
}

/* Walk bounded RIFF chunks (including odd sizes, metadata and extended fmt chunks).
 * All offsets fit in 32 bits even on exFAT. */
static const char *wav_header(void)
{
    uint8_t h[40];
    uint32_t end, pos = 12, size = 0, chunks = 0;
    if (!wav_read(h, 12) || memcmp(h, "RIFF", 4) || memcmp(h + 8, "WAVE", 4))
        return "NOT A RIFF WAV";
    end = wav_u32(h + 4);
    if (end < 4u || end > 0xFFFFFFFFu - 8u || end + 8u > f_size(&mp_file))
        return "BAD WAV SIZE";
    end += 8u;
    while (end - pos >= 8u && chunks++ < 256u) {
        uint32_t len;
        if (f_lseek(&mp_file, pos) != FR_OK || !wav_read(h, 8))
            return "WAV READ ERROR";
        pos += 8u;
        len = wav_u32(h + 4);
        if (len > end - pos)
            return "TRUNCATED WAV";
        if (!memcmp(h, "fmt ", 4)) {
            uint32_t fmt, ch, bits;
            if (len < 16u || !wav_read(h, len < 40u ? 16u : 40u))
                return "BAD WAV FORMAT";
            fmt = wav_u16(h);
            ch = wav_u16(h + 2);
            wav.rate = wav_u32(h + 4);
            bits = wav_u16(h + 14);
            if (fmt == 0xFFFEu && len >= 40u && wav_u16(h + 16) >= 22u &&
                !memcmp(h + 24, "\1\0\0\0\0\0\20\0\200\0\0\252\0\70\233\161", 16))
                fmt = 1;
            if (fmt != 1 || (bits != 8u && bits != 16u && bits != 24u))
                return "USE 8/16/24 BIT PCM";
            if (ch != 1u && ch != 2u)
                return "USE MONO OR STEREO";
            if (wav.rate < 8000u || wav.rate > 96000u)
                return "USE 8 TO 96 KHZ";
            wav.bytes = bits / 8u;
            wav.stride = wav.bytes * ch;
            if (wav_u16(h + 12) != wav.stride)
                return "BAD WAV ALIGNMENT";
        } else if (!memcmp(h, "data", 4)) {
            wav.offset = pos;
            size = len;
        }
        if (wav.stride && size) {
            if (size % wav.stride)
                return "INCOMPLETE WAV FRAME";
            wav.frames = size / wav.stride;
            return 0;
        }
        pos += len;
        if (pos < end)
            pos += len & 1u;
    }
    return "MISSING WAV AUDIO";
}

static const char *wav_open(const char *folder, const char *name, int edit)
{
    const char *err;
    wav_close();
    mp_stop(MPE_STOP);
    mp_take_why();
    memset(&wav, 0, sizeof wav);
    if (str_len(name) >= sizeof mp_name)
        return "NAME TOO LONG";
    str_cpy(mp_folder, folder, sizeof mp_folder);
    str_cpy(mp_name, name, sizeof mp_name);
    if (disk_path() || f_open(&mp_file, mp_path, FA_READ) != FR_OK)
        return "CANNOT OPEN WAV";
    mp_fopen = wav.open = 1;
    err = wav_header();
    if (err) {
        wav_close();
        return err;
    }
    wav.edit = (uint8_t)edit;
    wav.root = 60;
    for (wav.slot = 0; wav.slot < SMP_USER_SLOTS && usr_nz[wav.slot]; wav.slot++) {}
    if (wav.slot == SMP_USER_SLOTS)
        wav.slot = 0;
    wav.end = edit && wav.frames > WAV_SECONDS * wav.rate ? WAV_SECONDS * wav.rate : wav.frames;
    return 0;
}

static int wav_seek(uint32_t start, uint32_t end)
{
    wav.at = wav.count = wav.phase = wav.weight = wav.eof = 0;
    wav.left = end - start;
    return f_lseek(&mp_file, wav.offset + start * wav.stride) == FR_OK;
}

static int32_t wav_channel(const uint8_t *p)
{
    if (wav.bytes == 1u)
        return ((int32_t)p[0] - 128) * 256;
    return (int16_t)wav_u16(p + wav.bytes - 2u);
}

static int wav_frame(wav_pair_t *v)
{
    const uint8_t *p;
    if (!wav.left)
        return 0;
    if (wav.at == wav.count) {
        uint32_t n = sizeof mp_buf / wav.stride;
        if (n > wav.left)
            n = wav.left;
        wav.count = n * wav.stride;
        wav.at = 0;
        if (!wav_read(mp_buf, wav.count))
            return 0;
    }
    p = mp_buf + wav.at;
    v->l = wav_channel(p);
    v->r = wav.bytes == wav.stride ? v->l : wav_channel(p + wav.bytes);
    wav.at += wav.stride;
    wav.left--;
    return 1;
}

/* One output frame, 0 at end, -1 on disk error. Exact rational phase, linear interpolation
 * going up, integrate the input over the output interval going down (including the last
 * fractional frame). Keep products signed 32 bit even for 96 kHz material. */
static int wav_next(wav_pair_t *v, uint32_t rate)
{
    if (wav.rate == rate)
        return wav.left ? (wav_frame(v) ? 1 : -1) : 0;
    if (wav.rate < rate) {
        if (!wav.weight || wav.phase >= rate) {
            if (!wav.weight) {
                if (!wav_frame(&wav.a))
                    return -1;
            } else {
                if (wav.weight == 1u)
                    return 0;
                wav.a = wav.b;
                wav.phase -= rate;
            }
            if (wav.left) {
                if (!wav_frame(&wav.b))
                    return -1;
                wav.weight = 2;
            } else {
                wav.b = wav.a;
                wav.weight = 1;
            }
        }
        v->l = (wav.a.l * (int32_t)(rate - wav.phase) + wav.b.l * (int32_t)wav.phase) / (int32_t)rate;
        v->r = (wav.a.r * (int32_t)(rate - wav.phase) + wav.b.r * (int32_t)wav.phase) / (int32_t)rate;
        wav.phase += wav.rate;
    } else {
        uint32_t n = 0, shift = wav.rate > 65535u;
        int32_t l = 0, r = 0;
        while (n < wav.rate) {
            uint32_t part;
            if (!wav.weight) {
                if (!wav.left)
                    break;
                if (!wav_frame(&wav.a))
                    return -1;
                wav.weight = rate;
            }
            part = wav.weight < wav.rate - n ? wav.weight : wav.rate - n;
            l += (wav.a.l >> shift) * (int32_t)part;
            r += (wav.a.r >> shift) * (int32_t)part;
            wav.weight -= part;
            n += part;
        }
        if (!n)
            return 0;
        v->l = (l / (int32_t)n) * (1 + (int32_t)shift);
        v->r = (r / (int32_t)n) * (1 + (int32_t)shift);
    }
    return 1;
}

static int wav_fill(void)
{
    uint32_t w = wav_wr, room = WAV_RING - (w - wav_rd);
    while (room-- && !wav.eof) {
        wav_pair_t v;
        int rc = wav_next(&v, FS);
        if (rc < 0)
            return 0;
        if (!rc) {
            wav.eof = 1;
            break;
        }
        disk_queue.pcm[w & (WAV_RING - 1u)][0] = (int16_t)v.l;
        disk_queue.pcm[w & (WAV_RING - 1u)][1] = (int16_t)v.r;
        w++;
    }
    RING_PUBLISH();
    wav_wr = w;
    return 1;
}

static int wav_start(void)
{
    wav_rd = wav_wr = 0;
    if (!wav_seek(wav.start, wav.end) || !wav_fill()) {
        wav_close();
        return 0;
    }
    RING_PUBLISH();
    wav_running = 1;
    return 1;
}

/* Build the selected range's peak envelope in short passes, sharing the playback reader.
 * Resume at the right frame if an audition interrupted the scan. */
static int wav_peaks(void)
{
    uint32_t length = wav.end - wav.start, i;
    if (wav.scanned >= length || fm1_ms - wav.wait_ms < 100u)
        return 1;
    if (wav.left != length - wav.scanned || !wav.scanned || wav.phase || wav.weight) {
        if (!wav_seek(wav.start + wav.scanned, wav.end))
            return 0;
    }
    for (i = 0; i < 2048u && wav.scanned < length; i++) {
        wav_pair_t v;
        uint32_t col = wav.scanned * WAV_COLS / length, peak;
        if (!wav_frame(&v))
            return 0;
        int32_t mono = (v.l + v.r) >> 1;
        peak = (uint32_t)(mono < 0 ? -mono : mono) >> 8;
        if (peak > wav.peak[col])
            wav.peak[col] = (uint8_t)peak;
        wav.scanned++;
    }
    return 1;
}

static const char *wav_poll(void)
{
    if (!wav.open)
        return 0;
    if (stick_state() != STK_READY) {
        wav_close();
        return "DISK REMOVED";
    }
    if (!wav_running) {
        if (wav.edit && !wav_peaks())
            goto error;
        return 0;
    }
    if (!wav_fill())
        goto error;
    if (wav.eof && wav_rd == wav_wr) {
        if (!wav.edit && mp_repeat == MPR_FILE) {
            wav_running = 0;
            return wav_start() ? 0 : "WAV READ ERROR";
        }
        wav_stop();
        return wav.edit ? 0 : "END OF THE FILE";
    }
    return 0;
error:
    wav_close();
    return "WAV READ ERROR";
}
