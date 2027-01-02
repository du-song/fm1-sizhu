/* SPDX-License-Identifier: GPL-3.0-only
 * SMK-37 Elite V016 layout, after M. Geisler's Felucca SMK-37 port.
 * The application stages updates only. The loader replaces the application
 * and retires validated VM records. Neither can write the boot head, BTIF,
 * trim, user flash, stock resources or device identity. */
#pragma once
#define FL_APP_END 0x9D000u
#define SMK_VM_END 0xC0000u
#define OTA_AREA 0xBB000u
#define OTA_AREA_LEN 0x5000u
#define OTA_REC_NAME "ota-SMK-37 Elite_016"
#define SMK_FLASH_ID(id) ((id) == 0xEB6014u || (id) == 0x856014u || (id) == 0xB36014u)
_Static_assert(OTA_AREA >= FL_APP_END && OTA_AREA + OTA_AREA_LEN == SMK_VM_END, "Elite OTA outside VM");
#if FELUCCA_LOADER
#define FL_RANGE_OK(off,n) (FL_IN(off,n,0x4000u,FL_APP_END) || FL_IN(off,n,FL_APP_END,SMK_VM_END))
#else
#define FL_RANGE_OK(off,n) FL_IN(off,n,OTA_AREA,SMK_VM_END)
#endif
