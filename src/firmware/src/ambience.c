/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Song Du */
/* One stereo environment per performance. Session controls only. The
 * audio thread owns the filters, random state and gain ramps. */
enum { AMB_OFF, AMB_BAMBOO, AMB_RAIN, AMB_SHORE, AMB_STEPPE, AMB_DESERT, AMB_SPRING, AMB_COURTYARD, AMB_NIGHT, AMB_COUNT };
static volatile uint8_t am_scene, am_level = 1;
/* One-way snapshot for the LCD. Never call the audio RNG from the UI. */
static volatile uint32_t am_meter;
static uint32_t am_seed = 371;
static uint32_t am_rand(void)
{
    am_seed = am_seed * 1664525u + 1013904223u;
    return am_seed;
}

typedef struct {
    int32_t air, low, base, ring, speed, pitch, prev;
    int32_t ripple, lift, surge, flicker, grit, hiss;
    uint32_t age, until, phase;
    int32_t sweep_q8, sweep, brush, pulse, blade;
    uint32_t wait, ticks, spacing;
    int32_t grass_q8, stems_q8, chirr_q8;
} am_channel_t;

/* Independent local fluctuations in each ear, updated at ~1378 Hz. */
static void am_motion(am_channel_t *c)
{
    if (!c->until) {
        c->lift = (int32_t)(am_rand() >> 22);
        c->until = 40 + (am_rand() >> 23);
    }
    c->until--;
    c->surge += (c->lift - c->surge + 64) >> 7;
    c->flicker += ((int32_t)(am_rand() >> 22) - c->flicker + 8) >> 4;
}

/* Small spring. A bubble mostly excites the water once, then glides up
 * as it decays. Use the ripple state independently on each side. Slow
 * changes in flow gather the events into clusters, leaving quiet gaps. */
static int32_t am_spring(am_channel_t *c, uint32_t r, int32_t bed, int32_t spray)
{
    int32_t flow = c->surge;
    if (c->age >= 640) {
        if ((r >> 16) < (uint32_t)(5 + ((flow * flow) >> 13))) {
            c->age = 0;
            c->pitch = 58 + (int32_t)((r >> 8) & 127u);
            c->ripple = 850 + (int32_t)(r & 255u) * 10;
            c->speed = c->ring = 0;
        }
    }
    int32_t trickle = (bed * (180 + (flow >> 1))) >> 12;
    trickle += (spray * (110 + (c->flicker >> 2))) >> 14;
    if (c->age >= 640) return trickle;
    /* Brief soft pressure impulse. Pitch is Q8, damping increases for
     * smaller bubbles. Stop only after the resonance has died away. */
    int32_t f = c->pitch + (int32_t)(c->age >> 5) + (c->age < 80 ? (int32_t)(c->age >> 2) : 20);
    if (c->age < 4) c->speed += c->ripple >> 1;
    if (c->age < 28) c->speed += (spray * c->ripple) >> 17;
    c->speed -= (c->ring * f + (5 + (c->pitch >> 6))*c->speed + 128) >> 8;
    c->speed = clamp(c->speed,-7600,7600);
    c->ring = clamp(c->ring + ((c->speed * f + 128) >> 8),-7600,7600);
    c->age++;
    return trickle + ((c->ring * 3) >> 2);
}

/* A gust travels across the listener. Each side follows it at a different
 * speed. Smaller, independent swells bring the foreground in and out. */
static void am_wind_control(am_channel_t *c, uint32_t scene, int32_t gust, uint32_t side)
{
    uint32_t lag = scene == AMB_STEPPE ? (side ? 11 : 10) : (side ? 12 : 11);
    c->sweep_q8 += (gust * 256 - c->sweep_q8 + (1 << (lag-1))) >> lag;
    c->sweep = c->sweep_q8 >> 8;
    int32_t strength = clamp(c->surge - 270 + (c->sweep >> 2), 0, 900);
    c->brush = (strength * strength) >> 9;
    if (scene == AMB_STEPPE) {
        /* Average local swells over ~370 ms. The shared wind carries most
         * of the energy, so a single clump of grass cannot pull the image
         * abruptly to one ear. The short envelopes soften individual stems
         * and insect attacks without moving the timing of the cluster. */
        c->grass_q8 += (c->brush * 256 - c->grass_q8 + 256) >> 9;
        c->brush = 170 + (c->grass_q8 >> 9);
        c->stems_q8 += (c->grit * 256 - c->stems_q8 + 32) >> 6;
        /* Scattered grasshopper-like rasps, with a different spacing and
         * center frequency for each cluster. Keep them far behind the wind. */
        if (!c->wait) {
            if (!c->ticks) {
                c->ticks = 3 + (am_rand() >> 29);
                c->spacing = 40 + (am_rand() >> 26);
                c->blade = 318 + (int32_t)(am_rand() >> 26);
            }
            c->pulse = 160 + (int32_t)(am_rand() >> 24);
            c->ticks--;
            c->wait = c->ticks ? c->spacing + (am_rand() >> 27) : 4900 + (am_rand() >> 19);
        }
        c->wait--;
        c->pulse -= (c->pulse + 15) >> 4;
        c->chirr_q8 += (c->pulse * 256 - c->chirr_q8 + 8) >> 4;
    }
}

/* Noise-excited band pass. Vary the frequency without fixed pitches.
 * The Q8 frequency stays below 1.5, with at least 1/32 damping. */
static int32_t am_band(am_channel_t *c, int32_t drive, int32_t freq, int32_t loss)
{
    c->speed += drive - ((c->ring * freq + loss * c->speed + 128) >> 8);
    c->speed = clamp(c->speed,-16000,16000);
    c->ring = clamp(c->ring + ((c->speed * freq + 128) >> 8),-16000,16000);
    return c->speed;
}

/* Air above a stone courtyard. Wind stirs a mid-band rustle, with brief
 * higher leaf clicks and less frequent, lower creaks from wood. */
static int32_t am_yard(am_channel_t *c,uint32_t r,int32_t bed,int32_t spray,int32_t gust)
{
    if ((r>>16)<11u && c->grit<24) {
        c->pitch=(r&1u)?75+(int32_t)((r>>1)&63):184+(int32_t)((r>>1)&127);
        c->grit=1800+(int32_t)((r>>8)&2047);
    }
    c->grit-=(c->grit+127)>>7;
    c->ripple+=(c->grit-c->ripple+8)>>4;
    int32_t wood=am_band(c,(spray*c->ripple)>>15,c->pitch,23);
    c->brush+=(spray-c->brush)>>2;
    return ((bed*(145+gust))>>12)+((c->brush*(80+c->surge))>>13)+(spray>>6)+(wood>>2);
}

/* Groups of 2–5 rising cricket syllables. Intervals, pauses and tuning
 * differ by ear. A pair of parabolas approximates a sine at FS/4. */
static int32_t am_night(am_channel_t *c,int32_t bed,int32_t spray,int32_t gust)
{
    int32_t air=((bed*(225+(gust>>1)))>>12)+(spray>>6);
    if (c->wait) { c->wait--; return air; }
    if (!c->age) {
        if (!c->ticks) {
            c->ticks=2+(am_rand()>>30);
            c->blade=21600+(int32_t)(am_rand()>>21);
            c->spacing=850+(am_rand()>>24);
        }
        c->pulse=270+(int32_t)(am_rand()>>24);
        c->phase=0;
    }
    c->phase+=(uint32_t)c->blade+c->age;
    int32_t t=(int32_t)(c->phase&32767u)-16384;
    int32_t sine=(268435456-t*t)>>15;
    if (c->phase&32768u) sine=-sine;
    int32_t x=(int32_t)c->age-288;
    int32_t env=(82944-x*x)>>3;
    int32_t amp=(((env*env)>>13)*c->pulse)>>13;
    if (++c->age==576) {
        c->age=0;
        c->wait=--c->ticks ? c->spacing-576 : 18300+(am_rand()>>17);
    }
    return air+((sine*amp)>>13);
}

/* FS/4. The low band carries wind or water, with faster surface detail. */
static int32_t am_sample(am_channel_t *c, uint32_t scene, int32_t gust, int32_t wave, int32_t foam)
{
    uint32_t r = am_rand();
    int32_t white = (int32_t)(r >> 16) - 32768;
    uint32_t shift = scene == AMB_RAIN ? 1 :
                     (scene == AMB_STEPPE || scene == AMB_DESERT) ? 4 : 3;
    c->air += (white - c->air) >> shift;
    c->low += (c->air - c->low) >> shift;
    c->base += (c->low - c->base) >> (shift + 1);
    int32_t bed = c->low - c->base;
    if (scene == AMB_BAMBOO)
        return ((bed + ((c->air - c->low) >> 3)) * gust) >> 11;
    if (scene == AMB_RAIN) {
        if ((r >> 16) < 200) {
            c->pitch = 190 + (int32_t)((r >> 8) & 127u);
            c->speed += 600 + (int32_t)((r >> 1) & 2047u);
        }
        c->speed -= (c->ring*c->pitch + 24*c->speed + 128) >> 8;
        c->speed = clamp(c->speed,-8192,8192);
        c->ring = clamp(c->ring + ((c->speed*c->pitch + 128) >> 8),-8192,8192);
        return (bed >> 4) + (c->ring >> 2);
    }
    c->hiss += (white - c->hiss) >> 1;
    int32_t spray = c->hiss - c->air;
    int32_t motion = c->surge + c->flicker;
    if (scene == AMB_COURTYARD) return am_yard(c,r,bed,spray,gust);
    if (scene == AMB_NIGHT) return am_night(c,bed,spray,gust);
    if (scene == AMB_SPRING) return am_spring(c,r,bed,spray);
    if (scene == AMB_SHORE) {
        /* A wave breaks, then the higher spray hangs over the backwash. */
        int32_t body = (bed * (275 + wave)) >> 12;
        int32_t surf = (spray * (170 + foam + (motion >> 3))) >> 15;
        return body + surf;
    }
    if (scene == AMB_STEPPE) {
        int32_t breeze = (bed * (302 + (c->sweep * 3 >> 2))) >> 11;
        /* Broad midrange flutter through taller grass, and a separate
         * bright, short scrape when stems brush against each other. */
        c->ripple += (spray - c->ripple) >> 2;
        int32_t leaves = (c->ripple * (70 + c->brush + (c->sweep >> 2) + (motion >> 5))) >> 13;
        if ((r >> 16) < (uint32_t)(30 + (c->brush >> 1)))
            c->grit = 80 + (int32_t)(r & 511u);
        c->grit -= (c->grit + 127) >> 7;
        int32_t stems = ((spray - c->ripple) * ((c->stems_q8 >> 8) + (c->brush >> 2))) >> 15;
        int32_t chirr = c->chirr_q8 >= 256 ? am_band(c,white >> 5,c->blade,22) : 0;
        return ((breeze + leaves + stems) * 3 >> 2) + ((chirr * (c->chirr_q8 >> 8)) >> 11);
    }
    /* Desert. Broad, low wind in the distance; a narrow, slowly bending
     * ridge resonance passes over it. Sparse grains have rounded attacks. */
    int32_t hollow=am_band(c,white>>5,23+(c->sweep>>3)+(c->surge>>7),10);
    int32_t wind=(bed*(240+c->sweep)+hollow*(60+(c->sweep*3>>2)))>>12;
    int32_t veil=(spray*(92+(c->sweep>>1)+(c->brush>>3)))>>15;
    if ((r>>16)<(uint32_t)(4+(c->brush>>5)))
        c->grit=110+(int32_t)(r&511u);
    c->grit-=(c->grit+127)>>7;
    c->ripple+=(c->grit-c->ripple+16)>>5;
    return wind+veil+(((white-c->hiss)*c->ripple)>>15);
}

static __attribute__((noinline)) void am_mix(int32_t *l, int32_t *r, uint32_t n)
{
    static am_channel_t ch[2];
    static uint32_t scene, elapsed, phase;
    static int32_t wave, strength, foam;
    static int32_t gain, gust = 250, target = 280;
    uint32_t requested = am_scene;
    if (!gain && scene != requested) {
        scene = requested;
        phase = 0;
        wave = foam = 0;
        memset(ch, 0, sizeof ch);
        /* Stagger the first two sets of rasps across the stereo field. */
        if (scene == AMB_STEPPE || scene == AMB_DESERT) {
            ch[0].sweep_q8 = ch[1].sweep_q8 = gust * 256;
            ch[0].grass_q8 = ch[1].grass_q8 = 220 * 256;
        }
        ch[0].wait = 2350;
        ch[1].wait = 7920;
    }
    if (!scene) return;
    /* Fade to silence before changing scene. Full-scale fade ~0.37 s. */
    int32_t goal = requested == scene ? 128 << am_level : 0;
    gain += (goal > gain) - (goal < gain);
    if (!elapsed) {
        target = 120 + (int32_t)(am_rand() >> 23);
        elapsed = 600 + (am_rand() >> 21);
    }
    elapsed--;
    if (!(elapsed & 3u)) gust += clamp(target - gust, -1, 1);
    if (scene == AMB_SHORE) {
        if (!phase) {
            phase = 5200 + (am_rand() >> 20);
            strength = 1000 + (int32_t)(am_rand() >> 23);
        }
        phase--;
        /* ~1 second rise, then ~3 seconds of backwash. */
        wave += clamp(strength - wave, -(int32_t)((phase & 3u) == 0), 1);
        if (wave == strength) strength = 0;
        int32_t breaking = wave > 520 ? (wave - 520) * 2 : 0;
        foam += clamp(breaking - foam, -(int32_t)((phase & 3u) == 0), 2);
    }
    _Static_assert(CTL % 4 == 0, "four-sample interpolation");
    for (uint32_t k = 0; k < 2; k++) {
        am_channel_t *c = ch + k;
        if (scene != AMB_BAMBOO && scene != AMB_RAIN) am_motion(c);
        if (scene == AMB_STEPPE || scene == AMB_DESERT)
            am_wind_control(c,scene,gust,k);
        int32_t *out = k ? r : l;
        for (uint32_t i = 0; i < n; i += 4) {
            int32_t x = (am_sample(c, scene, gust, wave, foam) * gain) >> 8;
            int32_t mid = (x + c->prev) >> 1;
            out[i] += (c->prev + mid) >> 1;
            out[i+1] += mid;
            out[i+2] += (mid + x) >> 1;
            out[i+3] += x;
            c->prev = x;
        }
    }
    int32_t motion=scene==AMB_SHORE ? wave>>2 :
                   scene==AMB_STEPPE || scene==AMB_DESERT ? ch[0].sweep>>1 :
                   scene==AMB_SPRING || scene==AMB_RAIN ? (ch[0].ring<0?-ch[0].ring:ch[0].ring)>>2 : gust>>1;
    am_meter=(uint32_t)clamp(motion,0,511) | ((uint32_t)gain<<10) |
             ((uint32_t)(scene==AMB_NIGHT ? ch[0].age||ch[1].age : ch[0].grit>120)<<21);
}
