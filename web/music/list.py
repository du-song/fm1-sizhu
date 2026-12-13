from pathlib import Path
import re,json
here=Path(__file__).resolve().parent
root=here.parents[1]
out=root/'web/build/music'
items=[]
for row in (here/'SiZhu-repertoire-zh.md').read_text().splitlines():
    if not re.match(r'^\| \d',row): continue
    _,num,name,links,note,_=[v.strip() for v in row.split('|')]
    for title,url in re.findall(r'\[(.*?)\]\((https://[^)]+)\)',links):
        if '示范' in title: continue
        title=title.strip('《》')
        items.append(dict(key='%s-%s'%(num,title),num=int(num),name=name,title=title,url=url))
if __name__=='__main__':
    print(len(items))
    print(' '.join(x['key'] for x in items))
    (out/'items.json').write_text(json.dumps(items,ensure_ascii=False,indent=2))
