#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
set -eu
cd "$(dirname "$0")/.."
failed=0
for name in project_test motion_test fun10_test backup_test persistence_test editor_test; do
    cc -O1 -w -Ibuild/gen -Ifirmware/src -Ifirmware/hal -Ifirmware/bsp/chip -Ifirmware/bsp/boards/fm1 -o build/$name tests/$name.c -lm
    if [ "$name" = backup_test ]; then
        python3 -c 'import pathlib, subprocess
files = sorted(pathlib.Path("../web/music/library").rglob("*.fun"))
assert len(files) == 148
subprocess.run(["build/backup_test", *files], check=True)' > build/$name.log 2>&1 || failed=1
    elif ! build/$name > build/$name.log 2>&1; then
        failed=1
    fi
    echo "$name $(tail -1 build/$name.log)"
done
exit "$failed"
