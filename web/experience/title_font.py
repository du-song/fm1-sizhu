# SPDX-License-Identifier: AGPL-3.0-only
"""Regenerate the fixed Traditional Chinese headings from LXGW WenKai TC."""
import hashlib
from pathlib import Path
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

# https://github.com/lxgw/LxgwWenKaiTC/blob/main/fonts/TTF/LXGWWenKaiTC-Medium.ttf
source=Path(sys.argv[1])
here=Path(__file__).resolve().parent
if hashlib.sha256(source.read_bytes()).hexdigest()!='e0a1dcda4b58984d1fcd34dbfffacf9a542f006c32f37676f6adf46a405a0042':
    raise ValueError('Expected LXGW WenKai TC Medium 1.531')
font=TTFont(source,recalcTimestamp=False)
chars=set(TTFont(here/'brush.woff').getBestCmap())
chars.update(map(ord,'絲竹流觴即興合奏樂譜聲音合成引擎曲水梅花三弄漁樵問答平沙落雁良宵引箕山秋月塞吟酒狂瀟湘水雲廣陵散普庵咒陽關三疊陽春白雪'))
assert not chars-font.getBestCmap().keys()
options=subset.Options()
options.name_IDs=['*']
sub=subset.Subsetter(options=options)
sub.populate(unicodes=chars)
sub.subset(font)
names=font['name']
for record in list(names.names):
    if record.nameID in (1,3,4,6,16):
        names.setName('SiZhuTitleTC',record.nameID,record.platformID,record.platEncID,record.langID)
names.setName((here/'OFL-LXGWWenKaiTC.txt').read_text(),13,3,1,0x409)
font.flavor='woff'
font.save(here/'title-tc.woff')
