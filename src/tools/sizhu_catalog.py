# SPDX-License-Identifier: GPL-3.0-only
"""Render the offline instrument and slot lookup."""
from html import escape
import sizhu_registry as reg

reg.validate()
reg.check_models()
labels = {r["code"]:r["label"] for r in reg.rows("ctis.csv")}
play = {int(r["id"]): r for r in reg.rows("play.csv")}
reg.check(set(reg.slots) <= play.keys(), "missing instrument controls")
guide = reg.DOC / "SIZHU.md"
before, rest = guide.read_text().split("<!-- PLAY TABLE -->")
after = rest.split("<!-- END PLAY TABLE -->")[1]
table = ["| ID | INST | Instrument | K1 | K2 | K3 | K4 | Listening cue |", "|---|---|---|---|---|---|---|---|"]
for slot, uid in enumerate(reg.slots):
    entry = play[uid]
    fields = [str(uid), f"{slot:02}", reg.names[uid] + " " + entry["en"]]
    fields += [entry[k] for k in ("K1","K2","K3","K4","cue")]
    table.append("| " + " | ".join(fields) + " |")
guide.write_text(before+"<!-- PLAY TABLE -->\n"+"\n".join(table)+"\n<!-- END PLAY TABLE -->"+after)
legacy = {32:"泛音",33:"滑音",34:"滑音",35:"扫弦",41:"颤音"}
rows = []
for r in sorted(reg.catalog, key=reg.display_order):
    uid = int(r['id'])
    versions = []
    all_slots = set()
    for version, ids in reg.versions.items():
        matches = []
        for s, instrument in enumerate(ids):
            if instrument != uid:
                continue
            all_slots.add(str(s))
            value = f"{s:02}"
            if version == "sz3" and s in legacy:
                value += " " + legacy[s]
            if len(reg.candidates(s)) > 1:
                value = f"<strong>{value}</strong>"
            matches.append(value)
        versions.append("<td>"+(" / ".join(matches) or "—")+"</td>")
    state = "absent"
    active = "—"
    if uid in reg.slots:
        state = "direct"
        active = f"{reg.slots.index(uid):02}"
        all_slots.add(str(reg.slots.index(uid)))
    elif uid in reg.endpoints:
        parent,k4 = reg.endpoints[uid]
        state = "endpoint"
        active = f"{reg.slots.index(parent):02} · K4={k4}"
        all_slots.add(str(reg.slots.index(parent)))
    knobs = " · ".join(play[uid]["K"+str(i)] for i in range(1,5)) if uid in reg.slots else ""
    refs = '<br>'.join(escape(c+" "+labels[c]) for c in r["ctis"].split()) or "—"
    tags = " ".join([state, "old" if r["source"] in {"故宫", "河南博物院", "洛庄汉墓", "国家民委", "凉州乐舞"} else "",
                     "conflict" if any(len(reg.candidates(int(s))) > 1 for s in all_slots) else ""])
    rows.append(f"""<tr data-tags="{tags}" data-slots="{' '.join(sorted(all_slots))}"
    data-family="{escape(r['family'])}" data-bayin="{escape(r['bayin'])}" data-dsp="{escape(r['dsp'])}"
    data-key="{escape(r['key']+' '+r['factory']+' '+r['source'])}">
    <td>{uid:04}</td><th scope="row">{escape(r['name'])}<small>{escape(r['family'])} · {escape(r['subfamily'])} · {escape(r['source'])}</small><small>{escape(knobs)}</small></th>
    <td>{escape(r['bayin'])}</td><td>{escape(r['dsp'])}</td>
    <td class="{state}">{active}</td>{''.join(versions)}<td>{refs}</td></tr>""")

template = (reg.REG/"catalog.html.in").read_text()
for key, values in [("family", reg.families), ("bayin", reg.bayin),
                    ("dsp", dict.fromkeys(r["dsp"] for r in reg.catalog))]:
    options = "".join(f"<option>{escape(v)}</option>" for v in values if any(r[key] == v for r in reg.catalog))
    template = template.replace(f"<!--{key}-->", options)
(reg.DOC/"乐器索引.html").write_text(template.replace("<!--table-->", "\n".join(rows)))
