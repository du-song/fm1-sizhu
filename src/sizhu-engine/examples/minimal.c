/* SPDX-License-Identifier: AGPL-3.0-only
 * A single erhu note. Write signed 16-bit mono PCM to stdout. */
#include <stdio.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
#include "sizhu.h"

int main(void)
{
#ifdef _WIN32
    if (_setmode(_fileno(stdout), _O_BINARY) == -1) return 1;
#endif
    sizhu_voice voice;
    sizhu_preset patch;
    if (!sizhu_load_preset(&patch, 33)) return 1;
    patch.params[SIZHU_K3] = 96;
    sizhu_init(&voice);
    sizhu_note_on(&voice, &patch, 60, 104);
    for (int b = 0; b < 1200; ++b) {
        int32_t mix[SIZHU_BLOCK_FRAMES] = {0};
        if (b == 1000) sizhu_note_off(&voice);
        int level = b < 1000 ? 24000 : (1199-b) * 120;
        sizhu_render(&voice, &patch, mix, level);
        for (int i = 0; i < SIZHU_BLOCK_FRAMES; ++i) {
            int32_t x = mix[i];
            uint16_t pcm = (uint16_t)(x < -32768 ? -32768 : x > 32767 ? 32767 : x);
            if (putchar(pcm & 255) == EOF || putchar(pcm >> 8) == EOF) return 1;
        }
    }
    return fflush(stdout) != 0;
}
