// SPDX-License-Identifier: GPL-3.0-only
// Use the release's host DSP and project serializer with an isolated RAM device.
#include "editor_host.h"
#include <assert.h>
int main(int argc,char **argv) {
    if(argc==2 && !strcmp(argv[1],"--patches")) {
        reset();
        for(int i=0;i<NELEM(sz_ids);i++) {
            host_preset(&trk[0],ENGI_SIZHU,i);
            printf("%d %d %d %d\n",sz_ids[i],trk[0].p[P_E1],trk[0].p[P_E2],trk[0].p[P_E3]);
        }
        return 0;
    }
    int ensemble=argc==5 && !strcmp(argv[4],"--ensemble");
    assert((argc==4 || ensemble) && strlen(argv[1])<=12);
    int bpm,div,n,solo;
    assert(scanf("%d%d%d%d",&bpm,&div,&n,&solo)==4 && bpm>=40 && bpm<=240 && n>=4 && n<=64);
    reset();
    song.master_q12=4096;
    song.g[G_SLOT]=1;
    song.g[G_BPM]=bpm;
    song.g[G_RSIZE]=68;
    song.g[G_RDAMP]=72;
    strcpy(proj_name,argv[1]);
    for (int i=0;i<4;i++) {
        int uid,level,pan,gate,verb,color;
        assert(scanf("%d%d%d%d%d%d",&uid,&level,&pan,&gate,&verb,&color)==6 && uid>=1 && uid<=65535);
        track_t *t=trk+i;
        int slot=szp_local(uid);
        assert(slot>=0);
        host_preset(t,ENGI_SIZHU,slot);
        assert(t->p[P_E0]==slot);
        t->preset=slot;  // host_preset only selects the sound, also align the LCD cursor
        t->p[P_SLEN]=n;t->p[P_SDIV]=div;t->p[P_SGATE]=gate;t->p[P_SQNT]=0;
        t->p[P_LEVEL]=level;t->p[P_PAN]=pan;t->p[P_DLY]=0;t->p[P_CHOR]=0;t->p[P_REV]=verb;
        if(color>=0)t->p[P_E7]=color;
        // Keep short ornaments straight. Sustained notes open up via motion.
        if(t->p[P_E5]>0)t->p[P_E5]=t->p[P_E5]*(i==0?3:1)/5;
        if(ensemble) {
            int attack,release,ring;
            assert(scanf("%d%d%d",&attack,&release,&ring)==3);
            assert(ring>=-1 && ring<=127);
            t->p[P_ATK]=attack;t->p[P_REL]=release;
            if(ring>=0)t->p[P_E3]=ring;
        }
        if(solo && i==0) {
            t->p[P_VOICE]=V_LEGATO;
            t->p[P_ATK]=42;t->p[P_REL]=42;t->p[P_REV]=17;
            t->p[P_E2]=75;t->p[P_E5]=7;
            // Note-triggered quarter-note sine starts at maximum and falls
            // to zero after two sixteenth notes. Only slide steps enable it.
            t->p[P_LSYNC]=5;t->p[P_LWAVE]=0;t->p[P_LPHASE]=32;
            t->p[P_LTRIG]=0;t->p[P_LPOL]=1;t->p[P_LFADE]=0;t->p[P_LD_PIT]=0;
        }
        memset(t->step,0,sizeof(t->step));
        for(int k=0;k<64;k++) {
            int note,vel,dt,join;
            assert(scanf("%d%d%d%d",&note,&vel,&dt,&join)==4);
            assert(note>=-1 && note<=127 && vel<=127 && dt>=-8 && dt<=7);
            int second=0;
            if(ensemble)assert(scanf("%d",&second)==1 && second>=0 && second<=127);
            uint8_t notes[4]={note>0?note:0,second};
            put_step(t,k,(note>0)+(second>0),notes,note>0?ST_NOTE:note<0?ST_TIE:ST_REST,join?SF_SLIDE:0);
            t->step[k].vel=note>0?vel:0;
            if(note>0)step_set_nudge(t->step+k,dt);
        }
    }
    int count;
    assert(scanf("%d",&count)==1 && count>0 && count<=MOTION_MAX);
    for(int i=0;i<count;i++){
        int lane,step,param,value,lock;
        assert(scanf("%d%d%d%d%d",&lane,&step,&param,&value,&lock)==5);
        assert(lane>=0 && lane<NTRK && step>=0 && step<n && ((param>P_E0 && param<=P_E7) || (solo && param==P_LD_PIT && lock)));
        assert(!motion_put(trk+lane,step,param,value,lock?MOTION_LOCK:0));
    }
    assert(motion_valid(&motion) && motion.count==count);
    project_t project,test;
    project_store_t bytes,check;
    project_capture(&project);
    proj_bound(&project);
    assert(proj_pack(&bytes,&project));
    assert(proj_import(&test,&bytes,sizeof bytes));
    proj_bound(&test);
    assert(proj_pack(&check,&test) && !memcmp(&check,&bytes,sizeof bytes));
    assert(!project_restore_runtime(&test));
    assert(motion.count==count && motion_valid(&motion));
    for(int i=0;i<NTRK;i++){
        int uid=sz_ids[trk[i].p[P_E0]];
        assert(szp_get(bytes.raw+SZP_IDS+4*i)==uid);
        assert(szp_get(bytes.raw+SZP_IDS+4*i+2)==uid);
    }
    FILE *f=fopen(argv[2],"wb");assert(f);
    assert(fwrite(&bytes,1,sizeof bytes,f)==3840);
    fclose(f);
    f=fopen(argv[3],"wb");assert(f);
    int32_t buf[CTL*2];
    for(int l=0;l<100;l++)mix_block(buf,CTL);
    transport_req=1;
    int frames=div_samples(div)*n;
    wav_hdr(f,frames);
    for(int l=0;l<frames;l+=CTL) {
        mix_block(buf,CTL);
        for(int j=0;j<CTL && l+j<frames;j++)wav_put(f,buf[2*j],buf[2*j+1]);
    }
    fclose(f);
}
