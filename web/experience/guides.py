from pathlib import Path
from base64 import b64encode
from html import escape
from urllib.parse import urljoin
import re,subprocess,json
root=Path(__file__).parent
voices=[]
river=None  # Set to the verified source directory by the builder.
columns=[
 [
  ('选乐器',0,[('HOME','回演奏页'),('ALGORITHM','选择 T1–T4 声部'),('PRESETS','浏览预设音色'),('EDIT + K2','换当前乐器')]),
  ('演奏与音量',1,[('K1–K4','调当前乐器技法'),('MASTER','总音量'),('GLO + K1–4','分轨音量'),('GLO + 黑键 1–4','分轨静音')]),
  ('录下一句',3,[('轻按 REC','开始或结束录入'),('PLAY','播放或停止乐句'),('SEQ','进入步进编辑'),('ARP','琶音器')]),
  ('分区与八度',2,[('OCT − / +','降低或升高八度'),('GLO + G4','全键盘独奏'),('GLO + A4 / B4','两区或三区'),('GLO + C5','四个声部同台')]),
  ('音色与空间',5,[('FX','进入空间效果'),('SCL','选择音阶'),('ENV','调起音和收音'),('LFO','设周期调制')]),
  ('存取与编排',4,[('SAVE','工程与文件'),('长按 SAVE','撤销上次清除'),('轻按 GLO','进入编排'),('K1–K4','段、轨、序列、次数')])
 ],
 [
  ('起奏与换曲',0,[('PLAY','播放或暂停'),('PRESETS','选曲，下一句换曲'),('SELECT','速度 40–160 BPM'),('MASTER','总音量')]),
  ('演绎与曲式',1,[('REC','重新演绎当前主题'),('长按 REC','与上一版互换'),('SEQ','切换播放方式'),('ALGORITHM','弦歌、长吟、击节')]),
  ('四个旋钮',1,[('K1 · 守意','保留多少母题'),('K2 · 疏密','伴奏的疏密'),('K3 · 变化','旋律变化的幅度'),('K4 · 技法','点染长音，归零关闭')]),
  ('配器与环境',2,[('EDIT','调音量，再按换乐器'),('GLO','回到四个编曲参数'),('ENV','独奏至四重奏'),('FX','无、雨声、泉水、竹林')]),
  ('跟弹与应答',3,[('SCL','开关即兴应答'),('按住 LFO','只听主线'),('OCT − / +','降低或升高八度'),('HOME','全画、速查，长按换语言')]),
  ('收藏与分享',4,[('SAVE','打开八个收藏位'),('OCT − / +','收藏页选位'),('再按 SAVE','短按存，长按读'),('ARP','显示或收起二维码')])
 ]]
def quick(ls):
 name,latin,lead,keys=(('流觞','LiuShang','按 PLAY 听一段，弹两三个音，停一拍听回应。',[('白键','跟弹第一声部'),('黑键 1–5','引子、呈示、变奏、高潮、回归'),('6–9','分轨静音'),('10','合奏'),('11','拂弦')]) if ls else ('丝竹','SiZhu','按住一个琴键，转 K1 听古筝摇指。',[('全键盘','默认 27 键演奏同一声部'),('分区定位','从左数第 9 个白键是 G4'),('录一句','轻按 REC，弹一句，再按 REC')]))
 tag='liu' if ls else 'zhu'
 parts=[]
 for title,idx,items in columns[ls]:
  items=''.join('<div><dt>'+k+'</dt><dd>'+v+'</dd></div>' for k,v in items)
  parts.append(f'<section><h3><button data-read="{tag}-{idx}">{title} <span aria-hidden="true">↘</span></button></h3><dl>{items}</dl></section>')
 footer=''.join(f'<div><b>{a}</b><span>{b}</span></div>' for a,b in keys)
 return f'<div class="cheat {tag}"><div class="sheetHead"><h2>{name} <em>{latin}</em></h2><p>{lead}</p><span>FM-1　·　一页速查</span></div><div class="refGrid">{"".join(parts)}</div><div class="keyBand">{footer}</div></div>'
def render(content,ls):
 raw=subprocess.run(['pandoc','-f','gfm','-t','html5','--wrap=none','--no-highlight'],input=content,text=True,capture_output=True,check=True).stdout
 origin='https://github.com/du-song/fm1-liushang/blob/main/docs/' if ls else 'https://github.com/du-song/fm1-sizhu/blob/main/doc/'
 def href(match):
  to=match[1]
  if to in ('#sim-l','#sim','#sim-demo','#listen','#studio','#install','#guide','#install-l','#engine'):return match[0]
  if to in ('https://sizhu.org/firmware/','https://sizhu.org/zh-hans/firmware/'):return 'href="#install"'
  if to in ('https://sizhu.org/studio/','https://sizhu.org/zh-hans/studio/'):return 'href="#studio"'
  if to in ('https://sizhu.org/catalog/',):return 'href="#engine"'
  if to in ('../dist/Liushang-FM1.html',):return 'href="#sim-l"'
  if to=='arrangement.md':return 'href="#guide-l" data-read="liu-6"'
  if to.startswith('#'):return 'href="#guide" data-section="'+to[1:]+'"'
  if to.startswith('../dist/'):return 'href="https://github.com/du-song/fm1-liushang/raw/refs/heads/main/dist/'+to.split('/')[-1]+'"'
  link=urljoin(origin,to)
  assert link.startswith('https://'),link
  return 'href="'+link+'"'
 raw=re.sub('href="([^"]+)"',href,raw)
 def image(m):
  path=river/'docs'/m[1]
  assert path.suffix=='.png' and path.parent==river/'docs'
  return 'loading="lazy" src="/media/liu-'+path.name+'"'
 raw=re.sub('src="([^"]+)"',image,raw)
 raw=re.sub(' id="([^"]+)"',r' data-heading="\1"',raw)
 raw=raw.replace('<table>','<div class="tableBox"><table>').replace('</table>','</table></div>')
 return raw
def manual_part(title,body,tag,idx):
 return f'<details class="article" id="{tag}-{idx}"><summary>{title}</summary><div class="articleText">{body}</div></details>'
def book(ls, english=False):
 if not ls:
  text=(root/('guide-sizhu.en.md' if english else 'guide-sizhu.md')).read_text()
  models=sorted(voices,key=lambda m:m['slot'])
  grid='<div class="tableBox"><table><thead><tr><th>乐器</th><th>K1</th><th>K2</th><th>K3</th><th>K4</th></tr></thead><tbody>'
  for m in models:
   grid+=f'<tr><td><button class="textlink" data-play-model="{m["id"]}">{m["zh"]}</button></td>'+''.join('<td>'+escape(v)+'</td>' for v in m['knobs'])+'</tr>'
  grid+='</tbody></table></div>'
  chunks=re.split(r'^## (.+)$',text,flags=re.M)[1:]
  parts=[(a,render(b,False).replace('<!-- TECHNIQUES -->',grid)) for a,b in zip(chunks[::2],chunks[1::2])]
 else:
  text=(root/('guide-liushang.en.md' if english else 'guide-liushang.md')).read_text()
  chunks=re.split(r'^## (.+)$',text,flags=re.M)[1:]
  parts=[(a,render(b,True)) for a,b in zip(chunks[::2],chunks[1::2])]
  parts.append(('安装、备份与切回丝竹',render((root/('guide-liu-install.en.md' if english else 'guide-liu-install.md')).read_text(),True)))
 assert len(parts)==8
 tag='liu' if ls else 'zhu'
 articles=''.join(manual_part(title,content,tag,i) for i,(title,content) in enumerate(parts))
 return '<section id="book-'+tag+'" class="guideBook" hidden>'+quick(ls)+'<div class="longRead"><div class="row spread"><h2>手册详解</h2><div class="row"><input type="search" aria-label="查找手册" placeholder="查找按键、乐器或操作"><button class="more" data-expand>全部展开</button></div></div><p class="notFound" hidden>没有找到相关操作。换一个按键名试试。</p>'+articles+'</div></section>'
def manuals(meta, english=False):
 grid='<div class="tableBox"><table><thead><tr><th>织体</th><th>第一声部</th><th>第二声部</th><th>第三声部</th><th>第四声部</th></tr></thead><tbody>'
 for style,parts in zip(meta['styles'],meta['options']):
  grid+='<tr><th>'+style+'</th>'+''.join('<td>'+'、'.join(meta['instruments'][str(n)] for n in notes)+'</td>' for notes in parts)+'</tr>'
 return book(0,english)+book(1,english).replace('<!-- VOICEBANK -->',grid+'</tbody></table></div>')
