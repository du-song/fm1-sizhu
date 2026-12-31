# SPDX-License-Identifier: AGPL-3.0-only
PYTHON ?= python3
CFLAGS ?= -O2
C11 = -std=c11 $(CFLAGS) -Wall -UNDEBUG
CORE = include/sizhu_state.h src/synthesis.inc src/sizhu_waves.h src/presets.inc

.PHONY: all test test-core tables
all: build/libsizhu.a build/minimal

test: test-core

-include adapters/*/test.mk

test-core: build/render build/minimal
	$(PYTHON) tools/check.py
	./build/render

tables:
	$(PYTHON) tools/check.py --generated

build:
	mkdir -p $@

build/sizhu.o: src/sizhu.c include/sizhu.h $(CORE) src/endpoints.inc src/tables.h | build
	$(CC) $(C11) -Iinclude -c $< -o $@

build/libsizhu.a: build/sizhu.o
	$(AR) rcs $@ $<

build/minimal: examples/minimal.c build/libsizhu.a
	$(CC) $(C11) -Iinclude $^ -o $@

build/render: tests/render.c build/libsizhu.a
	$(CC) $(C11) -Iinclude $^ -o $@
