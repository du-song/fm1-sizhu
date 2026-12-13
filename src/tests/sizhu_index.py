# SPDX-License-Identifier: GPL-3.0-only
"""Run from the source root after build. Verify migrations and the direct-ID library against the host firmware codec."""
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
assert [len(reg.profiles[i]) for i in range(1, 8)] == [32,32,42,45,45,45,45]
assert all(reg.profiles[v] == reg.profiles[5] for v in range(6,39))
assert reg.profiles[3][36:41] == [ids[k] for k in ("matouqin","zhuihu","lusheng","tanggu","xiaoluo")]
assert reg.profiles[4][19] == ids["qudi"] and reg.profiles[4][35] == ids["daruan"]
assert reg.profiles[5][19] == ids["dongdi"] and reg.profiles[5][35] == ids["bass-sheng"]


def fixture(s, lock=None):
    d = bytearray(3840)
    d[:4] = b"ANUF"
    d[4:8] = len(d).to_bytes(4, "little")
    d[63], d[64], d[66] = 4, 2, 114
    d[68:182] = bytes([64]*114)
    d[182] = 15
    d[174] = 64+s
    if lock is not None:
        d[2920] = 1
        d[2924:2927] = bytes([0, 128+106, lock])
    d[-4:] = codec.fnv(d[:-4])
    return bytes(d)


def reject(d, source=None):
    try:
        codec.convert(d, source)
    except ValueError:
        return
    raise AssertionError("expected refusal")


for s in range(45):
    reject(fixture(s))
    assert codec.convert(fixture(s), 31) == codec.convert(fixture(s), 5)
for e in (0, 7, 14, 15, 16, 17):
    data = bytearray(fixture(0))
    data[182] = e
    data[-4:] = codec.fnv(data[:-4])
    reject(data)
    if e > 15:
        reject(data,31)
    else:
        converted = codec.convert(data,31)[0]
        assert converted[:4] == b"SZP1" and converted[182] == e
        assert codec.convert(converted)[0] == converted
    data[65] = 1
    data[-4:] = codec.fnv(data[:-4])
    reject(data,31)
for s, target in [(19, 97), (35, 16), (6, 16)]:
    reject(fixture(s))
    a = codec.convert(fixture(s), 4)[0]
    b = codec.convert(fixture(s), 5)[0]
    assert (a[3760], a[181]) == (target, 64 if s==6 else 191)
    assert b[3760] == reg.slots[s] and b[181] == 64
    reject(fixture(1, s), 4)
reject(fixture(2), 4)
reject(fixture(32), 3)
reject(fixture(32), 2)
reject(fixture(1)[:-1]+b"!", 5)
assert codec.convert(fixture(1, 36), 3)[0][2925] == 47
for key, k4 in [("qudi", 191), ("bangdi", 64)]:
    d = codec.convert(fixture(2), 4, ids[key])[0]
    assert d[3760] == 97 and d[181] == k4
assert codec.convert(fixture(1), 31)[1] == ["T1 33 二胡"]
def reordered():
    shared = codec.convert(fixture(0, 1), 5)[0]
    missing = codec.convert(fixture(0, 4), 5)[0]
    original = reg.slots
    try:
        reg.slots = [original[1], original[0]]
        assert codec.convert(fixture(0, 1), 7)[0] == shared
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            for name in ["project.c", "sizhu_project.h"]:
                shutil.copy(reg.ROOT / "firmware/src" / name, root)
            (root / "sizhu_index.h").write_text(reg.make_header())
            (root / "shared.fun").write_bytes(shared)
            (root / "missing.fun").write_bytes(missing)
            subprocess.run(["cc", "-w", "-I", root, "-Ibuild/gen", "-Ifirmware/src", "-Ifirmware/bsp/chip", "-Ifirmware/hal", "-Ifirmware/bsp/boards/fm1",
                            "tests/sizhu_subset.c", "-lm", "-o", root / "codec"], check=True)
            subprocess.run([root / "codec", root / "shared.fun", root / "missing.fun"], check=True)
        reject(fixture(4), 5)
        reject(fixture(0, 4), 5)
    finally:
        reg.slots = original

reordered()
# A synthetic two-model build exercises both high bytes, including 0xffff.
old = reg.slots
try:
    reg.slots = old.copy()
    reg.slots[:2] = [0x1234, 65535]
    reg.names.update({0x1234:"test A", 65535:"test B"})
    reg.profiles[5][:2] = reg.slots[:2]
    d = codec.convert(fixture(0,1),5)[0]
    assert d[3760:3764] == bytes.fromhex('34123412') and d[2925:2927] == bytes.fromhex('ffff')
    reordered()
finally:
    reg.slots = old
    reg.profiles[5][:2] = old[:2]
    del reg.names[0x1234], reg.names[65535]

files = []
library=pathlib.Path('../web/music/library')
for row in json.loads((library/'manifest.json').read_text()):
    f=library/(row['stem']+'.szp1.fun')
    data=f.read_bytes()
    assert hashlib.sha256(data).hexdigest()==row['szp1Sha']
    assert codec.convert(data)[0]==data
    files.append(f)
assert len(files)==148
full = bytearray(fixture(1))
full[2920] = 128
full[68+692+114] = 15
full[68+692:68+692+114] = bytes([64])*114
for i in range(128):
    full[2924+3*i:2927+3*i] = bytes([i, (106 if i%3 else 39) | (128 if i%2 else 0), i%45])
full[3312:3824] = bytes(range(128))*4
full[-4:] = codec.fnv(full[:-4])
raw = codec.convert(full,38)[0]
assert codec.convert(raw)[0] == raw and codec.expand(raw[3312:3760]) == full[3312:3824]
for offset,value in [(2920,129), (2928,3), (3808,2), (3812,1), (3792,255), (3760,0), (65,2)]:
    invalid = bytearray(raw)
    invalid[offset] = value
    invalid[-4:] = codec.fnv(invalid[:-4])
    reject(invalid)
full_path = pathlib.Path('build/full-motion.fun')
full_path.write_bytes(raw)
subprocess.run(['build/sizhu_index', full_path, *files],check=True)
