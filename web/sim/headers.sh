#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Strip the WAV writer and fork-based benchmarks for WASI. Only Studio
# substitutes capture.h for the sequencer to record preview notes.
set -eu
sed -e '/sys\/wait.h/d' -e '/^#define inst /,$d' -e "s|\"../firmware/src/seq.c\"|\"$2\"|" src/tests/hostsim.c > "$1/sim_host.h"
sed -e 's|"../../tests/hostsim.c"|"sim_host.h"|' -e '/^EXPORT void web_test_heavy/,$d' src/web/emu/felucca_web.c > "$1/web_fm1.h"
