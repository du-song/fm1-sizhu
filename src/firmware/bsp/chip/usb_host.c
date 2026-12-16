/* SPDX-License-Identifier: MPL-2.0
 * Copyright (C) 2026 Kerem Kilic (Ellic Studio)
 * Copyright (C) 2026 Adrien Tibi (Recursive Field Instruments)
 * Ported from Melodee; source revisions and MPL permission: see NOTICE.
 * Changes for flutter (MPL-2.0, as the file), marked "(flutter)": FELUCCA_USB_HOST_MSC, a USB stick (the section
 * "the stick" below; uh_probe, uh_hub_probe, uh_found and usb_host_task take it), UH_MSG_DRIVE / UH_MSG_NODRIVE; the
 * stick's start tried in up to two ways (ud_way: uh_ctl's status stage in both); the probe and the start traced
 * (uh_probe, uh_connect and the hub's poll begin it), and a started stick's first failure, with the bus's events
 * (INTRUSB, latched: INTRUSBE) and its frames; a root device that answered and then failed a request reset and asked
 * again, and none asked before the controller has it and its frames go out (uh_connect); where a bulk packet's time
 * goes (usb_drive_timing); a command's packets moved by USB0's interrupt (the machine udx, fm1_usb_irq, usb_drive_irq),
 * or stepped by the main loop without it; a transfer begun and left going (usb_drive_begin, usb_drive_poll: ua)
 * Changes for SiZhu (MPL-2.0, as the file): flutter's machine "ux" renamed "udx" (SiZhu's unity build has a "ux", the
 * screen's palette, gfx.c) */
/* USB MIDI host on USB0 (FELUCCA_USB_HOST), included by usb.c after the SIE helpers and ep1_take.
 *
 * The port is either the computer-facing device (usb.c) or, when usb_host_switch(1) is called, the host of a class
 * compliant USB-MIDI controller, alone or behind a hub. The initial state is always device mode, so
 * the update paths always work. Switching happens in the main loop (usb_host_task); usb.up is 0 while the port is a host.
 *
 *   main loop (usb_host_task)   waits for a device, resets the bus, and enumerates it with blocking EP0 transfers
 *                         (hub: powers the ports, resets those with something on them, and tries each device
 *                         until one has a USB-MIDI streaming interface). Failed direct probes wait for unplug;
 *                         idle hubs are polled for downstream connection changes. The ISR does nothing until uh.run.
 *   TIMER5 (uh_poll)      once uh.run is 1 the SIE is the ISR's alone: optional IN and OUT endpoints share host
 *                         EP1 in separate directions. IN is asked for a packet (ReqPkt), read when RxPktRdy, and its channel / clock events
 *                         go to the same ring as USB and TRS MIDI (source 1). A stall or a run of errors sets
 *                         uh.fault; the main loop then resets the bus and looks for a device again.
 *
 * Register sequences follow the AC79 SDK's USB0 host code (usb_h_sie_init, usb_h_chirp_and_reset, usb0_h_ep_read,
 * usb_ctlXfer): EP0 data moves through ep0buf / EP0_CNT as in the device driver, the target is FADDR (USB0 has no
 * per-endpoint function address), RXMAXP is 0xFF as everywhere in this firmware. Not driven: VBUS (the port
 * needs outside power, e.g. a powered hub), low-speed devices. OUT drains the existing MIDI output queue only
 * after the target ACKs; no SysEx/editor traffic is sent to attached devices.
 * Host OUT has SIE-model coverage; physical validation of this port is pending: see docs/USB_HOST.md. */
#if FELUCCA_USB_HOST
#include "usb_host_desc.h"

enum { S_DEVCTL = 15, S_TXTYPE = 24, S_TXINTERVAL = 25, S_RXTYPE = 26, S_RXINTERVAL = 27 };
enum { UH_MSG_NONE, UH_MSG_ON, UH_MSG_OFF, UH_MSG_MIDI, UH_MSG_NOMIDI, UH_MSG_LOW, UH_MSG_LOST,
       UH_MSG_DRIVE, UH_MSG_NODRIVE };                  /* (flutter) a stick ready; a stick that would not start */
#define UH_FIRST_ADDR 1u
#define UH_MAX_ERRORS 16u
#define UH_ROOT_TRIES 5u                                /* resets of a device that does not answer at all (uh_connect) */

static uint8_t uh_rx[64 + 4] __attribute__((aligned(4)));
static uint8_t uh_cfg[320];                                  /* a configuration, cut short if longer */
static struct {
    uint8_t want;                                       /* requested mode (main loop) */
    uint8_t on;                                         /* the port is a host */
    volatile uint8_t run;                               /* TIMER5 owns the active MIDI endpoints */
    volatile uint8_t fault;                             /* TIMER5 -> main loop: reset the bus and look again */
    uint8_t seen, next_addr, dev, tried;
    uint8_t hub_addr, hub_mps, hub_ports, hub_poll_port;
    uint8_t in_ep, out_mps, tx_count, tx_errors, line_idle;
    uint8_t msg;                                        /* one UH_MSG_* for the application */
    uint8_t answered;                                   /* the device on the root port answered its first request (uh_connect) */
#if FELUCCA_USB_HOST_MSC
    uint8_t ctlfail;                                    /* (flutter) and then a request failed: asked again (uh_connect) */
#endif
    volatile uint8_t errors;
    uint32_t t_ms, retry_ms;
    uint32_t tx_ms, hub_poll_ms;
    volatile uint32_t pkts, events;
} uh;

/* Raw input (usb_host_raw): the device's USB-MIDI event packets as they come, every cable, SysEx too, for an application
 * that speaks to the device itself (a Launchpad's pads and its Programmer-mode answer); they then do not reach the MIDI
 * input ring. One writer (uh_poll, TIMER5), one reader (the main loop, usb_host_rx): nothing is masked. Empty packets
 * (CIN 0, a device's padding) are left out. A full ring keeps the USB packet in the endpoint until there is room. */
#define UH_RAW_N 64u                                    /* a power of two */
static uint32_t uh_raw_q[UH_RAW_N];
static volatile uint32_t uh_raw_w, uh_raw_r;
static volatile uint8_t uh_raw;                         /* the application takes the packets (main loop sets it) */
static void usb_host_raw(uint32_t on)                   /* main loop: 1 raw, 0 the MIDI input as before; what waits is dropped */
{
    if (on) {                                           /* empty the ring first: a packet the poll puts in after is kept */
        uh_raw_r = uh_raw_w;
        uh_raw = 1u;
    } else {                                            /* stop the writer first, then drop what waits */
        uh_raw = 0u;
        uh_raw_r = uh_raw_w;
    }
}
static int usb_host_rx(uint32_t *pkt)                   /* main loop: the oldest raw packet; 0 when none */
{
    uint32_t r = uh_raw_r;
    if (r == uh_raw_w)
        return 0;
    *pkt = uh_raw_q[r % UH_RAW_N];
    RING_PUBLISH();                                     /* the slot read before it is given back (as plat_midi_in) */
    uh_raw_r = r + 1u;
    return 1;
}

/* Main-loop request only. usb_host_task performs the actual mode transition. */
static void usb_host_switch(uint32_t on) { if (!usb.detached) uh.want = on != 0; }
static uint32_t usb_host_active(void) { return uh.on; }
static uint32_t usb_host_connected(void) { return uh.run; }
static uint32_t usb_host_message(void)
{
    uint32_t msg = uh.msg;
    uh.msg = UH_MSG_NONE;
    return msg;
}

#if FELUCCA_USB_HOST_NAME
/* The connected device's product string (its iProduct, in the first language it lists), ASCII: other characters
 * become '?', control characters are left out, at most UH_NAME_MAX. Empty when nothing is connected, when the device
 * has no product string or when reading it failed (the connection does not depend on it). Main loop. */
#define UH_NAME_MAX 31u
static char uh_name[UH_NAME_MAX + 1u];
static const char *usb_host_name(void) { return uh.run ? uh_name : ""; }
#endif

#if FELUCCA_USB_HOST_MSC
/* (flutter) the ways a stick's start is tried (ud_start), the next only after the transport failed in the last, the
 * stick found again for each. Both as PHREAK's reader (SOURCES.md #7) has its transfers: no GET MAX LUN, a settle after
 * SET_CONFIGURATION, the target written before each packet, an OUT packet sent once TxPktRdy clears, the pipes'
 * other registers left as they are, and a control read's status stage zero bytes long (uh_ctl). First at once (100 ms's
 * settle), then slowly (a second's, half a second between INQUIRYs). Without UD_V_NOLUN and UD_V_PLAIN, as
 * first designed: on the FM-1 (2026-12-11, a "General UDisk") its INQUIRY's CBW was taken but its data never came,
 * where these ways started the same stick. Which of the differences it needed is not known, so no way goes without
 * them; the flags stay, for a way that finds out. (The slow way went first for a while, while a stick's first start
 * failed in every device test: the cause was no frames on the bus after the session's first reset, uh_connect) */
enum { UD_V_NOLUN = 1, UD_V_PLAIN = 2, UD_V_SLOW = 4 };
static const uint8_t UD_WAYS[2] = {UD_V_NOLUN | UD_V_PLAIN, UD_V_NOLUN | UD_V_PLAIN | UD_V_SLOW};
static uint8_t ud_way;
#define UD_V(f) (UD_WAYS[ud_way] & (f))
/* (flutter) a root device's request failed after it answered: traced, and it is asked again (uh_connect). 0 */
#define UH_CTLFAIL(depth) ((depth) ? 0 : (uh.ctlfail = 1, ud_bus(1), 0))
#define UH_AGAIN() (uh.ctlfail)
#else
#define UH_CTLFAIL(depth) 0
#define UH_AGAIN() 0
#endif

/* ------------------------------------------------ main loop: control --- */
static void uh_wait(uint32_t ms)                        /* main loop only */
{
    uint32_t t = fm1_ms;
    while (fm1_ms - t < ms)
        fm1_wdt_feed();
}

/* CSR0 (host) until want_set bits are all set and want_clr are all clear: >= 0 the CSR0, < 0 a stall / error / timeout */
static int uh_csr0(uint32_t want_set, uint32_t want_clr)
{
    uint32_t t = fm1_ms, v;
    for (;;) {
        v = sie_rd(S_CSR0);
        if (v & 0x04u) {                                /* RxStall */
            sie_wr(S_CSR0, 0);
            return -2;
        }
        if (v & 0x10u) {                                /* Error: no answer */
            sie_wr(S_CSR0, 0);
            return -1;
        }
        if ((v & want_set) == want_set && !(v & want_clr))
            return (int)v;
        if (fm1_ms - t > 500u)
            return -3;
        fm1_wdt_feed();
    }
}

/* One control transfer to `addr`: SETUP, the IN data stage if any, the status stage. Bytes read, or < 0.
 * Only requests without an OUT data stage (every one used here). */
static int uh_ctl(uint8_t addr, uint8_t rt, uint8_t rq, uint16_t val, uint16_t idx, uint16_t len, uint8_t *out,
                  uint8_t mps)
{
    uint32_t got = 0, n, i;
    int r;
    sie_wr(S_FADDR, addr);
    sie_wr(S_INDEX, 0);
    ep0buf[0] = rt;
    ep0buf[1] = rq;
    ep0buf[2] = (uint8_t)val;
    ep0buf[3] = (uint8_t)(val >> 8);
    ep0buf[4] = (uint8_t)idx;
    ep0buf[5] = (uint8_t)(idx >> 8);
    ep0buf[6] = (uint8_t)len;
    ep0buf[7] = (uint8_t)(len >> 8);
    fm1_usb_ep0_send(ep0buf, 8);
    sie_wr(S_CSR0, 0x0Au);                              /* SetupPkt | TxPktRdy */
    r = uh_csr0(0, 0x02u);
    if (r < 0)
        return r;
    if (len && (rt & 0x80u)) {
        while (got < len) {
            sie_wr(S_CSR0, 0x20u);                      /* ReqPkt */
            r = uh_csr0(0x01u, 0);
            if (r < 0)
                return r;
            n = sie_rd(S_COUNT0);
            if (n > 64u)
                n = 64u;
            fm1_usb_rx_sync();
            for (i = 0; i < n && got + i < len; i++)
                out[got + i] = ep0buf[i];
            sie_wr(S_CSR0, 0);                          /* RxPktRdy done */
            got += n;
            if (n < mps)
                break;
        }
        if (got > len)
            got = len;
#if FELUCCA_USB_HOST_MSC
        if (UD_V(UD_V_PLAIN))
            fm1_usb_ep0_send(ep0buf, 0);                /* (flutter) the status OUT's count 0, not the SETUP's 8 */
#endif
        sie_wr(S_CSR0, 0x42u);                          /* status: StatusPkt | TxPktRdy (zero-length OUT) */
        r = uh_csr0(0, 0x02u);
    } else {
        sie_wr(S_CSR0, 0x60u);                          /* status: StatusPkt | ReqPkt (zero-length IN) */
        r = uh_csr0(0x01u, 0);
        if (r >= 0)
            sie_wr(S_CSR0, 0);
    }
    return r < 0 ? r : (int)got;
}

#if FELUCCA_USB_HOST_NAME
static void uh_name_read(uint8_t addr, uint8_t mps)     /* main loop, after SET_CONFIGURATION */
{
    uint8_t b[2u + 2u * UH_NAME_MAX], dd[18];
    uint16_t lang = 0x0409u;
    uint32_t i, n = 0;
    int r;
    uh_name[0] = 0;
    if (uh_ctl(addr, 0x80, 6, 0x0100, 0, 18, dd, mps) < 16 || !dd[15])   /* the device descriptor: iProduct */
        return;
    if (uh_ctl(addr, 0x80, 6, 0x0300, 0, 4, b, mps) >= 4 && b[1] == 3u)   /* string 0: the languages, the first */
        lang = (uint16_t)(b[2] | b[3] << 8);
    r = uh_ctl(addr, 0x80, 6, (uint16_t)(0x0300u | dd[15]), lang, (uint16_t)sizeof b, b, mps);
    if (r < 2 || b[1] != 3u)
        return;
    if ((uint32_t)r > b[0])
        r = b[0];
    for (i = 2; i + 1u < (uint32_t)r && n < UH_NAME_MAX; i += 2) {   /* UTF-16LE */
        uint32_t c = (uint32_t)(b[i] | b[i + 1u] << 8);
        if (c >= 0x20u)
            uh_name[n++] = c < 0x7Fu ? (char)c : '?';
    }
    while (n && uh_name[n - 1u] == ' ')
        n--;
    uh_name[n] = 0;
}
#endif

#if FELUCCA_USB_HOST_MSC
/* ------------------------------------------- (flutter) the stick --- */
/* A USB mass-storage device (a stick, a card reader) on the root port or behind the hub: SCSI over bulk-only transport
 * (BOT 1.0), LUN 0, 512-byte blocks. The main loop owns the SIE for it, as enumeration does: uh.run stays 0, so
 * TIMER5 never touches it; while a command runs, USB0's interrupt has it (the machine udx, below). A read or a write
 * blocks until its commands are done, the interrupts (the audio) running on meanwhile; a packet the stick holds back
 * (a write it is busy with) waits up to UD_DATA_MS. Or (flutter) it is begun and left going, its end looked for
 * (usb_drive_begin, usb_drive_poll): only a failure's recovery then waits (the sense, the reset recovery).
 *   usb_host_drive()          1 while a stick is ready (UH_MSG_DRIVE said so)
 *   usb_drive_sectors()       its 512-byte sectors; usb_drive_name() its INQUIRY vendor and product
 *   usb_drive_read(lba, buf, n), usb_drive_write(lba, buf, n)   n sectors: 0, or UD_E_*
 *   usb_drive_begin(write, lba, buf, n)   n sectors begun: 0, or UD_E_*; usb_drive_poll() its end: 0 going, 1 done,
 *                             or UD_E_*. A read or a write meanwhile waits for it first (its end kept for the poll)
 *   usb_drive_counts(c)       c[6]: commands, retries, reset recoveries, stalls, timeouts, the last sense
 *   usb_drive_timing(c)       c[16]: where the packets' time went, and who moved them; usb_drive_irq(on) who will
 * Host EP1 is the stick's bulk OUT and host EP2 its bulk IN, as PHREAK's reader has them (after the AC79 SDK); a packet's
 * DMA goes straight to or from the caller's buffer, through a bounce buffer only when it is short, unaligned or the
 * buffer's last. A command whose transport fails gets BOT's reset recovery and goes once more; a stick that no longer
 * answers it, or the line gone quiet, is gone: usb_host_task looks for a device again (UH_MSG_LOST).
 * Written on this file's own host; BOT's stages and recovery as in TinyUSB's msc_host.c (MIT), the start-up's order
 * (GET MAX LUN, INQUIRY, TEST UNIT READY, READ CAPACITY) as the AC79 SDK's usb_storage.c (Apache-2.0); neither copied. */
#define UD_CBW_MS 500u                                  /* a CBW's packet: a stick takes it at once */
#define UD_DATA_MS 3000u                                /* a data or CSW packet: a stick may hold a write back a second */
#define UD_MAX_N 128u                                   /* sectors a READ(10) / WRITE(10) (64 KiB) */
enum { UD_STALL = -2, UD_ERR = -3, UD_TIMEOUT = -4 };   /* a packet's (and ud_cmd's: < 0) */
enum { UD_E_STATE = -1, UD_E_RANGE = -2, UD_E_IO = -3, UD_E_GONE = -4, UD_E_BUSY = -6 };   /* usb_drive_*: no
                                                        * stick ready; past its end (or none); it refused (twice); it
                                                        * is gone; (flutter) one begun is under way (-5 is fm1-base's) */
typedef struct {
    uint8_t on;                                         /* 1 configured (its pipes ours), 2 started: commands go */
    uint8_t gone;                                       /* stopped answering: usb_host_task starts over */
    uint8_t iface, in_ep, out_ep, in_mps, out_mps, mps0, port;   /* port: its hub port, 0 on the root */
    uint8_t cfg, lcsr, retry;                           /* lcsr: the last packet's CSR; retry: its start's transport failed */
    uint8_t sense[3];                                   /* the last REQUEST SENSE: key, ASC, ASCQ */
    uint32_t tag, sectors, residue;                     /* residue: the last CSW's */
    uint32_t cmds, retries, resets, stalls, timeouts;
    uint32_t hub_ms, on_ms;                             /* on_ms: when it started */
    char name[26];
} ud_t;
static ud_t ud;
static uint8_t ud_cbw[32] __attribute__((aligned(4)));
#ifndef UD_TICKS
#define UD_TICKS() fm1_ticks()                          /* (the tests' model has none) */
#define UD_TICKS_PER_US FM1_TICKS_PER_US
#endif
/* (flutter) where a bulk packet's time goes, for the second stage: ticks before it is on its way (its buffer and the
 * SIE's writes), waiting for its end (the CSR polled), and after (its count read, released). usb_drive_timing */
static uint32_t ud_pk, ud_tk_pre, ud_tk_wait, ud_tk_post;
static uint32_t ud_hist[8];                             /* (flutter) the packets by their wait for their end */
static volatile uint32_t ud_irqs;                       /* (flutter) USB0's interrupts taken (fm1_usb_irq) */
static volatile uint8_t ud_irq;                         /* (flutter) 0 not tried, 1 it comes, 2 it does not (ud_irq_try) */
static uint8_t ud_irq_off;                              /* (flutter) usb_drive_irq(0): the main loop moves the packets */
static uint8_t ud_bounce[64 + 4] __attribute__((aligned(4)));

/* The probe's and the start's trace, for a stick that will not start (usb_drive_trace, after any UH_MSG_ of a device
 * found: from the bus reset to the end of the start). An event is two words: op << 24 | stage << 16 | r << 8 | csr,
 * and ms << 16 | n (each kept to 16 bits). r is a count, or < 0 the request's error (uh_ctl's). The probe's:
 *   0xE0 GET_DESCRIPTOR(device, 8)   stage the depth (1: a hub's port), csr the class, ms EP0's size
 *   0xE1 SET_ADDRESS                 stage the address
 *   0xE2 GET_DESCRIPTOR(config)      stage 0 its first 9 bytes, 1 all of it; n its bytes
 *   0xE3 its interfaces              stage 1 MIDI, 2 a stick, 0 neither; r how many; csr, ms the first's class and
 *                                    ms subclass << 8 | protocol; n the stick's endpoints, IN << 8 | OUT (0: not found)
 *   0xE4 SET_CONFIGURATION           (a stick's)
 * The start's:
 *   a command's opcode   stage 0 its CSW had (r its status); 1 its CBW, 2 its data, 3 its CSW not had (r the packet's
 *                        UD_*, or the CSW's bytes); 4 a wrong CSW (r -5 its signature, -6 its tag, else its status).
 *                        csr: the last packet's CSR; ms: the command's; n: its data's bytes, or the wrong tag
 *   0xF0 the start       stage the way (ud_way), r the interface, csr in_ep << 4 | out_ep, ms in_mps << 8 | out_mps,
 *                        n the address << 8 | the hub's port
 *   0xF1 the device      stage EP0's size, r the configuration
 *   0xFE GET MAX LUN     r its result, csr the LUN byte
 *   0xFD reset recovery  stage 0 done, or what was refused (1 the reset, 2 IN's halt cleared, 3 OUT's), r its result
 *   0xFC, 0xFB           the first packet timed out: 0xFC stage the host endpoint, r CSR1, csr CSR2, ms TYPE << 8 |
 *                        INTERVAL, n FADDR << 8 | DEVCTL; 0xFB stage MAXP, r RXCOUNT1, csr POWER, ms and n CON0
 *   0xF7 the interrupt   stage 1 it came, 2 it did not (ud_irq_try); ms how long it was waited for, n how many came
 *   0xFF the end         stage UD_WHY_* (| 0x80: another way next), r the last result, csr the sense key, ms the
 *                        start's, n ASC << 8 | ASCQ (UD_WHY_SIZE: the block's size)
 * A started stick's first failure, the trace begun again (from the first packet timed out, or a command's transport
 * failed; at most UD_FT events), the start's having been said (UH_MSG_DRIVE):
 *   0xF9 a failure       ms the seconds since the start, n the failing command's number (ud.cmds)
 *   then the registers (0xFC, 0xFB), the command, the recovery, the commands after it, and
 *   0xFA gone            stage why (0 reset recovery refused, 1 the line quiet, 2 the hub's port), r DEVCTL, csr FADDR,
 *                        ms the seconds since the start, n the line's state
 * And in either, the bus (ud_bus):
 *   0xF8 the bus         stage where (0 after the first root reset, 1 a failure, 2 the start's end, 3 gone); r the bus's
 *                        events since the last (INTRUSB: suspend 01, resume 02, babble 04, SOF 08, connect 10,
 *                        disconnect 20, session request 40, VBUS error 80), csr the frames sent in 3 ms (3: SOFs go
 *                        out), ms the line's state, n the frame number */
#define UD_TR 48u
#define UD_FT 12u
enum { UD_WHY_OK, UD_WHY_INQ, UD_WHY_TUR, UD_WHY_CAP, UD_WHY_SIZE };
#ifndef UD_CON0
#define UD_CON0() FM1_USB_CON0                          /* (the tests' model has none) */
#endif
static uint32_t ud_tr[2u * UD_TR], ud_trn;
static uint8_t ud_snapped, ud_tron;                     /* ud_tron: 1 a probe or a start under way, traced; 2 a
                                                         * stick started (its first failure to come), 3 that failure */
static void ud_trace_begin(void)                        /* a probe begins: its trace from nothing */
{
    ud_trn = 0;
    ud_snapped = 0;
    ud_tron = 1;
}
static void ud_ev(uint32_t op, uint32_t stage, int r, uint32_t csr, uint32_t ms, uint32_t n)
{
    if (!(ud_tron & 1u) || ud_trn >= (ud_tron == 3u ? UD_FT : UD_TR) - (op == 0xFFu || op == 0xFAu ? 0u : 1u))
        return;                                         /* (while it starts, or fails; the last kept for the end) */
    ud_tr[2u * ud_trn] = op << 24 | (stage & 0xFFu) << 16 | ((uint32_t)r & 0xFFu) << 8 | (csr & 0xFFu);
    ud_tr[2u * ud_trn + 1u] = (ms < 0xFFFFu ? ms : 0xFFFFu) << 16 | (n < 0xFFFFu ? n : 0xFFFFu);
    ud_trn++;
}
/* c[16]: the bulk packets since the last call (then cleared); their ticks before each was on its way, waiting for its
 * end, and after; ticks a microsecond; 16 SIE register reads' ticks, timed now (the cost of one SIE round trip);
 * c[6] who moves the packets (0 the main loop, as asked; 1 the interrupt; 2 the main loop, the interrupt not coming);
 * c[7] the interrupts taken; c[8..15] the packets by their wait for their end: under 60, 80, 100, 150, 300, 1000,
 * 3000 us, more */
static uint32_t ud_irq_on(void) { return ud_irq == 2u ? 2u : !ud_irq_off && ud_irq == 1u; }
static uint32_t ux_ie(void);                            /* (below: the interrupt has the SIE) */
static void usb_drive_timing(uint32_t *c)
{
    uint32_t i, t;
    static uint32_t irqs;
    c[0] = ud_pk;
    c[1] = ud_tk_pre;
    c[2] = ud_tk_wait;
    c[3] = ud_tk_post;
    c[4] = UD_TICKS_PER_US;
    t = UD_TICKS();
    for (i = 0; i < 16u && !ux_ie(); i++)              /* (not while the interrupt has the SIE: a command begun) */
        (void)sie_rd(S_FADDR);
    c[5] = i ? UD_TICKS() - t : 0u;
    c[6] = ud_irq_on();
    c[7] = ud_irqs - irqs;
    irqs = ud_irqs;
    for (i = 0; i < 8u; i++) {
        c[8u + i] = ud_hist[i];
        ud_hist[i] = 0;
    }
    ud_pk = ud_tk_pre = ud_tk_wait = ud_tk_post = 0;
}
static uint32_t usb_drive_trace(const uint32_t **ev)    /* the last start's events (two words each) */
{
    *ev = ud_tr;
    return ud_trn;
}
static uint8_t ud_iu;                                   /* INTRUSB's events since the last 0xF8 (reading it clears it) */
static uint32_t ud_bus(uint32_t where)                  /* 0xF8: the bus's events, and the frames sent in 3 ms */
{
    uint32_t f0, f1;
    ud_iu |= (uint8_t)sie_rd(S_INTRUSB);
    f0 = sie_rd(S_FRAME1) | (sie_rd(S_FRAME2) & 7u) << 8;
    uh_wait(3);
    ud_iu |= (uint8_t)sie_rd(S_INTRUSB);
    f1 = sie_rd(S_FRAME1) | (sie_rd(S_FRAME2) & 7u) << 8;
    ud_ev(0xF8, where, (int)ud_iu, (f1 - f0) & 0x7FFu, fm1_usb_line(), f1);
    ud_iu = 0;
    return (f1 - f0) & 0x7FFu;
}
static void ud_fail(void)                               /* a started stick's first failure: the trace from here */
{
    if (ud_tron != 2u)
        return;
    ud_trn = 0;
    ud_snapped = 0;
    ud_tron = 3;
    ud_ev(0xF9, 0, 0, 0, (fm1_ms - ud.on_ms) / 1000u, ud.cmds);
}
static void ud_snap(uint32_t ep)                        /* the first packet timed out: its pipe's registers traced */
{
    uint32_t c0 = UD_CON0();
    ud_fail();
    if (ud_snapped)
        return;
    ud_snapped = 1;
    if (ep == 1u)
        ud_ev(0xFC, 1, (int)sie_rd(S_TXCSR1), sie_rd(S_TXCSR2), sie_rd(S_TXTYPE) << 8 | sie_rd(S_TXINTERVAL),
              sie_rd(S_FADDR) << 8 | sie_rd(S_DEVCTL));
    else
        ud_ev(0xFC, 2, (int)sie_rd(S_RXCSR1), sie_rd(S_RXCSR2), sie_rd(S_RXTYPE) << 8 | sie_rd(S_RXINTERVAL),
              sie_rd(S_FADDR) << 8 | sie_rd(S_DEVCTL));
    ud_ev(0xFB, sie_rd(ep == 1u ? S_TXMAXP : S_RXMAXP), (int)sie_rd(S_RXCOUNT1), sie_rd(S_POWER), c0 >> 16, c0 & 0xFFFFu);
    ud_bus(1);
}

static uint32_t usb_host_drive(void) { return ud.on == 2u && !ud.gone; }
static uint32_t usb_drive_sectors(void) { return usb_host_drive() ? ud.sectors : 0u; }
static const char *usb_drive_name(void) { return usb_host_drive() ? ud.name : ""; }
static void usb_drive_counts(uint32_t *c)
{
    c[0] = ud.cmds;
    c[1] = ud.retries;
    c[2] = ud.resets;
    c[3] = ud.stalls;
    c[4] = ud.timeouts;
    c[5] = (uint32_t)ud.sense[0] << 16 | (uint32_t)ud.sense[1] << 8 | ud.sense[2];
}

static uint32_t ud_le32(const uint8_t *p) { return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24; }
static uint32_t ud_be32(const uint8_t *p) { return p[3] | (uint32_t)p[2] << 8 | (uint32_t)p[1] << 16 | (uint32_t)p[0] << 24; }

/* (flutter) Stage 2: a command's packets (its CBW, its data, its CSW) as one machine, udx, moved by USB0's interrupt, so
 * they go on while the audio renders. On the FM-1 the render takes 58 % of the processor, in bursts of 3.3 ms, and the
 * packets the main loop waited on stopped for each burst: 450 KiB/s, where the bus has room for about twice that. The
 * interrupt (FM1_IRQ_USB, at UD_PRIO: above the audio, as fm1-base's SD read-ahead) is the SIE's (CON0's SIEIE, the
 * AC79 SDK's bit 11), for host EP1's TX and EP2's RX, and the bus's events (INTRUSBE: a SOF each millisecond). SIEIE is
 * on only while a command runs, and then only the interrupt touches the SIE: the main loop looks at udx alone, and turns
 * SIEIE off before it touches the SIE again. Without the interrupt (usb_drive_irq(0), or ud_irq_try found that it does
 * not come) the main loop steps the same machine itself, as stage 1 did. A failure stops it (UX_FAIL: its stage and
 * why), and the main loop recovers (ud_cmd) */
#ifndef FM1_IRQ_USB
#define FM1_IRQ_USB 9u                                  /* USB0's controller (the AC79 SDK's IRQ_USB_CTRL_IDX) */
#endif
#define UD_PRIO 4u                                      /* above the audio (ALNK0 3), as the SD read-ahead (SPI1 4) */
#define UD_SIEIE (1u << 11)                             /* CON0: the SIE's interrupt to the processor */
#ifndef UD_IE                                           /* (the tests' model has its own) */
void isr_usb(void);                                     /* fm1_isr.S: FM1_ISR isr_usb, fm1_usb_irq */
/* the vectors are write-protected once the boot's are attached (fm1_guard.h's top window: writing one then is a CPU
 * exception, as the FM-1's first try of this showed): opened for this one, as fm1-base's radio.c does */
#define UD_IRQ_ATTACH() do { uint32_t f_ = irq_save(); fm1_guard_unlock_top(); \
                             fm1_irq_attach(FM1_IRQ_USB, isr_usb, UD_PRIO); fm1_guard_lock_top(); irq_restore(f_); } while (0)
#define UD_IE() (FM1_USB_CON0 & UD_SIEIE)
#define UD_IE_SET(on) ((on) ? (void)(FM1_USB_CON0 |= UD_SIEIE) : (void)(FM1_USB_CON0 &= ~UD_SIEIE))
#define UD_IRQ_SIM() ((void)0)                          /* (the tests' model: the interrupt, from the main loop's waits) */
#endif
void fm1_usb_irq(void);
enum { UX_IDLE, UX_CBW, UX_DATA, UX_CSW, UX_DONE, UX_FAIL };
static struct {
    volatile uint8_t st;                                /* UX_*: the stage under way, or the end */
    uint8_t in, fst, irq;                               /* the data's way (1 in); UX_FAIL's stage; the interrupt moves it */
    int8_t why;                                         /* UX_FAIL's: UD_STALL, UD_ERR, UD_TIMEOUT */
    uint8_t op;                                         /* the command's opcode (the trace's) */
    uint8_t *p, *to;                                    /* the data; where the IN packet asked for lands */
    uint32_t n, got, k, errs;                           /* the data's bytes, those moved; the OUT packet's bytes; errors */
    uint32_t cswn;                                      /* the CSW's bytes (in ux_csw) */
    volatile uint32_t moved;                            /* packets done (ux_look's timeouts count from the last) */
    uint32_t seen, t, t0;                               /* ms: moved when last looked at, and when it changed; begun */
    uint32_t k0, k1;                                    /* ticks: before the packet's setup, after its start */
} udx;
static uint8_t ux_csw[13];
static uint8_t ud_irq_set;                              /* the vector attached */
static volatile uint32_t ud_irq_idle;                   /* interrupts in a row with nothing pending */
static uint32_t ux_ie(void) { return UD_IE() != 0u; }

static void ux_tx(const uint8_t *p, uint32_t k)         /* a packet to the stick's OUT (host EP1): k bytes from p */
{
    udx.k0 = UD_TICKS();
    udx.k = k;
    sie_wr(S_INDEX, 1);
    if (UD_V(UD_V_PLAIN))
        sie_wr(S_TXTYPE, 0x20u | ud.out_ep);
    if ((uintptr_t)p & 3u) {
        __builtin_memcpy(ud_bounce, p, k);
        p = ud_bounce;
    }
    fm1_usb_ep_send(1, (void *)(uintptr_t)p, k);
    sie_wr(S_TXCSR1, 0x01u);                            /* TxPktRdy */
    udx.k1 = UD_TICKS();
}

/* a packet asked from the stick's IN (host EP2), for the stage under way. Straight into the data while 68 bytes or more
 * are left (the DMA may write past a packet's end, as the driver's own RX buffers allow 4 bytes for), else ud_bounce */
static void ux_rx(void)
{
    uint32_t left = udx.st == UX_CSW ? 13u : udx.n - udx.got;
    udx.k0 = UD_TICKS();
    udx.to = udx.st == UX_DATA && left >= 68u && !((uintptr_t)(udx.p + udx.got) & 3u) ? udx.p + udx.got : ud_bounce;
    sie_wr(S_INDEX, 2);
    fm1_usb_ep_rxbuf(2, udx.to);
    if (UD_V(UD_V_PLAIN))
        sie_wr(S_RXTYPE, 0x20u | ud.in_ep);
    sie_wr(S_RXCSR1, 0x20u);                            /* ReqPkt */
    udx.k1 = UD_TICKS();
}

static void ux_end(int why)                             /* the machine stops: done (0), or failed in its stage */
{
    if (udx.irq)
        UD_IE_SET(0);                                   /* (the SIE the main loop's again) */
    udx.why = (int8_t)why;
    udx.fst = udx.st;
    udx.st = why ? UX_FAIL : UX_DONE;
}

static void ux_took(uint32_t k2)                        /* a packet done (seen at k2): counted, its time kept */
{
    static const uint16_t US[7] = {60, 80, 100, 150, 300, 1000, 3000};
    uint32_t d = k2 - udx.k1, b = 0;
    while (b < 7u && d >= US[b] * UD_TICKS_PER_US)
        b++;
    ud_hist[b]++;
    ud_pk++;
    ud_tk_pre += udx.k1 - udx.k0;
    ud_tk_wait += d;
    udx.moved++;
}

static void ux_stage(uint32_t st)                       /* the next stage's first packet */
{
    udx.st = (uint8_t)st;
    udx.errs = 0;
    if (st == UX_DATA && !udx.in)
        ux_tx(udx.p, udx.n < ud.out_mps ? udx.n : ud.out_mps);
    else
        ux_rx();
}

/* one look at the packet under way, and the next begun if it is done: from the interrupt, or the main loop without it */
static void ux_step(void)
{
    uint32_t st = udx.st, csr, k, k2, left;
    if (st == UX_CBW || (st == UX_DATA && !udx.in)) {
        sie_wr(S_INDEX, 1);
        csr = sie_rd(S_TXCSR1);
        ud.lcsr = (uint8_t)csr;
        if (csr & 0x20u) {                              /* RxStall: the stick halted the endpoint */
            sie_wr(S_TXCSR1, 0x08u);                    /* (the packet flushed, the stall's bit cleared) */
            ud.stalls++;
            ux_end(UD_STALL);
            return;
        }
        if (csr & 0x84u) {                              /* Error (no handshake, three times) / NAK limit */
            if (++udx.errs >= UH_MAX_ERRORS) {
                sie_wr(S_TXCSR1, 0x08u);
                ux_end(UD_ERR);
                return;
            }
            sie_wr(S_TXCSR1, 0x01u);                    /* the same packet again, its toggle kept */
            return;
        }
        if (csr & (UD_V(UD_V_PLAIN) ? 0x01u : 0x03u))   /* not taken yet (ACK: TxPktRdy, and FIFONotEmpty, clear) */
            return;
        ux_took(UD_TICKS());
        if (st == UX_CBW)
            ux_stage(udx.n ? UX_DATA : UX_CSW);
        else if ((udx.got += udx.k) < udx.n)
            ux_tx(udx.p + udx.got, udx.n - udx.got < ud.out_mps ? udx.n - udx.got : ud.out_mps);
        else
            ux_stage(UX_CSW);
        return;
    }
    if (st != UX_DATA && st != UX_CSW)
        return;
    sie_wr(S_INDEX, 2);
    csr = sie_rd(S_RXCSR1);
    ud.lcsr = (uint8_t)csr;
    if (csr & 0x40u) {                                  /* RxStall */
        sie_wr(S_RXCSR1, 0);
        ud.stalls++;
        ux_end(UD_STALL);
        return;
    }
    if (csr & 0x0Cu) {                                  /* Error / DataError: asked again, the toggle kept */
        if (++udx.errs >= UH_MAX_ERRORS) {
            sie_wr(S_RXCSR1, 0);
            ux_end(UD_ERR);
            return;
        }
        sie_wr(S_RXCSR1, 0x20u);
        return;
    }
    if (!(csr & 0x01u))                                 /* RxPktRdy */
        return;
    k2 = UD_TICKS();
    k = sie_rd(S_RXCOUNT1) | (sie_rd(S_RXCOUNT2) << 8);
    fm1_usb_rx_sync();
    left = st == UX_CSW ? 13u : udx.n - udx.got;
    if (k > ud.in_mps || k > left) {                    /* more than a packet, or more than asked: out of step */
        sie_wr(S_RXCSR1, 0x10u);
        ux_end(UD_ERR);
        return;
    }
    if (udx.to == ud_bounce)
        __builtin_memcpy(st == UX_CSW ? ux_csw : udx.p + udx.got, ud_bounce, k);
    sie_wr(S_RXCSR1, 0x10u);                            /* the packet released */
    ux_took(k2);
    ud_tk_post += UD_TICKS() - k2;
    if (st == UX_CSW) {
        udx.cswn = k;
        ux_end(0);
    } else if ((udx.got += k) < udx.n && k == ud.in_mps) {
        ux_rx();
    } else {
        ux_stage(UX_CSW);                               /* all of it, or a short packet: the transfer's end */
    }
}

/* (flutter) USB0's interrupt (fm1_isr.S's isr_usb): the bus's events kept for the trace, the endpoints' read (so it
 * clears), and the machine stepped. One that comes again and again with nothing pending turns itself off for good */
void fm1_usb_irq(void)
{
    uint32_t any;
    if (!UD_IE())
        return;                                         /* (SIEIE off: the SIE is the main loop's) */
    ud_irqs++;
    any = sie_rd(S_INTRUSB);
    ud_iu |= (uint8_t)any;
    any |= sie_rd(S_INTRTX1) | sie_rd(S_INTRRX1);
    if (udx.st >= UX_CBW && udx.st <= UX_CSW)
        ux_step();
    if (any) {
        ud_irq_idle = 0;
    } else if (++ud_irq_idle >= 1000u) {
        UD_IE_SET(0);
        ud_irq = 2;
    }
}

/* main loop, a stick started: its endpoints' interrupts on in the SIE, and USB0's interrupt tried: 1 if it came
 * within 10 ms (a SOF a millisecond), else 2 and the main loop steps the machine. The start's trace has it (0xF7) */
static void ud_irq_try(void)
{
    uint32_t t = fm1_ms, n = ud_irqs;
    if (!ud_irq_set) {
        UD_IRQ_ATTACH();
        ud_irq_set = 1;
    }
    sie_wr(S_INTRTX1E, 0x02u);                          /* host EP1's TX (the stick's OUT) */
    sie_wr(S_INTRRX1E, 0x04u);                          /* host EP2's RX (its IN) */
    ud_irq = 1;
    ud_irq_idle = 0;
    UD_IE_SET(1);
    while (ud_irqs == n && fm1_ms - t < 10u) {
        UD_IRQ_SIM();
        fm1_wdt_feed();
    }
    UD_IE_SET(0);
    if (ud_irqs == n)
        ud_irq = 2;
    ud_ev(0xF7, ud_irq, 0, 0, fm1_ms - t, ud_irqs - n);
}

/* main loop: a command's machine begun, its CBW in ud_cbw, its data (n bytes) in (in 1) to buf or out from it */
static void ux_go(uint32_t in, void *buf, uint32_t n)
{
    udx.in = (uint8_t)(in != 0);
    udx.p = (uint8_t *)buf;
    udx.n = n;
    udx.got = udx.errs = udx.cswn = 0;
    udx.irq = (uint8_t)(!ud_irq_off && ud_irq == 1u);
    udx.seen = udx.moved;
    udx.t = fm1_ms;
    udx.st = UX_CBW;
    ux_tx(ud_cbw, 31);
    if (udx.irq)
        UD_IE_SET(1);                                   /* (a packet done already: its interrupt comes at once) */
}

/* main loop: one look at the machine, stepped here without the interrupt: 1 once it has stopped (UX_DONE, UX_FAIL),
 * else 0. A packet not done in time (UD_CBW_MS for the CBW, else UD_DATA_MS, from the last packet done that a look
 * saw) stops it, traced (ud_snap) and flushed: UD_TIMEOUT */
static int ux_look(void)
{
    uint32_t st, tx;
    UD_IRQ_SIM();
    if (udx.irq && ud_irq != 1u)
        udx.irq = 0;                                     /* (it turned itself off: the main loop's from here) */
    if (!udx.irq)
        ux_step();
    st = udx.st;
    if (st >= UX_DONE)
        return 1;
    if (udx.moved != udx.seen) {
        udx.seen = udx.moved;
        udx.t = fm1_ms;
    }
    if (fm1_ms - udx.t <= (st == UX_CBW ? UD_CBW_MS : UD_DATA_MS))
        return 0;
    if (udx.irq)
        UD_IE_SET(0);
    if (udx.st >= UX_DONE)
        return 1;                                       /* (it ended meanwhile) */
    tx = udx.st == UX_CBW || !udx.in;
    udx.irq = 0;
    sie_wr(S_INDEX, tx ? 1u : 2u);
    ud_snap(tx ? 1u : 2u);
    sie_wr(S_INDEX, tx ? 1u : 2u);
    sie_wr(tx ? S_TXCSR1 : S_RXCSR1, tx ? 0x08u : 0u);
    ud.timeouts++;
    udx.why = UD_TIMEOUT;
    udx.fst = udx.st;
    udx.st = UX_FAIL;
    return 1;
}

/* the stick's commands moved by the interrupt (1, if it comes) or by the main loop (0); the next command on */
static void usb_drive_irq(uint32_t on) { ud_irq_off = (uint8_t)!on; }

/* up to n bytes from the stick's bulk IN, until a short packet: the bytes, or UD_STALL / UD_ERR / UD_TIMEOUT. A packet
 * goes straight into p while 68 bytes or more are left (the DMA may write past a packet's end, as the driver's own RX
 * buffers allow 4 bytes for), else through ud_bounce */
static int ud_in(uint8_t *p, uint32_t n, uint32_t ms)
{
    uint32_t got = 0, k, left, t, csr, errs = 0, k0, k1, k2;
    uint8_t *to;
    sie_wr(S_INDEX, 2);
    while (got < n) {
        k0 = UD_TICKS();
        left = n - got;
        to = left >= 68u && !((uintptr_t)(p + got) & 3u) ? p + got : ud_bounce;
        fm1_usb_ep_rxbuf(2, to);
        if (UD_V(UD_V_PLAIN))
            sie_wr(S_RXTYPE, 0x20u | ud.in_ep);
        sie_wr(S_RXCSR1, 0x20u);                        /* ReqPkt */
        k1 = UD_TICKS();
        t = fm1_ms;
        for (;;) {
            csr = sie_rd(S_RXCSR1);
            ud.lcsr = (uint8_t)csr;
            if (csr & 0x40u) {                          /* RxStall */
                sie_wr(S_RXCSR1, 0);
                ud.stalls++;
                return UD_STALL;
            }
            if (csr & 0x0Cu) {                          /* Error / DataError: asked again, the toggle kept */
                if (++errs >= UH_MAX_ERRORS) {
                    sie_wr(S_RXCSR1, 0);
                    return UD_ERR;
                }
                sie_wr(S_RXCSR1, 0x20u);
                continue;
            }
            if (csr & 0x01u)                            /* RxPktRdy */
                break;
            if (fm1_ms - t > ms) {
                ud_snap(2);
                sie_wr(S_RXCSR1, 0);
                ud.timeouts++;
                return UD_TIMEOUT;
            }
            fm1_wdt_feed();
        }
        k2 = UD_TICKS();
        k = sie_rd(S_RXCOUNT1) | (sie_rd(S_RXCOUNT2) << 8);
        fm1_usb_rx_sync();
        if (k > ud.in_mps || k > left) {                /* more than a packet, or more than asked: out of step */
            sie_wr(S_RXCSR1, 0x10u);
            return UD_ERR;
        }
        if (to == ud_bounce)
            __builtin_memcpy(p + got, ud_bounce, k);
        sie_wr(S_RXCSR1, 0x10u);                        /* the packet released */
        ud_pk++;
        ud_tk_pre += k1 - k0;
        ud_tk_wait += k2 - k1;
        ud_tk_post += UD_TICKS() - k2;
        got += k;
        if (k < ud.in_mps)                              /* a short packet: the transfer's end */
            break;
    }
    return (int)got;
}

/* the pipes: host EP1 to the stick's OUT, EP2 from its IN, both bulk, their toggles DATA0, their FIFOs empty. No NAK
 * limit (interval 0): a stick busy with a write NAKs as long as it likes, and ud_out / ud_in time it */
static void ud_pipes(void)
{
    uint32_t all = !UD_V(UD_V_PLAIN);                   /* (the plain way: only what PHREAK's reader writes) */
    sie_wr(S_FADDR, uh.dev);
    sie_wr(S_INDEX, 1);
    sie_wr(S_TXMAXP, 0xFF);                             /* (the AC79 SDK's: the DMA count sizes the packet) */
    if (all)
        sie_wr(S_TXCSR2, 0x20u);                        /* MODE: TX, as uh_start_ep has it (not ISO) */
    sie_wr(S_TXCSR1, 0x48u);                            /* ClrDataTog | FlushFIFO */
    sie_wr(S_TXTYPE, 0x20u | ud.out_ep);
    if (all)
        sie_wr(S_TXINTERVAL, 0);
    sie_wr(S_INDEX, 2);
    if (all) {
        sie_wr(S_TXCSR2, 0);                            /* MODE: RX (not ISO) */
        sie_wr(S_RXCSR2, 0);
    }
    sie_wr(S_RXMAXP, 0xFF);
    sie_wr(S_RXCSR1, 0x90u);                            /* ClrDataTog | FlushFIFO */
    sie_wr(S_RXTYPE, 0x20u | ud.in_ep);
    if (all)
        sie_wr(S_RXINTERVAL, 0);
}

/* CLEAR_FEATURE(ENDPOINT_HALT) on the stick's IN (in 1) or OUT, and that pipe's toggle back to DATA0 as the stick's */
static int ud_clear(uint32_t in)
{
    int r = uh_ctl(uh.dev, 0x02, 1, 0, (uint16_t)(in ? 0x80u | ud.in_ep : ud.out_ep), 0, 0, ud.mps0);
    sie_wr(S_INDEX, in ? 2 : 1);
    sie_wr(in ? S_RXCSR1 : S_TXCSR1, in ? 0x90u : 0x48u);
    return r;
}

/* BOT 5.3.4's reset recovery: Bulk-Only Mass Storage Reset, then both halts cleared. A stick that refuses is gone */
static void ud_recover(void)
{
    uint32_t k = 1;
    int r;
    ud.resets++;
    r = uh_ctl(uh.dev, 0x21, 0xFF, 0, ud.iface, 0, 0, ud.mps0);
    if (r >= 0 && (k = 2, r = ud_clear(1)) >= 0)
        k = 3, r = ud_clear(0);
    if (r < 0)
        ud.gone = 1;
    ud_ev(0xFD, r < 0 ? k : 0u, r, 0, 0, 0);
}

/* One command (cdb, clen bytes) with n bytes of data in (in 1) or out, begun: 0, or UD_ERR (the stick gone). (flutter)
 * Its machine runs on (ux_look), then ud_cmd_end */
static int ud_cmd_begin(const uint8_t *cdb, uint32_t clen, uint32_t in, void *buf, uint32_t n)
{
    uint8_t *c = ud_cbw;
    uint32_t i;
    if (ud.gone)
        return UD_ERR;
    ud.cmds++;
    __builtin_memset(c, 0, sizeof ud_cbw);
    c[0] = 'U', c[1] = 'S', c[2] = 'B', c[3] = 'C';
    ud.tag++;
    for (i = 0; i < 4u; i++) {
        c[4 + i] = (uint8_t)(ud.tag >> (8u * i));
        c[8 + i] = (uint8_t)(n >> (8u * i));
    }
    c[12] = in ? 0x80u : 0u;
    c[14] = (uint8_t)clen;
    __builtin_memcpy(c + 15, cdb, clen);
    udx.op = cdb[0];
    udx.t0 = fm1_ms;
    sie_wr(S_FADDR, uh.dev);
    ux_go(in, buf, n);                                  /* (flutter) the CBW, the data and the CSW: the machine's */
    return 0;
}

/* A command's machine stopped (ux_look gave 1): 0 done; 1 the stick said no (ud_sense says why); < 0 the transport
 * failed (reset recovery done, waited for; ud.gone if that failed too). ud.residue: the CSW's */
static int ud_cmd_end(void)
{
    uint8_t csw[13];
    uint32_t in = udx.in, stage, got = in ? udx.got : 0u;   /* (the trace's: where it got to, the data's bytes) */
    int r = udx.st == UX_DONE ? (int)udx.cswn : udx.why;
    if (udx.st == UX_DONE)
        __builtin_memcpy(csw, ux_csw, 13);
    stage = udx.st == UX_DONE ? 3u : udx.fst;             /* (UX_CBW 1, UX_DATA 2, UX_CSW 3: the trace's stages) */
    if (stage == 1u)
        goto recover;                                   /* a CBW refused: only reset recovery helps */
    if (stage == 2u) {
        if (r != UD_STALL || ud_clear(in) < 0)
            goto recover;                               /* the data cut short: that pipe's halt cleared, then the CSW */
        stage = 3;
        r = ud_in(csw, 13, UD_DATA_MS);
    }
    if (r == UD_STALL && udx.st == UX_FAIL) {            /* the CSW's pipe halted: cleared, asked once more */
        if (ud_clear(1) < 0)
            goto recover;
        r = ud_in(csw, 13, UD_DATA_MS);
    }
    if (r != 13)
        goto recover;                                   /* no CSW */
    stage = 4;                                          /* another command's, or a phase error */
    if (ud_le32(csw) != 0x53425355u)
        r = -5;
    else if (ud_le32(csw + 4) != ud.tag)
        r = -6, got = ud_le32(csw + 4);
    else if (csw[12] > 1u)
        r = csw[12];
    else
        r = 0;
    if (r)
        goto recover;
    ud.residue = ud_le32(csw + 8);
    ud_ev(udx.op, 0, csw[12], ud.lcsr, fm1_ms - udx.t0, got);
    return csw[12];
recover:
    ud_fail();
    ud_ev(udx.op, stage, r, ud.lcsr, fm1_ms - udx.t0, got);
    ud_recover();
    return UD_ERR;
}

/* One command, waited for: ud_cmd_end's */
static int ud_cmd(const uint8_t *cdb, uint32_t clen, uint32_t in, void *buf, uint32_t n)
{
    if (ud_cmd_begin(cdb, clen, in, buf, n) < 0)
        return UD_ERR;
    while (!ux_look())
        fm1_wdt_feed();
    return ud_cmd_end();
}

static void ud_sense(void)                              /* REQUEST SENSE into ud.sense (zeros if it fails) */
{
    static const uint8_t RS[6] = {0x03, 0, 0, 0, 18, 0};
    uint8_t b[18];
    ud.sense[0] = ud.sense[1] = ud.sense[2] = 0;
    if (ud_cmd(RS, 6, 1, b, 18) == 0) {
        ud.sense[0] = b[2] & 15u;
        ud.sense[1] = b[12];
        ud.sense[2] = b[13];
    }
}

static void ud_name(const uint8_t *b)                   /* INQUIRY's vendor (8..15) and product (16..31), spaces closed up */
{
    uint32_t i, n = 0;
    for (i = 8; i < 32u && n < sizeof ud.name - 1u; i++) {
        char ch = b[i] > 0x20u && b[i] < 0x7Fu ? (char)b[i] : ' ';
        if (i == 16u && n && ud.name[n - 1u] != ' ')
            ud.name[n++] = ' ';                         /* (a vendor that fills its 8) */
        if (ch == ' ' && (!n || ud.name[n - 1u] == ' '))
            continue;
        if (n < sizeof ud.name - 1u)
            ud.name[n++] = ch;
    }
    while (n && ud.name[n - 1u] == ' ')
        n--;
    ud.name[n] = 0;
}

/* After SET_CONFIGURATION: the stick asked who it is, until it is ready (some take seconds), for its size, the way
 * ud_way says, traced. 1 started; 0 not (ud.retry: the transport failed, so another way may do) */
static int ud_start(void)
{
    static const uint8_t INQ[6] = {0x12, 0, 0, 0, 36, 0}, TUR[6] = {0}, CAP[10] = {0x25};
    uint8_t b[36];
    uint32_t i, t, t0 = fm1_ms, why = UD_WHY_INQ;
    int r = UD_ERR;
    ud.retry = 0;
    ud_ev(0xF0, ud_way, ud.iface, (uint32_t)ud.in_ep << 4 | ud.out_ep, (uint32_t)ud.in_mps << 8 | ud.out_mps,
          (uint32_t)uh.dev << 8 | ud.port);
    ud_ev(0xF1, ud.mps0, ud.cfg, 0, 0, 0);
    if (UD_V(UD_V_PLAIN))
        uh_wait(UD_V(UD_V_SLOW) ? 1000u : 100u);        /* (the stick settles after SET_CONFIGURATION) */
    ud_pipes();
    if (!UD_V(UD_V_NOLUN)) {                            /* GET MAX LUN: many sticks stall it; LUN 0 either way */
        r = uh_ctl(uh.dev, 0xA1, 0xFE, 0, ud.iface, 1, b, ud.mps0);
        ud_ev(0xFE, 0, r, r > 0 ? b[0] : 0u, 0, 0);
    }
    for (i = 0; i < 2u && !ud.gone && (r = ud_cmd(INQ, 6, 1, b, 36)) != 0; i++)
        uh_wait(UD_V(UD_V_SLOW) ? 500u : 30u);
    if (r)
        goto fail;
    ud_name(b);
    why = UD_WHY_TUR;
    for (t = fm1_ms; (r = ud_cmd(TUR, 6, 0, 0, 0)) != 0; uh_wait(100)) {
        if (ud.gone || fm1_ms - t > 5000u)
            goto fail;
        if (r > 0)
            ud_sense();                                 /* (NOT READY, a medium changed: said, and asked again) */
    }
    why = UD_WHY_CAP;
    for (i = 0; i < 5u && !ud.gone && (r = ud_cmd(CAP, 10, 1, b, 8)) != 0; i++) {
        if (r > 0)
            ud_sense();
        uh_wait(50);
    }
    if (r)
        goto fail;
    ud_bus(2);
    if (ud.residue || ud_be32(b + 4) != 512u || ud_be32(b) == 0xFFFFFFFFu) {
        ud_ev(0xFF, UD_WHY_SIZE, 0, 0, fm1_ms - t0, ud_be32(b + 4));
        return 0;                                       /* (sectors of another size, or over 2 TiB: not taken) */
    }
    ud.sectors = ud_be32(b) + 1u;
    ud_irq_try();                                       /* (the commands from here: moved by the interrupt, if it comes) */
    ud_ev(0xFF, UD_WHY_OK, 0, 0, fm1_ms - t0, 0);
    ud.on = 2;
    ud.hub_ms = ud.on_ms = fm1_ms;
    return 1;
fail:
    ud_bus(2);
    ud.retry = r < 0;                                   /* (not a stick that answered no: a NOT READY to the end) */
    ud_ev(0xFF, why, r, ud.sense[0], fm1_ms - t0, (uint32_t)ud.sense[1] << 8 | ud.sense[2]);
    return 0;
}

static void ud_rw_cdb(uint8_t *cdb, uint32_t lba, uint32_t k, uint32_t in)   /* READ(10), WRITE(10): k at lba */
{
    cdb[0] = in ? 0x28u : 0x2Au;
    cdb[1] = 0;
    cdb[2] = (uint8_t)(lba >> 24);
    cdb[3] = (uint8_t)(lba >> 16);
    cdb[4] = (uint8_t)(lba >> 8);
    cdb[5] = (uint8_t)lba;
    cdb[6] = 0;
    cdb[7] = (uint8_t)(k >> 8);
    cdb[8] = (uint8_t)k;
    cdb[9] = 0;
}

/* (flutter) A transfer begun and left going (usb_drive_begin), for a caller that must not wait (a tape's streamer):
 * its commands one after another, each going once more if it fails, as ud_rw's; its end looked for by usb_drive_poll.
 * on: 1 under way, 2 its end kept for the poll (r: 1 done, or UD_E_*) */
static struct {
    uint8_t on, in, tries;
    int8_t r;
    uint8_t *p;
    uint32_t lba, n, k;                                 /* the sectors left from lba; k of them the command's under way */
    uint8_t cdb[10];
} ua;

static void ua_end(int r)
{
    ua.r = (int8_t)r;
    ua.on = 2;
}

static void ua_next(void)                               /* the next command begun (or the one that failed, again) */
{
    ua.k = ua.n < UD_MAX_N ? ua.n : UD_MAX_N;
    ud_rw_cdb(ua.cdb, ua.lba, ua.k, ua.in);
    if (ud_cmd_begin(ua.cdb, 10, ua.in, ua.p, ua.k * 512u) < 0)
        ua_end(UD_E_GONE);
}

/* main loop: a look at the transfer under way (ua.on 1). Without the interrupt the packets are moved here, for a
 * millisecond or two a look. A command done: the next begun; failed: its sense or the reset recovery (waited for),
 * and it goes once more */
static void ua_look(void)
{
    uint32_t t = fm1_ms;
    int r;
    while (!ux_look()) {
        if (udx.irq || fm1_ms - t >= 2u)
            return;
        fm1_wdt_feed();
    }
    r = ud_cmd_end();
    if (r == 0 && !ud.residue) {
        ua.lba += ua.k;
        ua.p += ua.k * 512u;
        ua.n -= ua.k;
        ua.tries = 0;
        if (!ua.n) {
            ua_end(1);
            return;
        }
    } else if (ud.gone) {
        ua_end(UD_E_GONE);
        return;
    } else if (ua.tries) {
        ua_end(UD_E_IO);
        return;
    } else {
        if (r > 0)
            ud_sense();                                 /* (a unit attention: said once, then the command goes) */
        ud.retries++;
        ua.tries = 1;
    }
    ua_next();
}

static void ud_settle(void)                             /* a transfer begun: waited for, its end kept for the poll */
{
    while (ua.on == 1u) {
        ua_look();
        fm1_wdt_feed();
    }
}

/* the machine stopped where it is, the stick gone (or the mode switched): a transfer under way ends UD_E_GONE */
static void ux_abort(void)
{
    if (UD_IE())
        UD_IE_SET(0);
    udx.st = UX_IDLE;
    if (ua.on == 1u)
        ua_end(UD_E_GONE);
}

/* n sectors at lba, read (in 1) into p or written from it: 0, or UD_E_*. A command the stick refuses, or whose transport
 * fails, goes once more (after its sense, or the reset recovery) */
static int ud_rw(uint32_t lba, uint8_t *p, uint32_t n, uint32_t in)
{
    uint8_t cdb[10];
    uint32_t k, tries;
    int r;
    ud_settle();                                        /* (flutter) */
    if (!usb_host_drive())
        return UD_E_STATE;
    if (n > ud.sectors || lba > ud.sectors - n)
        return UD_E_RANGE;
    while (n) {
        k = n < UD_MAX_N ? n : UD_MAX_N;
        ud_rw_cdb(cdb, lba, k, in);
        for (tries = 0;; tries++) {
            r = ud_cmd(cdb, 10, in, p, k * 512u);
            if (r == 0 && !ud.residue)
                break;
            if (ud.gone)
                return UD_E_GONE;
            if (tries)
                return UD_E_IO;
            if (r > 0)
                ud_sense();                             /* (a unit attention: said once, then the command goes) */
            ud.retries++;
        }
        lba += k;
        p += k * 512u;
        n -= k;
    }
    return 0;
}
static int usb_drive_read(uint32_t lba, void *buf, uint32_t n) { return ud_rw(lba, (uint8_t *)buf, n, 1); }
static int usb_drive_write(uint32_t lba, const void *buf, uint32_t n)
{
    return ud_rw(lba, (uint8_t *)(uintptr_t)buf, n, 0);
}

/* (flutter) main loop: n sectors at lba begun, read into buf (write 0) or written from it, and left going: 0, or UD_E_*
 * (UD_E_BUSY: one under way; UD_E_RANGE: none, or past the end). buf is the stick's until the poll says it ended; one
 * that ended unpolled is forgotten */
static int usb_drive_begin(uint32_t write, uint32_t lba, void *buf, uint32_t n)
{
    if (ua.on == 1u)
        return UD_E_BUSY;
    ua.on = 0;
    if (!usb_host_drive())
        return UD_E_STATE;
    if (!n || n > ud.sectors || lba > ud.sectors - n)
        return UD_E_RANGE;
    ua.in = (uint8_t)!write;
    ua.tries = 0;
    ua.p = (uint8_t *)buf;
    ua.lba = lba;
    ua.n = n;
    ua.on = 1;
    ua_next();
    if (ua.on == 1u)
        return 0;
    ua.on = 0;
    return UD_E_GONE;
}

/* (flutter) main loop: the transfer begun last: 0 still going, 1 done, or UD_E_* (UD_E_STATE: none begun). Its
 * packets go on between polls (the interrupt's); a failure's recovery is waited for here */
static int usb_drive_poll(void)
{
    if (ua.on == 1u)
        ua_look();
    if (ua.on != 2u)
        return ua.on ? 0 : UD_E_STATE;
    ua.on = 0;
    return ua.r;
}

/* the device at addr (its configuration in uh_cfg, total bytes) as a stick: configured, its pipes noted. 2, or 0 */
static int uh_probe_msc(uint8_t depth, uint8_t addr, uint8_t mps, uint32_t total)
{
    uh_msc_t s;
    int r;
    if (!uh_parse_msc(uh_cfg, total, &s))
        return 0;
    r = uh_ctl(addr, 0x00, 9, s.cfg, 0, 0, 0, mps);    /* SET_CONFIGURATION */
    ud_ev(0xE4, 0, r, 0, 0, 0);
    if (r < 0)
        return UH_CTLFAIL(depth);
    ud = (ud_t){0};
    ud_irq = 0;                                         /* (its start's commands the main loop's, until ud_irq_try) */
    ud.cfg = s.cfg;
    ud.iface = s.iface;
    ud.in_ep = s.in_ep;
    ud.out_ep = s.out_ep;
    ud.in_mps = (uint8_t)s.in_mps;
    ud.out_mps = (uint8_t)s.out_mps;
    ud.mps0 = mps;
    ud.port = depth ? (uint8_t)(addr - UH_FIRST_ADDR) : 0u;   /* (a hub port's device has address 1 + port) */
    ud.on = 1;
    uh.dev = addr;
    return 2;
}

static void ud_end(void)                                /* the stick forgotten (unplugged, or the mode switched) */
{
    ux_abort();                                         /* (flutter) */
    ud.on = 0;
    ud.gone = 0;
}

static void ud_ev_cfg(const uint8_t *d, uint32_t len)  /* 0xE3: a configuration without MIDI, its interfaces */
{
    uint32_t i = 0, k = 0, f = 0;
    uh_msc_t s;
    while (i + 2u <= len && d[i] >= 2u && i + d[i] <= len) {
        if (d[i + 1] == 4u && d[i] >= 9u && !k++)
            f = i;
        i += d[i];
    }
    uh_parse_msc(d, len, &s);
    ud_ev(0xE3, 0, (int)k, k ? d[f + 5] : 0u, k ? (uint32_t)d[f + 6] << 8 | d[f + 7] : 0u,
          (uint32_t)s.in_ep << 8 | s.out_ep);
}
#define UD_EV(...) ud_ev(__VA_ARGS__)
#define UD_BUS(w) ud_bus(w)
#else
#define UD_EV(...) ((void)0)
#define UD_BUS(w) ((void)0)
#endif /* FELUCCA_USB_HOST_MSC */

/* ---------------------------------------------------- enumeration --- */
static int uh_hub_probe(uint8_t addr, uint8_t mps, uint8_t cfgval, uh_midi_t *m);

/* The device at address 0 (just reset): give it an address, read its configuration, and if it has a USB-MIDI
 * streaming interface select it. 1 = found, 0 = no (including a hub below depth 0 and a device that fails).
 * (flutter) 2 = a stick, configured (FELUCCA_USB_HOST_MSC: a device without MIDI that is one) */
static int uh_probe(uint8_t depth, uh_midi_t *m)
{
    uint8_t d8[8], mps, cls, addr = uh.next_addr++;
    uint32_t total;
    int r;
    r = uh_ctl(0, 0x80, 6, 0x0100, 0, 8, d8, 8);        /* GET_DESCRIPTOR(device), first 8 bytes */
    UD_EV(0xE0, depth, r, r >= 8 ? d8[4] : 0u, r >= 8 ? d8[7] : 0u, 0);   /* (flutter: the stick's trace, here on) */
    if (r < 8)
        return 0;
    if (!depth)
        uh.answered = 1;
    mps = d8[7] == 16u || d8[7] == 32u || d8[7] == 64u ? d8[7] : 8u;
    cls = d8[4];
    r = uh_ctl(0, 0x00, 5, addr, 0, 0, 0, mps);         /* SET_ADDRESS */
    UD_EV(0xE1, addr, r, 0, 0, 0);
    if (r < 0)
        return UH_CTLFAIL(depth);
    uh_wait(10);                                        /* the device settles to its new address */
    r = uh_ctl(addr, 0x80, 6, 0x0200, 0, 9, uh_cfg, mps);
    UD_EV(0xE2, 0, r < 0 ? r : 0, 0, 0, r < 0 ? 0u : (uint32_t)r);
    if (r < 9)
        return r < 0 ? UH_CTLFAIL(depth) : 0;
    total = (uint32_t)(uh_cfg[2] | uh_cfg[3] << 8);
    if (total > sizeof uh_cfg)
        total = sizeof uh_cfg;
    if (total > 9u) {
        r = uh_ctl(addr, 0x80, 6, 0x0200, 0, (uint16_t)total, uh_cfg, mps);
        UD_EV(0xE2, 1, r < 0 ? r : 0, 0, 0, r < 0 ? 0u : (uint32_t)r);
        if (r < 9)
            return r < 0 ? UH_CTLFAIL(depth) : 0;
        total = (uint32_t)r;
    }
    if (cls == 9u)                                      /* a hub */
        return depth == 0u ? uh_hub_probe(addr, mps, uh_cfg[5], m) : 0;
    if (!uh_parse_midi(uh_cfg, total, m)) {
#if FELUCCA_USB_HOST_MSC
        ud_ev_cfg(uh_cfg, total);                       /* (flutter) */
        return uh_probe_msc(depth, addr, mps, total);
#else
        return 0;
#endif
    }
    if (uh_ctl(addr, 0x00, 9, m->cfg, 0, 0, 0, mps) < 0)   /* SET_CONFIGURATION */
        return 0;
    if (m->alt && uh_ctl(addr, 0x01, 11, m->alt, m->iface, 0, 0, mps) < 0)   /* SET_INTERFACE */
        return 0;
#if FELUCCA_USB_HOST_NAME
    uh_name_read(addr, mps);
#endif
    uh.dev = addr;
    return 1;
}

/* Probe only this downstream port; keep the hub and the other devices configured. Each port reuses its
 * address on reconnect, so repeated hot-plugs cannot exhaust the USB address space. */
static int uh_hub_port_probe(uint8_t p, uint32_t st, uh_midi_t *m)
{
    uint8_t b[4], addr = uh.hub_addr, mps = uh.hub_mps;
    uint32_t t;
    if (!(st & 0x0001u) || (st & 0x0200u))              /* nothing there, or low speed */
        return 0;
    if (uh_ctl(addr, 0x23, 3, 4, p, 0, 0, mps) < 0)    /* SET_FEATURE(PORT_RESET) */
        return 0;
    t = fm1_ms;
    for (;;) {
        if (uh_ctl(addr, 0xA3, 0, 0, p, 4, b, mps) >= 4 && (b[2] & 0x10u))   /* C_PORT_RESET */
            break;
        if (fm1_ms - t > 500u)
            return 0;
        uh_wait(10);
    }
    uh_ctl(addr, 0x23, 1, 20, p, 0, 0, mps);            /* CLEAR_FEATURE(C_PORT_RESET) */
    if (uh_ctl(addr, 0xA3, 0, 0, p, 4, b, mps) < 4 || !(b[0] & 0x02u))   /* enabled? */
        return 0;
    uh_wait(20);                                        /* reset recovery */
    uh.next_addr = (uint8_t)(UH_FIRST_ADDR + p);
    return uh_probe(1, m);
}

/* Read and acknowledge connection changes, including disconnects and unsupported devices. An unresponsive
 * hub is left alone until root unplug/replug, rather than repeating a blocking control timeout forever. */
static int uh_hub_status(uint8_t p, uint8_t *b)
{
    if (uh_ctl(uh.hub_addr, 0xA3, 0, 0, p, 4, b, uh.hub_mps) < 4 ||
        ((b[2] & 1u) && uh_ctl(uh.hub_addr, 0x23, 1, 16, p, 0, 0, uh.hub_mps) < 0)) {
        uh.hub_addr = 0;
        return 0;
    }
    return 1;
}

/* Configure and power the root hub once. After the initial scan, idle polling uses connection-change bits. */
static int uh_hub_probe(uint8_t addr, uint8_t mps, uint8_t cfgval, uh_midi_t *m)
{
    uint8_t b[16], ports, p;                            /* (the hub descriptor is 9 bytes with <= 7 ports) */
    uint32_t good;
    int k;
    if (uh_ctl(addr, 0x00, 9, cfgval, 0, 0, 0, mps) < 0)
        return 0;
    if (uh_ctl(addr, 0xA0, 6, 0x2900, 0, 9, b, mps) < 7)   /* hub descriptor */
        return 0;
    ports = b[2] > 7u ? 7u : b[2];
    good = (uint32_t)b[5] * 2u;                         /* bPwrOn2PwrGood, in 2 ms */
    for (p = 1; p <= ports; p++)
        uh_ctl(addr, 0x23, 3, 8, p, 0, 0, mps);         /* SET_FEATURE(PORT_POWER) */
    uh_wait((good < 100u ? 100u : good) + 100u);        /* power good, then the devices announce themselves */
    uh.hub_addr = addr;
    uh.hub_mps = mps;
    uh.hub_ports = ports;
    uh.hub_poll_port = 1;
    uh.hub_poll_ms = fm1_ms;
    for (p = 1; p <= ports; p++) {
        if (!uh_hub_status(p, b))
            return 0;
        if ((k = uh_hub_port_probe(p, (uint32_t)(b[0] | b[1] << 8), m)) != 0)
            return k;                                   /* (flutter) 1 MIDI, or 2 a stick */
    }
    return 0;
}

/* Host EP1 has independent RX/TX DMA slots. Both target endpoints belong to this device and alternate setting. */
static void uh_start_ep(const uh_midi_t *m)
{
    sie_wr(S_FADDR, uh.dev);
    sie_wr(S_INDEX, 1);
    uh.in_ep = m->in_ep;
    uh.out_mps = (uint8_t)m->out_mps;
    uh.tx_count = uh.tx_errors = 0;
    uh.line_idle = 0;
    if (m->in_ep) {
        fm1_usb_ep_rxbuf(1, uh_rx);
        sie_wr(S_RXMAXP, 0xFF);
        sie_wr(S_RXCSR1, 0x90);                         /* clear data toggle, flush */
        sie_wr(S_RXCSR2, 0);
        sie_wr(S_RXTYPE, (uint32_t)(m->in_type << 4 | m->in_ep));
        sie_wr(S_RXINTERVAL, m->in_type == 3u ? m->in_interval : 0u);
        sie_wr(S_RXCSR1, 0x20u);                        /* ReqPkt */
    }
    if (m->out_ep) {
        fm1_usb_ep_txbuf(1, ep1tx);
        sie_wr(S_TXMAXP, 0xFF);                         /* AC79 USB0's DMA maximum, as in the device driver */
        sie_wr(S_TXCSR1, 0x48);                         /* ClrDataTog | FlushFIFO, only at endpoint start */
        sie_wr(S_TXCSR2, 0x20);                         /* MODE: TX half of a bidirectional endpoint */
        sie_wr(S_TXTYPE, (uint32_t)(m->out_type << 4 | m->out_ep));
        sie_wr(S_TXINTERVAL, m->out_type == 3u ? m->out_interval : 0u);
    }
    fm1_usb_ep_enable(1u << 1);
    uh.errors = 0;
    uh.fault = 0;
    midi_links++;
    RING_PUBLISH();
    uh.run = 1;
}

/* Stop admitting output before discarding queued notes. The app consumes midi_usb_lost to release USB
 * input owners and arrange output cleanup, including a packet with an uncertain ACK. */
static void uh_session_end(void)
{
    uh.run = 0;
    uh.out_mps = 0;
    uh.tx_count = 0;
    mo_r = mo_w;
    RING_PUBLISH();
    midi_usb_lost = 1;
}

/* the controller's port as a host with nothing attached yet */
static void uh_host_up(void)
{
    usb.timeouts = 0;
    fm1_usb_reset();
    uh_wait(25);
    fm1_usb_host_attach(ep0buf);
    uh_wait(25);
#if FELUCCA_USB_HOST_MSC
    sie_wr(S_INTRUSBE, 0x3Fu);                          /* (flutter) the bus's events latched, for the stick's trace
                                                         * (ud_bus; polled, as the device side's 0x07: no IRQ) */
#else
    sie_wr(S_INTRUSBE, 0);
#endif
    sie_wr(S_INTRTX1E, 0);
    sie_wr(S_INTRTX2E, 0);
    sie_wr(S_INTRRX1E, 0);
    sie_wr(S_INTRRX2E, 0);
    fm1_usb_ep_enable(0x1Fu);
    sie_wr(S_FADDR, 0);
    sie_wr(S_DEVCTL, 0x03u);                            /* session + host request */
    uh.seen = 0;
    uh.line_idle = 0;
    uh.hub_addr = 0;
}

/* (flutter) what a probe found (uh_probe's value): the MIDI device's endpoints started, a stick started, or said once
 * per attach that nothing usable is there (uh.tried) */
static void uh_found(int k, const uh_midi_t *m)
{
#if FELUCCA_USB_HOST_MSC
    int started = k == 2 && ud_start();
    ud_tron = started ? 2u : 0u;                        /* (the trace ends with the probe, or the stick's start: then
                                                         * its first failure's) */
#endif
    if (k == 1) {
        uh_start_ep(m);
        uh.msg = UH_MSG_MIDI;
        uh.tried = 0;
        return;
    }
#if FELUCCA_USB_HOST_MSC
    if (k == 2) {
        if (started) {
            uh.msg = UH_MSG_DRIVE;
            uh.tried = 0;
            return;
        }
        ud_end();
        uh.msg = UH_MSG_NODRIVE;                        /* (said each time: a hub's port is probed once a plug-in) */
        if (ud.retry && ud_way + 1u < sizeof UD_WAYS) { /* the transport failed: the stick found again, the next way */
            ud_way++;
            if (ud_trn)
                ud_tr[2u * (ud_trn - 1u)] |= 0x80u << 16;   /* (the trace's end says so) */
            uh.tried = 0;
            uh.retry_ms = fm1_ms + 500u;
        } else {
            ud_way = 0;                                 /* (the next stick, or this one plugged in again: from the first) */
            uh.tried = 1;
        }
        return;
    }
#endif
    if (!uh.tried)
        uh.msg = UH_MSG_NOMIDI;                         /* said once per attach */
    uh.tried = 1;
}

/* a device is on the line: reset the bus and find the MIDI endpoint */
static void uh_connect(void)
{
    uh_midi_t m;
    uint32_t t;
    int ok = 0;
#if FELUCCA_USB_HOST_MSC
    ud_trace_begin();                                   /* (flutter) */
#endif
    if (sie_rd(S_DEVCTL) & 0x20u) {                     /* low speed (FSDev is bit 6, LSDev bit 5) */
        if (!uh.tried)
            uh.msg = UH_MSG_LOW;                        /* said once per attach, as NO MIDI is */
        uh.tried = 1;
        return;
    }
    /* A root reset of 50 ms (USB 2.0 TDRSTR), then the device's recovery. A device that does not answer its first request
     * at all is reset again with a longer recovery (100, 200, 400, 800, 1600 ms): an Elektron Digitone II answers nothing
     * after 30 ms of reset and 30 ms of recovery. One that answered and failed later is not reset again. (Melodee's
     * 6e615760 does the same for hubs slow to start.) (flutter) With FELUCCA_USB_HOST_MSC, one that answered and then
     * failed a request is, as a computer does: the FM-1's first stick failed requests once it answered, and answered
     * them when found again. And nothing is asked before the controller has the device (DEVCTL's FSDev, as PHREAK's
     * reader waits for) and its frames go out: on the FM-1 (2026-12-11) none went out after the first root reset of a
     * session, so the stick was asleep (3 ms without a SOF) when asked, and it was reset again until they did. Each
     * reset's bus is traced (ud_bus). */
#if FELUCCA_USB_HOST_MSC
    for (t = 0; t < 500u && !(sie_rd(S_DEVCTL) & 0x40u); t++)
        uh_wait(1);
    ud_iu = 0;
    (void)sie_rd(S_INTRUSB);                            /* (flutter) the bus's events from here */
#endif
    for (t = 0; t < UH_ROOT_TRIES; t++) {
        sie_wr(S_POWER, 0x08u);                         /* bus reset */
        uh_wait(50);
        sie_wr(S_POWER, 0);
        uh_wait(100u << t);
        uh.next_addr = UH_FIRST_ADDR;
        uh.answered = 0;
#if FELUCCA_USB_HOST_MSC
        uh.ctlfail = 0;
        if (!ud_bus(0) && t + 1u < UH_ROOT_TRIES)
            continue;                                   /* (flutter) no frames go out yet: reset again */
#endif
        if ((ok = uh_probe(0, &m)) || (uh.answered && !UH_AGAIN()))
            break;
    }
    uh_found(ok, &m);                                   /* (flutter) */
}

/* Main loop. usb_host_switch requests the mode; this finds and keeps a controller. */
static void usb_host_task(uint32_t now)
{
    if (usb.detached)
        return;
    if (uh.want != uh.on) {
        usb.up = 0;                                     /* TIMER5 leaves the SIE to this context */
        RING_PUBLISH();
        usb.config = 0;
        usb.suspended = 0;
        uh_session_end();
#if FELUCCA_USB_HOST_MSC
        ud_end();                                       /* (flutter) */
        ud_way = 0;
#endif
        uh.fault = 0;
        uh.tried = 0;
        if (uh.want) {
#if FELUCCA_UAC
            uac_stream(0);
#endif
#if FELUCCA_UAC_OUT
            uo_stream(0);
#endif
#if FELUCCA_CDC
            cdc.dtr = cdc.e0_rx = cdc.rx_pend = 0;
#endif
#if FELUCCA_OTA
            so_r = so_w;
            sx_collect = sx_busy = 0;
            sx_taken = sx_made;                         /* (the frames waiting: dropped) */
#endif
#if FELUCCA_MIRROR
            mr_r = mr_w;
            tx_mid = 0;
#endif
            usb.sx_on = 0;
            fm1_usb_off();
            uh.on = 1;
            RING_PUBLISH();
            uh_host_up();
            uh.retry_ms = now;
            uh.msg = UH_MSG_ON;
        } else {
            uh.on = 0;
            RING_PUBLISH();
            fm1_usb_off();
            usb_retry_ms = now - 1000u;                 /* usb_retry makes the port a device again at once */
            uh.msg = UH_MSG_OFF;
        }
        return;
    }
    if (!uh.on)
        return;
    if (uh.fault) {                                     /* stall, or the controller stopped answering (TIMER5 cleared run) */
        uh_session_end();
        uh.fault = 0;
        uh_host_up();
        uh.retry_ms = now + 500u;
        uh.msg = UH_MSG_LOST;
        return;
    }
    if (uh.run)
        return;
#if FELUCCA_USB_HOST_MSC
    if (ud.on) {                                        /* (flutter) a stick, between the application's commands, or
                                                         * one begun under way (the line is CON0's, not the SIE's) */
        uint32_t why = 0;                               /* (the trace's: 0 a command's) */
        if (!ud.gone && (int32_t)(now - uh.t_ms) >= 20) {
            uh.t_ms = now;
            if (fm1_usb_line())
                uh.line_idle = 0;
            else if (++uh.line_idle >= 5u)
                ud.gone = 1, why = 1;                   /* 100 ms of a quiet line: unplugged */
            if (!ud.gone && ud.port && ua.on != 1u && (uint32_t)(now - ud.hub_ms) >= 100u) {   /* (not while a
                                                         * transfer begun has the SIE and FADDR) */
                uint8_t b[4];
                ud.hub_ms = now;
                if (!uh.hub_addr || !uh_hub_status(ud.port, b) || (b[2] & 1u) || !(b[0] & 1u))
                    ud.gone = 1, why = 2;               /* its hub port changed, or the hub no longer answers */
            }
        }
        if (ud.gone) {                                  /* (also a command's: the stick refused reset recovery) */
            ux_abort();                                 /* (a transfer under way: the SIE taken back, it ends GONE) */
            ud_fail();
            ud_bus(3);
            ud_ev(0xFA, why, (int)sie_rd(S_DEVCTL), sie_rd(S_FADDR), (now - ud.on_ms) / 1000u, fm1_usb_line());
            ud_tron = 0;
            ud_end();
            uh_host_up();
            uh.tried = 0;
            uh.retry_ms = now + 500u;
            uh.msg = UH_MSG_LOST;
        }
        return;
    }
#endif
    if ((int32_t)(now - uh.t_ms) < 20 || (int32_t)(now - uh.retry_ms) < 0)
        return;
    uh.t_ms = now;
    if (!fm1_usb_line()) {
        uh.seen = 0;
        if (uh.line_idle < 5u) uh.line_idle++;
        if (uh.line_idle >= 5u) {                       /* debounce root disconnect while idle too */
            uh.tried = 0;
            uh.hub_addr = 0;
        }
        return;
    }
    uh.line_idle = 0;
    if (uh.tried) {
        if (uh.hub_addr && uh.hub_ports && (uint32_t)(now - uh.hub_poll_ms) >= 100u) {
            uint8_t b[4], p = uh.hub_poll_port;
            uh_midi_t m;
            int k;
            uh.hub_poll_ms = now;
            uh.hub_poll_port = p == uh.hub_ports ? 1u : (uint8_t)(p + 1u);
            if (uh_hub_status(p, b) && (b[2] & 1u) && (b[0] & 1u) && !(b[1] & 2u)) {
                uh_wait(100);                          /* newly attached device settles before port reset */
#if FELUCCA_USB_HOST_MSC
                ud_trace_begin();                       /* (flutter) */
#endif
                if (uh_hub_status(p, b) && (k = uh_hub_port_probe(p, (uint32_t)(b[0] | b[1] << 8), &m)) != 0)
                    uh_found(k, &m);                    /* (flutter) MIDI, or a stick */
            }
        }
        return;                                        /* direct failures wait for root unplug/replug */
    }
    if (uh.seen < 5u) {                                 /* 100 ms of a steady line before the bus reset */
        uh.seen++;
        return;
    }
    uh.seen = 0;
    uh_connect();
}

/* ------------------------------------------------------ TIMER5 ISR --- */
static void uh_fail(void)
{
    uh.run = 0;
    uh.fault = 1;
}

/* Retain ring slots and the DMA buffer until ACK. A NAK or transient error retries the same data toggle;
 * a stall, repeated errors or 500 ms without completion hands recovery to the main loop. Never wait here. */
static void uh_tx_poll(void)
{
    uint32_t csr = sie_rd(S_TXCSR1), n = 0;
    if (uh.tx_count) {
        if ((csr & 0x20u) || fm1_ms - uh.tx_ms >= 500u) {
            uh_fail();
            return;
        }
        if (csr & 0x84u) {                              /* Error / NAK timeout */
            if ((csr & 4u) && ++uh.tx_errors >= UH_MAX_ERRORS) {
                uh_fail();
                return;
            }
            sie_wr(S_TXCSR1, 0x01u);                    /* retry retained FIFO, preserving data toggle */
            return;
        }
        if (csr & 0x03u) return;                        /* TxPktRdy / FIFONotEmpty: no ACK yet */
        RING_PUBLISH();
        mo_r += uh.tx_count;
        uh.tx_count = uh.tx_errors = 0;
    }
    while (mo_r + n / 4u != mo_w && n + 4u <= uh.out_mps) {
        uint32_t p = midi_out_q[(mo_r + n / 4u) % MQ];
        ep1tx[n] = (uint8_t)p;
        ep1tx[n + 1] = (uint8_t)(p >> 8);
        ep1tx[n + 2] = (uint8_t)(p >> 16);
        ep1tx[n + 3] = (uint8_t)(p >> 24);
        n += 4u;
    }
    if (!n) return;
    uh.tx_count = (uint8_t)(n / 4u);
    uh.tx_ms = fm1_ms;
    fm1_usb_ep_send(1, ep1tx, n);
    sie_wr(S_TXCSR1, 0x01u);
}

static void uh_poll(void)
{
    uint32_t csr, n, i;
    if (!fm1_usb_line()) {
        /* EOP also drives SE0 briefly. Require 8 ms of idle samples, not one sample during a packet. */
        if (++uh.line_idle >= 16u) uh_fail();
        return;
    }
    uh.line_idle = 0;
    sie_wr(S_INDEX, 1);
    if (uh.out_mps) uh_tx_poll();
    if (!uh.run || !uh.in_ep) return;
    csr = sie_rd(S_RXCSR1);
    if (csr & 0x40u) {                                  /* RxStall: the endpoint is gone */
        uh_fail();
        return;
    }
    if (csr & 0x0Cu) {                                  /* Error / DataError: no usable answer */
        if (++uh.errors >= UH_MAX_ERRORS) {
            uh_fail();
            return;
        }
        sie_wr(S_RXCSR1, 0x20u);                        /* the flags clear (written 0) and the request goes again; the
                                                         * data toggle stays: it is reset when the endpoint starts only */
        return;
    }
    if (csr & 0x01u) {                                  /* a packet is in uh_rx */
        n = sie_rd(S_RXCOUNT1) | (sie_rd(S_RXCOUNT2) << 8);
        if (n > 64u)
            n = 64u;
        fm1_usb_rx_sync();
        if (uh_raw) {                                   /* the application's: every packet as it came (usb_host_raw) */
            if (UH_RAW_N - (uh_raw_w - uh_raw_r) < 16u)
                return;                                 /* its ring too full: the packet stays, retried next poll */
            for (i = 0; i + 3u < n; i += 4u) {
                uint32_t p = (uint32_t)uh_rx[i] | (uint32_t)uh_rx[i + 1] << 8 | (uint32_t)uh_rx[i + 2] << 16 |
                             (uint32_t)uh_rx[i + 3] << 24;
                if (!(p & 15u))
                    continue;                           /* (CIN 0: padding) */
                uh_raw_q[uh_raw_w % UH_RAW_N] = p;
                RING_PUBLISH();
                uh_raw_w++;
                uh.events++;
            }
            uh.pkts++;
            uh.errors = 0;
            sie_wr(S_RXCSR1, 0x10u);
            sie_wr(S_RXCSR1, 0x20u);
            return;
        }
#ifndef FELUCCA_LOADER
        if (MQ - (mi_w - mi_r) < EP1_ROOM)
            return;                                     /* ring too full: the packet stays, retried next poll */
#endif
        for (i = 0; i + 3u < n; i += 4u) {
            uint32_t p = uh_midi_ok((uint32_t)uh_rx[i] | (uint32_t)uh_rx[i + 1] << 8 |
                                    (uint32_t)uh_rx[i + 2] << 16 | (uint32_t)uh_rx[i + 3] << 24);
            if (p) {
                midi_enqueue(p, 1u);
                uh.events++;
            }
        }
        uh.pkts++;
        uh.errors = 0;
        sie_wr(S_RXCSR1, 0x10u);                        /* release the packet */
        sie_wr(S_RXCSR1, 0x20u);                        /* and ask for the next */
        return;
    }
    if (!(csr & 0x20u))                                 /* nothing pending: ask */
        sie_wr(S_RXCSR1, 0x20u);
}
#endif /* FELUCCA_USB_HOST */
