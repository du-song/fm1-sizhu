/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du
 * HOME / AUTO. Use the same palette and coordinates as the instrument
 * plates. The DSP sends only a snapshot: no cross-thread voices or RNG. */
_Static_assert(NELEM(sz_scene_zh)+1==AMB_COUNT && NELEM(AMB_SCENES)==AMB_COUNT, "scene labels");

static void am_path(const int8_t *p,int n,int x,int y,uint16_t ink)
{
    for (int i=2;i<n;i+=2) sz_line(x+p[i-2],y+p[i-1],x+p[i],y+p[i+1],ink);
}
#define PATH(x,y,ink,...) do { static const int8_t points[]={__VA_ARGS__}; \
    am_path(points,sizeof points,x,y,ink); } while(0)

/* Fixed, broken contour behind the foreground. */
static void am_ridge(int y)
{
    PATH(120,y,T_DIM,-106,0,-89,-4,-74,-3,-62,-11,-54,-10,-48,-14,-30,-5,-14,-2,-3,-6,10,-7,20,-13,32,-11,46,-19,61,-12,70,-12,92,-3,106,-2);
    PATH(120,y,T_LINE,-95,4,-61,0,-43,-4,-20,2,8,3,34,1,58,-5,91,2);
}

static void am_leaf(int x,int y,int dx,int dy,uint16_t ink)
{
    sz_line(x,y,x+dx,y+dy,ink);
    sz_line(x,y,x+dx/2,y+dy/2-2,ink);
    sz_line(x+dx/2,y+dy/2-2,x+dx,y+dy,ink);
}

static void am_sky(int scene,unsigned t,unsigned tick,int power)
{
    int desert=scene==AMB_DESERT;
    int bamboo=scene==AMB_BAMBOO;
    int night=scene==AMB_NIGHT;
    if (bamboo) {
        for (int j=0;j<5;j++) {
            int x=39+j*40+(j%2)*12, y=37;
            int sway=sz_sin(t*4+j*310000000u,3+(power>>1));
            uint16_t ink=j%2?T_MID:T_DIM;
            for (int i=0;i<3;i++) {
                int u=x+sway+2-j;
                sz_line(x,y,u,y-23,ink); sz_line(x+4,y,u+4,y-23,ink);
                sz_line(u-1,y-23,u+5,y-23,T_THEME);
                x=u; y-=25;
                if (i==2) break;
                int s=j==0?1:j==4?-1:(j+i)%2?1:-1;
                int a=x+s*(13+i*3), b=y-9+sway/2;
                sz_line(x+2,y,a,b,ink);
                am_leaf(a,b,s*15,-6+sway/2,T_THEME);
                am_leaf(a,b,s*12,6+sway/2,T_MID);
                am_leaf(a,b,s*5,11,T_THEME);
            }
        }
    } else if (desert) {
        /* Open sky over the ridgeline. */
        PATH(120,0,T_DIM,-106,7,-63,-2,-43,-4,-28,-7,-12,-5,34,7,68,5,106,1);
        PATH(120,0,T_MID,-106,21,-84,20,-50,17,-22,11,16,1,39,-1,64,6,106,13);
        PATH(120,0,T_THEME,-92,36,-45,29,-17,22,3,13,16,1,24,10,47,20,86,27,104,28);
        for(int i=0;i<5;i++) sz_line(139+4*i,9+4*i,157+7*i,19+4*i,T_DIM);
        for(int i=0;i<9;i++) {
            int x=15+((tick/2+i*71u)%208), y=22+i%14-sz_sin(i*31000000u+t*3,3);
            sz_line(x,y,x+1,y,i%3?T_MID:T_ACCENT);
        }
    } else {
        am_ridge(night?10:0);
        if(night) {
            sz_oval(98,-20,13,13,T_ACCENT);
            for(int i=0;i<16;i++) {
                int x=18+i*13, y=-36+(i*37%22);
                if(x<81 || x>115) sz_line(x,y,x+1,y,sz_sin(t*7+i*970000000u,8)>3?T_TEXT:T_DIM);
            }
            sz_line(16,13,221,13,T_DIM);
            for(int i=0;i<7;i++) {
                int x=98+sz_sin(t*5+i*930000000u,6),w=12-i;
                sz_line(x-w,16+i*3,x+w,16+i*3,i%2?T_MID:T_ACCENT);
            }
        } else {
            PATH(120,0,T_THEME,-106,10,-70,5,-40,6,12,13,48,12,89,5,106,5);
            PATH(120,0,T_DIM,-106,17,-72,16,-40,11,-17,10,25,6,55,4,86,5);
        }
        for(int j=0;j<32;j++) {
            int x=15+j*6+(j*37%8);
            if(night && x>62 && x<171) continue;
            int dy=8+(j*11%19), y=36-(j*11%6);
            int wind=sz_sin(t*5-j*360000000u,4+power/2)+4;
            int u=x+wind+(j%3)-1;
            uint16_t ink=j%3?T_MID:T_THEME;
            sz_line(x,y,x+wind/4,y-dy/2,ink);
            sz_line(x+wind/4,y-dy/2,u,y-dy,ink);
            if(j%3==0) am_leaf(u,y-dy,4,-5,T_ACCENT);
        }
        if(night) return;
    }
    /* Two moving, tapered gusts. */
    for(int i=0;i<2;i++) {
        int x=18+(int)((tick/2+i*84)%142u), y=-27+i*12;

        uint16_t ink=i?T_THEME:T_ACCENT;
        PATH(x,y,ink,0,1,12,0,32,0,45,-2,53,-5,57,-5,59,-3,58,-1,55,-1);
        sz_line(x+17,y+3,x+40,y+3,T_DIM);
    }
}

static void am_water(int scene,unsigned t,unsigned tick,int power)
{
    if(scene==AMB_SHORE) {
        sz_line(15,-6,225,-6,T_DIM);
        PATH(120,0,T_MID,-105,-6,-82,-16,-72,-14,-49,-6);
        PATH(120,0,T_MID,44,-6,65,-12,78,-18,105,-11);
        int bob=sz_sin(t*6,2);
        PATH(121,bob,T_TEXT,-19,-3,17,-3,11,1,-12,1,-19,-3);
        PATH(121,bob,T_THEME,-1,-6,-1,-36,-15,-8,-1,-6);
        PATH(121,bob,T_MID,2,-28,12,-8,2,-8,2,-28);
        for(int j=0;j<4;j++) {
            int last=0;
            for(int i=1;i<=52;i++) {
                unsigned q=i*240000000u-t*(3+j)+j*1900000000u;
                int h=sz_sin(q,1+j+(power>>2))+sz_sin(q*2,1);
                int y=7+j*8;
                sz_line(14+4*i-4,y+last,14+4*i,y+h,h<-3?T_ACCENT:j%2?T_MID:T_THEME);
                last=h;
            }
        }
        return;
    }
    if(scene==AMB_RAIN) {
        am_ridge(8);
        for(int i=0;i<27;i++) {
            uint32_t seed=(i+1u)*0x9e3779b9u;
            seed^=seed>>16;
            int x=23+(int)(seed%201u),y=(int)((tick+(tick*(i%3))/4+(seed>>8))%48)-37;
            sz_line(x,y,x-3,y+5+(i%4),i%4?T_MID:T_THEME);
        }
    } else {
        /* A ground spring rises between two stones, spreading across a
         * shallow basin. No vertical cascade or cliff above the outlet. */
        PATH(120,0,T_DIM,-105,-9,-91,-15,-82,-13,-66,-22,-55,-20,-41,-33,-35,-31,-21,-18,-12,-19,0,-13,18,-24,33,-18,48,-29,59,-26,74,-13,86,-16,105,-10);
        PATH(120,0,T_LINE,-69,-10,-51,-15,-42,-14,-27,-20,-13,-12,10,-8,27,-13,40,-11,52,-18,76,-7);
        PATH(120,0,T_MID,-104,15,-94,9,-82,8,-74,3,-52,2,-46,-6,-31,-10,-21,-9,-12,-2,-10,6,-60,6);
        PATH(120,0,T_MID,11,6,17,-1,30,-5,44,-3,49,3,66,4,76,9,91,10,105,17);
        PATH(120,0,T_THEME,-49,1,-37,-4,-28,-4,-22,1);
        PATH(120,0,T_THEME,11,6,53,6);
        PATH(120,0,T_DIM,-96,25,-76,31,-49,34,-12,36,24,36,65,33,96,26);
        for(int j=0;j<2;j++) {
            int x=j?192:43,y=j?17:21;
            PATH(x,y,T_MID,-13,0,-10,-5,-4,-8,5,-7,12,-1,8,1,-13,0);
            PATH(x,y,T_DIM,-12,4,14,4);
            for(int k=0;k<3;k++)
                am_leaf(x-4,y-8,sz_sin(t*3,3)+10*k-10,-12+(k-1)*3,T_THEME);
        }
        for(int i=0;i<3;i++) {
            int y=7-(int)((tick/3+7*i)%21);
            int x=120+sz_sin(t*8+1310000000u*i,6);
            int r=(y>1?1:y>-9?3:1);
            sz_oval(x,y,r,r,i==0?T_ACCENT:T_THEME);
        }
        sz_oval(120,9,7+power/2,2,T_ACCENT);
        for(int j=0;j<3;j++) {
            int r=(tick/2+18*j)%54;
            sz_oval(120,10+r/7,7+r,2+r/6,r<17?T_THEME:r<34?T_MID:T_DIM);
        }
        return;
    }
    for(int j=0;j<7;j++){
        int x=29+(j*47)%177, y=16+(j*11)%19;
        int r=2+((tick/3+j*7u)%12);
        sz_oval(x,y,r,1+r/5,r<6?T_ACCENT:r<10?T_THEME:T_MID);
    }
}

static void am_court(unsigned t,int power)
{
    /* Leave an empty wall between the moon gate and one swaying sprig.
     * The gate frames a single distant ridge. Only the leaves move. */
    PATH(120,0,T_DIM,-99,-27,-77,-28,-48,-34,-27,-34,8,-28,41,-26,77,-28,97,-31);
    sz_line(24,27,75,27,T_DIM);
    sz_line(97,27,214,27,T_DIM);
    sz_oval(86,1,28,28,T_MID);
    sz_oval(86,1,25,25,T_TEXT);
    PATH(86,0,T_THEME,-23,8,-13,1,-8,3,4,-6,11,-2,14,-3,24,5);
    sz_oval(77,-10,4,4,T_ACCENT);
    int bend=sz_sin(t*2,2+power/3);
    int x=164+bend;
    sz_line(187,27,178,8,T_MID);
    sz_line(178,8,x,-9,T_MID);
    sz_line(178,8,191,2+bend,T_DIM);
    am_leaf(x,-9,-17,-5+bend,T_THEME);
    am_leaf(x,-9,-12,7+bend,T_MID);
    am_leaf(x,-9,-5,-9+bend,T_THEME);
    am_leaf(191,2+bend,11,-8+bend,T_THEME);
    am_leaf(191,2+bend,8,6+bend,T_MID);

}

static void graph_landscape(unsigned scene)
{
    sz_small=cv_h==LG_H_GRAPH;
    cv_oy=0;
    int still=ui_prefs&PREF_ANIM_OFF;
    unsigned tick=still?0:ui.frame;
    unsigned t=tick*6800000u;
    unsigned meter=still?192u:am_meter;
    int power=(int)((meter&511u)>>6)+am_level;
    if(scene==AMB_COURTYARD) am_court(t,power);
    else if(scene==AMB_RAIN||scene==AMB_SHORE||scene==AMB_SPRING) am_water(scene,t,tick,power);
    else am_sky(scene,t,tick,power);
    int base=sz_small?23:99;
    cv_text(13,base,&AF_S,sz_scene_zh[scene-1],T_TEXT);
    cv_text_r(226,base,&AF_S,AMB_LEVELS[am_level],T_MID,T_SURF);
    if(!sz_small) {
        const char *name=AMB_SCENES[scene];
        cv_text(120-text_w(&AF_S,name)/2,base,&AF_S,name,T_MID);
        for(int i=0;i<7;i++) {
            int h=1+((((meter>>10)&1023)*((meter&511)+60)*(7-i))>>18);
            for(int j=-1;j<=1;j+=2) cv_rect(119+j*(42+3*i),106-h,2,1+2*h,(meter>>21)?T_ACCENT:T_THEME);
        }
    }
}
#undef PATH
