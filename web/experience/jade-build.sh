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
sh web/sim/headers.sh "$tmp" capture.h
"$zig" cc -target wasm32-wasi -mexec-model=reactor -O3 -ffp-contract=off -std=gnu99 -w "-D$define" -DFELUCCA_VERSION="\"$version\"" \
  -I"$tmp" -Iweb/sim -I"$d/tests" -I"$d/web/emu" -I"$d/build/gen" -I"$d/firmware/src" -I"$d/firmware/hal" -I"$d/firmware/bsp/chip" -I"$d/firmware/bsp/boards/fm1" \
  -Wl,-z,stack-size=1048576 -Wl,--strip-all -Wl,--export-dynamic -o "$tmp/jade.wasm" web/experience/jade-bridge.c
