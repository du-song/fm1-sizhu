#!/bin/sh
set -eu
cd "$(dirname "$0")"/../..
version=$(python3 web/target.py --sim)
define=$(python3 web/target.py --define)
d=src
tmp=web/build/sim
mkdir -p "$tmp"
export ZIG_GLOBAL_CACHE_DIR="$PWD/$tmp/zig-cache"
zig=${ZIG:-zig}
# Omit host WAV and fork-based benchmark helpers for WASI.
sed -e '/sys\/wait.h/d' -e '/^#define inst /,$d' -e 's|"../firmware/src/seq.c"|"capture.h"|' "$d/tests/hostsim.c" > "$tmp/sim_host.h"
sed -e 's|"../../tests/hostsim.c"|"sim_host.h"|' -e '/^EXPORT void web_test_heavy/,$d' "$d/web/emu/felucca_web.c" > "$tmp/web_fm1.h"
"$zig" cc -target wasm32-wasi -mexec-model=reactor -O3 -ffp-contract=off -std=gnu99 -w "-D$define" -DFELUCCA_VERSION="\"$version\"" \
  -I"$tmp" -Iweb/sim -I"$d/tests" -I"$d/web/emu" -I"$d/build/gen" -I"$d/firmware/src" -I"$d/firmware/hal" -I"$d/firmware/bsp/chip" -I"$d/firmware/bsp/boards/fm1" \
  -Wl,-z,stack-size=1048576 -Wl,--strip-all -Wl,--export-dynamic -o web/sim/fm1.wasm web/sim/bridge.c
