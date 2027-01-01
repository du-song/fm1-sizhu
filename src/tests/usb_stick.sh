#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
# The USB stick's files (firmware/src/usb_stick.c, FatFs) on a FAT32 and an exFAT image (tests/stick_img.c).
# STICK_TEST_SANITIZE= (empty) builds without the sanitizers.
set -eu
cd "$(dirname "$0")/.."
SANITIZE=${STICK_TEST_SANITIZE--fsanitize=address,undefined}
mkdir -p build
cc -O1 -g -w $SANITIZE -DFF_FS_READONLY=0 -DFF_USE_MKFS=1 -DFF_FS_MINIMIZE=0 -DFF_USE_CHMOD=1 \
    -o build/stick_img tests/stick_img.c
cc -O1 -g -w $SANITIZE -o build/usb_stick_test tests/usb_stick_test.c
build/stick_img fat32 build/stick_fat32.img
build/stick_img exfat build/stick_exfat.img
build/usb_stick_test build/stick_fat32.img build/stick_exfat.img
# tests/ui_test.c's stick build: SAVE > USB STICK's page (ui_stick.c; its screens in build/stick_screens),
# then every suite with the row there
mkdir -p build/stick_screens
cc -O1 -g -w $SANITIZE -DSIZHU_STICK=1 -DSIZHU_STICK_TEST=1 -Ibuild/gen -Ifirmware/src -Ifirmware/hal \
    -Ifirmware/bsp/chip -Ifirmware/bsp/boards/fm1 -o build/ui_stick_test tests/ui_test.c -lm
ASAN_OPTIONS=detect_leaks=0 build/ui_stick_test >build/ui_stick_test.log 2>&1 || { grep FAIL build/ui_stick_test.log; exit 1; }
echo "ui_test (USB STICK build): $(tail -n 1 build/ui_stick_test.log)"
# .. and its stick tests (the player's reads) on the exFAT image
STICK_IMAGE=build/stick_exfat.img ASAN_OPTIONS=detect_leaks=0 build/ui_stick_test >build/ui_stick_test_exfat.log 2>&1 ||
    { grep FAIL build/ui_stick_test_exfat.log; exit 1; }
echo "ui_test (USB STICK build, exFAT): $(tail -n 1 build/ui_stick_test_exfat.log)"
# the MIDI file player's instrument choice (midi_player.c) against Studio's (web/midi.js), cases from ui_test
node tests/midi_player_rules.cjs build/mp_pick_cases.txt
