/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du */
#define main hostsim_main
#include "hostsim.c"
#undef main
#define PROJ_HOST 1
#include "../firmware/src/project.c"
#include <assert.h>

static void sign_record(project_store_t *rec)
{
    uint32_t hash = proj_hash(rec->raw, PROJ_STORE_SIZE-4);
    memcpy(rec->raw+PROJ_STORE_SIZE-4, &hash, 4);
}

int main(int argc, char **argv)
{
    project_t src = {0}, dst;
    project_store_t store, copy;
    if (argc == 2 && !strcmp(argv[1],"--controls")) {
        for (unsigned s=0; s<NELEM(sz_ids); s++) {
            trk[0].p[P_E0] = s;
            printf("%u", sz_ids[s]);
            for (unsigned k=4; k<8; k++) {
                const unsigned char *label = (const unsigned char *)sz_desc(trk,k)->label;
                putchar(' ');
                while (*label) printf("%02x", *label++);
            }
            putchar('\n');
        }
        return 0;
    }
    unsigned inst_off = 68 + P_E0;
    src.parts = NPART;
    src.phys = PROJ_PHYS;
    chain_defaults(&src.chain);
    assert(proj_pack(&store, &src) && !memcmp(store.raw, "SZP1", 4));
    assert(store.raw[65] == 0 && store.raw[67] == 0);
    assert(proj_import(&dst, &store, sizeof store));
    src.t[0].engine = ENGI_SIZHU;
    src.motion.count = 3;
    src.motion.event[0] = (motion_event_t){0, P_E0 | MOTION_LOCK, 35};
    src.motion.event[1] = (motion_event_t){1, P_E0, 19};
    src.motion.event[2] = (motion_event_t){64, P_E0, 75};  /* ANALOG */
    for (unsigned s=0; s<NELEM(sz_ids); s++) {
        src.t[0].p[P_E0] = s;
        src.t[0].preset = (s+1) % NELEM(sz_ids);
        assert(proj_pack(&store, &src) && !memcmp(store.raw, "SZP1", 4));
        assert(store.raw[inst_off] == 64 && !store.raw[183]);
        assert(szp_get(store.raw + SZP_IDS) == sz_ids[s]);
        assert(szp_get(store.raw + SZP_IDS+2) == sz_ids[src.t[0].preset]);
        assert(store.raw[SZP_DIRECT] == 3 && store.raw[SZP_LOCK] == 1);
        assert(szp_get(store.raw+2925) == sz_ids[35]);
        assert(proj_import(&dst, &store, sizeof store));
        assert(dst.t[0].p[P_E0]==s && dst.t[0].preset==src.t[0].preset);
        assert(!memcmp(&src.motion, &dst.motion, sizeof src.motion));
    }
    /* Every case has a valid checksum. None may masquerade as an empty slot. */
    unsigned changes[][2] = {
        {SZP_IDS,3}, {SZP_IDS,0}, {SZP_IDS+4,1}, {65,1}, {67,1}, {66,113},
        {2925,3}, {2926,255}, {2920,129}, {SZP_DIRECT,7}, {SZP_DIRECT+15,128},
        {SZP_LOCK,5}, {SZP_REV,2}, {SZP_REV+1,0}, {182,16},
        {SZP_UTAG,1}, {SZP_USER+3,UP_SLOTS+1},
        {SZP_TEMPER,TEMPER_N}, {SZP_TONIC,1}, {SZP_SPARE,1}, {PROJ_NAME_OFF-1,1}
    };
    for (unsigned i=0; i<NELEM(changes); i++) {
        copy = store;
        copy.raw[changes[i][0]] = changes[i][1];
        sign_record(&copy);
        assert(proj_status(&dst,&copy,sizeof copy) == -1);
    }
    copy = store;
    copy.raw[SZP_DIRECT] = 2; copy.raw[SZP_LOCK] = 0;
    copy.raw[2925] = P_E0;
    sign_record(&copy);
    assert(proj_status(&dst,&copy,sizeof copy) == -1);
    copy = store;
    szp_put(copy.raw + SZP_IDS+2, 65535);
    sign_record(&copy);
    assert(proj_import(&dst,&copy,sizeof copy) && dst.t[0].preset == src.t[0].p[P_E0]);
    for (unsigned t=0; t<4; t++)
        for (unsigned i=0; i<128; i++) src.fm6[t][i] = (i+31*t) % 128;
    src.t[1].engine = ENGI_SIZHU;
    src.motion.count = MOTION_MAX;
    for (unsigned mix=0; mix<2; mix++) {
        for (unsigned i=0; i<MOTION_MAX; i++) {
            unsigned id = mix && i%3==0 ? P_PAN : P_E0;
            src.motion.event[i] = (motion_event_t){i,id | ((i&1) ? MOTION_LOCK : 0),i%NELEM(sz_ids)};
        }
        assert(proj_pack(&store,&src) && proj_import(&dst,&store,sizeof store));
        assert(!memcmp(src.fm6,dst.fm6,sizeof src.fm6));
        assert(!memcmp(&src.motion,&dst.motion,sizeof src.motion));
        assert(proj_pack(&copy,&dst) && !memcmp(&store,&copy,sizeof copy));
    }
    src.fm6[3][127] = 128;
    assert(!proj_pack(&store,&src));
    src.fm6[3][127] = 127;
    src.motion.count = 0;
    assert(proj_pack(&store, &src));
    memcpy(store.raw,"ANUF",4);
    store.raw[65] = 0;
    /* Argo SWARM wave values 0..3 used to be accepted as SiZhu.
     * All untagged slots need source confirmation, even a plain ANALOG. */
    for (unsigned s=0; s<NELEM(sz_ids); s++) {
        store.raw[inst_off] = 64+s;
        sign_record(&store);
        assert(proj_status(&dst, &store, sizeof store) == -1);
    }
    for (unsigned e=0; e<NENGINES; e++) {
        store.raw[68+P_COUNT] = e;
        sign_record(&store);
        assert(!proj_import(&dst, &store, sizeof store));
    }
    store.raw[65] = 1;
    sign_record(&store);
    assert(!proj_import(&dst, &store, sizeof store));
    src.t[0].p[P_E0] = NELEM(sz_ids);
    assert(!proj_pack(&store, &src));
    src.t[0].p[P_E0] = 1;
    src.t[0].p[P_ATDST] = MD_E1;
    src.t[0].p[P_ATAMT] = 30;
    assert(!proj_pack(&store, &src));
    for (int i=1; i<argc; i++) {
        FILE *f=fopen(argv[i],"rb");
        assert(f && fread(store.raw,1,sizeof store,f)==sizeof store);
        fclose(f);
        assert(proj_import(&dst,&store,sizeof store));
        assert(proj_pack(&copy,&dst) && !memcmp(&store,&copy,sizeof store));
    }
    printf("SiZhu IDs, locks, automation, rejection and %d project fixtures passed\n",argc-1);
}
