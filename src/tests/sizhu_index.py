# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Run from the source root after build. Verify SZP1 and the direct-ID library against the host firmware codec."""
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, "tools")
import sizhu_registry as reg
import szp1 as codec
import json, hashlib

reg.validate()
reg.check_models()
lcd = (reg.ROOT / "firmware/src/sizhu_labels.h").read_text()
lookup = {k.replace(r"\x",""): v for k,v in re.findall(r'"(.*?)" /\* (.*?) \*/', lcd)}
controls = subprocess.check_output(["build/sizhu_index","--controls"], text=True).splitlines()
expected = {r["id"]: [r[k] for k in ("K1","K2","K3","K4")] for r in reg.rows("play.csv")}
assert len(controls) == len(reg.slots)
for line in controls:
    uid, *codes = line.split()
    assert [lookup[c] for c in codes] == expected[uid], uid
print(len(controls)*4, "PLAY controls match the firmware")

assert reg.make_header() == pathlib.Path("firmware/src/sizhu_index.h").read_text()
ids = reg.by_key
assert [ids[k] for k in ("guqin", "guzheng", "se", "erhu", "zhudi", "min-kit")] == [1, 2, 3, 33, 97, 248]
assert reg.slots[:4] == [2, 33, 97, 248]
assert ids["kouxian"] == reg.slots[52] == 249
assert ids["khoomei"] == reg.slots[53] == 250
assert set(reg.names) >= set(range(1,249))
pair = [dict(next(r for r in reg.catalog if r["key"] == key), sort=order)
        for key, order in [("guqin", "995"), ("guzheng", "5")]]
assert [r["key"] for r in sorted(pair, key=reg.display_order)] == ["guzheng", "guqin"]
reg.by_key["guqin"] = 2
try:
    reg.validate()
except ValueError as exc:
    assert "permanent ID" in str(exc)
else:
    raise AssertionError("permanent IDs must not change")
finally:
    reg.by_key["guqin"] = 1


def signed(d):
    return bytes(d[:-4]) + codec.fnv(d[:-4])


def fixture(uid, lock=None):
    d = bytearray(3840)
    d[:4] = b"SZP1"
    d[4:8] = len(d).to_bytes(4, "little")
    d[63], d[64], d[66] = 4, 2, 114
    d[68:182] = bytes([64]*114)
    d[182] = codec.SIZHU
    d[3760:3764] = uid.to_bytes(2, "little") * 2
    d[3808:3812] = bytes(reg.revisions[d[182+692*t]] for t in range(4))
    if lock is not None:
        d[2920] = 1
        d[2925:2927] = lock.to_bytes(2, "little")
        d[3776] = d[3792] = 1
    return signed(d)


def reject(d):
    try:
        codec.validate_project(d)
    except ValueError:
        return
    raise AssertionError("expected refusal")


for uid in reg.slots:
    assert codec.validate_project(fixture(uid)) == [f"T1 {uid} {reg.names[uid]}"]
assert codec.validate_project(fixture(2, 33)) == ["T1 2 古筝", "T1 自动化 33 二胡"]
valid = fixture(2)
reject(signed(b"ANUF" + valid[4:]))
reject(valid[:-1] + bytes([valid[-1] ^ 1]))
for offset, value in [(65,1), (67,1), (174,65), (182,16), (183,1), (3776,1)]:
    invalid = bytearray(valid)
    invalid[offset] = value
    reject(signed(invalid))


def reordered():
    original = reg.slots
    shared = fixture(original[0], original[1])
    missing = fixture(original[0], original[4])
    original_report = codec.validate_project(shared)
    try:
        reg.slots = [original[1], original[0]]
        assert codec.validate_project(shared) == original_report
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            for name in ["project.c", "sizhu_project.h"]:
                shutil.copy(reg.ROOT / "firmware/src" / name, root)
            (root / "sizhu_index.h").write_text(reg.make_header())
            (root / "shared.fun").write_bytes(shared)
            (root / "missing.fun").write_bytes(missing)
            subprocess.run(["cc", "-O1", "-w", "-I", root, "-Ibuild/gen", "-Ifirmware/src", "-Ifirmware/bsp/chip", "-Ifirmware/hal", "-Ifirmware/bsp/boards/fm1",
                            "tests/sizhu_subset.c", "-lm", "-o", root / "codec"], check=True)
            subprocess.run([root / "codec", root / "shared.fun", root / "missing.fun"], check=True)
        reject(fixture(original[4]))
        reject(missing)
    finally:
        reg.slots = original

reordered()
# A synthetic two-model build exercises both high bytes, including 0xffff.
old = reg.slots
try:
    reg.slots = old.copy()
    reg.slots[:2] = [0x1234, 65535]
    reg.names.update({0x1234:"test A", 65535:"test B"})
    d = fixture(0x1234, 65535)
    assert d[3760:3764] == bytes.fromhex('34123412') and d[2925:2927] == bytes.fromhex('ffff')
    reordered()
finally:
    reg.slots = old
    del reg.names[0x1234], reg.names[65535]

files = []
library=pathlib.Path('../web/music/library')
for row in json.loads((library/'manifest.json').read_text()):
    f=library/(row['stem']+'.szp1.fun')
    data=f.read_bytes()
    assert hashlib.sha256(data).hexdigest()==row['szp1Sha']
    codec.validate_project(data)
    files.append(f)
published = json.loads((library.parent/'published.json').read_text())
assert files and files == [library/(entry['stem']+'.szp1.fun') for entry in published]
full = bytearray(fixture(33))
full[2920] = 128
full[68+692:68+692+116] = full[68:184]
full[3764:3768] = full[3760:3764]
full[3809] = full[3808]
for i in range(128):
    j = 2924 + 3*i
    full[j] = i
    if i % 3:
        full[j+1:j+3] = reg.slots[i % len(reg.slots)].to_bytes(2, "little")
        full[3776+i//8] |= 1 << (i%8)
        if i%2:
            full[3792+i//8] |= 1 << (i%8)
    else:
        full[j+1:j+3] = bytes([39 | (128 if i%2 else 0), i%45])
patches = bytes(range(128))*4
full[3312:3760] = codec.compress(patches)
raw = signed(full)
codec.validate_project(raw)
assert codec.expand(raw[3312:3760]) == patches
for offset,value in [(2920,129), (2928,3), (3808,2), (3812,3), (3813,1), (3813,12), (3814,1), (3821,33), (3822,1), (3823,1),
                     (3792,255), (3760,0), (65,2)]:
    invalid = bytearray(raw)
    invalid[offset] = value
    invalid[-4:] = codec.fnv(invalid[:-4])
    reject(invalid)
# Temperament and tonic: every valid pair passes. The equal temperament keeps no tonic.
for temper,tonic in [(1,0), (1,11), (2,0), (2,7)]:
    tempered = bytearray(raw)
    tempered[3812:3814] = bytes([temper, tonic])
    tempered[-4:] = codec.fnv(tempered[:-4])
    codec.validate_project(bytes(tempered))
full_path = pathlib.Path('build/full-motion.fun')
full_path.write_bytes(raw)
# Optional links coexist with a full motion table, tuning and all four FM6 patches.
linked = bytearray(raw)
linked[3812:3822] = bytes([2, 7, 0, 0, 127, 255, 0, 1, 16, 32])
linked[-4:] = codec.fnv(linked[:-4])
codec.validate_project(linked)
linked_path = pathlib.Path('build/user-links.fun')
linked_path.write_bytes(linked)
subprocess.run(['build/sizhu_index', full_path, linked_path, *files],check=True)
