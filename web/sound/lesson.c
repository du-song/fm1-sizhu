// SPDX-License-Identifier: GPL-3.0-only
// Zero strings keeps the original hammer. "only" selects a 1-based
// oscillator group, 0 for all strings or -1 for hammer alone.
static unsigned guide_strings,guide_only,guide_detune,guide_stretch=100;
static unsigned guide_count,guide_k[36];
static double guide_hz[36];
#include "guide_host.h"
#undef __attribute__
#define API __attribute__((visibility("default")))
#define BLOCK_MAX 6900
static int32_t audio[BLOCK_MAX*CTL*2], before[BLOCK_MAX*CTL*2], logbuf[BLOCK_MAX*6];
static int held[4][4],num[4],vels[4];
API int *samples(void){return audio;}
API int *inputs(void){return before;}
API int *measure(void){return logbuf;}
API int nvoices(void){return NVOICE;}
_Static_assert(PNO_MAXP <= sizeof guide_k / sizeof *guide_k, "piano probe capacity");
API void piano(int strings,int detune,int stretch,int only){
 guide_strings=strings;guide_detune=detune;guide_stretch=stretch;guide_only=only;
}
API int partial_count(void){return guide_count;}
API int partial_number(int i){return guide_k[i];}
API double partial_hz(int i){return guide_hz[i];}
API void begin(void){
 host_tracks_init();
 for(int i=0;i<4;i++)host_preset(&trk[i],TRK_DEF[i][0],TRK_DEF[i][1]);
}
API void part(int i,int preset,int lv,int pan,int vel){
 track_t *t=&trk[i];
 if(preset==3)host_preset(t,ENGI_SAMPLE,0);
 else host_preset(t,ENGI_SIZHU,preset);
 for(int j=P_DIST;j<=P_REV;j++)t->p[j]=0;
 t->p[P_LEVEL]=lv;t->p[P_PAN]=pan;vels[i]=vel;
}
API void param(int idx,int val){
 static const int keys[]={P_ATK,P_DEC,P_SUS,P_REL,P_E2,P_LRATE,P_LWAVE,P_LD_PIT,P_LD_FLT,P_LD_AMP,P_ED_PIT,P_ED_FLT,P_E5};
 trk->p[idx==4 && trk->engine==ENGI_SAMPLE ? P_E4 : keys[idx]]=val;
}
API int lookup(int table,int val){
 if(table==0)return TIME_MS_X10[val];
 if(table==1)return LFO_HZ_X100[val];
 if(table==2)return LEVEL_Q12[val];
 if(table==3)return trk->p[trk->engine==ENGI_SAMPLE ? P_E4 : P_E2];
 return trk->p[P_ATK+val];
}
API void press(int i,int key){
 held[i][num[i]++]=key;trk_note_on(&trk[i],key,vels[i]);
}
API int kept(int i,int key){
 for(int j=0;j<NVOICE;j++)if(trk[i].v[j].active&&trk[i].v[j].gate&&trk[i].v[j].note==key)return 1;
 return 0;
}
API int render(int blocks,int gate){
 if(blocks>BLOCK_MAX||blocks<=0)return -1;
 for(int b=0;b<blocks;b++){
  if(b==gate)for(int i=0;i<4;i++)for(int j=0;j<num[i];j++)trk_note_off(&trk[i],held[i][j]);
  for(int k=0;k<6;k++)meters[k]=0;
  int off=2*b*CTL;mix_block(audio+off,CTL);
  for(int j=0;j<CTL;j++){
   before[off+2*j]=(mix_l[j]>>2)*4;before[off+2*j+1]=(mix_r[j]>>2)*4;
  }
  for(int k=0;k<6;k++)logbuf[b*6+k]=meters[k];
 }
 return blocks*CTL;
}
API void mastering(int n,float boost){
 dc_l=dc_r=dce_l=dce_r=0;lim_env=LIM_T;
 for(int j=0;j<2*n;j+=2){
  int32_t l=(int32_t)(before[j]*boost),r=(int32_t)(before[j+1]*boost);
  master_out(&l,&r);audio[j]=l;audio[j+1]=r;
 }
}
// Isolated, centered return signals for the short-note examples.
API void demo_bus(int bus) {
 trk->p[P_REL]=38;
 song.g[G_BPM]=120;
 song.g[G_RTYPE]=0;
 song.g[G_DTIME]=1;
 if(bus==1)trk->p[P_REV]=118;
 if(bus==2)trk->p[P_CHOR]=74;
}
API int short_note(int bus,int frames){
 for(int b=0;b*CTL<frames;b++){
  if(b==165)trk_note_off(trk,held[0][0]);
  int32_t output[2*CTL];
  mix_block(output,CTL);
  for(int i=0;i<CTL;i++)audio[b*CTL+i]=bus?wet[i]:mix_l[i];
 }
 return frames;
}
