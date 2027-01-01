/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * Import one full-keyboard zone in exactly the same format as tools/sampleio.py.
 * The transport is stopped. Stage the whole clip before erasing anything, with the
 * audio ISR silenced so the delay line can serve as scratch and no old sample plays. */
_Static_assert(WAV_SECONDS * WAV_RATE / 2u <= SMP_USER_SIZE - SMP_USER_DATA - ST_SECTOR,
               "leave the manual slices sector free");
_Static_assert(sizeof dly_buf >= SMP_USER_SIZE, "WAV staging space");

static uint8_t wav_ima(int32_t x, int32_t *pred, int32_t *idx)
{
    int32_t d = x - *pred, step = IMA_STEP[*idx], delta = step >> 3;
    uint32_t code = d < 0 ? 8u : 0u, bit;
    if (d < 0)
        d = -d;
    for (bit = 4; bit; bit >>= 1, step >>= 1)
        if (d >= step) {
            d -= step;
            delta += step;
            code |= bit;
        }
    *pred = clamp(*pred + (code & 8u ? -delta : delta), -32768, 32767);
    *idx = clamp(*idx + IMA_IDX[code & 7u], 0, 88);
    return (uint8_t)code;
}

static int wav_encode(uint8_t *data, smp_user_hdr_t *h)
{
    uint32_t i, n = 0, len = str_len(mp_name);
    int32_t pred = 0, idx = 0;
    wav_pair_t v;
    int rc;
    if (!wav_seek(wav.start, wav.end))
        return 0;
    while ((rc = wav_next(&v, WAV_RATE)) > 0) {
        uint8_t code = wav_ima((v.l + v.r) >> 1, &pred, &idx);
        if (n >= WAV_SECONDS * WAV_RATE)
            return 0;
        if (n & 1u)
            data[n / 2u] |= (uint8_t)(code << 4);
        else
            data[n / 2u] = code;
        n++;
    }
    if (rc || !n)
        return 0;
    h->magic = SMP_USER_MAGIC;
    h->version = h->nz = 1;
    for (i = 0; i < sizeof h->name && i + 4u < len; i++) {
        uint8_t c = (uint8_t)mp_name[i];
        h->name[i] = c >= 32 && c < 127 ? (char)c : '_';
    }
    h->data_len = (n + 1u) / 2u;
    h->crc = st_crc32(data, h->data_len);
    h->zone[0] = (smp_zone_t){.n = n, .le = n - 1u, .rate = 32768, .root16 = (int16_t)(wav.root * 16), .hi = 127};
    return 1;
}

static int wav_commit(uint32_t k, const uint8_t *data, const smp_user_hdr_t *h)
{
    uint32_t base = SMP_USER_BASE + k * SMP_USER_SIZE, off, i, j;
    /* A voice's old read position can be past the new end even on another track. */
    for (i = 0; i < NTRK; i++)
        if (ENGINES[eng_idx(trk[i].engine)]->sampled || trk[i].engine == ENGI_GRAIN)
            for (j = 0; j < NVOICE; j++)
                trk[i].v[j].active = 0;
    usr_nz[k] = 0;
    for (off = 0; off < SMP_USER_DATA + h->data_len; off += ST_SECTOR) {
        fm1_wdt_feed();
        if (st_erase(base + off))
            return 0;
    }
    for (off = 0; off < h->data_len; off += 256u) {
        uint32_t size = h->data_len - off;
        fm1_wdt_feed();
        if (st_prog(base + SMP_USER_DATA + off, data + off, size > 256u ? 256u : size))
            return 0;
    }
    /* The header makes a slot visible on boot. Write its first page last. */
    if (st_crc32(smp_user_xip(k) + SMP_USER_DATA, h->data_len) != h->crc ||
        st_prog(base + 256u, (const uint8_t *)h + 256u, sizeof *h - 256u) ||
        st_prog(base, h, 256u))
        return 0;
    return !memcmp(smp_user_xip(k), h, sizeof *h);
}

static const char *wav_import(void)
{
    smp_user_hdr_t h = {0};
    uint8_t *data = (uint8_t *)dly_buf;
    uint32_t k = wav.slot;
    const char *err = 0;
    if (!flash_ok || k >= SMP_USER_SLOTS)
        return "FLASH UNAVAILABLE";
    if (!wav.edit || !wav.open || wav.end <= wav.start || wav.end > wav.frames ||
        wav.end - wav.start > WAV_SECONDS * wav.rate || (usr_nz[k] && !wav.confirm))
        return "CHECK WAV SELECTION";
    if (transport_busy())
        return "STOP TO IMPORT";
    wav_staging = 1;
    RING_PUBLISH();
    if (!wav_encode(data, &h)) {
        err = "WAV READ ERROR";
    } else {
        int saved = wav_commit(k, data, &h);
        smp_user_scan(k);
        if (!saved || !usr_nz[k])
            err = "SAMPLE WRITE FAILED";
    }
    memset(dly_buf, 0, sizeof dly_buf);
    fx.dly_lp = 0;
    RING_PUBLISH();
    wav_staging = 0;
    return err;
}
