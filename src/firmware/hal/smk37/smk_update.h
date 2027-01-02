/* SPDX-License-Identifier: GPL-3.0-only
 * SMK-37 V016 layout, after M. Geisler's Felucca SMK-37 port.
 * The five OTA sectors are separate from the music store.
 * Pairing, factory calibration, resources and device identity are read-only. */
#pragma once
#define FL_APP_END 0x9D000u
#define SMK_VM_END 0xC0000u
#define OTA_AREA 0xBB000u
#define OTA_AREA_LEN 0x5000u
#ifndef SMK_MODEL
#define SMK_MODEL "SMK-37 Elite"
#endif
#define OTA_REC_NAME "ota-" SMK_MODEL "_016"
#define SMK_FLASH_ID(id) ((id) == 0xEB6014u || (id) == 0x856014u || (id) == 0xB36014u)
#define SMK_OWNER 0xAF000u
#define SMK_VBANK 0xB0000u
#define SMK_SAMPLES 0xC2000u
#define SMK_STOCK_MARK 0xEA000u
_Static_assert(OTA_AREA >= FL_APP_END && OTA_AREA + OTA_AREA_LEN == SMK_VM_END, "SMK OTA outside VM");
_Static_assert(SMK_OWNER + 4096u == SMK_VBANK && SMK_VBANK + 4096u <= OTA_AREA, "SMK storage overlaps OTA");
#define SMK_STORE_OK(off,n) (FL_IN(off,n,FL_APP_END,SMK_VBANK+4096u) || FL_IN(off,n,SMK_SAMPLES,SMK_STOCK_MARK+4096u))
#if FELUCCA_LOADER
#define FL_RANGE_OK(off,n) (FL_IN(off,n,0x4000u,FL_APP_END) || FL_IN(off,n,OTA_AREA,SMK_VM_END))
#elif BOARD_SMK37 && FELUCCA_FLASH
#define FL_RANGE_OK(off,n) (SMK_STORE_OK(off,n) || FL_IN(off,n,OTA_AREA,SMK_VM_END))
#else
#define FL_RANGE_OK(off,n) FL_IN(off,n,OTA_AREA,SMK_VM_END)
#endif
