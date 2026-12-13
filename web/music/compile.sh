#!/bin/sh
set -eu
cd "$(dirname "$0")"/../..
define=$(python3 web/target.py --define)
d=src
out=web/build/music
mkdir -p "$out"
sed -e '/^static uint32_t request(/,$d' -e 's/sx_ready = //' "$d/tests/editor_test.c" > "$out/editor_host.h"
cc -O2 -w "-D$define" -I"$out" -I"$d/tests" -I"$d/build/gen" -I"$d/firmware/src" -I"$d/firmware/hal" -I"$d/firmware/bsp/chip" -I"$d/firmware/bsp/boards/fm1" -o "$out/pack" web/music/pack.c -lm
