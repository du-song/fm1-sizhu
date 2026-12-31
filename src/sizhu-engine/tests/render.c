// SPDX-License-Identifier: AGPL-3.0-only
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "sizhu.h"

static uint64_t render(const sizhu_preset *preset, sizhu_voice *voice)
{
    sizhu_init(voice);
    sizhu_note_on(voice, preset, 60, 104);
    uint64_t energy = 0;
    for (int b = 0; b < 280; b++) {
        int32_t out[SIZHU_BLOCK_FRAMES] = {0};
        if (b == 200) sizhu_note_off(voice);
        sizhu_render(voice, preset, out, 24000);
        for (unsigned j = 0; j < SIZHU_BLOCK_FRAMES; j++)
            energy += out[j] < 0 ? -(int64_t)out[j] : out[j];
    }
    assert(energy > 0);
    return energy;
}

int main(void)
{
    sizhu_preset p;
    sizhu_voice a, b;
    assert(sizhu_preset_count() == 54);
    assert(!sizhu_preset_id(54));
    assert(!sizhu_load_preset(&p, 0));
    assert(!sizhu_load_preset(&p, 4));  // Reserved.
    assert(!sizhu_load_preset(&p, UINT16_MAX));
    for (unsigned i = 0; i < sizhu_preset_count(); i++) {
        assert(sizhu_load_preset(&p, sizhu_preset_id(i)));
        assert(p.params[SIZHU_MODEL] == (int)i);
        uint64_t normal = render(&p, &a);
        assert(normal == render(&p, &b));
        p.params[SIZHU_K1] = 96;
        assert(normal != render(&p, &b));
    }
    const int variants[][3] = {{98, 97, 0}, {99, 97, 127}, {17, 16, 0}, {18, 16, 127}};
    for (unsigned i = 0; i < 4; ++i) {
        sizhu_preset base;
        assert(sizhu_load_preset(&p, variants[i][0]));
        assert(sizhu_load_preset(&base, variants[i][1]));
        assert(p.id == variants[i][0] && p.params[SIZHU_MODEL] == base.params[SIZHU_MODEL]);
        assert(strcmp(p.name, base.name) != 0);
        assert(p.params[SIZHU_K4] == variants[i][2]);
    }

    // An existing mix must survive rendering and a zero-gain voice must add silence.
    assert(sizhu_load_preset(&p, 33));
    sizhu_init(&a);
    sizhu_note_on(&a, &p, 64, 96);
    b = a;
    for (int block = 0; block < 16; ++block) {
        int32_t mono[SIZHU_BLOCK_FRAMES] = {0}, mix[SIZHU_BLOCK_FRAMES];
        for (int i = 0; i < SIZHU_BLOCK_FRAMES; ++i) mix[i] = 17;
        if (block == 12) {
            sizhu_note_off(&a);
            sizhu_note_off(&b);
        }
        int level = block >= 12 ? 0 : 24000;
        sizhu_render(&a, &p, mono, level);
        sizhu_render(&b, &p, mix, level);
        for (int i = 0; i < SIZHU_BLOCK_FRAMES; ++i) {
            assert(mix[i] == mono[i] + 17);
            if (block > 12) assert(!mono[i]);
        }
    }
    printf("Standalone: %u presets, variants, mixing and release passed at %d Hz\n",
           sizhu_preset_count(), SIZHU_SAMPLE_RATE);
}
