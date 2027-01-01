/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * Project codec fixture using a two-model registry in reverse order.
 * DSP is never run. The harness puts the generated headers in a temp dir. */
#define main hostsim_main
#include "hostsim.c"
#undef main
#define PROJ_HOST 1
#define sz_bodies ((uint8_t[2]){0})
#include "project.c"
#include <assert.h>

int main(int argc, char **argv)
{
    project_store_t in, out;
    project_t q;
    assert(argc == 3);
    for (int i=1; i<argc; i++) {
        FILE *f = fopen(argv[i], "rb");
        assert(f && fread(in.raw, 1, sizeof in, f) == sizeof in);
        fclose(f);
        int status = proj_status(&q, &in, sizeof in);
        if (i == 2) {
            assert(status == -1); /* unavailable motion instrument */
            continue;
        }
        assert(status == 1);
        assert(q.t[0].p[P_E0] == 1 && q.t[0].preset == 1); /* guzheng */
        assert(q.motion.count == 1 && q.motion.event[0].value == 0); /* erhu */
        assert(q.motion.event[0].param == (P_E0 | MOTION_LOCK));
        assert(proj_pack(&out, &q));
        assert(!memcmp(&out, &in, sizeof out));
        assert(szp_get(out.raw + SZP_IDS) == sz_ids[1]);
        assert(szp_get(out.raw + 2925) == sz_ids[0]);
    }
    puts("Reordered two-model codec fixture passed");
}
