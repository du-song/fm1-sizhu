# SPDX-License-Identifier: AGPL-3.0-only
"""Regenerate preset and ID tables after intentional registry edits."""
from sizhu_registry import ROOT, generated, validate

if __name__ == '__main__':
    validate()
    for path, text in generated().items():
        (ROOT/path).write_text(text, encoding='utf8')
