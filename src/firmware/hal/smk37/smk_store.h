/* SPDX-License-Identifier: GPL-3.0-only
 * Never adopt foreign data on boot. Only a physical confirmation may
 * initialize the store. Commit its identity last and check it on readback. */
#pragma once
static const uint8_t smk_owner[16] = "SMK37DATASIZHU1";
static uint8_t smk_flash_known, smk_needs_init;

static int smk_owner_status(void)
{
    uint8_t tag[sizeof smk_owner];
    if (st_read(SMK_OWNER, tag, sizeof tag)) return -1;
    return memcmp(tag, smk_owner, sizeof tag) == 0;
}

static int smk_erase_checked(uint32_t off)
{
    uint8_t page[256];
    if (st_erase(off)) return -1;
    for (uint32_t i = 0; i < 4096u; i += sizeof page) {
        if (st_read(off+i, page, sizeof page)) return -1;
        for (uint32_t k = 0; k < sizeof page; ++k)
            if (page[k] != 0xFF) return -1;
    }
    return 0;
}

static int smk_initialize(void)
{
    if (!smk_flash_known || !smk_needs_init || smk_owner_status() != 0) return -1;
    if (smk_erase_checked(SMK_OWNER)) return -1;
    for (uint32_t off = FL_APP_END; off < SMK_OWNER; off += 4096u) {
        fm1_wdt_feed();
        if (smk_erase_checked(off)) return -1;
    }
    uint8_t tag[sizeof smk_owner];
    memcpy(tag, smk_owner, sizeof tag);
    if (smk_erase_checked(SMK_VBANK) || st_prog(SMK_OWNER, tag, sizeof tag) || smk_owner_status() != 1)
        return -1;
    smk_needs_init = 0;
    return 0;
}

/* Stock MIDI Suite mappings share the sample area. Release the factory
 * validity marker only on an explicitly confirmed upload, before any data. */
static int smk_release_mapping(void)
{
    uint8_t mark[8];
    if (st_read(SMK_STOCK_MARK + 4088u, mark, sizeof mark)) return -1;
    if (!memcmp(mark, "usrdata", sizeof mark)) return smk_erase_checked(SMK_STOCK_MARK);
    for (uint32_t i = 0; i < sizeof mark; ++i)
        if (mark[i] != 0xFFu) return -1;
    return 0;
}
