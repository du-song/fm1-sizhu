// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Song Du
// The host supplies flash in memory. Do not link the native file and console paths.
#include <stdio.h>
#define fopen(path, mode) NULL
#define printf(...) 0
#define fflush(stream) 0
