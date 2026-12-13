"""Create a browsable index for direct access to each project and its reference."""
from pathlib import Path
import json
here=Path(__file__).resolve().parent
rows=json.loads((here/'library/manifest.json').read_text())
lines=['# 丝竹 · FM-1 名曲选段', '',
       '[曲库与网页模拟器](https://sizhu.rollingcode.org/#projects) · [推荐曲目](SiZhu-repertoire-zh.md) · [制作说明](../README.md)', '',
       f'共 {len(rows)} 个单槽位选段，涵盖 {len({r["title"] for r in rows})} 个曲名、{len({r["num"] for r in rows})} 种乐器。点击曲名试听合成版本。《美丽的梭罗河》选用开头八小节，按谱编配。其余曲目以录音转写为基础，部分弓弦乐选段经手工修订。伴奏、滑音和装饰音可能引起偏差。部分选段采用其他演奏版本。参考时间从视频、试听片段或数据集音频开头计算。','',
       '丝竹采用直接保存 16 位永久乐器编号的 [SZP1](../../doc/SZP1.md)。多乐器工程按轨道顺序列出四个 ID。技法栏列出根据录音特征编配的旋钮变化，参数锁与自动化事件共用 128 条记录。','',
       '| 乐器 | ID | 选段 · Preview | 技法 | 参数锁 / 自动化 | FM-1 | 时长 | 工程 | 参考 |',
       '|---|---|---|---|---|---|---|---|---|']
for row in rows:
    path='https://sizhu.rollingcode.org/music/'+row['stem']
    direct=path+'.szp1.fun'
    url=row['ref']
    t=row['start']
    if 'youtube.com' in url:url+=f'&t={int(t)}s'
    title=row['title']+' · '+row['en']
    ids=row['trackIds']
    instruments=' / '.join(map(str,ids)) if len(set(ids))>1 else str(ids[0])
    techniques='、'.join(row['techniques'])
    source='乐谱' if url.endswith('.pdf') else f'{t:.2f} s'
    lines.append(f"| {row['zhInst']} | {instruments} | [{title}]({path}.mp3) | {techniques} | {row['locks']} / {row['motion']-row['locks']} | {row['code']} | {row['seconds']} s | [SZP1]({direct}) | [{source}]({url}) |")
(here/'SiZhu-Projects.md').write_text('\n'.join(lines)+'\n')
