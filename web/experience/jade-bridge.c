// SPDX-License-Identifier: GPL-3.0-only
#include "bridge.c"
EXPORT unsigned panel_track(void){return song.sel;}
EXPORT unsigned panel_home(void){return ui.home;}
EXPORT unsigned panel_page(void){return cur_fam();}
EXPORT unsigned panel_play(void){return song.playing;}
EXPORT unsigned panel_rec(void){return (song.rec >> song.sel)&1;}
EXPORT int panel_octave(void){return song.octave;}
EXPORT int panel_load(unsigned slot){
    if(slot>=NELEM(sz_bank))return 0;
    return sim_demo(3,song.sel,slot,0);
}
