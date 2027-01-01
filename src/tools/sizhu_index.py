# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Validate the SiZhu registry, generate the firmware header or check one SZP1 project."""
import argparse
from pathlib import Path

from sizhu_registry import (validate, check_models, make_header,
                            slots, names, endpoints)
from szp1 import validate_project


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--header", type=Path)
    p.add_argument("project", nargs="?", type=Path)
    args = p.parse_args()
    try:
        validate()
        if args.header:
            check_models()
            args.header.write_text(make_header())
        elif args.project:
            report = validate_project(args.project.read_bytes())
            print("\n".join(report) or "无 SiZhu 轨")
        else:
            print(f"{len(names)} 个索引项，{len(slots)} 个本地模型，{len(endpoints)} 个端点")
    except (OSError, ValueError) as e:
        p.error(str(e))


if __name__ == "__main__":
    main()
