// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Song Du

#define FM1CORE_FW_P sizhu
#define FM1CORE_FW_WEB_C "web_fm1.h"
#define FM1CORE_FW_ANIM_IDLE 1
#define FM1CORE_FW_EDITOR_C "firmware/src/editor.c"
#define FM1CORE_FW_OTA_C "firmware/bsp/chip/ota.c"
#include "fw_core.h"

// WASI malloc uses the linker's initial heap. RemoteFM1 forbids memory.grow.
void *sbrk(intptr_t increment)
{
    return increment ? (void *)-1 : (void *)(__builtin_wasm_memory_size(0) * 65536u);
}

// WASI libc probes for entropy at startup. Report the unsupported call.
#include <wasi/api.h>
int32_t __imported_wasi_snapshot_preview1_random_get(int32_t buf, int32_t n)
{
    return __WASI_ERRNO_NOSYS;
}

// RemoteFM1 draws ASCII labels. Follow the same parameter descriptors as the
// LCD so changing a preset, track or instrument also changes the four knobs.
uint32_t fm1core_labels_epoch(void)
{
    if (!web_booted || web_boot_ms)
        return 0;
    if (!ui.home || ui.layer || ui.menu || ui.confirm || name_on() || mom_down() ||
        home_levels() || TSEL->eng_req != ENGI_SIZHU)
        return 1;
    return 2u + (uint32_t)TSEL->p[P_E0] % NELEM(sz_bodies);
}

const char *fm1core_label(int32_t which)
{
    if (which < FM1P_E_K1 || which > FM1P_E_K4 || fm1core_labels_epoch() < 2)
        return NULL;
    static const struct { const char *lcd, *panel; } labels[] = {
        {SZ_TX_YAO, "TREM"}, {SZ_TX_LUN, "ROLL"}, {SZ_TX_FAN, "HARM"},
        {SZ_TX_HUA, "SLIDE"}, {SZ_TX_ROU, "VIB"}, {SZ_TX_SAO, "STRUM"},
        {SZ_TX_CHAN, "TRILL"}, {SZ_TX_TREM, "TREM"}, {SZ_TX_QI, "VIB"},
        {SZ_TX_GUA, "GLISS"}, {SZ_TX_YIN, "BEND"}, {SZ_TX_AN, "STOP"},
        {SZ_TX_JIAO, "TWIST"}, {SZ_TX_MEN, "MUTE"}, {SZ_TX_QIN, "RUAN"},
        {SZ_TX_GUN, "ROLL"}, {SZ_TX_TAN, "PICK"}, {SZ_TX_LUNY, "ROLL"},
        {SZ_TX_ZHU, "TREM"}, {SZ_TX_FZ, "FLIP"}, {SZ_TX_ZHI, "DAMP"},
        {SZ_TX_BO, "PLUCK"}, {SZ_TX_GONG, "TREM"}, {SZ_TX_YA, "PRESS"},
        {SZ_TX_TU, "TONGUE"}, {SZ_TX_SHE, "FLUTTER"}, {SZ_TX_DI, "DIZI"},
        {SZ_TX_AIR, "AIR"}, {SZ_TX_FU, "DRONE"}, {SZ_TX_HE, "HARMONY"},
        {SZ_TX_BIAN, "RIM"}, {SZ_TX_LI, "FORCE"}, {SZ_TX_DIAN, "POS"},
        {SZ_TX_BOLI, "FORCE"}, {SZ_TX_KOU, "MOUTH"}, {SZ_TX_SHEWEI, "TONGUE"},
        {SZ_TX_ZUNI, "DAMP"}, {SZ_TX_HOUYA, "PRESS"}, {SZ_TX_DIYIN, "BASS"},
    };
    int16_t *value;
    const char *lcd = home_param(which - FM1P_E_K1, &value)->label;
    for (unsigned i = 0; i < NELEM(labels); ++i)
        if (str_eq(lcd, labels[i].lcd))
            return labels[i].panel;
    return NULL;
}
