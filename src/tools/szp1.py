# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Validate SZP1 projects with permanent instrument IDs."""
import struct

import sizhu_registry as reg
from sizhu_registry import check

FM6, IDS, DIRECT, LOCK, REV = 3312, 3760, 3776, 3792, 3808
UTAG, USER, SPARE = 3814, 3818, 3822
TEMPER, TONIC = 3812, 3813  # Temperament 0 equal, 1 Pythagorean, 2 just; tonic 0 (C) to 11 (B).
MOTION, E0 = 2920, 106
SIZHU = reg.engine["engine_id"]
U16 = struct.Struct("<H")


def fnv(data):
    h = 2166136261
    for b in data:
        h = ((h ^ b) * 16777619) & 0xffffffff
    return h.to_bytes(4, "little")


def compress(patches):
    check(len(patches) == 512 and max(patches) <= 127, "FM6 数据越界")
    return sum(v << (7*i) for i, v in enumerate(patches)).to_bytes(448, "little")


def expand(packed):
    bits = int.from_bytes(packed, "little")
    return bytes((bits >> (7*i)) & 127 for i in range(512))


def routed(data, pos, dst):
    return any(data[pos+k] == dst+64 and data[pos+k+1] != 64 and
               (k == 104 or data[pos+k-1] != 64) for k in (50, 53, 56, 59, 104))


def events(data):
    """Validate every motion record and collect permanent ID changes by track."""
    count = data[MOTION]
    check(count <= 128 and data[MOTION+1] < 16, "自动化记录数或轨道掩码错误")
    marks = int.from_bytes(data[DIRECT:LOCK], "little")
    locks = int.from_bytes(data[LOCK:REV], "little")
    check(not (locks & ~marks or marks >> count), "自动化标记错误")
    seen = set()
    changes = [[] for _ in range(4)]
    for i in range(count):
        j = MOTION + 4 + 3*i
        place, param, value = data[j:j+3]
        track = place >> 6
        sz = data[68+692*track+114] == SIZHU
        if marks & (1 << i):
            check(sz, "其他引擎不能使用乐器 ID 事件")
            param = E0
            changes[track].append(U16.unpack_from(data, j+1)[0])
        else:
            param &= 127
            check(not (sz and param == E0), "缺少乐器 ID 标记")
            check((param <= 16 or 33 <= param <= 36 or param in (38, 39, 44)
                   or 61 <= param <= 80 or 83 <= param <= 90 or 95 <= param <= 100
                   or E0 <= param <= 113) and not 128 <= value < 192, "自动化参数错误")
        check((place, param) not in seen, "同一步存在重复参数")
        seen.add((place, param))
    return changes


def validate_project(data):
    """Check a single project without modifying its bytes. Return the instrument report."""
    check(len(data) == 3840 and data[4:8] == (3840).to_bytes(4, "little")
          and data[66] == 114 and data[63] == 4, "需要 3840 字节、114 参数的四轨项目")
    check(fnv(data[:-4]) == data[-4:], "校验错误")
    check(data[:4] == b"SZP1" and not (data[65] or data[67]), "需要直接保存永久编号的 SZP1 工程")
    check(not any(data[SPARE:3824]), "未知扩展")
    check(data[TEMPER] < 3 and data[TONIC] < 12 and (data[TEMPER] or not data[TONIC]), "未知律制或主音")
    report = []
    for t, changes in enumerate(events(data)):
        pos, pair = 68+692*t, IDS+4*t
        engine, preset = data[pos+114:pos+116]
        track = f"T{t+1}"
        check(data[USER+t] <= 32 and (data[USER+t] or not data[UTAG+t]), f"{track} 用户音色关联错误")
        check(engine < len(reg.revisions), f"{track} 未知引擎 {engine}")
        check(max(data[pos:pos+114]) <= 191, f"{track} 参数越界")
        check(data[REV+t] == reg.revisions[engine], f"{track} 未知控制布局版本")
        if engine != SIZHU:
            check(not any(data[pair:pair+4]), f"{track} 非丝竹轨道含乐器 ID")
            continue
        check(not routed(data, pos, 12), f"{track} 连续调制 INST 依赖引擎顺序")
        uid, cursor = struct.unpack_from("<HH", data, pair)
        check(data[pos+E0] == 64 and (preset == 0 or
              (preset == 255 and not cursor and t < len(reg.slots) and uid == reg.slots[t])),
              f"{track} INST 或预设游标无效")
        for i, ident in enumerate([uid] + changes):
            check(ident in reg.slots, f"{track} 引擎缺少 ID {ident}")
            report.append(f"{track}{' 自动化' if i else ''} {ident} {reg.names[ident]}")
    return report
