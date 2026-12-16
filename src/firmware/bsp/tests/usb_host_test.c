/* SPDX-License-Identifier: MPL-2.0
 * Copyright (C) 2026 Kerem Kilic (Ellic Studio)
 * Copyright (C) 2026 Adrien Tibi (Recursive Field Instruments)
 * Ported from Melodee; source revisions and MPL permission: see NOTICE. */
/* USB MIDI host (chip/usb_host.c, usb_host_desc.h): the production code against a model of the SIE and of
 * what hangs on the cable. The model answers EP0 requests the way a keyboard, a hub and a mass-storage stick do,
 * so this tests the enumeration order, the hub handling, the packet filter and the fault paths. It does not test
 * the controller: the register sequences come from the AC79 SDK's USB0 host code and need a bench.
 * Changes for flutter (MPL-2.0, as the file), marked "(flutter)": the stick's bulk side (a BOT device on a RAM disk)
 * and its tests, with FELUCCA_USB_HOST_MSC (run_usb_host_tests.sh's host-msc); USB0's interrupt modelled for it (SIEIE,
 * the interrupt called from the main loop's waits) */
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../chip/fm1_usb.h"
#ifndef FELUCCA_USB_HOST_MSC
#define FELUCCA_USB_HOST_MSC 0                          /* (flutter) (the stick's model below needs it before usb.c) */
#endif

/* ------------------------------------------------------- the devices --- */
enum { KBD, HUB, STICK, NDEV };
typedef struct {
    uint8_t addr, cfg, alt, present, in_default;
    uint8_t cls, mps0;
    const uint8_t *cfgd;
    uint16_t cfglen;
    uint8_t ports;                      /* hub: downstream devices by port (1-based), 0 = empty */
    uint8_t port_dev[8], port_pow[8], port_en[8], port_chg[8];
    uint32_t seen_set_cfg, seen_set_if, seen_probe;
} dev_t_;
static dev_t_ dev[NDEV];
static uint8_t kbd_cfg[128], stick_cfg[64], hub_cfg[32];
static uint16_t kbd_cfg_len;
static int root;                        /* the device on the root port, -1 none */
static uint8_t str_on;                  /* the devices answer string requests (the keyboard has a product string) */
static const char *str_product = "Test Keys 25";
static uint32_t str_reads;              /* the keyboard's product string read */
static dev_t_ *dflt;                    /* the device answering at address 0 */

static uint16_t build_kbd_cfg(uint8_t *d, int with_out)
{
    static const uint8_t body[] = {
        9, 4, 0, 0, 0, 1, 1, 0, 0,                      /* IF0 audio control */
        9, 0x24, 1, 0, 1, 9, 0, 1, 1,
        9, 4, 1, 0, 2, 1, 3, 0, 0,                      /* IF1 MIDI streaming, two endpoints */
        7, 0x24, 1, 0, 1, 0x41, 0,
        6, 0x24, 2, 1, 1, 0,
        9, 0x24, 3, 1, 3, 1, 2, 1, 0,
        9, 5, 0x02, 2, 64, 0, 0, 0, 0,                  /* OUT first, as many devices list it */
        5, 0x25, 1, 1, 1,
        9, 5, 0x81, 2, 64, 0, 0, 0, 0,                  /* EP1 IN bulk */
        5, 0x25, 1, 1, 3,
    };
    uint16_t n = 9u + sizeof body;
    static const uint8_t head[9] = {9, 2, 0, 0, 2, 1, 0, 0x80, 50};
    memcpy(d, head, 9);
    memcpy(d + 9, body, sizeof body);
    if (!with_out) {
        memmove(d + 58, d + 72, n - 72u);              /* remove OUT and its class-specific descriptor */
        n -= 14;
        d[31] = 1;
    }
    d[2] = (uint8_t)n;
    d[3] = (uint8_t)(n >> 8);
    return n;
}

static void devices_init(void)
{
    static const uint8_t stick[] = {9, 2, 32, 0, 1, 1, 0, 0x80, 50, 9, 4, 0, 0, 2, 8, 6, 0x50, 0,
                                    7, 5, 0x81, 2, 64, 0, 0, 7, 5, 0x02, 2, 64, 0, 0};
    static const uint8_t hub[] = {9, 2, 25, 0, 1, 1, 0, 0xE0, 50, 9, 4, 0, 0, 1, 9, 0, 0, 0,
                                  7, 5, 0x81, 3, 1, 0, 12};
    memset(dev, 0, sizeof dev);
    kbd_cfg_len = build_kbd_cfg(kbd_cfg, 1);
    memcpy(stick_cfg, stick, sizeof stick);
    memcpy(hub_cfg, hub, sizeof hub);
    dev[KBD] = (dev_t_){.present = 1, .cls = 0, .mps0 = 64, .cfgd = kbd_cfg, .cfglen = kbd_cfg_len};
    dev[HUB] = (dev_t_){.present = 1, .cls = 9, .mps0 = 64, .cfgd = hub_cfg, .cfglen = 25, .ports = 4};
    dev[STICK] = (dev_t_){.present = 1, .cls = 0, .mps0 = 8, .cfgd = stick_cfg, .cfglen = 32};
    root = -1;
    dflt = 0;
}

/* --------------------------------------------------- the SIE and bus --- */
static uint8_t regs[8][32], common[16], index_reg, rsp[512];
static uint32_t rsp_len, rsp_pos, ep_cnt[5];
static void *ep_radr[5];
static void *ep_tadr[5];
static uint32_t USB_CON0, line_state;
static uint8_t bus_dead;                /* nothing answers (cable pulled) */
static uint8_t ep0_timeout;             /* SETUP stays busy until the driver's deadline */
static uint32_t slow_until;              /* nothing answers before this many root resets (a device slow after a reset) */
static uint8_t devctl_ls;               /* the device is low speed */
static uint32_t ctl_requests, setup_requests, rx_toggle_clears;
static uint32_t tx_toggle_clears, off_count;
static uint32_t root_resets, host_attaches, port_resets[8];
static uint32_t sof_after, frame_n;                     /* (flutter) no frames go out until the bus's sof_after + 1st reset */
static uint32_t ie_on, irq_dead, intr_quiet;            /* (flutter) USB0's interrupt: SIEIE; none comes; nothing pending */
static uint32_t wire[512], wire_n;
static dev_t_ *pend_dev;
static uint8_t pend_addr;
static uint8_t rx_q[8][64];
static uint8_t rx_n[8];
static uint32_t rx_head, rx_tail;

static dev_t_ *by_addr(uint8_t a)
{
    int i;
    if (a == 0)
        return dflt;
    for (i = 0; i < NDEV; i++)
        if (dev[i].present && dev[i].addr == a && !dev[i].in_default)
            return &dev[i];
    return 0;
}

#if FELUCCA_USB_HOST_MSC
/* ----------------------------------- (flutter) the stick's bulk side --- */
/* The stick as a bulk-only (BOT) device: SCSI INQUIRY, TEST UNIT READY, REQUEST SENSE, READ CAPACITY(10), READ(10) and
 * WRITE(10) on a RAM disk, through its bulk OUT (host EP1, TX) and IN (host EP2, RX). Both ends' data toggles are kept:
 * a packet of the toggle its receiver has already seen is ACKed and dropped (counted in tog_errs), so a host that does
 * not reset its toggle where the stick resets its own shows. Each DMA into the host's memory writes 4 bytes past the
 * packet, as a DMA might: under ASan a buffer without room for them fails. Faults, each counting down: TEST UNIT READY
 * not ready, a unit attention, a READ's data stage stalled, a phase error, a CSW of another tag, a WRITE's first packet
 * NAKed for `busy` polls (a write the stick is busy with); nak: everything NAKed (a hung stick); hang_once: everything
 * NAKed from its first bulk packet until it is reset or configured again, once (a stick whose first start fails, as
 * the FM-1's first sticks did, and whose next works); cfg_refuse: its configuration descriptor refused that many times */
enum { SK_CBW, SK_IN, SK_OUT, SK_CSW };
#define SK_MAX 640u
static struct {
    uint8_t disk[SK_MAX * 512u];
    uint32_t sectors, block;                            /* what READ CAPACITY says */
    uint8_t state, halt_in, halt_out, d_in, d_out, h_in, h_out, tx_pend, nak, lun_stall;
    uint8_t key, asc, ascq, resp[64], pkt[64];
    const uint8_t *src;
    uint8_t *dst;
    uint32_t tag, dlen, have, done, status, phase_now;
    uint32_t not_ready, ua, stall_read, phase, bad_tag, busy, busy_left, hang_once, cfg_refuse;
    uint32_t cbws, resets, clears, tog_errs, proto_errs;
} sk;

static uint32_t sk_le(const uint8_t *p) { return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24; }
static uint32_t sk_be(const uint8_t *p) { return p[3] | (uint32_t)p[2] << 8 | (uint32_t)p[1] << 16 | (uint32_t)p[0] << 24; }
static void sk_put(uint8_t *p, uint32_t v, int be)
{
    for (int i = 0; i < 4; i++)
        p[be ? 3 - i : i] = (uint8_t)(v >> (8 * i));
}

static void sk_init(uint32_t sectors, uint32_t block)
{
    uint32_t i;
    memset(&sk, 0, sizeof sk);
    sk.sectors = sectors;
    sk.block = block;
    for (i = 0; i < sizeof sk.disk; i++)
        sk.disk[i] = (uint8_t)(i * 7u + (i >> 9));
}

static void sk_reset(void)                              /* a bus or port reset, SET_CONFIGURATION: the pipes as new */
{
    sk.state = SK_CBW;
    sk.halt_in = sk.halt_out = sk.d_in = sk.d_out = sk.tx_pend = 0;
    sk.busy_left = 0;
    if (sk.hang_once == 2u)
        sk.nak = 0, sk.hang_once = 0;
}

static void sk_hang_once(void)                          /* its first bulk packet: hung, until it is reset */
{
    if (sk.hang_once == 1u)
        sk.nak = 1, sk.hang_once = 2;
}

static int sk_here(void) { return by_addr(common[0]) == &dev[STICK]; }
static void sk_sense(uint8_t key, uint8_t asc) { sk.key = key, sk.asc = asc, sk.ascq = 0; }

static void sk_command(const uint8_t *c)                /* a CBW */
{
    const uint8_t *cdb = c + 15;
    uint32_t in = c[12] & 0x80u, lba = sk_be(cdb + 2), n = (uint32_t)cdb[7] << 8 | cdb[8];
    sk.cbws++;
    sk.tag = sk_le(c + 4);
    sk.dlen = sk_le(c + 8);
    sk.done = sk.have = sk.status = 0;
    sk.src = sk.resp;
    sk.dst = 0;
    sk.phase_now = sk.phase ? (sk.phase--, 1u) : 0u;
    switch (cdb[0]) {
    case 0x12:                                          /* INQUIRY */
        memset(sk.resp, 0, 36);
        sk.resp[1] = 0x80;                              /* removable */
        sk.resp[2] = 2;
        sk.resp[4] = 31;
        memcpy(sk.resp + 8, "TEST    STIK 2.0        1.00", 28);
        sk.have = 36;
        break;
    case 0x00:                                          /* TEST UNIT READY */
        if (sk.not_ready) {
            sk.not_ready--;
            sk.status = 1;
            sk_sense(2, 0x3A);                          /* NOT READY, medium not present */
        }
        break;
    case 0x03:                                          /* REQUEST SENSE (fixed format) */
        memset(sk.resp, 0, 18);
        sk.resp[0] = 0x70;
        sk.resp[2] = sk.key;
        sk.resp[7] = 10;
        sk.resp[12] = sk.asc;
        sk.resp[13] = sk.ascq;
        sk.have = 18;
        sk_sense(0, 0);
        break;
    case 0x25:                                          /* READ CAPACITY(10) */
        sk_put(sk.resp, sk.sectors - 1u, 1);
        sk_put(sk.resp + 4, sk.block, 1);
        sk.have = 8;
        break;
    case 0x28:                                          /* READ(10) */
    case 0x2A:                                          /* WRITE(10) */
        if (sk.ua) {
            sk.ua--;
            sk.status = 1;
            sk_sense(6, 0x28);                          /* UNIT ATTENTION, the medium may have changed */
        } else if (lba > sk.sectors || n > sk.sectors - lba || n * 512u != sk.dlen || !in != (cdb[0] == 0x2A)) {
            sk.status = 1;
            sk_sense(5, 0x21);                          /* ILLEGAL REQUEST (the host checks its range itself) */
            sk.proto_errs++;
        } else if (cdb[0] == 0x28 && sk.stall_read) {
            sk.stall_read--;
            sk.status = 1;
            sk_sense(3, 0x11);                          /* MEDIUM ERROR, unrecovered read error */
        } else if (cdb[0] == 0x28) {
            sk.src = sk.disk + lba * 512u;
            sk.have = n * 512u;
        } else {
            sk.dst = sk.disk + lba * 512u;
            sk.have = n * 512u;
            sk.busy_left = sk.busy;
        }
        break;
    default:
        sk.status = 1;
        sk_sense(5, 0x20);                              /* ILLEGAL REQUEST, invalid command */
        break;
    }
    if (!sk.dlen) {
        sk.state = SK_CSW;
    } else if (sk.status) {                             /* the data refused: its pipe halted (BOT 6.7.2, 6.7.3) */
        if (in)
            sk.halt_in = 1;
        else
            sk.halt_out = 1;
        sk.state = SK_CSW;
    } else {
        sk.state = in ? SK_IN : SK_OUT;
    }
}

static int sk_out(const uint8_t *p, uint32_t n)         /* a packet on the bulk OUT: 0 ACK, -1 STALL, -2 NAK */
{
    sk_hang_once();
    if (sk.nak)
        return -2;
    if (sk.halt_out)
        return -1;
    if (sk.h_out != sk.d_out) {                         /* ACKed and dropped: a toggle the stick has seen */
        sk.tog_errs++;
        sk.h_out ^= 1u;
        return 0;
    }
    sk.h_out ^= 1u;
    sk.d_out ^= 1u;
    if (sk.state == SK_CBW && n == 31u && !memcmp(p, "USBC", 4)) {
        sk_command(p);
    } else if (sk.state == SK_OUT) {
        uint32_t k = n < sk.dlen - sk.done ? n : sk.dlen - sk.done;
        if (sk.dst)
            memcpy(sk.dst + sk.done, p, k);
        sk.done += k;
        if (sk.done >= sk.dlen)
            sk.state = SK_CSW;
    } else {
        sk.proto_errs++;                                /* (a packet the stick did not expect) */
    }
    return 0;
}

static int sk_in(void)                                  /* an IN token: the packet in sk.pkt (its bytes), -1 STALL, -2 NAK */
{
    uint32_t k, end;
    sk_hang_once();
    for (;;) {
        if (sk.nak)
            return -2;
        if (sk.halt_in)
            return -1;
        if (sk.state == SK_IN) {
            end = sk.have < sk.dlen ? sk.have : sk.dlen;
            k = end - sk.done < 64u ? end - sk.done : 64u;
            memcpy(sk.pkt, sk.src + sk.done, k);
            sk.done += k;
            if (sk.done >= end) {
                sk.state = SK_CSW;
                if (sk.done < sk.dlen && k == 64u)
                    sk.halt_in = 1;                     /* less than asked, and no short packet to say so: halted */
            }
        } else if (sk.state == SK_CSW) {
            memcpy(sk.pkt, "USBS", 4);
            sk_put(sk.pkt + 4, sk.tag + (sk.bad_tag ? (sk.bad_tag--, 1u) : 0u), 0);
            sk_put(sk.pkt + 8, sk.dlen - sk.done, 0);
            sk.pkt[12] = sk.phase_now ? 2u : (uint8_t)sk.status;
            k = 13;
            sk.state = SK_CBW;
        } else {
            return -2;                                  /* nothing to send */
        }
        if (sk.d_in != sk.h_in) {                       /* the host ACKs and drops a toggle it has seen: lost */
            sk.d_in ^= 1u;
            sk.tog_errs++;
            continue;
        }
        sk.d_in ^= 1u;
        sk.h_in ^= 1u;
        return (int)k;
    }
}

static void sk_tx_done(int r)
{
    regs[1][17] = r == 0 ? 0u : r == -1 ? 0x20u : 3u;   /* ACK: TxPktRdy and FIFONotEmpty clear; RxStall; NAK: held */
    sk.tx_pend = r == -2;
}

static void sk_tx(uint32_t v)                           /* host EP1's TXCSR1 written, the stick addressed */
{
    if (v & 0x40u)
        sk.h_out = 0;                                   /* ClrDataTog */
    if (!(v & 1u)) {
        regs[1][17] = 0;                                /* flushed, or the flags cleared: a packet held is gone */
        sk.tx_pend = 0;
        return;
    }
    if (bus_dead) {
        regs[1][17] = 0x04;                             /* no handshake */
        return;
    }
    if (sk.state == SK_OUT && sk.busy_left && !sk.nak && !sk.halt_out) {
        regs[1][17] = 3;                                /* NAKed until busy_left reads have passed (sk_tx_poll) */
        sk.tx_pend = 1;
        return;
    }
    sk_tx_done(sk_out(ep_tadr[1], ep_cnt[1]));
}

static void sk_tx_poll(void)                            /* TXCSR1 read: a packet held back, taken at last */
{
    if (sk.tx_pend && sk.busy_left && !--sk.busy_left)
        sk_tx_done(sk_out(ep_tadr[1], ep_cnt[1]));
}

static void sk_rx(uint32_t v)                           /* host EP2's RXCSR1 written, the stick addressed */
{
    int k;
    if (v & 0x80u)
        sk.h_in = 0;                                    /* ClrDataTog */
    if (v != 0x20u) {                                   /* 0x10 releases the packet; 0 and 0x90 clear the flags */
        regs[2][20] = v == 0x10u ? (uint8_t)(regs[2][20] & ~1u) : 0u;
        return;
    }
    if (bus_dead) {
        regs[2][20] = 0x04;
        return;
    }
    k = sk_in();
    if (k < 0) {
        regs[2][20] = k == -1 ? 0x40u : 0x20u;          /* RxStall; NAK: the request stays */
        return;
    }
    assert(ep_radr[2]);
    memcpy(ep_radr[2], sk.pkt, (size_t)k);
    memset((uint8_t *)ep_radr[2] + k, 0xEE, 4);         /* (the word past the packet: see above) */
    regs[2][22] = (uint8_t)k;
    regs[2][23] = 0;
    regs[2][20] = 1;
}
#endif

static void bus_reset(void)
{
    int i;
    root_resets++;
#if FELUCCA_USB_HOST_MSC
    sk_reset();                                         /* (flutter) */
#endif
    for (i = 0; i < NDEV; i++) {
        dev[i].addr = 0;
        dev[i].cfg = 0;
        memset(dev[i].port_pow, 0, sizeof dev[i].port_pow);
        memset(dev[i].port_en, 0, sizeof dev[i].port_en);
        memset(dev[i].port_chg, 0, sizeof dev[i].port_chg);
    }
    dflt = root >= 0 ? &dev[root] : 0;
}

static int hub_port_dev(dev_t_ *h, uint32_t port)
{
    return port >= 1 && port <= h->ports ? (int)h->port_dev[port] - 1 : -1;
}

/* a SETUP packet to `d`: fill rsp, return 1 if answered, 0 if stalled */
static int answer(dev_t_ *d, const uint8_t *s)
{
    uint8_t rt = s[0], rq = s[1];
    uint16_t val = (uint16_t)(s[2] | s[3] << 8), idx = (uint16_t)(s[4] | s[5] << 8), len = (uint16_t)(s[6] | s[7] << 8);
    uint32_t n = 0;
    rsp_len = rsp_pos = 0;
    ctl_requests++;
    if (rt == 0x80 && rq == 6 && (val >> 8) == 1) {
        d->seen_probe++;
        uint8_t dd[18] = {18, 1, 0x00, 0x02, d->cls, 0, 0, d->mps0, 0x09, 0x12, 1, 0, 0, 1, 1, 2, 0, 1};
        memcpy(rsp, dd, 18);
        n = 18;
    } else if (rt == 0x80 && rq == 6 && (val >> 8) == 2) {
#if FELUCCA_USB_HOST_MSC
        if (d == &dev[STICK] && sk.cfg_refuse) {        /* (flutter) refused, then answered when asked again */
            sk.cfg_refuse--;
            return 0;
        }
#endif
        memcpy(rsp, d->cfgd, d->cfglen);
        n = d->cfglen;
    } else if (rt == 0x80 && rq == 6 && (val >> 8) == 3 && str_on) {   /* strings: languages, then iProduct (2) */
        uint32_t i;
        if ((val & 0xFFu) == 0) {
            static const uint8_t langs[4] = {4, 3, 0x09, 0x04};
            memcpy(rsp, langs, 4);
            n = 4;
        } else if ((val & 0xFFu) == 2 && idx == 0x0409 && d == &dev[KBD]) {
            for (i = 0; str_product[i]; i++) {
                rsp[2 + 2 * i] = (uint8_t)str_product[i];
                rsp[3 + 2 * i] = str_product[i] == '\x01' ? 0x20 : 0;   /* (\x01: a non-ASCII character, U+2001) */
            }
            rsp[0] = (uint8_t)(2 + 2 * i);
            rsp[1] = 3;
            n = rsp[0];
            str_reads++;
        } else {
            return 0;
        }
    } else if (rt == 0xA0 && rq == 6 && val == 0x2900 && d->ports) {
        uint8_t hd[9] = {9, 0x29, d->ports, 0, 0, 10, 0, 0, 0xFF};
        memcpy(rsp, hd, 9);
        n = 9;
    } else if (rt == 0x00 && rq == 5) {
        pend_dev = d;                                   /* takes effect after the status stage */
        pend_addr = (uint8_t)val;
    } else if (rt == 0x00 && rq == 9) {
        d->cfg = (uint8_t)val;
        d->seen_set_cfg++;
#if FELUCCA_USB_HOST_MSC
        if (d == &dev[STICK])
            sk_reset();                                 /* (flutter) */
#endif
    } else if (rt == 0x01 && rq == 11) {
        d->alt = (uint8_t)val;
        d->seen_set_if++;
    } else if (rt == 0x23 && rq == 3 && d->ports) {
        int c = hub_port_dev(d, idx);
        if (val == 8)
            d->port_pow[idx] = 1;
        if (val == 4 && d->port_pow[idx]) {
            port_resets[idx]++;
            d->port_en[idx] = 1;
            d->port_chg[idx] |= 0x10;
            if (c >= 0) {
                dev[c].addr = 0;
                dev[c].in_default = 1;
                dflt = &dev[c];
            }
#if FELUCCA_USB_HOST_MSC
            if (c == STICK)
                sk_reset();                             /* (flutter) */
#endif
        }
    } else if (rt == 0x23 && rq == 1 && d->ports) {
        if (val == 16)
            d->port_chg[idx] &= (uint8_t)~1u;
        if (val == 20)
            d->port_chg[idx] &= (uint8_t)~0x10u;
    } else if (rt == 0xA3 && rq == 0 && d->ports) {
        int c = hub_port_dev(d, idx);
        uint32_t st = (c >= 0 && d->port_pow[idx] ? 1u : 0u) | (d->port_en[idx] ? 2u : 0u) | 0x100u;
        rsp[0] = (uint8_t)st;
        rsp[1] = (uint8_t)(st >> 8);
        rsp[2] = d->port_chg[idx];
        rsp[3] = 0;
        n = 4;
#if FELUCCA_USB_HOST_MSC
    } else if (d == &dev[STICK] && rt == 0xA1 && rq == 0xFE) {   /* (flutter) GET MAX LUN */
        if (sk.lun_stall)
            return 0;
        rsp[0] = 0;
        n = 1;
    } else if (d == &dev[STICK] && rt == 0x21 && rq == 0xFF) {   /* Bulk-Only Mass Storage Reset: halts and toggles kept */
        sk.resets++;
        sk.state = SK_CBW;
        sk.busy_left = 0;
    } else if (d == &dev[STICK] && rt == 0x02 && rq == 1 && val == 0 && (idx == 0x81 || idx == 0x02)) {
        sk.clears++;                                    /* CLEAR_FEATURE(ENDPOINT_HALT): its toggle back to DATA0 */
        if (idx == 0x81)
            sk.halt_in = sk.d_in = 0;
        else
            sk.halt_out = sk.d_out = 0;
#endif
    } else {
        return 0;
    }
    rsp_len = n < len ? n : len;
    return 1;
}

static void deliver_rx(void)            /* an IN request is pending on EP1 and the keyboard has something */
{
    dev_t_ *d;
    if (regs[1][20] & 1u || !(regs[1][20] & 0x20u))
        return;
    if (bus_dead) {
        regs[1][20] = 0x04;
        return;
    }
    d = by_addr(common[0]);
    if (!d || d != &dev[KBD] || rx_head == rx_tail)
        return;
    assert(ep_radr[1]);                                 /* the host code gave EP1 its buffer */
    memcpy(ep_radr[1], rx_q[rx_tail % 8], rx_n[rx_tail % 8]);
    regs[1][22] = rx_n[rx_tail % 8];
    regs[1][23] = 0;
    rx_tail++;
    regs[1][20] = 1;
}

static int csr0_rx_kept;                                /* EP0 as the device's: writing 0 clears SentStall only */
static void mock_write(uint32_t r, uint32_t v)
{
    if (r == 14) {
        index_reg = (uint8_t)v;
    } else if (csr0_rx_kept && index_reg == 0 && r == 17 && !v) {
        regs[0][17] &= 1u;                              /* the device's SentStall cleared: RxPktRdy stays */
    } else if (r == 1 && (v & 8u)) {                    /* POWER: bus reset */
        bus_reset();
        common[r] = (uint8_t)v;
    } else if (r < 16) {
        common[r] = (uint8_t)v;
    } else if (index_reg == 0 && r == 17 && ep_radr[0]) { /* EP0 CSR, host (the host code gave EP0 its buffer) */
        dev_t_ *d = by_addr(common[0]);
        if (v == 0x0A) {
            setup_requests++;
            uint8_t s[8];
            memcpy(s, ep_radr[0], 8);
            if (ep0_timeout)
                regs[0][17] = 2;
            else if (bus_dead || !d || root_resets < slow_until || !answer(d, s))
                regs[0][17] = 0x10;                     /* no answer */
            else
                regs[0][17] = 0;
        } else if (v == 0x20) {
            uint32_t mps = d && d->mps0 ? d->mps0 : 8u, n = rsp_len - rsp_pos;
            if (n > mps)
                n = mps;
            memcpy(ep_radr[0], rsp + rsp_pos, n);
            rsp_pos += n;
            regs[0][22] = (uint8_t)n;
            regs[0][17] = 1;
        } else if (v == 0x60) {
            regs[0][22] = 0;
            regs[0][17] = bus_dead || !d ? 0x10 : 1;
            if (pend_dev) {
                pend_dev->addr = pend_addr;
                pend_dev->in_default = 0;
                if (pend_dev == dflt)
                    dflt = 0;
                pend_dev = 0;
            }
        } else if (v == 0x42) {
            regs[0][17] = bus_dead || !d ? 0x10 : 0;
        } else {
            regs[0][17] = (uint8_t)v;
        }
    } else if (index_reg == 1 && r == 17) {
        if (v & 0x40u) tx_toggle_clears++;
#if FELUCCA_USB_HOST_MSC
        if (sk_here()) {
            sk_tx(v);                                   /* (flutter) the stick's bulk OUT */
            return;
        }
#endif
        regs[1][17] = v & 1u ? 3u : 0u;               /* TXPKTRDY/FIFONotEmpty until an explicit ACK */
    } else if (index_reg == 1 && r == 20) {
        if (v == 0x20) {
            regs[1][20] = 0x20;
            deliver_rx();
        } else if (v == 0x10) {
            regs[1][20] &= (uint8_t)~1u;
        } else if (v == 0x80) {
            rx_toggle_clears++;                         /* ClrDataTog with nothing else */
            regs[1][20] = 0;
        } else {
            regs[1][20] = (uint8_t)v;
        }
#if FELUCCA_USB_HOST_MSC
    } else if (index_reg == 2 && r == 20 && sk_here()) {
        sk_rx(v);                                       /* (flutter) the stick's bulk IN */
#endif
    } else {
        regs[index_reg][r] = (uint8_t)v;
    }
}
static uint8_t last_read;
static void mock_rd(uint32_t r) { last_read = (uint8_t)r; }
static uint32_t mock_dt(void)
{
    uint32_t r = last_read;
    if (r == 15)
        return devctl_ls ? 0x20u : 0x40u;
#if FELUCCA_USB_HOST_MSC
    if (r == 12 || r == 13)                             /* (flutter) the frame number: going out once the bus has had
                                                         * more than sof_after resets (as the FM-1's first session) */
        return root_resets > sof_after ? (r == 12 ? (uint8_t)++frame_n : 0u) : 0u;
    if (index_reg == 1 && r == 17)
        sk_tx_poll();                                   /* (flutter) */
    if (r == 6 && ie_on)
        return intr_quiet ? 0u : 0x08u;                 /* (flutter) INTRUSB while the interrupt is on: a SOF each
                                                         * millisecond (intr_quiet: nothing, an interrupt that stays) */
#endif
    return r < 16 ? common[r] : regs[index_reg][r];
}
static void mock_enable(uint32_t eps) { (void)eps; }
static void mock_txbuf(uint32_t ep, void *p) { ep_tadr[ep] = p; }
static void mock_rxbuf(uint32_t ep, void *p) { ep_radr[ep] = p; }
static void mock_send(uint32_t ep, void *p, uint32_t n) { ep_tadr[ep] = p; ep_cnt[ep] = n; }
static void mock_ep0_send(void *p, uint32_t n) { mock_send(0, p, n); }
static void mock_ep0_buf(void *p) { ep_radr[0] = p; }
static void mock_nop(void) {}
static void mock_off(void) { off_count++; USB_CON0 = 0; }
static void mock_attach(void *p) { (void)p; }
static void mock_host_attach(void *p) { host_attaches++; ep_radr[0] = p; USB_CON0 = 0x25; }
static uint32_t mock_one(void) { return 1; }
static uint32_t mock_zero(void) { return 0; }
static uint32_t mock_line(void) { return line_state; }
static void fm1_delay_ms(uint32_t ms) { (void)ms; }

#define fm1_usb_ep_enable mock_enable
#define fm1_usb_ep_txbuf mock_txbuf
#define fm1_usb_ep_rxbuf mock_rxbuf
#define fm1_usb_ep_send mock_send
#define fm1_usb_ep0_send mock_ep0_send
#define fm1_usb_ep0_buf mock_ep0_buf
#define fm1_usb_ep4_rxbuf(p) mock_rxbuf(4, p)
#define fm1_usb_ep4_send(p, n) mock_send(4, p, n)
#define fm1_usb_rx_sync mock_nop
#define fm1_usb_sie_on mock_one
#define fm1_usb_sie_done mock_one
#define fm1_usb_sie_wr_start mock_write
#define fm1_usb_sie_rd_start mock_rd
#define fm1_usb_sie_data mock_dt
#define fm1_usb_reset mock_nop
#define fm1_usb_off mock_off
#define fm1_usb_attach mock_attach
#define fm1_usb_host_attach mock_host_attach
#define fm1_usb_line mock_line
#define fm1_usb_sof_take mock_zero
#define fm1_wdt_feed() (fm1_ms++)                       /* the host code's waits run on this clock */
#define UD_CON0() 0u                                    /* (flutter) the stick's trace: CON0 is not modelled */
#define UD_TICKS() 0u                                   /* (flutter) nor the time's ticks (usb_drive_timing) */
#define UD_TICKS_PER_US 24u
#if FELUCCA_USB_HOST_MSC                                /* (flutter) USB0's interrupt: SIEIE, and the interrupt itself
                                                         * called from the main loop's waits while it is on (none comes
                                                         * with irq_dead) */
void fm1_usb_irq(void);
#define UD_IE() ie_on
#define UD_IE_SET(on) ((void)(ie_on = (on) != 0))
#define UD_IRQ_ATTACH() ((void)0)
#define UD_IRQ_SIM() (ie_on && !irq_dead ? fm1_usb_irq() : (void)0)
#endif
#define RING_PUBLISH() ((void)0)
#ifndef TEST_UAC
#define TEST_UAC 0
#endif
#ifndef TEST_HOST
#define TEST_HOST 1
#endif
#ifndef TEST_CDC
#define TEST_CDC 1
#endif
#ifndef TEST_48K
#define TEST_48K 0
#endif
#ifndef TEST_OUT
#define TEST_OUT TEST_UAC
#endif
#define FELUCCA_UAC TEST_UAC
#define FELUCCA_CDC TEST_CDC
#define FELUCCA_OTA 0
#define FELUCCA_USB_HOST TEST_HOST
#define FELUCCA_UAC_48K TEST_48K
static uint64_t pace_t, pace_tick_num = 1u, pace_tick_den = 2500u;   /* test_uac_pace's time and crystal */
static uint32_t pace_clock(void) { return (uint32_t)(pace_t * pace_tick_num / pace_tick_den); }
#define FELUCCA_UAC_CLOCK() pace_clock()
#define FELUCCA_UAC_OUT TEST_OUT
#define HALF_FRAMES 128u
static volatile uint32_t render_peak;
static volatile uint8_t render_busy;
static uint8_t sx_seen[8];                              /* FELUCCA_SYSEX_BYTE: the bytes the hook saw */
static uint32_t sx_seen_n;
#define FELUCCA_SYSEX_BYTE(b) (sx_seen_n < sizeof sx_seen ? (void)(sx_seen[sx_seen_n++] = (b)) : (void)0)
#ifdef TEST_SERIAL
const char *test_serial_fn(void) { return "0123456789ABCDEF"; }   /* FELUCCA_USB_SERIAL_FN: this device's serial number */
#define FELUCCA_USB_SERIAL_FN test_serial_fn
#endif
#include "../chip/usb.c"

/* ------------------------------------------- the device's descriptors --- */
/* The configuration descriptor read as a host reads it: the interfaces in order, the audio control header's
 * collection, the endpoints, the IADs; then SET_INTERFACE through ep0_service, as the host sends it. Built in every
 * option set (run_usb_host_tests.sh); TEST_GOLDEN_PLAIN / TEST_GOLDEN_CDC hold the CRC-32 of the device +
 * configuration descriptors as the bsp built them before FELUCCA_UAC_MIDI_LAST, for the option sets that existed. */
#ifndef FELUCCA_UAC_MIDI_LAST
#define FELUCCA_UAC_MIDI_LAST 0
#endif
#ifndef FELUCCA_UAC_IAD
#define FELUCCA_UAC_IAD 0
#endif
typedef struct {
    uint8_t num, cls, sub, alts, nep[2], ep[2][2];
} t_if;
enum { T_AC, T_AS, T_ASO, T_MIDI, T_COMM, T_DATA };
static uint32_t t_crc32(uint32_t c, const uint8_t *p, uint32_t n)
{
    c = ~c;
    while (n--) {
        c ^= *p++;
        for (int k = 0; k < 8; k++)
            c = c >> 1 ^ (0xEDB88320u & (0u - (c & 1u)));
    }
    return ~c;
}
static uint8_t t_role(const t_if *f)
{
    if (f->cls == 1)
        return f->sub == 1 ? T_AC : f->sub == 3 ? T_MIDI : f->ep[1][0] == 0x84 ? T_AS : T_ASO;
    return f->cls == 2 ? T_COMM : T_DATA;
}
static const char *T_NAME[] = {"AC", "AS in", "AS out", "MIDI", "CDC comm", "CDC data"};

static void t_setup(uint8_t rt, uint8_t rq, uint16_t val, uint16_t idx, uint16_t len)
{
    const uint8_t s[8] = {rt, rq, (uint8_t)val, (uint8_t)(val >> 8), (uint8_t)idx, (uint8_t)(idx >> 8),
                          (uint8_t)len, (uint8_t)(len >> 8)};
    memcpy(ep0buf, s, 8);
    usb.e0_tx = 0;
    sie_wr(S_INDEX, 0);
    regs[0][17] = 0x01;                                 /* RxPktRdy: a SETUP waits */
    ep0_service();
}
static int t_acked(void) { return regs[0][17] == 0x48; }

/* one presentation: the device + configuration descriptors as get_desc gives them; returns their CRC-32 */
static uint32_t check_descriptors(int cdc_on, int verbose)
{
    const uint8_t *dv, *c;
    uint16_t dl, cl;
    t_if f[8];
    uint8_t nf = 0, coll[4] = {0}, ncoll = 0, iad[3][2], niad = 0, iad_at[3], ac_cs = 0, i;
    uint16_t ac_total = 0, ac_sum = 0;
    int in_ac = 0;
#if FELUCCA_CDC
    usb_cdc_on = (uint8_t)cdc_on;
#endif
    assert(get_desc(0x0100, &dv, &dl) && dl == 18 && dv[0] == 18 && dv[1] == 1);
#ifdef TEST_SERIAL
    {   /* the serial number: string USB_STR_SERIAL (0x30 on our line, clear of the audio's names), the function's, whole */
        const uint8_t *sd;
        uint16_t sl;
        assert(dv[16] == USB_STR_SERIAL);
        assert(get_desc(0x0300 | USB_STR_SERIAL, &sd, &sl) && sd[1] == 3 && sl == sd[0] && sl == 2u + 2u * 16u);
        for (uint32_t j = 0; j < 16u; j++)
            assert(sd[2 + 2 * j] == (uint8_t)"0123456789ABCDEF"[j] && sd[3 + 2 * j] == 0);
    }
#else
    assert(dv[16] == 0);                                /* no serial number */
#endif
    assert(get_desc(0x0200, &c, &cl) && c[1] == 2);
    assert((c[2] | c[3] << 8) == cl);                   /* wTotalLength: the whole descriptor */
    memset(f, 0, sizeof f);
    for (uint32_t p = c[0]; p < cl; p += c[p]) {
        const uint8_t *d = c + p;
        assert(d[0] >= 2 && p + d[0] <= cl);
        if (d[1] == 4) {                                /* interface */
            in_ac = d[5] == 1 && d[6] == 1;
            if (d[3] == 0) {
                assert(nf < 8 && d[2] == nf);           /* numbered 0.. in the order they come */
                f[nf].num = d[2];
                f[nf].cls = d[5];
                f[nf].sub = d[6];
                nf++;
            } else
                assert(nf && d[2] == f[nf - 1].num && d[3] == f[nf - 1].alts + 1u);
            f[nf - 1].alts = d[3];
        } else if (d[1] == 5) {                         /* endpoint, of the interface setting before it */
            t_if *g = &f[nf - 1];
            uint8_t a = g->alts > 1 ? 1 : g->alts;
            assert(g->nep[a] < 2);
            g->ep[a][g->nep[a]++] = d[2];
        } else if (d[1] == 0x0B) {                      /* IAD: before the first interface it groups */
            assert(niad < 3 && d[0] == 8 && d[2] == nf);
            iad[niad][0] = d[2];
            iad[niad][1] = d[3];
            iad_at[niad++] = d[4];
        } else if (d[1] == 0x24 && in_ac) {             /* class-specific audio control */
            if (d[2] == 1) {
                ac_total = (uint16_t)(d[5] | d[6] << 8);
                ncoll = d[7];
                assert(d[0] == 8 + ncoll && ncoll <= 4);
                memcpy(coll, d + 8, ncoll);
            }
            ac_sum = (uint16_t)(ac_sum + d[0]);
            ac_cs++;
        }
    }
    assert(c[4] == nf && ac_cs && ac_total == ac_sum);

    /* what it should be, written out independently of the descriptor macros */
    const int has_uac = FELUCCA_UAC, out = FELUCCA_UAC_OUT, ml = FELUCCA_UAC_MIDI_LAST, nas = has_uac + out;
    const int as_first = FELUCCA_UAC_AS_FIRST && !ml;
    const int cdc_first = cdc_on && FELUCCA_USB_LAYOUT == 1;
    uint8_t want[8], nw = 0, aud;
    if (cdc_first) {
        want[nw++] = T_COMM;
        want[nw++] = T_DATA;
    }
    aud = nw;
    want[nw++] = T_AC;
    if (!ml)
        want[nw++] = T_MIDI;
    for (i = 0; i < nas; i++)
        want[nw++] = (uint8_t)(i ? T_ASO : T_AS);
    if (ml)
        want[nw++] = T_MIDI;
    if (cdc_on && !cdc_first) {
        want[nw++] = T_COMM;
        want[nw++] = T_DATA;
    }
    assert(nf == nw);
    for (i = 0; i < nf; i++)
        assert(t_role(&f[i]) == want[i]);
    if (verbose) {
        printf("  %s: interfaces", cdc_on ? "with the console" : "plain");
        for (i = 0; i < nf; i++)
            printf(" %u %s%s", f[i].num, T_NAME[t_role(&f[i])], i + 1 < nf ? "," : "");
        printf("; AC collection");
        for (i = 0; i < ncoll; i++)
            printf(" %u", coll[i]);
        printf("; %u bytes, bcdDevice %02X.%02X\n", cl, dv[13], dv[12]);
    }
    /* the collection: the audio function's streaming interfaces and MIDI, in the order the option asks */
    {
        uint8_t wc[4], nwc = 0, midi = 0, as0 = 0;
        for (i = 0; i < nf; i++) {
            if (want[i] == T_MIDI)
                midi = i;
            if (want[i] == T_AS && !as0)
                as0 = i;
        }
        if (!has_uac)
            wc[nwc++] = midi;
        else if (ml == 2)
            for (i = 0; i < nas; i++)
                wc[nwc++] = (uint8_t)(as0 + i);
        else if (ml || as_first) {
            for (i = 0; i < nas; i++)
                wc[nwc++] = (uint8_t)(as0 + i);
            wc[nwc++] = midi;
        } else {
            wc[nwc++] = midi;
            for (i = 0; i < nas; i++)
                wc[nwc++] = (uint8_t)(as0 + i);
        }
        assert(ncoll == nwc && !memcmp(coll, wc, nwc));
        assert(ac_total == (has_uac ? (out ? 53 : 31) - (ml == 2) : 9));
    }
    /* the endpoints never move */
    for (i = 0; i < nf; i++) {
        const t_if *g = &f[i];
        switch (want[i]) {
        case T_AC: assert(g->alts == 0 && g->nep[0] == 0); break;
        case T_MIDI: assert(g->alts == 0 && g->nep[0] == 2 && g->ep[0][0] == 0x01 && g->ep[0][1] == 0x81); break;
        case T_AS: assert(g->alts == 1 && !g->nep[0] && g->nep[1] == 1 && g->ep[1][0] == 0x84); break;
        case T_ASO: assert(g->alts == 1 && !g->nep[0] && g->nep[1] == 1 && g->ep[1][0] == 0x04); break;
        case T_COMM: assert(g->nep[0] == 1 && g->ep[0][0] == 0x82); break;
        case T_DATA: assert(g->nep[0] == 2 && g->ep[0][0] == 0x03 && g->ep[0][1] == 0x83); break;
        }
    }
    /* IADs: with the console, one per function; plain, the audio function's only with FELUCCA_UAC_IAD */
    {
        uint8_t fn = (uint8_t)(1 + nas + (ml != 2)), k = 0;
        int plain_iad = FELUCCA_UAC_IAD && has_uac;
        if (cdc_on) {
            assert(niad == 2);
            if (cdc_first)
                assert(iad[0][0] == 0 && iad[0][1] == 2 && iad_at[0] == 2), k = 1;
            assert(iad[k][0] == aud && iad[k][1] == fn && iad_at[k] == 1);
            if (!cdc_first)
                assert(iad[1][0] == nf - 2 && iad[1][1] == 2 && iad_at[1] == 2);
            assert(dv[2] == 0x00 && dv[3] == 0x02);
        } else {
            assert(niad == (plain_iad ? 1 : 0));
            if (plain_iad)
                assert(iad[0][0] == 0 && iad[0][1] == fn && iad_at[0] == 1);
            if (plain_iad)
                assert(dv[4] == 0xEF && dv[5] == 2 && dv[6] == 1 && dv[2] == 0x00 && dv[3] == 0x02);
            else
                assert(dv[4] == 0 && dv[5] == 0 && dv[6] == 0 && dv[2] == 0x10 && dv[3] == 0x01);
        }
    }
    /* bcdDevice: each option set its own, so a host never reuses what it cached for another */
    {
        uint32_t lo = 0x10u * (uint32_t)(has_uac + FELUCCA_UAC_48K) + 0x20u * (uint32_t)(FELUCCA_UAC_CH > 2) + 0x40u * (uint32_t)out + 0x08u * (uint32_t)as_first
                      + 0x80u * (uint32_t)(ml == 1) + (cdc_on ? 0x01u + 2u * FELUCCA_USB_LAYOUT : 0u);
        uint32_t hi = 3u + (uint32_t)(ml == 2) + 2u * (uint32_t)(FELUCCA_UAC_IAD && has_uac);
        assert(dv[12] == lo && dv[13] == hi);
    }
    /* SET_INTERFACE: the stream starts and stops on its own interface only */
    usb.config = 1;
    for (i = 0; i < nf; i++) {
        uint8_t n = f[i].num;
        if (want[i] == T_AS || want[i] == T_ASO) {
#if FELUCCA_UAC
            volatile uint8_t *alt = &uac.alt;
#if FELUCCA_UAC_OUT
            if (want[i] == T_ASO)
                alt = &uo.alt;
#endif
            t_setup(0x01, 0x0B, 1, n, 0);
            assert(t_acked() && *alt == 1);
            t_setup(0x81, 0x0A, 0, n, 1);
            assert(ep_cnt[0] == 1 && ep0buf[0] == 1);
            for (uint8_t j = 0; j < nf; j++)            /* alt 1 elsewhere: the other stream's, or stalled */
                if (j != i) {
                    int stream = want[j] == T_AS || want[j] == T_ASO;
                    t_setup(0x01, 0x0B, 1, f[j].num, 0);
                    assert(t_acked() == stream && *alt == 1);
                    t_setup(0x01, 0x0B, 0, f[j].num, 0);
                    assert(t_acked() && *alt == 1);
                }
            t_setup(0x01, 0x0B, 0, n, 0);
            assert(t_acked() && *alt == 0);
#endif
        } else {
            t_setup(0x01, 0x0B, 1, n, 0);
            assert(!t_acked());
            t_setup(0x01, 0x0B, 0, n, 0);
            assert(t_acked());
            t_setup(0x81, 0x0A, 0, n, 1);
            assert(ep_cnt[0] == 1 && ep0buf[0] == 0);
        }
    }
    usb.config = 0;
    return t_crc32(t_crc32(0, dv, 18), c, cl);
}

static void test_descriptors(void)
{
    uint32_t plain, cdc = 0;
    int verbose = getenv("USB_DESC_DUMP") != 0;
    usb_start();
    plain = check_descriptors(0, verbose);
#if FELUCCA_CDC
    cdc = check_descriptors(1, verbose);
    usb_cdc_on = FELUCCA_CDC_DEFAULT != 0;
#endif
    if (getenv("USB_DESC_CRC"))
        printf("crc plain %08X cdc %08X\n", plain, cdc);
#ifdef TEST_GOLDEN_PLAIN
    assert(plain == (uint32_t)TEST_GOLDEN_PLAIN);
#endif
#ifdef TEST_GOLDEN_CDC
    assert(cdc == (uint32_t)TEST_GOLDEN_CDC);
#endif
    usb_detach();
    puts("USB device: descriptors as a host reads them, SET_INTERFACE on the streams: OK");
}

#if FELUCCA_USB_HOST
/* ---------------------------------------------------------- the tests --- */
static void connect(int which)
{
    devices_init();
    root = which;
    bus_dead = devctl_ls = ep0_timeout = 0;
    sof_after = 0;
    slow_until = 0;
    memset(common, 0, sizeof common);
    memset(regs, 0, sizeof regs);
    dflt = 0;
    rx_head = rx_tail = 0;
    mi_r = mi_w = 0;
    mo_r = mo_w = 0;
    wire_n = 0;
    root_resets = host_attaches = 0;
    memset(port_resets, 0, sizeof port_resets);
    midi_in_overflow = 0;
    if (which == HUB) {
        dev[HUB].port_dev[1] = STICK + 1;               /* port 1: a mass-storage stick, port 3: the keyboard */
        dev[HUB].port_dev[3] = KBD + 1;
    }
    line_state = 2;
    uh.pkts = uh.events = 0;
}

static void host_on(void)
{
    usb_host_switch(1);
    usb_host_task(fm1_ms);
    assert(uh.on && uh.msg == UH_MSG_ON && !usb.up);
    uh.msg = 0;
}

static int enumerate(void)                              /* the main loop until run or give-up */
{
    int k;
    for (k = 0; k < 400 && !uh.run; k++) {
        fm1_ms += 20;
        usb_host_task(fm1_ms);
    }
    return uh.run;
}

static void push_packet(uint32_t pkt)
{
    uint8_t *q = rx_q[rx_head % 8];
    q[0] = (uint8_t)pkt;
    q[1] = (uint8_t)(pkt >> 8);
    q[2] = (uint8_t)(pkt >> 16);
    q[3] = (uint8_t)(pkt >> 24);
    rx_n[rx_head % 8] = 4;
    rx_head++;
}

static void poll_n(int n)
{
    while (n--) {
        usb_poll();
        deliver_rx();
    }
}

static void test_parse(void)
{
    uh_midi_t m;
    uint8_t cut[128];
    assert(uh_parse_midi(kbd_cfg, kbd_cfg_len, &m));
    assert(m.found && m.cfg == 1 && m.iface == 1 && m.alt == 0 && m.in_ep == 1 && m.in_type == 2 &&
           m.in_mps == 64 && m.out_ep == 2);
    assert(!uh_parse_midi(stick_cfg, 32, &m) && !m.found);
    assert(!uh_parse_midi(hub_cfg, 25, &m));
    memcpy(cut, kbd_cfg, kbd_cfg_len);
    assert(uh_parse_midi(cut, 76, &m) && m.out_ep && !m.in_ep); /* OUT remains usable when IN is truncated */
    assert(uh_parse_midi(cut, kbd_cfg_len, &m));
    cut[72] = 0;                                            /* a zero-length descriptor ends the walk safely */
    assert(uh_parse_midi(cut, kbd_cfg_len, &m) && m.out_ep && !m.in_ep);
    assert(uh_midi_ok(0x643C9009u) == 0x643C9009u);        /* note on ch0 */
    assert(uh_midi_ok(0x643C9019u) == 0x643C9009u);        /* cable 1 is dropped */
    assert(uh_midi_ok(0x0000F80Fu) == 0x0000F80Fu);        /* clock */
    assert(uh_midi_ok(0x0000F70Fu) == 0 && uh_midi_ok(0x4F7DF004u) == 0);   /* SysEx, other realtime */
    assert(uh_midi_ok(0x643C8009u) == 0);                  /* CIN does not match status */
    assert(uh_midi_ok(0x003CC00Cu) == 0x003CC00Cu);        /* program change */
    assert(uh_midi_ok(0x64BC9009u) == 0 && uh_midi_ok(0xE43C9009u) == 0);   /* data bytes with bit 7 */
    puts("USB host: descriptor walk and packet filter: OK");
}

static void test_keyboard(int via_hub)
{
    connect(via_hub ? HUB : KBD);
    host_on();
    assert(enumerate());
    assert(uh.run && uh.msg == UH_MSG_MIDI);
    uh.msg = 0;
    assert(dev[KBD].cfg == 1 && dev[KBD].addr == uh.dev && dev[KBD].addr != 0);
    if (via_hub) {
        assert(dev[HUB].cfg == 1 && dev[HUB].addr == 1);
        assert(dev[STICK].addr != 0 && dev[STICK].addr != dev[KBD].addr);   /* the stick was addressed, then passed over */
        assert(dev[KBD].addr == 4);                    /* stable address per hub port */
    } else {
        assert(dev[KBD].addr == 1);
    }
    assert(common[0] == dev[KBD].addr);                 /* FADDR is the keyboard's for the endpoint */
    assert(regs[1][26] == (2 << 4 | 1));                /* RXTYPE: bulk, endpoint 1 */
    assert(regs[1][19] == 0xFF);

    /* events: note on, SysEx (dropped), clock, note on from cable 1 */
    push_packet(0x643C9009u);                           /* cin 9: 90 3C 64 */
    push_packet(0x4F7DF004u);                           /* SysEx start: dropped */
    push_packet(0x0000F80Fu);                           /* clock */
    push_packet(0x7F409119u);                           /* cable 1 note on ch1 */
    poll_n(8);
    assert(mi_w - mi_r == 3);
    assert(midi_in_q[mi_r % MQ] == 0x643C9009u && midi_in_source[mi_r % MQ] == 1);
    assert(midi_in_q[(mi_r + 1) % MQ] == 0x0000F80Fu);
    assert(midi_in_q[(mi_r + 2) % MQ] == 0x7F409109u);  /* the cable bits are gone */
    assert(uh.pkts == 4 && uh.events == 3);

    /* a full ring holds the packet back instead of overflowing */
    mi_r = mi_w = 0;
    mi_w = MQ - 10u;                                    /* fewer than EP1_ROOM free */
    mi_r = 0;
    push_packet(0x643C9009u);
    poll_n(4);
    assert(mi_w == MQ - 10u && !midi_in_overflow);
    mi_r = mi_w;                                        /* the main loop drained it */
    poll_n(2);
    assert(mi_w == mi_r + 1u);
    mi_r = mi_w;

    /* the cable goes: errors, then a fault the main loop recovers from */
    bus_dead = 1;
    line_state = 0;
    rx_toggle_clears = 0;
    poll_n(40);
    assert(!uh.run && uh.fault);
    assert(rx_toggle_clears == 0);                      /* errors never reset the data toggle */
    fm1_ms += 20;
    usb_host_task(fm1_ms);
    assert(!uh.fault && !uh.run && uh.msg == UH_MSG_LOST);
    uh.msg = 0;
    for (int k = 0; k < 100; k++) {                     /* nothing attached: nothing happens */
        fm1_ms += 20;
        usb_host_task(fm1_ms);
    }
    assert(!uh.run && uh.msg == 0);

    /* plugged in again */
    bus_dead = 0;
    bus_reset();
    line_state = 2;
    assert(enumerate() && uh.msg == UH_MSG_MIDI);
    uh.msg = 0;

    /* back to a device: the host leaves the port */
    usb_host_switch(0);
    usb_host_task(fm1_ms);
    assert(!uh.on && !uh.run && uh.msg == UH_MSG_OFF);
    uh.msg = 0;
    usb.up = 0;
    usb_retry(fm1_ms + 5000u);                          /* usb_start again as a device */
    assert(usb.up);
    usb.up = 0;
    printf("USB host: keyboard %s: enumeration, events, ring back-pressure, unplug, replug, back to device: OK\n",
           via_hub ? "behind a hub" : "direct");
}

static void test_raw(void)
{
    uint32_t p = 0;
    connect(KBD);
    host_on();
    assert(enumerate());
    uh.msg = 0;
    mi_r = mi_w = 0;
    assert(!usb_host_rx(&p));                           /* off by default: nothing waits */

    /* raw: every packet as it came (SysEx, cable 1), CIN 0 padding left out, none to the MIDI input ring */
    usb_host_raw(1);
    push_packet(0x4F7DF004u);                           /* SysEx start on cable 0 */
    push_packet(0x00000000u);                           /* CIN 0: padding */
    push_packet(0x7F409119u);                           /* a note on cable 1 */
    push_packet(0x643C9009u);                           /* a note on cable 0 */
    poll_n(8);
    assert(mi_w == mi_r);
    assert(usb_host_rx(&p) && p == 0x4F7DF004u);
    assert(usb_host_rx(&p) && p == 0x7F409119u);        /* the cable bits stay */
    assert(usb_host_rx(&p) && p == 0x643C9009u);
    assert(!usb_host_rx(&p));

    /* a ring with less than 16 free holds the packet in the endpoint; the reader makes room, the packet arrives */
    uh_raw_r = 0;
    uh_raw_w = UH_RAW_N - 10u;
    push_packet(0x643C9009u);
    poll_n(4);
    assert(uh_raw_w == UH_RAW_N - 10u);
    uh_raw_r = uh_raw_w;
    poll_n(2);
    assert(uh_raw_w == uh_raw_r + 1u);
    uh_raw_r = uh_raw_w;

    /* off again: what waits is dropped, the MIDI input as before */
    push_packet(0x643C9009u);
    poll_n(2);
    usb_host_raw(0);
    assert(!usb_host_rx(&p));
    push_packet(0x643C9009u);
    poll_n(4);
    assert(mi_w == mi_r + 1u && midi_in_q[mi_r % MQ] == 0x643C9009u);
    mi_r = mi_w;

    usb_host_switch(0);
    usb_host_task(fm1_ms);
    assert(!uh.on && !uh.run);
    uh.msg = 0;
    usb.up = 0;
    usb_retry(fm1_ms + 5000u);
    assert(usb.up);
    usb.up = 0;
    puts("USB host: raw input: every packet, padding left out, back-pressure, off again: OK");
}

static void test_no_midi(void)
{
    connect(STICK);
    host_on();
    assert(!enumerate());
    assert(uh.msg == UH_MSG_NOMIDI);                    /* said once, then quiet */
    assert(root_resets == 1 && host_attaches == 1 && dev[STICK].seen_probe == 1);
    uh.msg = 0;
    {
        int k;
        for (k = 0; k < 400; k++) {
            fm1_ms += 20;
            usb_host_task(fm1_ms);
        }
    }
    assert(uh.msg == 0 && !uh.run);
    assert(root_resets == 1 && host_attaches == 1 && dev[STICK].seen_probe == 1);
    /* A real root unplug rearms detection, even after an unsupported device. */
    line_state = 0;
    for (int k = 0; k < 5; k++) { fm1_ms += 20; usb_host_task(fm1_ms); }
    root = KBD; line_state = 2;
    assert(enumerate() && uh.msg == UH_MSG_MIDI && root_resets == 2);
    usb_host_switch(0);
    usb_host_task(fm1_ms);
    uh.msg = 0;

    connect(KBD);
    devctl_ls = 1;
    host_on();
    assert(!enumerate() && uh.msg == UH_MSG_LOW);
    assert(!root_resets && host_attaches == 1);
    uh.msg = 0;
    for (int k = 0; k < 600; k++) {                     /* 12 s with the device still attached: said once */
        fm1_ms += 20;
        usb_host_task(fm1_ms);
    }
    assert(uh.msg == 0 && !uh.run);
    assert(!root_resets && host_attaches == 1);
    usb_host_switch(0);
    usb_host_task(fm1_ms);
    uh.msg = 0;
    puts("USB host: a stick without MIDI, a low-speed device: reported, no endpoint started: OK");
}

/* Idle hub polls may use EP0, but must never reset/reconfigure devices or enter any timed waits. */
static void idle_hub(int ticks)
{
    uint32_t resets = root_resets, attaches = host_attaches, probes = dev[STICK].seen_probe;
    uint32_t configs = dev[HUB].seen_set_cfg;
    uint32_t ports[8];
    memcpy(ports, port_resets, sizeof ports);
    while (ticks--) {
        fm1_ms += 20;
        uint32_t now = fm1_ms;
        usb_host_task(now);
        assert(fm1_ms == now && !uh.run && !uh.msg);
    }
    assert(root_resets == resets && host_attaches == attaches && dev[STICK].seen_probe == probes);
    assert(!memcmp(ports, port_resets, sizeof ports));
    assert(dev[HUB].cfg == 1 && dev[HUB].seen_set_cfg == configs);
}

static void test_idle_hub(int with_stick)
{
    connect(HUB);
    dev[HUB].port_dev[3] = 0;
    if (!with_stick) dev[HUB].port_dev[1] = 0;
    host_on();
    assert(!enumerate() && uh.msg == UH_MSG_NOMIDI);
    assert(root_resets == 1 && host_attaches == 1);
    assert(dev[STICK].seen_probe == (uint32_t)with_stick);
    uh.msg = 0;
    idle_hub(3000);                                    /* one minute: no reset, power-good or reset waits */

    /* An unsupported downstream attachment is tried once, and its change is acknowledged. */
    dev[HUB].port_dev[1] = STICK + 1;
    dev[HUB].port_chg[1] |= 1;
    uint32_t probes = dev[STICK].seen_probe;
    assert(!enumerate() && dev[STICK].seen_probe == probes + 1 && !dev[HUB].port_chg[1]);
    idle_hub(600);
    dev[HUB].port_dev[1] = 0;
    dev[HUB].port_en[1] = 0;
    dev[HUB].port_chg[1] |= 1;                         /* disconnects are acknowledged without port reset */
    idle_hub(100);
    assert(!dev[HUB].port_chg[1]);

    /* An idle MIDI hot-plug resets only its port, preserving the powered hub and the stick. */
    uint32_t stick_resets = port_resets[1];
    dev[HUB].port_dev[3] = KBD + 1;
    dev[HUB].port_chg[3] |= 1;
    assert(enumerate() && uh.msg == UH_MSG_MIDI);
    assert(root_resets == 1 && host_attaches == 1 && port_resets[1] == stick_resets);
    assert(dev[KBD].addr == 4 && port_resets[3] == 1 && !dev[HUB].port_chg[3]);
    usb_host_switch(0); usb_host_task(fm1_ms); uh.msg = 0;
    printf("USB host: idle hub %s: no repeated resets/waits, downstream hot-plug: OK\n",
           with_stick ? "with a stick" : "empty");
}

/* a device that answers nothing until the third reset (its recovery 400 ms: an Elektron Digitone II, NO MIDI 1 -1 before):
 * enumerated, the resets stopped there */
static void test_slow_device(void)
{
    connect(KBD);
    slow_until = 3;
    host_on();
    int e = enumerate();
    assert(e && uh.msg == UH_MSG_MIDI && root_resets == 3);
    usb_host_switch(0); usb_host_task(fm1_ms); uh.msg = 0;
    slow_until = 0;
    printf("USB host: a device answering after the third root reset (400 ms): found: OK\n");
}

static void test_failed_probe(void)
{
    connect(-1);                                      /* a powered line with nothing answering EP0 */
    ep0_timeout = 1;
    host_on();
    assert(!enumerate() && uh.msg == UH_MSG_NOMIDI);
    uh.msg = 0;
    uint32_t requests = setup_requests;
    for (int k = 0; k < 3000; k++) {
        fm1_ms += 20;
        uint32_t now = fm1_ms;
        usb_host_task(now);
        assert(fm1_ms == now && !uh.run && !uh.msg);
    }
    assert(root_resets == UH_ROOT_TRIES && host_attaches == 1 && setup_requests == requests);   /* (reset again, longer: uh_connect) */
    usb_host_switch(0); usb_host_task(fm1_ms); uh.msg = 0;

    connect(HUB);
    memset(dev[HUB].port_dev, 0, sizeof dev[HUB].port_dev);
    host_on(); assert(!enumerate()); uh.msg = 0;
    ep0_timeout = 1;                                  /* configured hub stops answering without line drop */
    for (int k = 0; k < 30; k++) { fm1_ms += 20; usb_host_task(fm1_ms); }
    assert(!uh.hub_addr && root_resets == 1);
    requests = setup_requests;
    idle_hub(600);
    assert(setup_requests == requests);
    usb_host_switch(0); usb_host_task(fm1_ms); uh.msg = 0;
    puts("USB host: failed EP0 probe and unresponsive idle hub wait for unplug/replug: OK");
}

static void test_hub_synth_unplug(void)
{
    static const uint8_t synth[] = {9,2,25,0,1,1,0,0x80,50, 9,4,1,0,1,1,3,0,0, 7,5,2,2,8,0,0};
    connect(HUB);
    memcpy(kbd_cfg, synth, sizeof synth);
    dev[KBD].cfglen = sizeof synth;
    host_on(); assert(enumerate() && !uh.in_ep && uh.out_mps);
    assert(midi_out_try(0x643c9009u)); usb_poll();
    dev[HUB].port_dev[3] = 0;
    dev[HUB].port_en[3] = 0;
    dev[HUB].port_chg[3] |= 1;
    dev[KBD].present = 0;
    /* OUT errors while the root hub remains on the line. */
    for (uint32_t k = 0; k < UH_MAX_ERRORS; k++) { regs[1][17] = 4; usb_poll(); }
    assert(uh.fault && !uh.run && line_state == 2);
    usb_host_task(fm1_ms); assert(!uh.fault && uh.msg == UH_MSG_LOST && mo_r == mo_w);
    uh.msg = 0;
    assert(!enumerate() && uh.msg == UH_MSG_NOMIDI);
    uh.msg = 0;
    assert(root_resets == 2 && host_attaches == 2);
    idle_hub(3000);
    dev[KBD].present = 1;
    dev[HUB].port_dev[3] = KBD + 1;
    dev[HUB].port_chg[3] |= 1;
    assert(enumerate() && !uh.in_ep && uh.out_mps && uh.msg == UH_MSG_MIDI);
    assert(root_resets == 2 && host_attaches == 2 && dev[KBD].addr == 4);
    usb_host_switch(0); usb_host_task(fm1_ms); uh.msg = 0;
    puts("USB host: unplugged OUT-only synth leaves hub idle without retry resets; replug works: OK");
}

#if FELUCCA_USB_HOST_NAME
/* the product string (usb_host_name): read once at enumeration, direct and behind the hub; cut, folded to ASCII;
 * a device without strings, or with no iProduct, connects all the same with no name; gone with the session */
static void test_name(void)
{
    static char longname[48];
    uint32_t reads;
    connect(KBD);
    str_on = 1;
    str_product = "Test Keys 25  ";
    host_on(); assert(enumerate() && !strcmp(usb_host_name(), "Test Keys 25") && str_reads == 1);
    usb_host_switch(0); usb_host_task(fm1_ms); uh.msg = 0;
    assert(!strcmp(usb_host_name(), ""));
    connect(HUB);
    str_on = 1;
    memset(longname, 'K', 40);
    longname[3] = '\x01';
    longname[40] = 0;
    str_product = longname;
    reads = str_reads;
    host_on(); assert(enumerate() && strlen(usb_host_name()) == UH_NAME_MAX && usb_host_name()[3] == '?' &&
                      usb_host_name()[4] == 'K' && str_reads == reads + 1u);
    usb_host_switch(0); usb_host_task(fm1_ms); uh.msg = 0;
    connect(KBD);
    str_on = 0;                                         /* the strings stall */
    host_on(); assert(enumerate() && !strcmp(usb_host_name(), "") && uh.msg == UH_MSG_MIDI);
    usb_host_switch(0); usb_host_task(fm1_ms); uh.msg = 0;
    str_product = "Test Keys 25";
    puts("USB host: the device's product string (direct, behind a hub, cut, ASCII; none: connected): OK");
}
#endif

static void ack_tx(void)
{
    const uint8_t *p = ep_tadr[1];
    assert(regs[1][17] & 1u);
    assert(ep_cnt[1] && ep_cnt[1] <= uh.out_mps && !(ep_cnt[1] & 3u));
    for (uint32_t i = 0; i < ep_cnt[1]; i += 4u) {
        assert(wire_n < sizeof wire / sizeof wire[0]);
        wire[wire_n++] = (uint32_t)p[i] | (uint32_t)p[i+1] << 8 | (uint32_t)p[i+2] << 16 | (uint32_t)p[i+3] << 24;
    }
    regs[1][17] = 0;                                   /* ACK empties the FIFO and clears TXPKTRDY */
}

static void recover_host(void)
{
    usb_host_task(fm1_ms);
    assert(!uh.run && !uh.fault && midi_usb_lost && mo_r == mo_w);
    midi_usb_lost = 0;                                 /* the production audio ISR consumes this */
    assert(enumerate());
}

static void test_host_output(int via_hub)
{
    connect(via_hub ? HUB : KBD);
    host_on(); assert(enumerate());
    assert(usb_midi_out_ready() && !usb.config);
    line_state = 0; usb_poll(); assert(uh.run);        /* an EOP sample is not an unplug */
    line_state = 2; usb_poll(); assert(uh.run && !uh.line_idle);
    assert(regs[1][24] == 0x22 && regs[1][25] == 0 && regs[1][18] == 0x20);
    uint32_t first = mo_r, toggles = tx_toggle_clears;
    for (uint32_t i = 0; i < MQ; i++)
        assert(midi_out_try(0x09u | (0x90u | (i & 15u)) << 8 | i << 16 | 93u << 24));
    assert(!midi_out_try(0x003c8008u));               /* full: releases remain CPU0's responsibility */
    usb_poll();
    assert(uh.tx_count == 16 && mo_r == first && ep_cnt[1] == 64);
    uint8_t pending[64]; memcpy(pending, ep_tadr[1], 64);
    push_packet(0x643c9009u); poll_n(8);                /* input continues while output is busy */
    assert(mi_w == 1 && mo_r == first && !memcmp(pending, ep_tadr[1], 64));
    regs[1][17] = 0x80; usb_poll();                    /* NAK: retain ring and data */
    assert(mo_r == first && tx_toggle_clears == toggles);
    regs[1][17] = 0x04; usb_poll();                    /* transient bus error: same packet/toggle */
    assert(mo_r == first && !memcmp(pending, ep_tadr[1], 64) && tx_toggle_clears == toggles);
    while (mo_r != mo_w) { ack_tx(); usb_poll(); }
    assert(wire_n == MQ && !uh.tx_count);
    for (uint32_t i = 0; i < MQ; i++)
        assert(wire[i] == (0x09u | (0x90u | (i & 15u)) << 8 | i << 16 | 93u << 24));
    /* Ring wrap and short packets preserve release/controller order. */
    assert(midi_out_try(0x003c8008u)); assert(midi_out_try(0x000040bbu));
    usb_poll(); assert(ep_cnt[1] == 8 && mo_w - mo_r == 2);
    ack_tx(); usb_poll(); assert(wire[MQ] == 0x003c8008u && wire[MQ+1] == 0x000040bbu);
    /* A stall discards old queued note-ons and requests cleanup, then re-enumerates. */
    assert(midi_out_try(0x643c9009u)); usb_poll(); regs[1][17] = 0x20; usb_poll();
    assert(uh.fault && !uh.run && !midi_out_try(0x643d9009u)); recover_host();
    assert(mo_r == mo_w && !uh.tx_count);
    /* Persistent errors and an unresponsive/NAKing output have bounded recovery. */
    assert(midi_out_try(0x643c9009u)); usb_poll();
    for (uint32_t i = 0; i < UH_MAX_ERRORS; i++) { regs[1][17] = 4; usb_poll(); }
    assert(uh.fault); recover_host();
    assert(midi_out_try(0x643c9009u)); usb_poll(); fm1_ms += 500; usb_poll();
    assert(uh.fault); recover_host();
    /* A console-layout change must not take host DMA away from its ISR. */
    uint32_t off = off_count, type = regs[1][24];
    usb_cdc_switch(!usb_cdc_on);
    assert(uh.run && off_count == off && regs[1][24] == type);
    usb_host_switch(0); usb_host_task(fm1_ms);
    assert(!uh.on && !usb_midi_out_ready());
    usb_retry(fm1_ms + 1000); usb.config = 1;
    assert(midi_out_try(0x643c9009u));               /* ordinary computer-facing output remains available */
    usb.config = usb.up = 0; mo_r = mo_w;
    printf("USB host OUT %s: duplex, ACK ownership, NAK/error retries, bounded faults, mode settings: OK\n",
           via_hub ? "behind a hub" : "direct");
}

static void test_endpoint_selection(void)
{
    uh_midi_t m;
    uint8_t d[] = {9,2,41,0,1,1,0,0x80,50,
                  9,4,2,1,1,1,3,0,0, 7,5,2,2,8,0,0,
                  9,4,2,2,1,1,3,0,0, 7,5,0x81,2,64,0,0};
    assert(uh_parse_midi(d, sizeof d, &m) && m.alt == 1 && m.out_ep == 2 && m.out_mps == 8 && !m.in_ep);
    d[14] = 0;                                        /* first alternate isn't MIDI: use second */
    assert(uh_parse_midi(d, sizeof d, &m) && m.alt == 2 && m.in_ep == 1 && !m.out_ep);
    d[32] = 2;                                        /* MIDI 2.0 protocol is not a MIDI 1.0 event stream */
    assert(!uh_parse_midi(d, sizeof d, &m));
    d[32] = 0; d[38] = 0;                             /* invalid packet size */
    assert(!uh_parse_midi(d, sizeof d, &m));
    {   /* Elektron Digitone II (1935:0134), its descriptor as read: bulk 512 on both MIDI endpoints, given to a
         * full-speed host as well (it stalls the device qualifier): used as 64 */
        static const uint8_t dn2[] = {
            0x09,0x02,0x65,0x00,0x02,0x01,0x00,0xc0,0x03, 0x09,0x04,0x00,0x00,0x00,0x01,0x01,0x00,0x00,
            0x09,0x24,0x01,0x00,0x01,0x09,0x00,0x01,0x01, 0x09,0x04,0x01,0x00,0x02,0x01,0x03,0x00,0x00,
            0x07,0x24,0x01,0x00,0x01,0x41,0x00, 0x06,0x24,0x02,0x01,0x01,0x00, 0x06,0x24,0x02,0x02,0x02,0x00,
            0x09,0x24,0x03,0x01,0x03,0x01,0x02,0x01,0x00, 0x09,0x24,0x03,0x02,0x04,0x01,0x01,0x01,0x00,
            0x09,0x05,0x01,0x02,0x00,0x02,0x00,0x00,0x00, 0x05,0x25,0x01,0x01,0x01,
            0x09,0x05,0x81,0x02,0x00,0x02,0x00,0x00,0x00, 0x05,0x25,0x01,0x01,0x03};
        assert(sizeof dn2 == 101u);
        assert(uh_parse_midi(dn2, sizeof dn2, &m) && m.iface == 1 && m.in_ep == 1 && m.in_mps == 64 && m.out_ep == 1 &&
               m.out_mps == 64);
        printf("USB host: Digitone II's high-speed bulk 512 taken as 64: OK\n");
    }
    /* A receive-only controller rejects output; an output-only synth is still enumerated. */
    connect(KBD); kbd_cfg_len = build_kbd_cfg(kbd_cfg, 0);
    host_on(); assert(enumerate() && uh.in_ep && !uh.out_mps && !midi_out_try(0x643c9009u));
    usb_host_switch(0); usb_host_task(fm1_ms);
    connect(KBD);
    kbd_cfg_len = 25; memcpy(kbd_cfg, d, 25); kbd_cfg[14] = 1;
    kbd_cfg[2] = 25;
    host_on(); assert(enumerate() && !uh.in_ep && uh.out_mps == 8 && dev[KBD].alt == 1);
    for (uint32_t i = 0; i < 3; i++) assert(midi_out_try(0x643c9009u + (i << 16)));
    usb_poll(); assert(ep_cnt[1] == 8); ack_tx(); usb_poll();
    assert(ep_cnt[1] == 4); ack_tx(); usb_poll(); assert(wire_n == 3 && mo_r == mo_w);
    line_state = 0; poll_n(16); assert(!uh.run && uh.fault); /* idle output-only unplug still detected */
    usb_host_switch(0); usb_host_task(fm1_ms);
    puts("USB host: output-only synth, input-only controller, alternate boundaries, protocol/packet validation: OK");
}

static void test_device_mode_untouched(void)
{
    /* with the host off, usb_poll is the device driver and usb_host_task does nothing */
    connect(KBD);
    uh.want = uh.on = uh.run = 0;
    usb.up = 0;
    usb_host_task(100);
    assert(!uh.on && !uh.msg);
    usb_retry(fm1_ms + 5000u);
    assert(usb.up);
    usb.up = 0;
    puts("USB host: off at boot, the device side starts as before: OK");
}

static void test_mode_lifecycle(void)
{
    connect(KBD);
    usb_start(); usb.config = 1;
    cdc.dtr = 1;
#if FELUCCA_UAC
    uac_stream(1);
#endif
#if FELUCCA_UAC_OUT
    uo_stream(1);
#endif
    uint32_t link = midi_out_link();
    host_on();
    assert(usb_host_active() && !usb_host_connected() && !cdc.dtr);
#if FELUCCA_UAC
    assert(!uac.alt);
#endif
#if FELUCCA_UAC_OUT
    assert(!uo.alt);
#endif
    assert(enumerate() && usb_host_connected() && midi_out_link() == link + 1u);
    assert(usb_host_message() == UH_MSG_MIDI && usb_host_message() == UH_MSG_NONE);
    uint32_t off = off_count;
    usb_retry(fm1_ms + 5000u);
    assert(uh.run && off_count == off && !usb.up);
    usb_detach();
    assert(!usb_host_active() && !uh.run && midi_usb_lost);
    usb_host_switch(1); usb_host_task(fm1_ms + 5000u); usb_retry(fm1_ms + 5000u);
    assert(!uh.on && !usb.up && off_count == off + 1u);
    puts("USB host: mode API, audio/CDC stop, link generation, retry exclusion and detach: OK");
}

#if FELUCCA_USB_HOST_MSC
/* ------------------------------------------------ (flutter) the stick --- */
static void test_parse_msc(void)
{
    uh_msc_t s;
    uint8_t d[32];
    assert(uh_parse_msc(stick_cfg, 32, &s) && s.cfg == 1 && s.iface == 0 && s.in_ep == 1 && s.out_ep == 2 &&
           s.in_mps == 64 && s.out_mps == 64);
    assert(!uh_parse_msc(kbd_cfg, kbd_cfg_len, &s) && !uh_parse_msc(hub_cfg, 25, &s));
    assert(!uh_parse_msc(stick_cfg, 25, &s));           /* cut after the IN endpoint */
    memcpy(d, stick_cfg, 32);
    d[22] = 0, d[23] = 2, d[29] = 0, d[30] = 2;         /* high-speed bulk 512 at full speed: taken as 64 */
    assert(uh_parse_msc(d, 32, &s) && s.in_mps == 64 && s.out_mps == 64);
    d[16] = 0;                                          /* CBI, not bulk-only */
    assert(!uh_parse_msc(d, 32, &s));
    d[16] = 0x50, d[15] = 2;                            /* ATAPI, not SCSI */
    assert(!uh_parse_msc(d, 32, &s));
    d[15] = 6, d[21] = 3;                               /* an interrupt IN */
    assert(!uh_parse_msc(d, 32, &s));
    puts("USB host (flutter): a stick's interface and bulk endpoints found, others not: OK");
}

static int drive_up(void)                               /* the main loop until a stick is ready, or refused */
{
    for (int k = 0; k < 600 && !usb_host_drive() && uh.msg != UH_MSG_NODRIVE; k++) {
        fm1_ms += 20;
        usb_host_task(fm1_ms);
    }
    return (int)usb_host_drive();
}

static void drive_tasks(int n)                          /* the main loop between commands */
{
    while (n--) {
        fm1_ms += 20;
        usb_host_task(fm1_ms);
    }
}

static void drive_off(void)
{
    usb_host_switch(0);
    usb_host_task(fm1_ms);
    assert(!uh.on && !ud.on && !usb_host_drive() && uh.msg == UH_MSG_OFF);
    uh.msg = 0;
}

/* A stick, direct or on the hub's port 1: started (not ready at first), named, sized; written and
 * read in whole sectors from buffers aligned or not, in commands of UD_MAX_N; a unit attention, a stalled read, a phase
 * error and a CSW of another tag each recovered from, the toggles in step; a write held back waited for, one held back
 * too long given up; pulled out between commands and during one (direct), or from the hub's port; back again */
static void test_stick(int via_hub)
{
    static uint8_t w[300 * 512 + 8] __attribute__((aligned(4))), rd[300 * 512 + 8] __attribute__((aligned(4)));
    uint32_t c[6], i, t, to, cmds, resets, clears;
    uint8_t *wu = w + 1;                                /* (unaligned) */
    connect(via_hub ? HUB : STICK);
    sk_init(600, 512);
    sk.not_ready = 3;
    sk.lun_stall = 1;                                   /* (GET MAX LUN, were it asked: refused) */
    host_on();
    assert(drive_up() && uh.msg == UH_MSG_DRIVE && !uh.run);
    uh.msg = 0;
    assert(usb_drive_sectors() == 600 && !strcmp(usb_drive_name(), "TEST STIK 2.0") && !sk.not_ready);
    assert(dev[STICK].cfg == 1 && uh.dev == dev[STICK].addr && dev[STICK].addr == (via_hub ? 2 : 1) &&
           ud.port == (via_hub ? 1u : 0u));
    assert(regs[1][24] == 0x22 && regs[2][26] == 0x21 && regs[1][16] == 0xFF && regs[2][19] == 0xFF);

    for (i = 0; i < 300u * 512u; i++)
        wu[i] = (uint8_t)(i * 13u + (i >> 9) + 5u);
    cmds = sk.cbws;
    assert(usb_drive_write(10, wu, 300) == 0);
    assert(sk.cbws == cmds + 3u && !memcmp(sk.disk + 10 * 512, wu, 300 * 512));   /* 128 + 128 + 44 */
    assert(usb_drive_read(10, rd, 300) == 0 && !memcmp(rd, wu, 300 * 512));
    assert(usb_drive_read(11, rd + 3, 7) == 0 && !memcmp(rd + 3, sk.disk + 11 * 512, 7 * 512));
    assert(usb_drive_read(599, rd, 1) == 0 && !memcmp(rd, sk.disk + 599 * 512, 512));
    assert(usb_drive_read(599, rd, 2) == UD_E_RANGE && usb_drive_write(0, wu, 601) == UD_E_RANGE);
    for (i = 0; i < 12u; i++) {                         /* the main loop between commands (on the hub: its port polled) */
        drive_tasks(1);
        assert(usb_drive_read(10 + i, rd, 1) == 0 && !memcmp(rd, wu + i * 512, 512));
    }
    assert(usb_host_drive() && !uh.msg);

    usb_drive_counts(c);
    t = c[1];
    sk.ua = 1;                                          /* a unit attention: its sense read, the command again */
    assert(usb_drive_read(10, rd, 4) == 0 && !memcmp(rd, wu, 4 * 512));
    usb_drive_counts(c);
    assert(c[1] == t + 1u && c[5] == 0x062800u);
    clears = sk.clears;
    sk.stall_read = 1;                                  /* a read's data stage stalled: the halt cleared, again */
    assert(usb_drive_read(10, rd, 130) == 0 && !memcmp(rd, wu, 130 * 512) && sk.clears == clears + 1u);
    usb_drive_counts(c);
    assert(c[5] == 0x031100u);
    resets = sk.resets;
    sk.phase = 1;                                       /* a phase error: reset recovery (both halts cleared), again */
    assert(usb_drive_read(20, rd, 3) == 0 && !memcmp(rd, wu + 10 * 512, 3 * 512) && sk.resets == resets + 1u);
    sk.bad_tag = 1;                                     /* a CSW of another command: the same */
    assert(usb_drive_write(20, wu + 10 * 512, 3) == 0 && sk.resets == resets + 2u && sk.clears == clears + 5u);

    usb_drive_counts(c);
    to = c[4];
    sk.busy = 1200;                                     /* each write's first packet held back 1.2 s: waited for */
    t = fm1_ms;
    assert(usb_drive_write(400, wu, 200) == 0 && !memcmp(sk.disk + 400 * 512, wu, 200 * 512));
    assert(fm1_ms - t >= 2u * 1199u);                   /* (two commands, each held 1200 reads of TXCSR1, 1 ms apart) */
    sk.busy = 4000;                                     /* past UD_DATA_MS: timed out, recovered, again, given up */
    assert(usb_drive_write(400, wu + 512, 1) == UD_E_IO && usb_host_drive());
    usb_drive_counts(c);
    assert(c[4] == to + 2u);
    sk.busy = 0;
    assert(usb_drive_write(400, wu + 512, 1) == 0 && usb_drive_read(400, rd, 1) == 0 && !memcmp(rd, wu + 512, 512));
    assert(!sk.tog_errs && !sk.proto_errs);

    if (!via_hub) {
        line_state = 0;                                 /* pulled out between commands: 100 ms of a quiet line */
        drive_tasks(4);
        assert(usb_host_drive() && !uh.msg);
        drive_tasks(1);
        assert(uh.msg == UH_MSG_LOST && !usb_host_drive() && usb_drive_read(0, rd, 1) == UD_E_STATE);
        uh.msg = 0;
        drive_tasks(50);
        assert(!uh.msg && !ud.on);
        bus_reset();
        line_state = 2;                                 /* back: the same disk */
        assert(drive_up() && uh.msg == UH_MSG_DRIVE);
        uh.msg = 0;
        assert(usb_drive_read(10, rd, 300) == 0 && !memcmp(rd, sk.disk + 10 * 512, 300 * 512));
        bus_dead = 1;                                   /* pulled out during a command: refused at once, then LOST */
        line_state = 0;
        t = fm1_ms;
        assert(usb_drive_read(0, rd, 1) == UD_E_GONE && fm1_ms - t < 2000u && !usb_host_drive());
        drive_tasks(1);
        assert(uh.msg == UH_MSG_LOST && !ud.on);
        uh.msg = 0;
        bus_dead = 0;
        bus_reset();
        line_state = 2;
        assert(drive_up() && uh.msg == UH_MSG_DRIVE);
        uh.msg = 0;
    } else {
        dev[HUB].port_dev[1] = 0;                       /* pulled from the hub's port: seen within 100 ms */
        dev[HUB].port_en[1] = 0;
        dev[HUB].port_chg[1] |= 1;
        drive_tasks(6);
        assert(uh.msg == UH_MSG_LOST && !usb_host_drive());
        uh.msg = 0;
        assert(enumerate() && uh.msg == UH_MSG_MIDI);   /* the hub found again, and the keyboard on its port 3 */
        uh.msg = 0;
    }
    assert(!sk.tog_errs && !sk.proto_errs);
    drive_off();
    printf("USB host (flutter): stick %s: started, read and written, recovered (attention, stall, phase, tag, busy), "
           "unplugged, back: OK\n", via_hub ? "behind a hub" : "direct");
}

static uint32_t ev_at(const uint32_t *ev, uint32_t n, uint32_t op)   /* the trace's first event of op (n: none) */
{
    uint32_t i;
    for (i = 0; i < n && ev[2 * i] >> 24 != op; i++)
        ;
    return i;
}

/* Sticks not taken: 4096-byte sectors (NO DRIVE once, quiet until unplugged, then a good one taken), one never ready
 * (given up after 5 s), one that NAKs everything (INQUIRY twice in each of the two ways, each recovered from, the
 * stick found again for each; given up in bounded time, then quiet) */
static void test_stick_refused(void)
{
    const uint32_t *ev;
    uint32_t t, i, n, f;
    connect(STICK);
    sk_init(600, 4096);
    host_on();
    assert(!drive_up() && uh.msg == UH_MSG_NODRIVE && !ud.on && !uh.run);
    n = usb_drive_trace(&ev);
    assert(n && ev[2 * n - 2] >> 16 == (0xFF00u | UD_WHY_SIZE) && (ev[2 * n - 1] & 0xFFFFu) == 4096u);
    uh.msg = 0;
    drive_tasks(400);
    assert(!uh.msg && !usb_host_drive() && dev[STICK].seen_probe == 1 && root_resets == 1);
    line_state = 0;
    drive_tasks(5);
    sk.block = 512;
    line_state = 2;
    assert(drive_up() && uh.msg == UH_MSG_DRIVE && root_resets == 2);
    uh.msg = 0;
    drive_off();

    connect(STICK);
    sk_init(600, 512);
    sk.not_ready = 1000;
    host_on();
    t = fm1_ms;
    assert(!drive_up() && uh.msg == UH_MSG_NODRIVE && fm1_ms - t < 8000u);
    uh.msg = 0;
    usb_host_switch(0);
    usb_host_task(fm1_ms);
    uh.msg = 0;

    connect(STICK);
    sk_init(600, 512);
    sk.nak = 1;
    host_on();
    for (i = 0; i < 2u; i++) {
        t = fm1_ms;
        assert(!drive_up() && uh.msg == UH_MSG_NODRIVE && sk.resets == 2u * (i + 1u) && fm1_ms - t < 8000u);
        n = usb_drive_trace(&ev);
        f = ev_at(ev, n, 0xF0u);
        assert(f < n && ev[0] >> 24 == 0xF8u && ev[2] >> 24 == 0xE0u && (ev[2 * f] >> 16 & 0xFFu) == i &&
               ev[2 * n - 2] >> 16 == (0xFF00u | UD_WHY_INQ | (i < 1u ? 0x80u : 0u)));
        uh.msg = 0;
    }
    drive_tasks(400);
    assert(!uh.msg && sk.resets == 4u);
    usb_host_switch(0);
    usb_host_task(fm1_ms);
    uh.msg = 0;
    puts("USB host (flutter): sticks refused (4096-byte sectors, never ready, hung in every way), in bounded time: OK");
}

/* The start's ways and its trace: a stick whose first start hangs refused the first way, at once (its trace: the
 * stick, its interface, SET_CONFIGURATION, the start, no GET MAX LUN, INQUIRY's CBW timed out with the registers, the
 * recovery, the end: another way next), then found again and started the second, slowly (a second's settle); read and
 * written as any other; the first way again after the switch */
static void test_stick_ways(void)
{
    const uint32_t *ev;
    uint32_t n, i, f, snap = 0, rec = 0, c[16];
    uint8_t rd[512] __attribute__((aligned(4)));
    connect(STICK);
    sk_init(600, 512);
    sk.hang_once = 1;
    host_on();
    assert(!drive_up() && uh.msg == UH_MSG_NODRIVE);
    n = usb_drive_trace(&ev);
    f = ev_at(ev, n, 0xF0u);                            /* the probe's: from the bus reset (its bus first) */
    assert(ev[0] >> 16 == 0xF800u && ev[2] >> 16 == 0xE000u && (ev[2] >> 8 & 0xFFu) == 8u && ev[3] >> 16 == 8u &&
           ev[4] >> 24 == 0xE1u);                       /* (EP0: 8) */
    i = ev_at(ev, n, 0xE3u);
    assert(i < f && (ev[2 * i] & 0xFFu) == 8u && ev[2 * i + 1] == (0x0650u << 16 | 0x0102u));   /* (class 8, SCSI, BOT) */
    assert(ev_at(ev, n, 0xE4u) + 1u == f && (ev[2 * f - 2] >> 8 & 0xFFu) == 0u);   /* SET_CONFIGURATION, then the start */
    assert(n >= f + 5u && ev[2 * f] >> 16 == 0xF000u && (ev[2 * f] & 0xFFu) == 0x12u && (ev[2 * f + 1] & 0xFFFFu) == 0x0100u);
    assert(ev[2 * f + 2] >> 24 == 0xF1u);
    for (i = 0; i < n; i++) {
        uint32_t op = ev[2 * i] >> 24, st = ev[2 * i] >> 16 & 0xFFu;
        snap += op == 0xFCu && st == 1u && (ev[2 * i] >> 8 & 0x01u);   /* (TXCSR1: the CBW held) */
        rec += op == 0xFDu && st == 0u;
        assert(op != 0xFEu);                            /* (no GET MAX LUN) */
        assert(op != 0x12u || st == 1u);                /* (each INQUIRY's CBW never taken) */
    }
    assert(snap == 1 && rec == 2 && ev[2 * n - 2] >> 16 == (0xFF00u | 0x80u | UD_WHY_INQ));
    uh.msg = 0;
    assert(drive_up() && uh.msg == UH_MSG_DRIVE && ud_way == 1);
    uh.msg = 0;
    n = usb_drive_trace(&ev);
    f = ev_at(ev, n, 0xF0u);
    i = ev_at(ev, n, 0x12u);
    assert(f < i && i < n && ev[2 * f] >> 16 == 0xF001u && ev[2 * n - 2] >> 16 == 0xFF00u);
    assert(ev[2 * n - 1] >> 16 >= 1000u);               /* (slowly: a second's settle) */
    for (i = 0; i < n; i++)
        assert(ev[2 * i] >> 24 != 0xFEu);
    usb_drive_timing(c);                                /* (from here: the packets of a write and a read) */
    assert(usb_drive_write(5, sk.disk + 7 * 512, 1) == 0 && usb_drive_read(5, rd, 1) == 0 &&
           !memcmp(rd, sk.disk + 7 * 512, 512) && !sk.tog_errs && !sk.proto_errs);
    usb_drive_timing(c);
    assert(c[0] == 20u && c[4] == 24u && c[8] == 20u);  /* (each: a CBW, eight of data, a CSW; no time passes) */
    usb_drive_timing(c);
    assert(!c[0]);
    drive_off();
    assert(ud_way == 0);
    puts("USB host (flutter): a stick only the second way starts: found again, started, traced; its packets timed: OK");
}

/* A stick that answered and then refused a request (its configuration descriptor), as the FM-1's first stick did: reset
 * and asked again, not left as "not a stick"; its trace has the bus after the first reset and at the failure */
static void test_stick_asked_again(void)
{
    const uint32_t *ev;
    uint32_t n, resets;
    connect(STICK);
    sk_init(600, 512);
    sk.cfg_refuse = 1;
    resets = root_resets;
    host_on();
    assert(drive_up() && uh.msg == UH_MSG_DRIVE && root_resets == resets + 2u && !sk.cfg_refuse);
    uh.msg = 0;
    n = usb_drive_trace(&ev);
    assert(n && ev[0] >> 16 == 0xF800u && ev[2] >> 24 == 0xE0u && ev[2 * n - 2] >> 16 == 0xFF00u);
    drive_off();

    connect(STICK);                                     /* refused every time: given up within the root's tries */
    sk_init(600, 512);
    sk.cfg_refuse = 100;
    resets = root_resets;
    host_on();
    drive_tasks(200);
    assert(!usb_host_drive() && uh.msg == UH_MSG_NOMIDI && root_resets - resets == UH_ROOT_TRIES);
    uh.msg = 0;
    drive_tasks(100);
    assert(!uh.msg && root_resets - resets == UH_ROOT_TRIES);   /* (then quiet until unplugged) */
    usb_host_switch(0);
    usb_host_task(fm1_ms);
    uh.msg = 0;

    connect(STICK);                                     /* no frames after the first two resets: not asked until */
    sk_init(600, 512);
    sof_after = 2;
    host_on();
    assert(drive_up() && uh.msg == UH_MSG_DRIVE && root_resets == 3u && dev[STICK].seen_probe == 1u);
    uh.msg = 0;
    n = usb_drive_trace(&ev);
    assert(n > 4u && ev[0] >> 16 == 0xF800u && (ev[0] & 0xFFu) == 0u && ev[2] >> 16 == 0xF800u &&
           (ev[2] & 0xFFu) == 0u && ev[4] >> 16 == 0xF800u && (ev[4] & 0xFFu) && ev[6] >> 24 == 0xE0u);
    drive_off();
    puts("USB host (flutter): a stick that refused a request once it answered: reset, asked again, started; "
         "none asked before the bus's frames go out: OK");
}

/* A started stick's first failure, traced (the start's trace kept until then): a hung stick's READ timed out twice,
 * each recovered from (the registers at the first), refused; then pulled out, gone: why, and the line's state */
static void test_stick_failure(void)
{
    const uint32_t *ev;
    uint32_t n, i, cmds, rd_n = 0, rec = 0;
    uint8_t rd[512] __attribute__((aligned(4)));
    connect(STICK);
    sk_init(600, 512);
    host_on();
    assert(drive_up() && uh.msg == UH_MSG_DRIVE);
    uh.msg = 0;
    n = usb_drive_trace(&ev);
    assert(n && ev[2 * n - 2] >> 16 == 0xFF00u);        /* (the start's, still) */
    assert(usb_drive_read(3, rd, 1) == 0);
    drive_tasks(100);                                   /* (2 s) */
    assert(usb_drive_trace(&ev) == n);
    cmds = ud.cmds;
    sk.nak = 1;
    assert(usb_drive_read(3, rd, 1) == UD_E_IO && usb_host_drive());
    n = usb_drive_trace(&ev);
    assert(n >= 5u && n < UD_FT && ev[0] >> 24 == 0xF9u && (ev[1] >> 16) >= 2u && (ev[1] & 0xFFFFu) == cmds + 1u);   /* (the failing one's number) */
    assert(ev[2] >> 24 == 0xFCu && (ev[2] >> 16 & 0xFFu) == 1u && ev[4] >> 24 == 0xFBu && ev[6] >> 16 == 0xF801u);
                                                        /* (the CBW's pipe, EP1; then the bus) */
    for (i = 0; i < n; i++) {
        rd_n += ev[2 * i] >> 24 == 0x28u && (ev[2 * i] >> 16 & 0xFFu) == 1u;
        rec += ev[2 * i] >> 24 == 0xFDu && !(ev[2 * i] >> 16 & 0xFFu);
        assert(ev[2 * i] >> 24 != 0xFCu || i == 1u);    /* (the registers once) */
    }
    assert(rd_n == 2u && rec == 2u);
    line_state = 0;                                     /* pulled out: gone, and why */
    drive_tasks(5);
    assert(uh.msg == UH_MSG_LOST && !usb_host_drive());
    assert(usb_drive_trace(&ev) == n + 2u && ev[2 * n] >> 16 == 0xF803u && ev[2 * n + 2] >> 16 == 0xFA01u &&
           (ev[2 * n + 2] & 0xFFu) == dev[STICK].addr && (ev[2 * n + 3] & 0xFFFFu) == 0u);
    uh.msg = 0;
    usb_host_switch(0);
    usb_host_task(fm1_ms);
    uh.msg = 0;
    puts("USB host (flutter): a started stick's first failure traced (the registers, the recovery, gone and why): OK");
}

/* Who moves a command's packets: USB0's interrupt once the start found that it comes (the trace says so); the main
 * loop when asked (usb_drive_irq(0)), or when the interrupt never came at the start; the data right in each, into
 * buffers aligned or not. And an interrupt that keeps coming with nothing pending turns itself off, mid-command: the
 * main loop finishes the command, and moves the next */
static void test_stick_irq(void)
{
    static uint8_t w[40 * 512] __attribute__((aligned(4))), rd[40 * 512 + 8] __attribute__((aligned(4)));
    const uint32_t *ev;
    uint32_t c[16], n, i, f, mode;
    for (i = 0; i < sizeof w; i++)
        w[i] = (uint8_t)(i * 11u + (i >> 9) + 3u);
    for (mode = 0; mode < 3u; mode++) {                 /* 0 the interrupt; 1 asked off; 2 it never came */
        connect(STICK);
        sk_init(600, 512);
        irq_dead = mode == 2u;
        host_on();
        assert(drive_up() && uh.msg == UH_MSG_DRIVE);
        uh.msg = 0;
        n = usb_drive_trace(&ev);
        f = ev_at(ev, n, 0xF7u);
        assert(n >= 2u && f == n - 2u && (ev[2 * f] >> 16 & 0xFFu) == (mode == 2u ? 2u : 1u) &&
               !(ev[2 * f + 1] & 0xFFFFu) == (mode == 2u));
        usb_drive_irq(mode != 1u);
        usb_drive_timing(c);
        assert(usb_drive_write(30, w, 40) == 0 && !memcmp(sk.disk + 30 * 512, w, sizeof w));
        assert(usb_drive_read(30, rd + 4, 40) == 0 && !memcmp(rd + 4, w, sizeof w));
        assert(usb_drive_read(31, rd + 1, 3) == 0 && !memcmp(rd + 1, w + 512, 3 * 512));
        usb_drive_timing(c);
        assert(c[0] == 670u && c[8] == 670u);           /* (322 + 322 + 26: CBWs, data, CSWs) */
        assert(c[6] == (mode == 0u ? 1u : mode == 1u ? 0u : 2u) && (mode ? !c[7] : c[7] > 0u));
        assert(!ie_on && !sk.tog_errs && !sk.proto_errs);
        drive_off();
        usb_drive_irq(1);
    }
    irq_dead = 0;
    connect(STICK);
    sk_init(600, 512);
    host_on();
    assert(drive_up() && ud_irq == 1u);
    uh.msg = 0;
    intr_quiet = 1;
    sk.busy = 1500;                                     /* the write's first packet held: 1500 interrupts, none pending */
    assert(usb_drive_write(30, w, 8) == 0 && !memcmp(sk.disk + 30 * 512, w, 8 * 512) && ud_irq == 2u && !ie_on);
    sk.busy = 0;
    intr_quiet = 0;
    assert(usb_drive_read(30, rd, 8) == 0 && !memcmp(rd, w, 8 * 512));
    usb_drive_timing(c);
    assert(c[6] == 2u && !sk.tog_errs && !sk.proto_errs);
    drive_off();
    puts("USB host (flutter): a stick's packets moved by the interrupt, or by the main loop without it: OK");
}

static int poll_end(uint32_t *polls)                    /* the main loop polling a transfer begun until it ends */
{
    int r;
    *polls = 0;
    while ((r = usb_drive_poll()) == 0 && *polls < 100000u) {
        ++*polls;
        fm1_ms++;
    }
    return r;
}

/* A transfer begun and left going (usb_drive_begin, usb_drive_poll), as a tape's streamer has it: written and read in
 * several commands, by the interrupt and by the main loop, direct and behind a hub (the main loop's tasks between polls,
 * the hub's port not asked meanwhile); one under way refuses another; a blocking read waits for it, its end kept for the
 * poll; a unit attention and a refused write as the blocking calls have them; pulled out, or the mode switched, during
 * one: it ends GONE, and the SIE is the main loop's again */
static void test_stick_begin(int via_hub)
{
    static uint8_t w[300 * 512 + 8] __attribute__((aligned(4))), rd[300 * 512 + 8] __attribute__((aligned(4)));
    uint8_t *wu = w + 3, one[512] __attribute__((aligned(4)));
    uint32_t c[6], polls, mode, cmds, t;
    for (t = 0; t < 300u * 512u; t++)
        wu[t] = (uint8_t)(t * 29u + (t >> 9) + 1u);
    connect(via_hub ? HUB : STICK);
    sk_init(600, 512);
    host_on();
    assert(drive_up() && uh.msg == UH_MSG_DRIVE && ud_irq == 1u);
    uh.msg = 0;
    assert(usb_drive_poll() == UD_E_STATE);
    assert(usb_drive_begin(1, 0, w, 0) == UD_E_RANGE && usb_drive_begin(1, 599, w, 2) == UD_E_RANGE);
    for (mode = 0; mode < 2u; mode++) {                 /* 0 the interrupt, 1 the main loop */
        usb_drive_irq(!mode);
        cmds = sk.cbws;
        assert(usb_drive_begin(1, 100 + mode, wu, 300) == 0 && usb_drive_begin(0, 0, rd, 1) == UD_E_BUSY);
        drive_tasks(3);                                 /* (the main loop's tasks between polls: a hub's port not asked) */
        assert(poll_end(&polls) == 1 && polls > 3u && sk.cbws == cmds + 3u);
        assert(!memcmp(sk.disk + (100 + mode) * 512, wu, 300 * 512) && usb_drive_poll() == UD_E_STATE);
        memset(rd, 0, sizeof rd);
        assert(usb_drive_begin(0, 100 + mode, rd + 1, 300) == 0 && usb_drive_poll() == 0);
        assert(usb_drive_read(5, one, 1) == 0 && !memcmp(one, sk.disk + 5 * 512, 512));   /* (waits for the begun) */
        assert(usb_drive_poll() == 1 && !memcmp(rd + 1, wu, 300 * 512) && usb_drive_poll() == UD_E_STATE);
        assert(!ie_on && !sk.tog_errs && !sk.proto_errs && usb_host_drive() && !uh.msg);
    }
    usb_drive_irq(1);
    if (via_hub) {
        drive_off();
        puts("USB host (flutter): a stick's transfer begun and polled, behind a hub: OK");
        return;
    }

    usb_drive_counts(c);
    t = c[1];
    sk.ua = 1;                                          /* a unit attention: its sense read, the command again */
    assert(usb_drive_begin(0, 101, rd, 4) == 0 && poll_end(&polls) == 1 && !memcmp(rd, wu, 4 * 512));
    usb_drive_counts(c);
    assert(c[1] == t + 1u && c[5] == 0x062800u);
    sk.busy = 4000;                                     /* past UD_DATA_MS: timed out, recovered, again, given up */
    assert(usb_drive_begin(1, 400, wu, 1) == 0 && poll_end(&polls) == UD_E_IO && usb_host_drive());
    sk.busy = 0;
    assert(!ie_on && usb_drive_write(400, wu, 1) == 0 && !memcmp(sk.disk + 400 * 512, wu, 512));

    sk.busy = 4000;                                     /* pulled out during one: gone within 100 ms, ended GONE */
    assert(usb_drive_begin(1, 400, wu, 8) == 0 && usb_drive_poll() == 0);
    line_state = 0;
    drive_tasks(5);
    assert(uh.msg == UH_MSG_LOST && !usb_host_drive() && !ie_on && usb_drive_poll() == UD_E_GONE);
    assert(usb_drive_poll() == UD_E_STATE && usb_drive_begin(0, 0, rd, 1) == UD_E_STATE);
    uh.msg = 0;
    sk.busy = 0;
    drive_tasks(50);
    bus_reset();
    line_state = 2;
    assert(drive_up() && uh.msg == UH_MSG_DRIVE && ud_irq == 1u);
    uh.msg = 0;
    assert(usb_drive_begin(0, 101, rd, 8) == 0 && poll_end(&polls) == 1 && !memcmp(rd, wu, 8 * 512));

    sk.busy = 4000;                                     /* the mode switched during one: the same */
    assert(usb_drive_begin(1, 400, wu, 8) == 0 && usb_drive_poll() == 0 && ie_on);
    sk.busy = 0;
    drive_off();
    assert(!ie_on && usb_drive_poll() == UD_E_GONE);
    puts("USB host (flutter): a stick's transfer begun and polled (interrupt, main loop), waited for by a read, "
         "recovered, refused, unplugged, switched off during one: OK");
}
#endif

int main(void)
{
    devices_init();
    test_parse();
    test_device_mode_untouched();
    test_keyboard(0);
#if !FELUCCA_USB_HOST_MSC                               /* (flutter) these find the stick (alone, or on the hub's
                                                         * port 1) refused: with the option it is taken */
    test_keyboard(1);
#endif
    test_raw();
#if !FELUCCA_USB_HOST_MSC
    test_no_midi();
    test_idle_hub(0);
    test_idle_hub(1);
#endif
    test_failed_probe();
    test_slow_device();
#if !FELUCCA_USB_HOST_MSC
    test_hub_synth_unplug();
#endif
    test_host_output(0);
#if !FELUCCA_USB_HOST_MSC
    test_host_output(1);
#endif
    test_endpoint_selection();
#if FELUCCA_USB_HOST_MSC
    test_parse_msc();                                   /* (flutter) */
    test_stick(0);
    test_stick(1);
    test_stick_refused();
    test_stick_ways();
    test_stick_asked_again();
    test_stick_failure();
    test_stick_irq();
    test_stick_begin(0);
    test_stick_begin(1);
#endif
#if FELUCCA_USB_HOST_NAME
    test_name();                                        /* (before the lifecycle test, which detaches) */
#endif
    test_mode_lifecycle();
    test_descriptors();
    puts("USB host: all OK");
    return 0;
}

#else
#if FELUCCA_UAC
/* The packets' pacing: renders of HALF_FRAMES on the FM-1's I2S clock (its crystal / 544, the crystal ppm off), late
 * by up to lag_q16 halves (Q16; audio_ahead's long renders land up to two halves late), polls at 2 kHz on the crystal,
 * an IN token a ms on the host's, which takes the packet the first poll after the last one queued. The frames sent
 * must follow the crystal's I2S frames, not the renders: within the loop's phase band over every 4 s from the start
 * (+-0.39 % for minutes was what a late render did to the old steering), corrected a frame at a time, never two
 * packets in a row (a host that follows an asynchronous device's rate closely, iOS's Camera, filled the 5..6 short
 * packets of the old steering with silence), hardly at all once the pattern's rate has the host's ms; the ring may
 * run dry only while its first renders find how late they land. Time in 1/60 GHz: a ms is 60,000,000, a crystal tick
 * (24 MHz) 2,500 */
static uint32_t pace_rand = 12345u;
static uint32_t pace_rnd(uint32_t n) { pace_rand = pace_rand * 1103515245u + 12345u; return (pace_rand >> 8) % n; }
#if UA_MC || UA_IN_PLAIN
#define UAC_PKT(p) uac_packet(p)
#else
#define UAC_PKT(p) uac_packet((uint8_t *)(p), 0)   /* (the general input: the packet as bytes, 16-bit) */
#endif
static void test_uac_pace(int r48, int32_t ppm, uint32_t lag_q16)
{
    const uint64_t MS = 60000000u, REND = 174080000u + (uint64_t)((int64_t)174080 * ppm / 1000), POLL = REND * 12000u / (HALF_FRAMES * 544u);
    uint64_t t_half = REND / 3u, t_r, t_poll = 0, t_in = MS / 3u, made = 0, sent = 0, t0 = 0, sent0 = 0;
    uint32_t pkts = 0, adj_prev = 0, adjs = 0, adjs_late = 0, runs = 0, lo_n = 99, hi_n = 0, base = r48 ? 48u : 44u;
    uint32_t under0 = 0, over0 = 0, q = 0, n_q = 0, win = 0;
    int64_t worst = 0;
    static int32_t out[2u * HALF_FRAMES];
    static uint32_t pk[(UAC_MAXP + 3u) / 4u];
    if (UA_PRIME + (uint64_t)HALF_FRAMES * lag_q16 / 65536u + HALF_FRAMES + UA_MAXF > UA_N) {
        printf("USB audio pacing, renders up to %.1f halves late: not for a %u-frame ring\n", lag_q16 / 65536.0,
               (unsigned)UA_N);                         /* (FELUCCA_UAC_CH's smallest: FELUCCA_UAC_RING_FRAMES) */
        return;
    }
    memset(&uac, 0, sizeof uac);
    pace_t = 0;
    pace_tick_num = HALF_FRAMES * 544u;                 /* the crystal's ticks a render */
    pace_tick_den = REND;
    usb.config = 1;
    uac.alt = 1;
    uac.flowing = 1;
#if FELUCCA_UAC_48K
    uac.r48 = (uint8_t)r48;
#else
    assert(!r48);
#endif
    ua_w = ua_r = 0;
    t_r = t_half + REND * (uint64_t)pace_rnd(lag_q16 + 1u) / 65536u;
    while (pkts < 61000u) {
        uint64_t t = t_r < t_poll ? t_r : t_poll;
        t = t < t_in ? t : t_in;
        pace_t = t;
        if (t == t_r) {                                 /* the audio interrupt: a render, landing late by its lag */
            uint32_t k;
            uac_render_start();
            for (k = 0; k < 2u * HALF_FRAMES; k++)
                out[k] = 1000 << 8;
            uac_tap(out, HALF_FRAMES);
            made += HALF_FRAMES;
            t_half += REND;
            t_r = t_half + REND * (uint64_t)pace_rnd(lag_q16 + 1u) / 65536u;
            if (t_r <= t)                               /* (one after another) */
                t_r = t + 1u;
        } else if (t == t_in) {                         /* the host's IN token, once a ms: the queued packet */
            if (q) {
                uint32_t n = n_q;
                q = 0;
                if (++pkts == 1000u)                    /* a second to settle, then counted */
                    under0 = uac.underruns, over0 = uac.overruns;
                sent += n;
                if (pkts > 1000u) {
                    lo_n = n < lo_n ? n : lo_n;
                    hi_n = n > hi_n ? n : hi_n;
                }
                if (pkts % 4000u == 0u) {               /* every 4 s: the frames sent against the crystal's */
                    double want = (double)(t - t0) * (double)pace_tick_num / (double)pace_tick_den / 544.0
                                  * (r48 ? 160.0 / 147.0 : 1.0);
                    int64_t d = (int64_t)(sent - sent0) - (int64_t)(want + 0.5);
                    if (win++)
                        worst = d > worst ? d : -d > worst ? -d : worst;
                    t0 = t;
                    sent0 = sent;
                }
            }
            t_in += MS;
        } else {                                        /* a poll (2 kHz on the crystal): queue the next packet */
            if (!q) {
                uint32_t a0 = uac.adj_up + uac.adj_down, adj;
                n_q = UAC_PKT(pk);
                q = 1;
                adj = uac.adj_up + uac.adj_down - a0;
                adjs += adj;
                if (pkts > 40000u)
                    adjs_late += adj;
                runs += adj && adj_prev;
                adj_prev = adj;
            }
            t_poll += POLL;
        }
    }
    assert(uac.overruns == over0);
    assert(uac.underruns - under0 <= (lag_q16 ? 8u : 0u));   /* (a later render than any before: a hold) */
    assert(runs == 0);                                  /* never two corrected packets in a row */
    assert(lo_n >= base - 2u && hi_n <= base + 2u && hi_n <= UA_MAXF);
    assert(worst <= 2 * UA_BAND + 4);                   /* the rate: the crystal's, within the phase band */
    assert(adjs_late <= 8u);                            /* the pattern has the host's ms by then */
    {   /* the frames sent follow the frames made (at 48 kHz, x 160 / 147), within the ring */
        int64_t want = r48 ? (int64_t)(made * 160u / 147u) : (int64_t)made, d = (int64_t)sent - want;
        assert(d < (int64_t)UA_N && d > -(int64_t)UA_N);
    }
    uac.alt = 0;
    usb.config = 0;
    printf("USB audio pacing, %s, crystal %+d ppm, renders up to %.1f halves late: 60 s, %u..%u frames a packet, "
           "%u corrected (%u in the last 20 s), none in a row, the crystal's rate within %d frames every 4 s, %u held (the first second too): OK\n",
           r48 ? "48 kHz" : "44.1 kHz", (int)ppm, lag_q16 / 65536.0, (unsigned)lo_n, (unsigned)hi_n, (unsigned)adjs,
           (unsigned)adjs_late, (int)worst, (unsigned)uac.underruns);
}
#endif
#if FELUCCA_UAC && !UA_MC
/* a ring run dry: the packet holds the last frame and UA_HOLD more (the next packet starts with them), then the
 * frames go on where they stopped: none lost, none repeated but the hold */
static void test_uac_hold(void)
{
    static int32_t out[2u * HALF_FRAMES];
    static uint32_t pk[(UAC_MAXP + 3u) / 4u];
    uint32_t k, got = 0, held = 0, next = 1, i, n, prev = 0;
    memset(&uac, 0, sizeof uac);
    usb.config = 1;
    uac.alt = 1;
    uac.flowing = 1;
    ua_w = ua_r = 0;
    uac_render_start();                                 /* primed: UA_PRIME frames of silence */
    for (k = 0; k < HALF_FRAMES; k++)
        out[2u * k] = (int32_t)(k + 1u) << 8, out[2u * k + 1u] = 0;
    uac_tap(out, HALF_FRAMES);
    for (i = 0; i < 40u; i++) {                         /* the packets: past the ring's end, and two more */
        n = UAC_PKT(pk);
        for (k = 0; k < n; k++) {
            uint32_t v = pk[k] & 0xFFFFu;
            if (!v && next == 1u)
                continue;                               /* the priming's silence */
            if (v == next)
                next++, got++;
            else
                assert(v == prev), held++;              /* a hold: the last frame again */
            prev = v;
        }
    }
    assert(got == HALF_FRAMES && uac.underruns > 0u && held >= UA_HOLD);
    uac_render_start();                                 /* the next render: its frames follow at once */
    for (k = 0; k < HALF_FRAMES; k++)
        out[2u * k] = (int32_t)(HALF_FRAMES + k + 1u) << 8;
    uac_tap(out, HALF_FRAMES);
    for (i = 0; i < 2u; i++) {
        n = UAC_PKT(pk);
        for (k = 0; k < n; k++) {
            uint32_t v = pk[k] & 0xFFFFu;
            assert(v == next || (v == prev && uac.owe + n > k));   /* (the hold's rest, then the frames in order) */
            if (v == next)
                next++;
            prev = v;
        }
    }
    assert(next > HALF_FRAMES + 2u);
    uac.alt = 0;
    usb.config = 0;
    printf("USB audio: a ring run dry holds the last frame, %u frames past it, and goes on where it stopped: OK\n",
           (unsigned)UA_HOLD);
}
#endif
#if UA_MC
/* FELUCCA_UAC_CH: the stream's format and endpoint say the channels; a render's master and the app's channels come out
 * of the packets in order, frame for frame, across the ring's end and the indices' wrap (UA_WRAP) */
static void test_uac_channels(void)
{
    const uint8_t *d = CFG_DESC_PLAIN;
    uint32_t i, at = 0, fmt = 0, ep = 0, term = 0, pass, sent = 1, got = 1;   /* (frame 0 would be silence) */
    while (at < sizeof CFG_DESC_PLAIN) {
        const uint8_t *x = d + at;
        if (x[1] == 0x24 && x[2] == 2 && x[0] == 12 && x[3] == 1)
            term = x[7];
        if (x[1] == 0x24 && x[2] == 2 && x[0] == 11 && !fmt)
            fmt = x[4], assert(x[5] == 2 && x[6] == 16 && x[7] == 1 && (x[8] | x[9] << 8 | x[10] << 16) == 44100u);
        if (x[1] == 5 && x[2] == 0x84)
            ep = (uint32_t)(x[4] | x[5] << 8);
        at += x[0];
    }
    assert(term == FELUCCA_UAC_CH && fmt == FELUCCA_UAC_CH && ep == 46u * 2u * FELUCCA_UAC_CH && ep <= 1023u);
    assert(UA_N % HALF_FRAMES == 0 && UA_WRAP % UA_N == 0);
    usb.config = 1;
    uac.alt = 1;
    uac.flowing = 1;
    uac.go = 0;
    ua_w = ua_r = UA_WRAP - 3u * UA_N - 17u;            /* near the indices' wrap: they pass it below */
    for (pass = 0; pass < 40u; pass++) {
        static int32_t out[2u * HALF_FRAMES];
        static int16_t pk[(UAC_MAXP + 3u) / 2u];
        uint32_t k, run, c;
        uac_render_start();
        assert(uac.feed);
        for (k = 0; k < HALF_FRAMES; k++, sent++) {     /* frame f: master f, -f; channel c: f * c */
            int16_t *p = uac_ch_frame(k, &run);
            if (!run || !p)
                assert(0);
            for (c = 2; c < FELUCCA_UAC_CH; c++)
                p[c - 2u] = (int16_t)(p[c - 2u] + (int16_t)((sent & 0xFFFu) * c));
            out[2u * k] = (int32_t)(sent & 0x7FFFu) << 8;
            out[2u * k + 1u] = -((int32_t)(sent & 0x7FFFu) << 8);
        }
        uac_tap(out, HALF_FRAMES);
        while (ua_fill(ua_w, ua_r) >= 50u) {            /* the packets while the ring holds one */
            uint32_t n = uac_packet((uint32_t *)pk);
            for (i = 0; i < n; i++) {
                const int16_t *f = pk + i * FELUCCA_UAC_CH;
                if (f[0] == 0 && f[1] == 0 && f[2] == 0 && got == 1)
                    continue;                           /* the priming's silence */
                assert(f[0] == (int16_t)(got & 0x7FFFu) && f[1] == (int16_t)-(int32_t)(got & 0x7FFFu));
                for (c = 2; c < FELUCCA_UAC_CH; c++)
                    assert(f[c] == (int16_t)((got & 0xFFFu) * c));
                got++;
            }
        }
    }
    assert(got > 20u * HALF_FRAMES && ua_w < 8192u && !uac.underruns && !uac.overruns);
    uac.alt = 0;
    usb.config = 0;
    printf("USB audio, %u channels: the format, a %u-byte endpoint, %u frames through a %u-frame ring and the wrap: OK\n",
           (unsigned)FELUCCA_UAC_CH, (unsigned)ep, (unsigned)got, (unsigned)UA_N);
}
#endif
int main(void)
{
    test_descriptors();
#if UA_MC
    test_uac_channels();
#endif
#if FELUCCA_UAC
    {
        static const int32_t PPM[3] = {0, 200, -200};
#if !UA_MC
        test_uac_hold();
#endif
        static const uint32_t LAG[3] = {0, 13107u, 117965u};   /* renders on time, up to 0.2 and 1.8 halves late */
        int i, j;
        for (i = 0; i < 3; i++)
            for (j = 0; j < 3; j++) {
                test_uac_pace(0, PPM[i], LAG[j]);
#if FELUCCA_UAC_48K
                test_uac_pace(1, PPM[i], LAG[j]);
#endif
            }
    }
#endif
    usb_start();
    assert(usb.up && !usb.config);
    usb.config = 1;
    assert(midi_out_try(0x643c9009u));
    assert(midi_out_room() == MQ - 1u);
    {   /* a SysEx whose bytes come one a packet (CIN 0xF), as macOS sends some inside a long frame: taken as SysEx
         * (here the update key, F0 22 24 35 7D F7); a note's status alone in CIN 0xF outside a SysEx is not */
        static const uint8_t KEY[6] = {0xF0, 0x22, 0x24, 0x35, 0x7D, 0xF7};
        uint32_t k, w = mi_w;
        midi_in_event(0x0Fu | 0x90u << 8);
        assert(!usb.sx_on && mi_w == w);
        midi_in_event(0x04u | 0xF0u << 8 | 0x22u << 16 | 0x24u << 24);   /* (F0 22 24 in one packet, the rest alone) */
        for (k = 3; k < 6u; k++)
            midi_in_event(0x0Fu | (uint32_t)KEY[k] << 8);
        assert(usb.uboot_req && !usb.sx_on);
        usb.uboot_req = 0;
        for (k = 0; k < 6u; k++)                          /* (every byte alone) */
            midi_in_event(0x0Fu | (uint32_t)KEY[k] << 8);
        assert(usb.uboot_req);
        usb.uboot_req = 0;
    }
    {   /* FELUCCA_SYSEX_BYTE sees every byte of a SysEx, F0 and F7 too, in the order they came */
        static const uint8_t SX[5] = {0xF0, 0x7D, 0x01, 0x02, 0xF7};
        sx_seen_n = 0;
        midi_in_event(0x04u | 0xF0u << 8 | 0x7Du << 16 | 0x01u << 24);
        midi_in_event(0x06u | 0x02u << 8 | 0xF7u << 16);
        assert(sx_seen_n == 5u && memcmp(sx_seen, SX, 5u) == 0);
    }
    {   /* a SETUP that came while the STALL before it was still unserviced: answered in the same pass (felucca-bsp#28;
         * the interrupt that brought the poll was its, and no other comes) */
        static const uint8_t SET_ADDR[8] = {0x00, 0x05, 9, 0, 0, 0, 0, 0};
        uint32_t n = usb.setups;
        memcpy(ep0buf, SET_ADDR, 8);
        usb.e0_tx = 0;
        sie_wr(S_INDEX, 0);
        csr0_rx_kept = 1;
        regs[0][17] = 0x05;                             /* SentStall + RxPktRdy */
        ep0_service();
        csr0_rx_kept = 0;
        assert(usb.setups == n + 1u && regs[0][17] == 0x48 && usb.has_pend_addr && usb.pend_addr == 9);
        usb.has_pend_addr = 0;
        regs[0][17] = 0x04;                             /* SentStall alone: cleared, nothing taken */
        ep0_service();
        assert(usb.setups == n + 1u && !regs[0][17]);
    }
    usb_detach();
    usb_retry(5000u);
    assert(!usb.up);
    puts("USB device-only/loader: startup, MIDI output, the SysEx byte hook, a SETUP behind a STALL and detach: OK");
    return 0;
}
#endif
