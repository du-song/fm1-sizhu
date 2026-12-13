// SPDX-License-Identifier: GPL-3.0-only
#include "web_fm1.h"
static project_store_t raw;
EXPORT uint8_t *sim_bytes(void) { return raw.raw; }
EXPORT uint16_t *sim_screen(void) { return web_fb; }
EXPORT uint32_t sim_step(void) { return trk[0].seq_idx; }
EXPORT uint32_t sim_tempo(int bpm) {
    if(bpm) song.g[G_BPM]=clamp(bpm,40,240);
    return song.g[G_BPM];
}
EXPORT void sim_transport(int start) { transport_req=start?(song.playing?3:1):2; }
EXPORT int sim_init(void) {
    web_nor_erase();
    web_master(900);
    web_boot();
    for(int i=0;i<21;i++)web_render(1024);
    if(!proj_import(&proj_scratch,&raw,sizeof raw))return 0;
    proj_bound(&proj_scratch);
    if(project_restore_runtime(&proj_scratch))return 0;
    web_render(256);
    sim_transport(1);
    return FS;
}
EXPORT unsigned sim_instrument(unsigned t) {
    return t<NTRK && trk[t].engine==ENGI_SIZHU ? sz_ids[trk[t].p[P_E0]] : 0;
}
EXPORT unsigned sim_motion(void) { return motion.count; }
EXPORT int sim_param(unsigned t,unsigned k) {
    return t<NTRK && k<8 ? trk[t].p[P_E0+k] : -1;
}
