# SPDX-License-Identifier: GPL-3.0-only
"""Validate the SiZhu registry, generate the firmware header or migrate one project."""
import argparse
from pathlib import Path

from sizhu_registry import (validate, check_models, make_header, profiles, dizi_choices,
                            slots, names, endpoints)
from szp1 import convert


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--header", type=Path)
    p.add_argument("--from", dest="source", type=int, choices=sorted(profiles), metavar="SZ_VERSION",
                   help="仅用于确认来自丝竹的旧项目，填写最后保存的版本号（1–38）")
    p.add_argument("--dizi", choices=("梆笛", "曲笛"))
    p.add_argument("project", nargs="?", type=Path)
    p.add_argument("-o", "--output", type=Path)
    args = p.parse_args()
    try:
        validate()
        if args.header:
            check_models()
            args.header.write_text(make_header())
        elif args.project:
            data, report = convert(args.project.read_bytes(), args.source,
                                   dizi_choices.get(args.dizi))
            print("\n".join(report) or "无 SiZhu 轨")
            if args.output:
                with args.output.open("xb") as f:
                    f.write(data)
        else:
            print(f"{len(names)} 个索引项，{len(slots)} 个本地模型，{len(endpoints)} 个端点")
    except (OSError, ValueError) as e:
        p.error(str(e))


if __name__ == "__main__":
    main()
