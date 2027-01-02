#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
set -eu
cd "$(dirname "$0")/.."
failed=0
for name in project_test motion_test fun10_test backup_test persistence_test editor_test smk37_editor_test issue_357_test; do
    cc -O1 -w -Ibuild/gen -Ifirmware/src -Ifirmware/hal -Ifirmware/bsp/chip -Ifirmware/bsp/boards/fm1 -o build/$name tests/$name.c -lm
    if [ "$name" = backup_test ]; then
        python3 -c 'import hashlib, json, pathlib, subprocess
library = pathlib.Path("../web/music/library")
manifest = json.loads((library / "manifest.json").read_text())
files = [library / (row["stem"] + ".szp1.fun") for row in manifest]
assert files and len(files) == len(set(files))
for row, path in zip(manifest, files):
    assert hashlib.sha256(path.read_bytes()).hexdigest() == row["szp1Sha"], path
subprocess.run(["build/backup_test", *files], check=True)' > build/$name.log 2>&1 || failed=1
    elif ! build/$name > build/$name.log 2>&1; then
        failed=1
    fi
    echo "$name $(tail -1 build/$name.log)"
done
exit "$failed"
