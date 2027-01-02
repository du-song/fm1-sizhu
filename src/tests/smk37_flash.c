/* SPDX-License-Identifier: AGPL-3.0-only */
#include <assert.h>
#include "smk_update.h"
#include "fm1_flash_policy.h"
int main(void)
{
    for (uint32_t s = 0; s < 0x100000; s += 4096) {
        int allowed = (s >= (FELUCCA_LOADER ? 0x4000 : 0xBB000) && s < 0xC0000);
        assert(!!FL_WRITE_OK(s, 4096) == allowed);
        assert(!!FL_WRITE_OK(s + 3840, 256) == allowed);
    }
    assert(!FL_WRITE_OK(0x9CFFF, 2));
    assert(!FL_WRITE_OK(0xBFFFF, 2));
    assert(!FL_WRITE_OK(0xBB000, 0xFFFFF000u));
    assert(!SMK_FLASH_ID(0) && !SMK_FLASH_ID(0xFFFFFF));
    return 0;
}
