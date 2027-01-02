#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
set -eu
cd "$(dirname "$0")/.."
test -f build/gen/felucca_tables.h || { echo 'Run ./build.sh first'; exit 1; }
compile() {
    cc -Ibuild/gen -Ifirmware/src -Ifirmware/hal -Ifirmware/bsp/chip -Ifirmware/bsp/boards/fm1 "$@" -lm
}
# The index uses the generated project library. The package checks use the
# linked firmware. Audio and UI tests need only the generated headers.
index_tests() {
    compile -O1 -fsanitize=address,undefined -fno-sanitize-recover=all tests/sizhu_index.c -o build/sizhu_index
    ASAN_OPTIONS=detect_leaks=0 python3 tests/sizhu_index.py
}

host_tests() {
    compile -O1 -fsanitize=address,undefined -fno-sanitize-recover=all tests/smk37_play.c -o build/smk37_play
    ASAN_OPTIONS=detect_leaks=0 build/smk37_play
    compile -O2 tests/sizhu.c -o build/sz
    build/sz
    python3 tests/sizhu_audio.py
    compile -O1 -fsanitize=address,undefined -fno-sanitize-recover=all tests/sizhu.c -o build/san
    ASAN_OPTIONS=detect_leaks=0 build/san
    compile -O1 -fsanitize=address,undefined -fno-sanitize-recover=all tests/fx_test.c -o build/fx_test
    ASAN_OPTIONS=detect_leaks=0 build/fx_test
    for name in sizhu_ui sizhu_visual midi_control_test ui_test boot_tone_test update_screen_test; do
        compile -O1 tests/$name.c -o build/$name
        build/$name >build/$name.log 2>&1 || { grep FAIL build/$name.log; exit 1; }
        tail -n 1 build/$name.log
    done
}

package_tests() {
    python3 tests/fm1pkg_test.py
    python3 tests/sizhu_package.py
    python3 tests/target_budget.py >build/target-cost.log
    grep sz_render build/target-cost.log
}

case ${1:-all} in
    all) index_tests; host_tests; package_tests ;;
    host) host_tests ;;
    package) index_tests; package_tests ;;
    *) echo "Unknown test group: $1" >&2; exit 2 ;;
esac
