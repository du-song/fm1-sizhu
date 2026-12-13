"""Create a browsable index for direct access to each project and its reference."""
from pathlib import Path
import json
here=Path(__file__).resolve().parent
rows=json.loads((here/'library/manifest.json').read_text())
lines=['# 丝竹 · FM-1 名曲选段', '',
       '[曲库与网页模拟器](https://sizhu.rollingcode.org/#projects) · [名曲选听](https://sizhu.rollingcode.org/#repertoire) · [制作说明](../README.md)', '',
       f'共 {len(rows)} 个选段，每段占用一个工程槽位。《鸭子拌嘴》的慢板和快板可分别安装。点击曲名试听，点击乐谱查看编配依据。多乐器工程按轨道顺序列出乐器 ID。','',
       '| 乐器 | ID | 选段 · Preview | 技法 | 参数锁 / 自动化 | FM-1 | 时长 | 工程 | 参考 |',
       '|---|---|---|---|---|---|---|---|---|']
for row in rows:
    path='https://sizhu.rollingcode.org/music/'+row['stem']
    direct=path+'.szp1.fun'
    url=row['ref']
    title=row['title']+' · '+row['en']
    ids=row['trackIds']
    instruments=' / '.join(map(str,ids)) if len(set(ids))>1 else str(ids[0])
    techniques='、'.join(row['techniques'])
    lines.append(f"| {row['zhInst']} | {instruments} | [{title}]({path}.mp3) | {techniques} | {row['locks']} / {row['motion']-row['locks']} | {row['code']} | {row['seconds']} s | [SZP1]({direct}) | [乐谱]({url}) |")
(here/'SiZhu-Projects.md').write_text('\n'.join(lines)+'\n')
