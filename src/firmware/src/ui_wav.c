/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * USB DISK > EDIT on a WAV. The waveform spans the selected clip. SELECT slides
 * the window in seconds. K1 and K2 trim in hundredths, K3 and K4 set slot and engine. */
static const uint8_t WAV_ENGINES[] = {ENGI_SAMPLE,
#if FELUCCA_SLICE
                                      ENGI_SLICE,
#endif
                                      ENGI_GRAIN};
#if FELUCCA_FLASH || SIZHU_STICK_TEST
static const char *wav_import(void);
#endif

static int su_wav_edit(void)
{
    uint32_t entry;
    const char *err = 0;
    if (wav.edit) {
        wav.confirm = 0;
        if (wav_running)
            wav_stop();
        else if (!wav_start())
            err = "WAV READ ERROR";
    } else {
        if (!su_listing() || su_kind(su.cur, &entry) != SUR_FILE || !stk_is_wav(stick_name(entry)))
            return 0;
        err = wav_open(stick_folder(), stick_name(entry), 1);
    }
    str_cpy(su.result, err ? err : "", sizeof su.result);
    ui.force = 1;
    return 1;
}

static uint32_t su_wav_move(uint32_t pos, int32_t s, uint32_t step, uint32_t lo, uint32_t hi)
{
    uint32_t amount = (uint32_t)(s < 0 ? -s : s) * step;
    if (s < 0)
        return amount < pos - lo ? pos - amount : lo;
    return amount < hi - pos ? pos + amount : hi;
}

static void su_wav_turn(uint32_t k, int32_t s)
{
    uint32_t span = wav.end - wav.start, max = WAV_SECONDS * wav.rate;
    uint32_t step = wav.rate / 100u;
    wav.confirm = 0;
    ui.force = 1;
    switch (k) {
    case 2: wav.slot = (uint8_t)clamp((int32_t)wav.slot + s, 0, SMP_USER_SLOTS - 1); return;
    case 3: wav.engine = (uint8_t)clamp((int32_t)wav.engine + s, 0, NELEM(WAV_ENGINES) - 1); return;
    case 4: wav.root = (uint8_t)clamp((int32_t)wav.root + s, 0, 127); return;
    }
    wav_stop();
    if (k < 2u) {
        int32_t ticks = accel(EN_K1 + k, s, 700);
        uint32_t min = span < step ? span : step;
        if (!k) {
            wav.start = su_wav_move(wav.start, ticks, step, wav.end > max ? wav.end - max : 0u, wav.end - min);
        } else {
            uint32_t room = wav.frames - wav.start;
            wav.end = su_wav_move(wav.end, ticks, step, wav.start + min, wav.start + (room < max ? room : max));
        }
    } else {
        wav.start = su_wav_move(wav.start, s, wav.rate, 0, wav.frames - span);
        wav.end = wav.start + span;
    }
    wav.scanned = 0;
    memset(wav.peak, 0, sizeof wav.peak);
    wav.wait_ms = fm1_ms;
}

static void su_wav_input(int32_t s, uint32_t up, uint32_t dn)
{
    if (s)
        su_wav_turn(5, s);
    if (!up && !dn)
        return;
    ui.force = 1;
    wav_stop();
    if (dn) {
        if (wav.confirm)
            wav.confirm = 0;
        else
            wav_close();
        return;
    }
    if (s)
        return;
    if (transport_busy()) {
        wav.confirm = 0;
        ui_message("STOP TO IMPORT");
        return;
    }
#if FELUCCA_FLASH || SIZHU_STICK_TEST
    if (usr_nz[wav.slot] && !wav.confirm) {
        wav.confirm = 1;
        return;
    }
    {
        uint32_t e = WAV_ENGINES[wav.engine], slot = wav.slot;
        const char *err;
        cv_begin(240, 36, T_BG);
        cv_text_in(0, 10, 240, &AF_S, "IMPORTING WAV...", T_TEXT, T_BG);
        cv_blit(0, SU_SPLIT);
        err = wav_import();
        wav_close();
        if (err) {
            str_cpy(su.result, err, sizeof su.result);
            return;
        }
        load_begin(TSEL, UNDO_SOUND);
        set_engine(e);
        TSEL->p[P_E0] = (int16_t)(slot + (e == ENGI_SLICE ? 1u : SMP_NSETS));
#if FELUCCA_SLICE
        if (e == ENGI_SLICE)
            TSEL->p[P_E1] = SLC_DIV_AUTO;
#endif
        load_end(TSEL);
        sync_reload = 1;
        str_cpy(su.result, "LOADED USR", sizeof su.result);
        su_cat_int(su.result, sizeof su.result, slot + 1u);
        su_cat(su.result, sizeof su.result, "  ");
        su_cat(su.result, sizeof su.result, ENGINES[e]->name);
        su_cat(su.result, sizeof su.result, "  T");
        su_cat_int(su.result, sizeof su.result, song.sel + 1u);
    }
#else
    ui_message("FLASH UNAVAILABLE");
#endif
}

static void su_wav_draw(void)
{
    uint32_t i, pass, slot = wav.slot;
    char b[48], t[16];
    for (pass = 0; pass < 2; pass++) {
        int32_t top = pass ? SU_SPLIT : H_HEAD;
        cv_begin(240, pass ? Y_FOOT - SU_SPLIT : SU_SPLIT - H_HEAD, T_BG);
        cv_oy = -top;
        if (!pass) {
            stick_show(mp_name, b, sizeof b);
            cv_free_text(14, 27, &AF_S, b, T_TEXT, T_BG, 212);
            fmt_int(b, (int32_t)wav.rate);
            su_cat(b, sizeof b, " HZ   ");
            su_cat_int(b, sizeof b, wav.bytes * 8u);
            su_cat(b, sizeof b, wav.stride == wav.bytes ? " BIT   MONO" : " BIT   STEREO");
            cv_free_text(14, 44, &AF_S, b, T_MID, T_BG, 212);
            cv_rect(12, 63, 216, 39, T_SURF);
            for (i = 0; i < WAV_COLS; i++) {
                int32_t h = (int32_t)wav.peak[i] * 18 / 128;
                cv_rect(14 + (int32_t)i, 82 - h, 1, 1 + 2 * h, h ? T_THEME : T_MID);
            }
            if (wav_running) {
                uint32_t total = mp_muldiv(wav.end - wav.start, FS, wav.rate);
                uint32_t x = mp_muldiv(wav_rd, WAV_COLS - 1u, total ? total : 1u);
                cv_rect(14 + (int32_t)x, 63, 2, 39, T_TEXT);
            }
            for (i = 0; i < 2u; i++) {
                str_cpy(b, i ? "K2  " : "K1  ", sizeof b);
                fmt_fix(t, (int32_t)mp_muldiv(i ? wav.end : wav.start, 100, wav.rate), 2);
                if (t[0] == '.')
                    su_cat(b, sizeof b, "0");
                su_cat(b, sizeof b, t);
                su_cat(b, sizeof b, "s");
                cv_free_text(i ? 124 : 14, 105, &AF_S, b, T_TEXT, T_BG, 104);
            }
            str_cpy(b, "K3  USR", sizeof b);
            su_cat_int(b, sizeof b, slot + 1u);
            su_cat(b, sizeof b, usr_nz[slot] ? " *" : "");
            cv_free_text(14, 125, &AF_S, b, T_TEXT, T_BG, 106);
            str_cpy(b, "K4  ", sizeof b);
            su_cat(b, sizeof b, ENGINES[WAV_ENGINES[wav.engine]]->name);
            cv_free_text(124, 125, &AF_S, b, T_TEXT, T_BG, 104);
        } else {
            khint_t keys[] = {{KC_OCTDN, "BACK"}, {KC_EDIT, wav_running ? "STOP" : "PLAY"}, {KC_OCTUP, "LOAD"}};
            if (wav.confirm) {
                const smp_user_hdr_t *h = (const smp_user_hdr_t *)smp_user_xip(slot);
                str_cpy(b, "REPLACE USR", sizeof b);
                su_cat_int(b, sizeof b, slot + 1u);
                su_cat(b, sizeof b, "?  ");
                for (i = 0; i < 8u && h->name[i]; i++)
                    t[i] = h->name[i] >= 32 && h->name[i] < 127 ? h->name[i] : '?';
                t[i] = 0;
                su_cat(b, sizeof b, t);
                cv_free_text(14, 153, &AF_S, b, T_THEME, T_BG, 212);
                keys[0].act = "CANCEL";
                keys[1] = (khint_t){KC_OCTUP, "REPLACE"};
            } else {
                note_name(t, wav.root);
                str_cpy(b, "PRESETS  ROOT ", sizeof b);
                su_cat(b, sizeof b, t);
                cv_free_text(14, 148, &AF_S, b, T_MID, T_BG, 212);
                cv_free_text(14, 164, &AF_S, "SELECT  MOVE BY 1 SEC", T_MID, T_BG, 212);
            }
            cv_key_row(8, 232, SU_KEYS_Y, keys, wav.confirm ? 2u : 3u, 7u, T_BG);
        }
        cv_oy = 0;
        cv_blit(0, (uint32_t)top);
    }
}
