# SPDX-License-Identifier: AGPL-3.0-only
"""Read the reviewed Traditional Chinese names in hant.tsv."""
import json
import re
from pathlib import Path

# One run of Han characters (U+3400 to U+9FFF), as in language.js.
HAN = re.compile('[㐀-鿿]+')


def load(path=Path(__file__).with_name('hant.tsv')):
    """Return {Simplified run: Traditional run}. A one-column line maps to itself."""
    table = {}
    for number, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        if not line or line.startswith('#'):
            continue
        hans, _, hant = line.partition('\t')
        hant = hant or hans
        if not (HAN.fullmatch(hans) and HAN.fullmatch(hant)) or hans in table:
            raise ValueError(f'{path.name}:{number}: expected a new Han run, a tab and its Traditional form')
        table[hans] = hant
    return table


def check(table, texts, where):
    """Stop the build when a name has a Han run without a reviewed Traditional form."""
    gaps = sorted({run for text in texts for run in HAN.findall(str(text)) if run not in table})
    if gaps:
        raise ValueError(f'Add Traditional forms for {where} to web/hant.tsv: ' + ' '.join(gaps))


def script(table):
    """Return the table as a JSON object for an inline script."""
    return json.dumps(table, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
