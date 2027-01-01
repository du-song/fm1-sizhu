# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Refresh the instrument controls table in the playing guide."""
import sizhu_registry as reg

reg.validate()
reg.check_models()
play = {int(r["id"]): r for r in reg.rows("play.csv")}
reg.check(set(reg.slots) <= play.keys(), "missing instrument controls")
guide = reg.DOC / "USAGE.md"
before, rest = guide.read_text().split("<!-- PLAY TABLE -->")
after = rest.split("<!-- END PLAY TABLE -->")[1]
table = ["| ID | INST | Instrument | K1 | K2 | K3 | K4 | Listening cue |", "|---|---|---|---|---|---|---|---|"]
for slot, uid in enumerate(reg.slots):
    entry = play[uid]
    fields = [str(uid), f"{slot:02}", reg.names[uid] + " " + entry["en"]]
    fields += [entry[k] for k in ("K1","K2","K3","K4","cue")]
    table.append("| " + " | ".join(fields) + " |")
guide.write_text(before+"<!-- PLAY TABLE -->\n"+"\n".join(table)+"\n<!-- END PLAY TABLE -->"+after)
