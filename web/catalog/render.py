# SPDX-License-Identifier: GPL-3.0-only
"""Render the searchable instrument catalog for the installer site."""
from html import escape
from pathlib import Path

import sizhu_registry as reg


def render_catalog():
    labels = {r["code"]: r["label"] for r in reg.rows("ctis.csv")}
    play = {int(r["id"]): r for r in reg.rows("play.csv")}
    slots = {uid: i for i, uid in enumerate(reg.slots)}
    reg.check(slots.keys() == play.keys(), "instrument controls differ from engine slots")
    rows = []
    for r in sorted(reg.catalog, key=reg.display_order):
        uid = int(r["id"])
        slot, active, state = "", "—", "absent"
        name = escape(r["name"])
        knobs = ""
        if uid in slots:
            slot = slots[uid]
            active, state = f"{slot:02}", "direct"
            name += " · " + escape(play[uid]["en"])
            knobs = " · ".join(play[uid][f"K{i}"] for i in range(1, 5))
        elif uid in reg.endpoints:
            parent, k4 = reg.endpoints[uid]
            slot = slots[parent]
            active, state = f"{slot:02} · K4={k4}", "endpoint"
        if r["source"] in {"故宫", "河南博物院", "洛庄汉墓", "国家民委", "凉州乐舞"}:
            state += " ancient"
        refs = "<br>".join(escape(c+" "+labels[c]) for c in r["ctis"].split()) or "—"
        rows.append(f"""<tr data-tags="{state}" data-slot="{slot}"
    data-family="{escape(r['family'])}" data-bayin="{escape(r['bayin'])}" data-dsp="{escape(r['dsp'])}"
    data-key="{escape(r['key']+' '+r['factory'])}">
    <td>{uid:04}</td><th scope="row">{name}<small>{escape(r['family'])} · {escape(r['subfamily'])} · {escape(r['source'])}</small><small>{escape(knobs)}</small></th>
    <td>{escape(r['bayin'])}</td><td>{escape(r['dsp'])}</td>
    <td class="{state}">{active}</td><td>{refs}</td></tr>""")

    template = Path(__file__).with_name("index.html.in").read_text()
    template = template.replace("<!--max-slot-->", str(len(slots)-1))
    for key, values in [("family", reg.families), ("bayin", reg.bayin),
                        ("dsp", dict.fromkeys(r["dsp"] for r in reg.catalog))]:
        options = "".join(f"<option>{escape(v)}</option>" for v in values
                          if any(r[key] == v for r in reg.catalog))
        template = template.replace(f"<!--{key}-->", options)
    return template.replace("<!--table-->", "\n".join(rows))
