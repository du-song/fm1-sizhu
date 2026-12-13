# SPDX-License-Identifier: GPL-3.0-only
"""SZP1 direct IDs and offline migration from known SiZhu writers."""
import json
import struct

import sizhu_registry as reg
from sizhu_registry import check

FM6, IDS, DIRECT, LOCK, REV = 3312, 3760, 3776, 3792, 3808
MOTION, E0, K4 = 2920, 106, 113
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


def events(data, direct):
    """Normalize and validate every record before interpreting its parameter."""
    count = data[MOTION]
    check(count <= 128 and data[MOTION+1] < 16, "自动化记录数或轨道掩码错误")
    if direct:
        marks = int.from_bytes(data[DIRECT:LOCK], "little")
        locks = int.from_bytes(data[LOCK:REV], "little")
        check(not (locks & ~marks or marks >> count), "自动化标记错误")
    seen = set()
    result = [[] for _ in range(4)]
    for i in range(count):
        j = MOTION + 4 + 3*i
        place, param, value = data[j:j+3]
        track = place >> 6
        sz = data[68+692*track+114] == SIZHU
        if direct and marks & (1 << i):
            check(sz, "其他引擎不能使用乐器 ID 事件")
            param = E0
            value = U16.unpack_from(data, j+1)[0]
        else:
            param &= 127
            check(not (direct and sz and param == E0), "缺少乐器 ID 标记")
            check((param <= 16 or 33 <= param <= 36 or param in (38, 39, 44)
                   or 61 <= param <= 80 or 83 <= param <= 90 or 95 <= param <= 100
                   or E0 <= param <= 113) and not 128 <= value < 192, "自动化参数错误")
        check((place, param) not in seen, "同一步存在重复参数")
        seen.add((place, param))
        result[track].append((i, j, param, value))
    return result


def convert(data, source=None, dizi=None):
    """FUNA requires a confirmed writer. Never infer it from the title or a slot."""
    check(len(data) == 3840 and data[4:8] == (3840).to_bytes(4, "little")
          and data[66] == 114 and data[63] == 4, "需要 3840 字节、114 参数的四轨项目")
    check(fnv(data[:-4]) == data[-4:], "校验错误")
    tagged = data[:4] == b"SZP1"
    check(tagged or data[:4] == b"ANUF", "仅支持 SZP1 或已知来源的旧丝竹 FUNA")
    legacy = tagged and data[65] == 1 and data[67] == 0
    direct = tagged and not legacy
    check(legacy or not (data[65] or data[67]), "未知格式保留位")
    if tagged:
        check(source is None, "SZP1 请勿指定旧版本")
    else:
        check(source in reg.profiles, "FUNA 来源不明，请确认丝竹版本后指定 --from")
    if direct:
        check(not any(data[REV+4:3824]), "未知扩展")
    elif legacy:
        codes = json.loads((reg.REG / "legacy/szi31.json").read_text())
    else:
        codes = reg.profiles[source]
    out = bytearray(data)
    if not direct:
        out[:4] = b"SZP1"
        out[65] = out[67] = 0
        out[FM6:IDS] = compress(data[FM6:3824])
        out[IDS:3824] = bytes(64)
    report = []
    motion = events(data, direct)
    for t, records in enumerate(motion):
        pos, pair = 68+692*t, IDS+4*t
        engine, preset = data[pos+114:pos+116]
        track = f"T{t+1}"
        check(engine < len(reg.revisions), f"{track} 未知引擎 {engine}")
        check(max(data[pos:pos+114]) <= 191, f"{track} 参数越界")
        revision = reg.revisions[engine]
        if direct:
            check(data[REV+t] == revision, f"{track} 未知控制布局版本")
        else:
            out[REV+t] = revision
        if engine != SIZHU:
            check(not any(out[pair:pair+4]), f"{track} 非丝竹轨道含乐器 ID")
            continue
        check(not routed(data, pos, 12), f"{track} 连续调制 INST 依赖引擎顺序")
        changes = [r for r in records if r[2] == E0]
        if direct:
            uid, cursor = struct.unpack_from("<HH", data, pair)
            check(data[pos+E0] == 64 and (preset == 0 or
                  (preset == 255 and not cursor and t < len(reg.slots) and uid == reg.slots[t])),
                  f"{track} 旧槽位残留")
            for i, ident in enumerate([uid] + [r[3] for r in changes]):
                check(ident in reg.slots, f"{track} 引擎缺少 ID {ident}")
                report.append(f"{track}{' 自动化' if i else ''} {ident} {reg.names[ident]}")
            continue
        check(preset < 254, f"{track} 保留预设标记")

        def translate(s):
            check(int(legacy) <= s < len(codes), f"{track} 未知旧乐器 {s}")
            check(not (source == 3 and s in (32,33,34,35,41)), f"{track} SZ3 独立技法需手工重配")
            check(not (source in (1,2,3) and s == 6 and preset == 35), f"{track} 大阮与中阮需手工确认")
            uid = codes[s]
            if uid == reg.by_key["legacy-dizi"]:
                check(dizi in reg.dizi_choices.values(), f"{track} 请指定 --dizi 梆笛 或 曲笛")
                uid = dizi
            if uid in reg.endpoints:
                check(not changes and not any(r[2] == K4 for r in records) and not routed(data,pos,19),
                      f"{track} {reg.names[uid]} 需要固定 K4，与现有自动化冲突")
                uid, value = reg.endpoints[uid]
                out[pos+K4] = 64+value
            check(uid in reg.slots, f"{track} 引擎缺少 ID {uid}")
            return uid

        target = translate(data[pos+E0]-64)
        cursor = codes[preset] if (legacy or source >= 5) and preset < len(codes) else target
        struct.pack_into("<HH", out, pair, target, cursor if cursor in reg.slots else target)
        out[pos+E0], out[pos+115] = 64, 0
        report.append(f"{track} {target} {reg.names[target]}")
        for i, j, _, s in changes:
            uid = translate(s)
            out[DIRECT+i//8] |= 1 << (i%8)
            if data[j+1] & 128:
                out[LOCK+i//8] |= 1 << (i%8)
            U16.pack_into(out, j+1, uid)
            report.append(f"{track} 自动化 {uid} {reg.names[uid]}")
    out[-4:] = fnv(out[:-4])
    return bytes(out), report
