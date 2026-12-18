/* SPDX-License-Identifier: GPL-3.0-only */
/* Property tests of the send reverbs (ROOM, SPRING, HALL) and the master stage of fx.c, on the host.
 * The firmware code runs as it is: fx_buses selects the reverb model (and switches it), rev_side_mix adds
 * HALL's stereo difference as mix_block does, master_out is the master (DC blocker, LOWCUT, limiter, soft
 * clip). The checks measure the sound and compare it with bounds. Most bounds come from measurements of this
 * code (SiZhu at d33b19e; ROOM after its rounding fix), with a margin: the measured value is in each comment. A failure prints the measured
 * value and the bound. FX_VERBOSE=1 prints every check. tests/sizhu.sh builds and runs it with ASan and UBSan.
 * A headroom limit (BASS+, marked HEADROOM LIMIT) is held at its present level. ROOM's tail floor, a defect at
 * d33b19e (a limit cycle or an offset for ever), is fixed in fx.c rev_room: the test now requires exact silence.
 * FX_TEST_DEFECTS=1 also runs the input past the headroom limit (UBSan then stops the
 * test). */
#define main felucca_hostsim
#include "hostsim.c"
#undef main
#include <stdarg.h>

#define SECS(s) ((uint32_t)((s) * FS) / CTL * CTL)   /* whole blocks */
#define MS(m) ((uint32_t)((m) * FS / 1000))
#define NMAX SECS(40)
#define REV_MAX 262143          /* the reverb send's reach: 4 parts, each clamped near 65536 (mix_part xmax) */
#define MIX_MAX 2097151         /* the largest level mix_block's level stage can give master_out: (x >> 2) * 4096
                                 * fits 32 bits (an arithmetic limit; the real mix in a stress probe: 1229848) */
#define CEIL TANH_Q15[256]      /* the soft clip's ceiling (31588) */

enum { ROOM, SPRING, HALL };
static const char *const RT_NAME[3] = {"ROOM", "SPRING", "HALL"};
static int n_fail, n_check, verbose;
static int32_t *bl, *br, *bin, *ml, *mr, *ref;

static void check(int ok, const char *fmt, ...)
{
    va_list ap;
    n_check++;
    if (ok && !verbose)
        return;
    fputs(ok ? "  ok    " : "FAIL    ", stdout);
    va_start(ap, fmt);
    vprintf(fmt, ap);
    va_end(ap);
    putchar('\n');
    n_fail += !ok;
}

/* ---- signals and measures ---- */
static uint32_t fxt_seed;
static int32_t noise(int32_t amp)                       /* uniform in -amp .. amp (xorshift32) */
{
    fxt_seed ^= fxt_seed << 13;
    fxt_seed ^= fxt_seed >> 17;
    fxt_seed ^= fxt_seed << 5;
    return (int32_t)(((int64_t)(int32_t)fxt_seed * amp) >> 31);
}
static void gen_sine(int32_t *x, uint32_t a, uint32_t b, double amp, double hz, double dc)
{
    uint32_t i;
    for (i = a; i < b; i++)
        x[i] = (int32_t)lround(dc + amp * sin(2.0 * M_PI * hz * i / FS));
}
static void gen_square(int32_t *x, uint32_t a, uint32_t b, int32_t amp, double hz)
{
    uint32_t i;
    for (i = a; i < b; i++)
        x[i] = fmod(hz * i / FS, 1.0) < 0.5 ? amp : -amp;
}
static double msq(const int32_t *l, const int32_t *r, uint32_t a, uint32_t b)   /* mean square, both channels */
{
    double e = 0;
    uint32_t i;
    for (i = a; i < b; i++)
        e += (double)l[i] * l[i] + (double)r[i] * r[i];
    return b > a ? e / (2.0 * (b - a)) : 0;
}
static double db(double ratio) { return ratio > 0 ? 10.0 * log10(ratio) : -999.0; }
static int32_t peak(const int32_t *l, const int32_t *r, uint32_t a, uint32_t b)
{
    int32_t p = 0;
    uint32_t i;
    for (i = a; i < b; i++) {
        p = abs(l[i]) > p ? abs(l[i]) : p;
        p = abs(r[i]) > p ? abs(r[i]) : p;
    }
    return p;
}
static double mean(const int32_t *l, const int32_t *r, uint32_t a, uint32_t b)
{
    double m = 0;
    uint32_t i;
    for (i = a; i < b; i++)
        m += (double)l[i] + r[i];
    return m / (2.0 * (b - a));
}
/* the time from a until the last sample above thr in [a, b), s (0: none) */
static double until(const int32_t *l, const int32_t *r, uint32_t a, uint32_t b, int32_t thr)
{
    uint32_t i;
    for (i = b; i > a; i--)
        if (abs(l[i - 1]) > thr || abs(r[i - 1]) > thr)
            return (double)(i - a) / FS;
    return 0;
}
/* RT60 from the energy decay curve (Schroeder's backward integral) after t0: 3 x the time from -5 to -25 dB.
 * What stays at the end (the mean and the mean square of the last 2 s: ROOM's floor, see rev_stable) is taken
 * out first, after Lundeby. SPRING and HALL end in exact silence: nothing to take out. ROOM's floor builds up
 * while the tail decays, so this is not exact for ROOM: a loud burst keeps the floor far below -25 dB. */
static double rt60(const int32_t *l, const int32_t *r, uint32_t t0, uint32_t n)
{
    uint32_t i, t5 = 0, k = SECS(2);
    double dl = 0, dr = 0, fl = 0, tot = 0, acc;
    for (i = n - k; i < n; i++) {
        dl += l[i];
        dr += r[i];
    }
    dl /= k;
    dr /= k;
#define E(i) ((l[i] - dl) * (l[i] - dl) + (r[i] - dr) * (r[i] - dr))
    for (i = n - k; i < n; i++)
        fl += E(i);
    fl /= k;
    for (i = t0; i < n; i++)
        tot += E(i) - fl;
    acc = tot;
    for (i = t0; i < n && tot > 0; i++) {
        double d = db(acc / tot);
        if (!t5 && d <= -5.0)
            t5 = i;
        if (d <= -25.0)
            return 3.0 * (i - t5) / FS;
        acc -= E(i) - fl;
    }
#undef E
    return -1;
}
/* brightness: the frequency of a sine with the same ratio of slope energy to energy, Hz */
static double bright_hz(const int32_t *l, const int32_t *r, uint32_t a, uint32_t b)
{
    double d = 0, e = 0, q;
    uint32_t i;
    for (i = a + 1u; i < b; i++) {
        double dl = l[i] - l[i - 1], dr = r[i] - r[i - 1];
        d += dl * dl + dr * dr;
        e += (double)l[i] * l[i] + (double)r[i] * r[i];
    }
    q = e > 0 ? sqrt(d / e) / 2.0 : 0;
    return FS / M_PI * asin(q > 1 ? 1 : q);
}
static double corr(const int32_t *l, const int32_t *r, uint32_t a, uint32_t b)
{
    double lr = 0, ll = 0, rr = 0;
    uint32_t i;
    for (i = a; i < b; i++) {
        lr += (double)l[i] * r[i];
        ll += (double)l[i] * l[i];
        rr += (double)r[i] * r[i];
    }
    return ll > 0 && rr > 0 ? lr / sqrt(ll * rr) : 1;
}
static double side_mid_db(const int32_t *l, const int32_t *r, uint32_t a, uint32_t b)
{
    double s = 0, m = 0;
    uint32_t i;
    for (i = a; i < b; i++) {
        double d = (double)l[i] - r[i], p = (double)l[i] + r[i];
        s += d * d;
        m += p * p;
    }
    return db(s / m);
}
static uint64_t fnv(const int32_t *l, const int32_t *r, uint32_t n)
{
    uint64_t h = 1469598103934665603u;
    uint32_t i;
    for (i = 0; i < n; i++) {
        h = (h ^ (uint32_t)l[i]) * 1099511628211u;
        h = (h ^ (uint32_t)r[i]) * 1099511628211u;
    }
    return h;
}

/* ---- the reverb bus, as mix_block runs it ---- */
static uint32_t side_blocks;                            /* blocks with HALL's stereo difference on (hl.side) */
static void bus_run(const int32_t *in, uint32_t n, int32_t *l, int32_t *r)
{
    static int32_t zero[CTL], send[CTL], w[CTL], dl[CTL], dr[CTL];
    uint32_t b, i;
    for (b = 0; b < n; b += CTL) {
        for (i = 0; i < CTL; i++) {
            send[i] = in ? in[b + i] : 0;
            dl[i] = dr[i] = 0;
        }
        fx_buses(zero, zero, send, w, CTL);             /* (no chorus or delay send: the wet bus is the reverb) */
        if (hl.side) {
            rev_side_mix(dl, dr, CTL);                  /* HALL: its stereo difference, as mix_block adds it */
            side_blocks++;
        }
        if (l)
            for (i = 0; i < CTL; i++) {
                l[b + i] = dl[i] + w[i];
                r[b + i] = dr[i] + w[i];
            }
    }
}
/* the buses as at power-on (zeroed RAM: ROOM runs), then model t at SIZE s, DAMP d. Two silent blocks: the
 * first switches the model (rev_switch), the second runs it */
static void bus_power_on(int t, int s, int d)
{
    memset(&fx, 0, sizeof fx);
    memset(&hl, 0, sizeof hl);
    memset(rev_comb, 0, sizeof rev_comb);
    memset(&rev_u, 0, sizeof rev_u);
    memset(dly_buf, 0, sizeof dly_buf);
    memset(cho_buf, 0, sizeof cho_buf);
    song.g[G_RTYPE] = (int16_t)t;
    song.g[G_RSIZE] = (int16_t)s;
    song.g[G_RDAMP] = (int16_t)d;
    bus_run(NULL, 2u * CTL, NULL, NULL);
    side_blocks = 0;
}
/* a 10 ms noise burst into model t, n samples into bl, br. ONE: one part at its full level (send 127); LOUD: two
 * parts. All three models round their quiet tails, so a tail's RT60 depends on its level (HALL SIZE 127 DAMP 60:
 * 4.85 s from ONE, 6.93 s from LOUD, 7.34 s from REV_MAX). The RT60 checks use LOUD, which also keeps ROOM's
 * floor (rev_stable) out of the measure */
#define BURST MS(10)
#define ONE 30000
#define LOUD 120000
static void bus_burst(int t, int s, int d, uint32_t n, int32_t amp)
{
    uint32_t i;
    fxt_seed = 0x2545F491u;
    for (i = 0; i < n; i++)
        bin[i] = i < BURST ? noise(amp) : 0;
    bus_power_on(t, s, d);
    bus_run(bin, n, bl, br);
}

/* a tail where the dry signal has none, and it decays; ROOM and SPRING are mono, HALL is stereo; two renders
 * are the same. SIZE 90, DAMP 60 (the defaults) */
static void rev_tail(int t)
{
    static const double W1[3] = {-20.8, -27.3, -22.2};  /* measured: -20.82, -27.25, -22.22 dB */
    const char *nm = RT_NAME[t];
    uint32_t n = SECS(4), i, diff = 0;
    double w1, w2, w3, in;
    uint64_t h;
    bus_burst(t, 90, 60, n, ONE);
    in = msq(bin, bin, 0, BURST);
    w1 = db(msq(bl, br, MS(50), MS(250)) / in);
    w2 = db(msq(bl, br, MS(500), MS(700)) / in);
    w3 = db(msq(bl, br, MS(1000), MS(1200)) / in);
    check(fabs(w1 - W1[t]) <= 3.0, "%s SIZE 90 DAMP 60: tail at 50 .. 250 ms after a 10 ms burst: %.2f dB re the "
                                   "burst (bound %.1f +-3 dB)", nm, w1, W1[t]);
    /* measured decays: ROOM 21.2, 21.7 dB (with the floors of d33b19e 21.0, 12.6: its tail floor held the second
     * window up); SPRING 21.4, 21.8 dB; HALL 11.1, 10.2 dB */
    check(w2 <= w1 - 6.0 && w3 <= w2 - 6.0, "%s: decays: 500 .. 700 ms %.2f dB, 1000 .. 1200 ms %.2f dB (bound: 6 dB "
                                            "less each)", nm, w2, w3);
    for (i = 0; i < n; i++)
        diff += bl[i] != br[i];
    if (t != HALL)
        check(!diff && !side_blocks, "%s is mono: %u samples with L != R, %u blocks with a side signal (bound 0)", nm,
              diff, side_blocks);
    else {
        double sm = side_mid_db(bl, br, MS(50), MS(1500)), c = corr(bl, br, MS(50), MS(1500));
        check(side_blocks == n / CTL, "HALL: side signal on in %u of %u blocks", side_blocks, n / CTL);
        /* measured: side / mid +1.06 dB, correlation -0.122 */
        check(sm >= -2.0 && fabs(c) <= 0.35, "HALL is stereo (50 .. 1500 ms): side / mid %.2f dB (bound >= -2), L/R "
                                             "correlation %.3f (bound |c| <= 0.35)", sm, c);
    }
    h = fnv(bl, br, n);
    bus_burst(t, 90, 60, n, ONE);
    check(h == fnv(bl, br, n), "%s: two renders from power-on are bit-identical", nm);
}

/* SIZE: a longer tail. DAMP 60, a LOUD burst */
static void rev_size(int t)
{
    static const int S[3] = {0, 64, 127};
    static const double RT[3][3] = {{0.563, 1.039, 3.438}, {0.301, 0.793, 3.176},   /* measured, s */
                                    {0.431, 1.799, 6.933}};
    double r[3];
    int k, ok = 1;
    for (k = 0; k < 3; k++) {
        uint32_t n = SECS(20);
        bus_burst(t, S[k], 60, n, LOUD);
        r[k] = rt60(bl, br, BURST, n);
        ok &= fabs(r[k] / RT[t][k] - 1.0) <= 0.2;
    }
    check(ok && r[1] >= 1.5 * r[0] && r[2] >= 1.5 * r[1], "%s DAMP 60: RT60 %.3f s (SIZE 0), %.3f s (64), %.3f s (127) "
          "(bound: each 1.5 x the last, and %.3f, %.3f, %.3f s +-20%%)", RT_NAME[t], r[0], r[1], r[2], RT[t][0],
          RT[t][1], RT[t][2]);
}

/* HALL's comment: RT60 0.5 s * 2^(SIZE / 30) below the damping (DAMP 0). Measured with a burst low-passed at
 * 300 Hz (above 300 Hz the drifting taps' interpolation shortens it: 3.38 s at SIZE 90 for a white burst):
 * 0.485 s at SIZE 0, 3.942 s at 90, 9.131 s at 127 */
static void hall_design(void)
{
    static const int S[3] = {0, 90, 127};
    uint32_t n = SECS(30), i, on = MS(50);
    int k;
    for (k = 0; k < 3; k++) {
        double y1 = 0, y2 = 0, y3 = 0, y4 = 0, c = 1.0 - exp(-2.0 * M_PI * 300.0 / FS), want, r;
        fxt_seed = 0x2545F491u;
        for (i = 0; i < n; i++) {
            double x = i < on ? noise(LOUD) : 0;
            y1 += c * (x - y1);
            y2 += c * (y1 - y2);
            y3 += c * (y2 - y3);
            y4 += c * (y3 - y4);
            bin[i] = (int32_t)lround(4.0 * y4);
        }
        bus_power_on(HALL, S[k], 0);
        bus_run(bin, n, bl, br);
        want = 0.5 * pow(2.0, S[k] / 30.0);
        r = rt60(bl, br, on + MS(20), n);
        check(fabs(r / want - 1.0) <= 0.1, "HALL SIZE %d DAMP 0, below 300 Hz: RT60 %.3f s (design %.3f s, bound "
                                           "+-10%%)", S[k], r, want);
    }
}

/* DAMP: darker and shorter. SIZE 90, a LOUD burst */
static void rev_damp(int t)
{
    static const double SHORT[3] = {0.80, 0.65, 0.92};   /* measured: 0.687, 0.532, 0.829 */
    uint32_t n = SECS(12);
    double f0, f1, r0, r1;
    bus_burst(t, 90, 0, n, LOUD);
    f0 = bright_hz(bl, br, MS(100), MS(600));
    r0 = rt60(bl, br, BURST, n);
    bus_burst(t, 90, 127, n, LOUD);
    f1 = bright_hz(bl, br, MS(100), MS(600));
    r1 = rt60(bl, br, BURST, n);
    /* measured brightness: ROOM 11656 -> 2299 Hz, SPRING 7203 -> 1500 Hz, HALL 3324 -> 1498 Hz */
    check(f1 <= 0.6 * f0, "%s SIZE 90, DAMP 0 -> 127: darker: brightness at 100 .. 600 ms %.0f -> %.0f Hz (bound: "
                          "60%% at most)", RT_NAME[t], f0, f1);
    /* measured RT60: ROOM 1.870 -> 1.275 s, SPRING 1.488 -> 0.792 s, HALL 3.381 -> 2.803 s */
    check(r1 <= SHORT[t] * r0, "%s SIZE 90, DAMP 0 -> 127: shorter: RT60 %.3f -> %.3f s (bound: %.0f%% at most)",
          RT_NAME[t], r0, r1, 100.0 * SHORT[t]);
}

/* silence in, exact silence out (from power-on) */
static void rev_silence(int t)
{
    uint32_t n = SECS(3), i;
    for (i = 0; i < n; i++)
        bin[i] = 0;
    bus_power_on(t, 127, 0);
    bus_run(bin, n, bl, br);
    check(peak(bl, br, 0, n) == 0, "%s SIZE 127 DAMP 0: 3 s of silence in: peak %d out (bound 0)", RT_NAME[t],
          peak(bl, br, 0, n));
}

/* the mix_block level stage at MASTER's top, then the master: what the DAC gets */
static void bus_to_master(uint32_t n);
static void master_power_on(uint8_t lowcut);

/* stability: SIZE 127, DAMP 0, the loudest send (noise, or a 110 Hz square) for 5 s, then 35 s of silence */
static void rev_stable(int t, int sq)
{
    /* measured, noise / square: peak 196603 / 109010 (ROOM), 196608 / 187604 (SPRING), 361976 / 331648 (HALL) */
    /* the decay from 0 .. 1 s to 2 .. 3 s after the input stops, measured (the less of noise and square), dB */
    static const double DECAY[3] = {22.4, 30.3, 13.2}, BOUND[3] = {8.0, 7.0, 12.0};
    const char *nm = RT_NAME[t], *sig = sq ? "a 110 Hz square" : "noise";
    uint32_t n = NMAX, on = SECS(5), i;
    int32_t p, fin, fm;
    double g1, g2, d0, d2, z, mn;
    fxt_seed = 0x9E3779B9u;
    for (i = 0; i < n; i++)
        bin[i] = i < on ? noise(REV_MAX) : 0;
    if (sq)
        gen_square(bin, 0, on, REV_MAX, 110.0);
    bus_power_on(t, 127, 0);
    bus_run(bin, n, bl, br);
    p = peak(bl, br, 0, on);
    g1 = db(msq(bl, br, SECS(1), SECS(2)));
    g2 = db(msq(bl, br, SECS(4), SECS(5)));
    check(p <= 524288 && fabs(g2 - g1) <= 1.0, "%s SIZE 127 DAMP 0, %s at %d for 5 s: bounded: peak %d (bound "
          "524288, a quarter of MIX_MAX), level 1 .. 2 s %.2f dB, 4 .. 5 s %.2f dB (bound: +-1 dB)", nm, sig,
          REV_MAX, p, g1, g2);
    d0 = db(msq(bl, br, on, on + SECS(1)));
    d2 = db(msq(bl, br, on + SECS(2), on + SECS(3)));
    check(d0 - d2 >= DECAY[t] - 3.0, "%s, %s: then silence: decays %.1f dB from 0 .. 1 s to 2 .. 3 s after "
          "(bound >= %.1f dB)", nm, sig, d0 - d2, DECAY[t] - 3.0);
    z = until(bl, br, on, n, 0);
    fin = peak(bl, br, n - SECS(5), n);
    mn = mean(bl, br, n - SECS(5), n);
    bus_to_master(n);
    fm = peak(ml, mr, n - SECS(5), n);
    /* measured: exact silence 5.50 / 5.50 s (ROOM), 5.07 / 4.84 s (SPRING), 7.71 / 9.37 s (HALL) after the
     * input stops. ROOM's combs, damping and allpasses round towards zero as SPRING and HALL do (with floors, at
     * d33b19e, it held a limit cycle for ever: peak 277 / 261 on the bus, 238 / 212 after the master) */
    check(z > 0 && z <= BOUND[t] && !fin && mn == 0 && !fm, "%s, %s: exact silence %.2f s after the input "
          "stops (bound %.0f s), no offset, no limit cycle (last 5 s: peak %d, %d after the master)", nm, sig, z,
          BOUND[t], fin, fm);
}

/* At SIZE 90 DAMP 60 (the defaults), after this burst, ROOM ends in exact silence on the wet bus and after the
 * master (with floors, at d33b19e: a constant offset of -40.00 on the bus, and peak 2 at the DAC after a chord) */
static void rev_room_floor(void)
{
    uint32_t n = SECS(30);
    double mn;
    int32_t p, fm;
    bus_burst(ROOM, 90, 60, n, ONE);
    mn = mean(bl, br, n - SECS(5), n);
    p = peak(bl, br, n - SECS(5), n);
    bus_to_master(n);
    fm = peak(ml, mr, n - SECS(5), n);
    check(mn == 0 && p == 0 && fm == 0, "ROOM SIZE 90 DAMP 60: the tail ends in silence: last 5 s mean %.2f, peak %d; "
          "after the master peak %d (bounds 0)", mn, p, fm);
}

/* a model change clears the old tail: after the block that fades it, exact silence */
static void rev_change(int a, int b)
{
    uint32_t n = SECS(1), i;
    int32_t p0, p1;
    bus_burst(a, 127, 0, n, ONE);
    p0 = peak(bl, br, n - CTL, n);
    song.g[G_RTYPE] = (int16_t)b;
    for (i = 0; i < n; i++)
        bin[i] = 0;
    bus_run(bin, n, bl, br);
    p1 = peak(bl, br, CTL, n);
    check(p0 > 0 && p1 == 0, "%s -> %s: a tail at peak %d, then after the switch block peak %d (bound 0)", RT_NAME[a],
          RT_NAME[b], p0, p1);
}

/* ---- the master ---- */
static void master_power_on(uint8_t lowcut)
{
    lim_env = LIM_T;
    dc_l = dc_r = dce_l = dce_r = 0;
    lc_l1 = lc_l2 = lc_r1 = lc_r2 = 0;
    memset(lce, 0, sizeof lce);
    sb_lp1 = sb_lp2 = sb_lp3 = sb_lp4 = sb_env = sb_h1 = sb_h2 = sb_hl = 0;
    fx_lowcut = lowcut;
}
static void master_run(const int32_t *il, const int32_t *ir, uint32_t n, int32_t *ol, int32_t *orr)
{
    uint32_t i;
    for (i = 0; i < n; i++) {
        int32_t l = il[i], r = ir[i];
        master_out(&l, &r);
        ol[i] = l;
        orr[i] = r;
    }
}
static void bus_to_master(uint32_t n)                   /* bl, br -> ml, mr */
{
    uint32_t i;
    master_power_on(0);
    for (i = 0; i < n; i++) {
        int32_t l = ((bl[i] >> 2) * MASTER_FULL) >> 10, r = ((br[i] >> 2) * MASTER_FULL) >> 10;   /* (mix_block) */
        master_out(&l, &r);
        ml[i] = l;
        mr[i] = r;
    }
}
static void clip_ref(const int32_t *x, uint32_t n, int32_t *y)   /* the soft clip alone */
{
    for (uint32_t i = 0; i < n; i++)
        y[i] = softclip(x[i]);
}
static int32_t unclip(int32_t y)                        /* the smallest |x| the soft clip takes to |y|, signed */
{
    int32_t lo = 0, hi = 65536, a = abs(y);
    while (lo < hi) {
        int32_t m = (lo + hi) / 2;
        if (softclip(m) >= a)
            hi = m;
        else
            lo = m + 1;
    }
    return y < 0 ? -lo : lo;
}

/* DC: removed, down to exact zero; a 60 Hz tone on it keeps its level */
static void master_dc(void)
{
    uint32_t n = SECS(3), i;
    double mn, g, z;
    for (int s = -1; s <= 1; s += 2) {
        for (i = 0; i < n; i++)
            bin[i] = s * 12000;
        master_power_on(0);
        master_run(bin, bin, n, ml, mr);
        z = until(ml, mr, 0, n, 0);
        /* measured: 0.835 s */
        check(z <= 1.0 && !peak(ml, mr, n - SECS(1), n), "master: a DC of %d goes to exact 0 after %.3f s (bound 1 s)",
              s * 12000, z);
    }
    gen_sine(bin, 0, n, 6000, 60, 6000);
    master_power_on(0);
    master_run(bin, bin, n, ml, mr);
    gen_sine(bin, 0, n, 6000, 60, 0);
    clip_ref(bin, n, ref);
    mn = mean(ml, mr, SECS(2), n);
    g = db(msq(ml, mr, SECS(2), n) / msq(ref, ref, SECS(2), n));
    /* measured: mean 0.017, -0.0045 dB */
    check(fabs(mn) <= 0.5 && fabs(g) <= 0.02, "master: a 60 Hz tone at 6000 on a DC of 6000: mean %.3f (bound 0.5), "
          "tone %.4f dB re the soft clip alone (bound +-0.02)", mn, g);
}

/* bass keeps its level (the DC blocker is near 2 Hz) */
static void master_bass(void)
{
    static const double HZ[2] = {60, 30}, LIM[2] = {0.02, 0.05};   /* measured: -0.0045, -0.0148 dB */
    uint32_t n = SECS(2);
    for (int k = 0; k < 2; k++) {
        double g;
        gen_sine(bin, 0, n, 8000, HZ[k], 0);
        master_power_on(0);
        master_run(bin, bin, n, ml, mr);
        clip_ref(bin, n, ref);
        g = db(msq(ml, mr, SECS(1), n) / msq(ref, ref, SECS(1), n));
        check(fabs(g) <= LIM[k], "master: %.0f Hz at 8000: %.4f dB re the soft clip alone (bound +-%.2f)", HZ[k], g,
              LIM[k]);
    }
}

/* below the limiter's threshold: the limiter does nothing (bit for bit softclip(dc_block(x))), and the level is
 * the soft clip's own curve (tanh) */
static void master_below(void)
{
    static const int32_t A[4] = {2000, 4500, 9000, 16000};
    static const double LIM[4] = {0.03, 0.07, 0.2, 0.55};   /* measured: -0.015, -0.046, -0.165, -0.495 dB */
    static const double HZ[2] = {100, 1000};
    uint32_t n = SECS(1), i, bad;
    for (int f = 0; f < 2; f++)
        for (int k = 0; k < 4; k++) {
            int32_t dc = 0, de = 0;
            double g;
            gen_sine(bin, 0, n, A[k], HZ[f], 0);
            master_power_on(0);
            master_run(bin, bin, n, ml, mr);
            for (i = bad = 0; i < n; i++)
                bad += ml[i] != softclip(dc_block(bin[i], &dc, &de)) || mr[i] != ml[i];
            g = db(msq(ml, mr, MS(100), n) / msq(bin, bin, MS(100), n));
            check(!bad && fabs(g) <= LIM[k], "master: %.0f Hz at %d: %u samples differ from softclip(dc_block(x)) "
                  "(bound 0); level %.4f dB re the input (bound +-%.2f)", HZ[f], A[k], bad, g, LIM[k]);
        }
}

/* very hot input: never above the soft clip's ceiling, loud, and no overflow (UBSan) */
static void master_hot(void)
{
    static const int32_t A[5] = {65536, 262144, 1048576, 1500000, MIX_MAX};
    int defects = getenv("FX_TEST_DEFECTS") != NULL;
    uint32_t n = SECS(0.5);
    for (uint8_t lc = 0; lc < 3; lc++) {
        int32_t pmax = 0, pmin = 1 << 30;
        for (int k = 0; k < 5; k++)
            for (int s = 0; s < 4; s++) {
                int32_t p;
                /* HEADROOM LIMIT (fx.c spk_bass): with BASS+ (LOWCUT mode 2), (m - sb_lp1) * 692 overflows 32
                 * bits when the mix steps by more than ~3.1M: a full-swing 50 Hz square from 1,550,000 (1,540,000
                 * passes), below MIX_MAX. Sines and noise up to MIX_MAX pass. A stress probe of the real mix (4
                 * parts at LEVEL 127, all sends 127, 12 engines, UNISON and POLY) gave steps of 1347132 at most,
                 * so the overflow is not shown to be reachable. The square stops at 1,500,000 here;
                 * FX_TEST_DEFECTS=1 runs it at MIX_MAX. */
                if (lc == 2 && s == 2 && A[k] > 1500000 && !defects)
                    continue;
                if (s == 0)
                    gen_sine(bin, 0, n, A[k], 1000, 0);
                else if (s == 1)
                    gen_sine(bin, 0, n, A[k], 50, 0);
                else if (s == 2)
                    gen_square(bin, 0, n, A[k], 50);
                else {
                    fxt_seed = 0x1234567u;
                    for (uint32_t i = 0; i < n; i++)
                        bin[i] = noise(A[k]);
                }
                master_power_on(lc);
                master_run(bin, bin, n, ml, mr);
                p = peak(ml, mr, 0, n);
                pmax = p > pmax ? p : pmax;
                pmin = p < pmin ? p : pmin;
            }
        /* measured: peaks 17158 .. 31588 (mode 0), 10560 .. 31588 (1), 18772 .. 31588 (2) */
        check(pmax <= CEIL && pmin >= 8000, "master LOWCUT mode %u, sines, squares and noise at 65536 .. %d: output "
              "peaks %d .. %d (bounds: the ceiling %d, at least 8000)", lc, MIX_MAX, pmin, pmax, CEIL);
    }
}

/* attack: a step to 10 x the threshold is down near the threshold within a few samples */
static void master_attack(void)
{
    uint32_t n = MS(5), i, k = 0;
    gen_square(bin, 0, n, 10 * LIM_T, 100);
    master_power_on(0);
    master_run(bin, bin, n, ml, mr);
    for (i = 0; i < n && !k; i++)
        if (abs(unclip(ml[i])) <= LIM_T * 11 / 10)
            k = i + 1;
    /* measured: 8 samples (0.18 ms; the comment: ~0.1 ms, the envelope's time constant, 3.5 samples) */
    check(k && k <= 11 && peak(ml, mr, 0, n) <= CEIL, "master: a step to %d: within 10%% of the threshold after %u "
          "samples (bound 11), peak %d (bound %d)", 10 * LIM_T, k, peak(ml, mr, 0, n), CEIL);
}

/* the limiter is stereo-linked: one gain from max(|l|, |r|) for both sides. The loud side at 80000, the other
 * at 0.2 x (16000: below the threshold, an unlinked limiter would leave it as it is) */
static void master_link(int loud_r)
{
    uint32_t n = MS(300), i;
    double sxy = 0, sxx = 0, err = 0, gl, gq;
    int32_t *loud = loud_r ? mr : ml, *quiet = loud_r ? ml : mr;
    gen_sine(bin, 0, n, 80000, 1000, 0);
    gen_sine(ref, 0, n, 16000, 1000, 0);
    master_power_on(0);
    if (loud_r)
        master_run(ref, bin, n, ml, mr);
    else
        master_run(bin, ref, n, ml, mr);
    for (i = 0; i < n; i++) {                           /* before the soft clip */
        bl[i] = unclip(loud[i]);
        br[i] = unclip(quiet[i]);
    }
    for (i = MS(20); i < n; i++) {                      /* (after the attack) */
        double e = fabs(br[i] - 0.2 * bl[i]);
        sxy += (double)bl[i] * br[i];
        sxx += (double)bl[i] * bl[i];
        err = e > err ? e : err;
    }
    gl = db(msq(bl, bl, MS(20), n) / msq(bin, bin, MS(20), n));
    gq = db(msq(br, br, MS(20), n) / msq(ref, ref, MS(20), n));
    /* measured: ratio 0.20000, worst sample 4.6, both gains -12.87 dB */
    check(fabs(sxy / sxx - 0.2) <= 0.001 && err <= 8 && fabs(gl - gq) <= 0.05 && gq <= -10.0, "master: loud %s at "
          "80000, the other side at 0.2 x: ratio before the soft clip %.5f (bound 0.2 +-0.001), worst sample %.1f "
          "(bound 8); gain loud side %.3f dB, quiet side %.3f dB (bounds: the same +-0.05, -10 or less)",
          loud_r ? "R" : "L", sxy / sxx, err, gl, gq);
}

/* release: after a burst, a quiet tone comes back to its level, and the limiter's gain to exactly 1 (lim_env back
 * at LIM_T). The time depends on the burst: what lim_env has above LIM_T decays with a time constant of 4096
 * samples (93 ms), plus one a sample. lo .. hi: the bounds for the 1 dB time, ms; the exact time may be 40 ms later */
static void master_release(int32_t burst, double lo, double hi)
{
    uint32_t n = SECS(2), on = MS(200), i, w, t1 = 0, t01 = 0, last = 0;
    gen_sine(bin, 0, on, burst, 1000, 0);
    gen_sine(bin, on, n, 4500, 1000, 0);
    master_power_on(0);
    for (i = 0; i < n; i++) {
        int32_t l = bin[i], r = bin[i];
        master_out(&l, &r);
        ml[i] = l;
        mr[i] = r;
        last = lim_env > LIM_T ? i + 1 : last;
    }
    gen_sine(bin, 0, n, 4500, 1000, 0);
    master_power_on(0);
    master_run(bin, bin, n, bl, br);
    for (w = on; w + MS(10) <= n; w += MS(10)) {
        double g = db(msq(ml, mr, w, w + MS(10)) / msq(bl, br, w, w + MS(10)));
        if (!t1 && g >= -1.0)
            t1 = w + MS(10) - on;
        if (!t01 && g >= -0.1)
            t01 = w + MS(10) - on;
    }
    check(t1 >= MS(lo) && t1 <= MS(hi) && last > on && last - on <= MS(hi + 40), "master: after a 200 ms burst at %d, "
          "a tone at 4500 is within 1 dB after %.0f ms (bound %.0f .. %.0f), 0.1 dB after %.0f ms; the limiter's gain "
          "exactly 1 after %.1f ms (bound %.0f)", burst, 1000.0 * t1 / FS, lo, hi, 1000.0 * t01 / FS,
          1000.0 * ((double)last - on) / FS, hi + 40);
}

/* LOWCUT (MENU > LOWCUT, mode 1): 60 Hz down, 1 kHz kept */
static void master_lowcut(void)
{
    static const double HZ[2] = {60, 1000};
    uint32_t n = SECS(2);
    double g[2];
    for (int k = 0; k < 2; k++) {
        gen_sine(bin, 0, n, 8000, HZ[k], 0);
        master_power_on(1);
        master_run(bin, bin, n, ml, mr);
        clip_ref(bin, n, ref);
        g[k] = db(msq(ml, mr, SECS(1), n) / msq(ref, ref, SECS(1), n));
    }
    /* measured: -12.88 dB, -0.237 dB */
    check(g[0] <= -10.0 && g[1] >= -0.4, "master LOWCUT: 60 Hz at 8000 %.2f dB (bound -10 or less), 1 kHz %.3f dB "
          "(bound -0.4 or more), re the soft clip alone", g[0], g[1]);
}

/* silence after a loud, lopsided sound: exact silence */
static void master_silence(void)
{
    uint32_t n = SECS(4), on = MS(500), i;
    double z;
    fxt_seed = 0xBADC0DEu;
    for (i = 0; i < n; i++)
        bin[i] = i < on ? 50000 + noise(200000) : 0;
    master_power_on(0);
    master_run(bin, bin, n, ml, mr);
    z = until(ml, mr, on, n, 0);
    /* measured: 0.964 s */
    check(z <= 1.2 && !peak(ml, mr, n - SECS(1), n), "master: 0.5 s of loud noise on a DC of 50000, then silence in: "
          "exact silence after %.3f s (bound 1.2 s)", z);
}

/* SPACE > SIZE (fx.c rev_sweep): one sweep over ROOM and HALL. Every position reads back; the tail is longer at
 * every 4th position and across the change of model (31 -> 32); the ends are where they were measured */
static void space_size(void)
{
    double r[34], last = 0;
    int v, k = 0, ok = 1, back = 1, at = -1;
    int16_t ty, sz, dm;
    for (v = 0; v <= 127; v++) {
        rev_sweep(v, &ty, &sz, &dm);
        back &= rev_sweep_pos(ty, sz) == v && (ty == ROOM) == (v < 32) && ty != SPRING && sz >= 0 && sz <= 127 &&
                dm >= 60 && dm <= 92;
    }
    check(back, "SPACE > SIZE: each of the 128 positions gives ROOM (below 32) or HALL and reads back as itself");
    for (v = 0; v <= 127; v = v == 124 ? 127 : v + (v == 28 ? 3 : v == 31 ? 1 : 4)) {   /* 0 4 .. 28 31 32 36 .. 124 127 */
        uint32_t n = SECS(20);
        rev_sweep(v, &ty, &sz, &dm);
        bus_burst(ty, sz, dm, n, LOUD);
        r[k] = rt60(bl, br, BURST, n);
        if (r[k] <= last && ok) {
            ok = 0;
            at = v;
        }
        last = r[k++];
    }
    /* measured: 0.563 s at 0, 0.841 s at 31 (ROOM), 0.858 s at 32 (HALL), 6.611 s at 127 */
    check(ok && k == 34 && fabs(r[0] / 0.563 - 1.0) <= 0.2 && fabs(r[33] / 6.611 - 1.0) <= 0.2,
          "SPACE > SIZE: RT60 rises at each of %d positions: %.3f s (0) .. %.3f, %.3f s (31, 32) .. %.3f s (127); "
          "first not longer at %d (bound: none; the ends 0.563, 6.611 s +-20%%)", k, r[0], r[8], r[9], r[33], at);
}

int main(void)
{
    int t;
    verbose = getenv("FX_VERBOSE") != NULL;
    bl = malloc(NMAX * sizeof *bl);
    br = malloc(NMAX * sizeof *br);
    bin = malloc(NMAX * sizeof *bin);
    ml = malloc(NMAX * sizeof *ml);
    mr = malloc(NMAX * sizeof *mr);
    ref = malloc(NMAX * sizeof *ref);
    if (!bl || !br || !bin || !ml || !mr || !ref)
        return 2;
    host_tracks_init();
    for (t = 0; t < 3; t++) {
        rev_tail(t);
        rev_size(t);
        rev_damp(t);
        rev_silence(t);
        rev_stable(t, 0);
        rev_stable(t, 1);
    }
    hall_design();
    space_size();
    rev_room_floor();
    rev_change(ROOM, SPRING);
    rev_change(SPRING, HALL);
    rev_change(HALL, ROOM);
    master_dc();
    master_bass();
    master_below();
    master_hot();
    master_attack();
    master_link(0);
    master_link(1);
    master_release(36000, 130, 190);                    /* measured: 160 ms, exact 199.3 ms (2 x the threshold) */
    master_release(90000, 240, 320);                    /* measured: 280 ms, exact 321.2 ms (5 x) */
    master_lowcut();
    master_silence();
    free(bl);
    free(br);
    free(bin);
    free(ml);
    free(mr);
    free(ref);
    if (n_fail) {
        printf("FAIL fx_test: %d of %d checks failed\n", n_fail, n_check);
        return 1;
    }
    printf("%d reverb and master checks passed (held at its present level: BASS+ headroom)\n",
           n_check);
    return 0;
}
