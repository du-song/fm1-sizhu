"""Build only the reviewed projects and previews listed in published.json."""
from pathlib import Path
import re,json,math,sys,subprocess,hashlib,wave,array,statistics
from concurrent.futures import ThreadPoolExecutor
from tempfile import TemporaryDirectory
from list import root,out,items
from bowed import SOLOS,solo
from performance import reg,track_ids,motions,controls,target,szp1
here=Path(__file__).resolve().parent
verify='--verify' in sys.argv
dest=here/'library'
dest.mkdir(parents=True,exist_ok=True)
fields=[tuple(s.split('|')) for s in (here/'names.txt').read_text().splitlines()]
titles={zh:(code,en) for zh,code,en in fields}
instrument=['','Guzheng','Erhu','Dizi','Percussion','Guqin','Pipa','Ruan','Liuqin','Sanxian','Yueqin','Konghou','Yangqin','Bianzhong','Bianqing','Gaohu','Zhonghu','Banhu','Jinghu','Xiao','Dongdi','Xun','Panpipes','Sheng','Suona','Guanzi','Hulusi','Bawu','Dagu','Bangu','Woodblock','Large gong','Cymbals','Duxianqin','Bass rawap','Small bili','Bass sheng','Paired bells','Nanbangzi','Paigu','Morin khuur','Zhuihu','Lusheng','Tanggu','Small gong','Hand drum','Yunluo','Dahu','Folk rawap','Yehu','Erxian','Small cymbals','Alto sheng','Kouxian','Khoomei']
drums={4,28,29,31,38,39,43,44,45,46,51}
duplicates={t for t in titles if sum(e['title']==t for e in items)>1}
def family(i):
 if i in drums or i in (13,14):return 'Percussion'
 if i in (2,15,16,17,18,40,41,47,49,50):return 'Bowed'
 if i in (1,5,6,7,8,9,10,11,12,33,34,48,53):return 'Strings'
 return 'Winds'
def measured(d,ids,gates):
 i=d['num'];n=d['steps'];hit=i in drums
 # Separate bow lengths and grace notes over four voices to keep sub-step timing.
 lanes=[[[0,0,0,0] for _ in range(64)] for _ in range(4)]
 played=[]
 pitches=[e[1] for e in d['events']]
 mid=statistics.median(pitches)
 # Tune percussion registers separately. Keep the relative head pitches.
 transpose=-12 if i in (34,36) and mid>58 else 0
 for time,p,v,duration in d['events']:
  j=(time+8)//16
  if j>=n:continue
  shift=time-j*16
  if hit:
   if i==4:lane=0 if p<mid+1 else 2 if p<mid+4 else 3
   elif i in (31,44,29,38):lane=0 if p>=mid else 1
   else:lane=0 if v>95 else 1
  else:lane=2 if duration<=6 else 1 if duration<13 else 0
  lane=next((k for k in dict.fromkeys([lane,3,1,0,2]) if lanes[k][j][0]==0),None)
  if lane is None:continue
  if hit:
   which=ids[lane]
   rootNote={162:39,166:83,190:52,210:68,226:77,167:54,163:48,191:79,169:63}.get(which,55)
   note=(60 if p<mid-2 else 61) if which==248 else round(rootNote+(p-mid)*(.95 if i==39 else .44))
   v=min(117,v)
  else:
   note=p+transpose
   if i==14 and d['title']=='竹枝词':note-=12
  lanes[lane][j]=[note,v,shift,0]
  ties=0
  if not hit:
   ties=max(0,round((duration+shift)/16-gates[lane]/128))
   for step in range(j+1,min(n,j+ties+1)):lanes[lane][step]=[-1,0,0,0]
  played.append((lane,j,min(n-j,ties+1)))
 assert sum(a[0]>0 for lane in lanes for a in lane)==len(d['events']),d['key']
 return lanes,motions(d,ids,played)

def parameter(ctrl):
 # Control zero uses the pitch LFO instead of a SiZhu patch parameter.
 return 106+ctrl if ctrl else 13

def arrange(d):
 i=d['num'];n=d['steps'];title=d['title'];hit=i in drums
 gates=[121,84,42,105] if not hit else [89,75,97,81]
 ids=track_ids(d)
 color={3:127 if title in ['姑苏行','牧笛','鹧鸪飞','梅花三弄'] else 0,7:127 if title in ['花下醉','阳关三叠'] else 0}.get(i,-1)
 bowed=d['key'] in SOLOS
 if bowed:
  lead,records=solo(d)
  lanes=[lead]+[[[0,0,0,0] for _ in range(64)] for _ in range(3)]
  gates[0]=120
 else:
  lanes,records=measured(d,ids,gates)
 fields=[d['bpm'],d['division'],n,int(bowed)]
 for k,lane in enumerate(lanes):
  fields.extend([ids[k],(97 if not hit else 87)-[0,1,4,2][k],[0,-4,4,1][k],gates[k],12 if hit else 21,color])
  for evt in lane:fields.extend(evt)
 return fields,ids,records

def ensemble(d):
 # Written parts preserve the counterpoint and paired notes of the ruan.
 ids=[]; fields=[d['bpm'],d['division'],d['steps'],0]
 for part in d['tracks']:
  ids.append(part['id'])
  fields.extend(part[k] for k in ('id','level','pan','gate','verb','color','attack','release'))
  # A saved ring value takes precedence over later preset changes.
  fields.append(part.get('ring',-1))
  lane=[[0,0,0,0,0] for _ in range(64)]
  for start,length,velocity,nudge,pitch,*second in part['notes']:
   assert len(second)<=1 and all(1<=v<=127 for v in [pitch,*second])
   end=start+length
   assert 0<=start<end<=d['steps'] and not any(x[0] for x in lane[start:end])
   lane[start]=[pitch,velocity,nudge,0,second[0] if second else 0]
   for k in range(start+1,end):lane[k]=[-1,0,0,0,0]
  for event in lane:fields.extend(event)
 records=d['motion']
 return fields,ids,records

def waveform(samples):
 bars=[]
 for a in range(52):
  segment=samples[a*len(samples)//52:(a+1)*len(samples)//52:12]
  bars.append(math.sqrt(sum(s*s for s in segment)/len(segment)))
 return [max(2,round(28*(v/max(bars))**.87)) for v in bars]

def reviewed_motion(direct,ids):
 # A marked record stores an instrument ID in place of the parameter and value.
 # Resolve each control against the instrument sounding on that particular step.
 marks=int.from_bytes(direct[szp1.DIRECT:szp1.LOCK],'little')
 locks=int.from_bytes(direct[szp1.LOCK:szp1.REV],'little')
 changes={}
 records=[]
 for k in range(direct[szp1.MOTION]):
  pos=szp1.MOTION+4+3*k
  place,param,value=direct[pos:pos+3]
  if marks>>k&1:
   locked=locks>>k&1
   changes[place]=(szp1.U16.unpack_from(direct,pos+1)[0],locked)
   records.append((place,0,0,locked))
  else:
   records.append((place,(param&127)-szp1.E0,value,param>>7))
 active={}
 for t,uid in enumerate(ids):
  for step in range(64):
   place=t*64+step
   active[place],locked=changes.get(place,(uid,0))
   if not locked:uid=active[place]
 techniques=sorted({controls[active[p]][c-4] for p,c,v,_ in records if c>=4 and v})
 return techniques,len(records),sum(r[3] for r in records)

def encode_preview(stem,fade):
 raw=out/(stem+'.f32')
 wav=out/(stem+'.wav')
 def ff(*args):
  return subprocess.run(['ffmpeg','-hide_banner','-nostats','-y',*args],check=True,stderr=subprocess.PIPE,text=True).stderr
 ff('-f','f32le','-ar','44100','-ac','1','-i',raw,'-c:a','pcm_s24le',wav)
 report=ff('-i',wav,'-af','ebur128=peak=true:framelog=verbose','-f','null','-')
 loud,peak=map(float,re.findall(r'(?:I:|Peak:)\s+([-\d.]+)',report.split('Summary:')[-1]))
 gain=min(-20-loud,-1-peak)
 samples=array.array('f',raw.read_bytes())
 sec=len(samples)/44100
 ff('-i',wav,'-af',f'volume={gain:.2f}dB,afade=t=out:st={sec-fade}:d={fade}','-c:a','libmp3lame','-b:a','192k',dest/(stem+'.mp3'))
 return samples

def render_audio(project,raw,channel='mono'):
 subprocess.run(['node',here/'preview.cjs',project,raw,channel],check=True)

def performance_audio(row,by_stem):
 # Reuse the studio previews. The other parts are only inputs to the complete recording.
 files=row['performance']
 assert row['file'] in files and len(files)>1 and 'parts' not in row
 published={r['file']:r for r in by_stem.values()}
 with TemporaryDirectory(dir=out) as tmp:
  for file in files:
   assert re.fullmatch(r'editions/[a-z0-9]+\.szp1\.fun',file)
   if file in published:
    part=published[file]
    assert part['num']==row['num'] and part['ref']==row['ref']
    yield out/(part['stem']+'.f32')
   else:
    project=here/file
    szp1.validate_project(project.read_bytes())
    raw=Path(tmp)/'part.f32'
    render_audio(project,raw)
    yield raw

def continuous_preview(row,by_stem):
 # Join uncompressed simulator output before matching loudness, so dynamics
 # carry across slot boundaries. De-click each splice without adding silence.
 if 'performance' in row:
  parts=row['performance']
  inputs=performance_audio(row,by_stem)
 else:
  parts=row['parts']
  assert parts[0]==row['stem'] and len(set(parts))==len(parts)>1
  for stem in parts:
   part=by_stem[stem]
   assert part['num']==row['num'] and part['ref']==row['ref'] and part['file'].endswith('.szp1.fun')
  inputs=(out/(stem+'.f32') for stem in parts)
 name=row['stem']+'-full'
 with (out/(name+'.f32')).open('wb') as joined:
  for i,raw in enumerate(inputs):
   samples=array.array('f',raw.read_bytes())
   for j in range(220):
    if i:samples[j]*=j/220
    if i+1<len(parts):samples[-j-1]*=j/220
   samples.tofile(joined)
 encode_preview(name,.06)

def reviewed(row):
 # The project that passed listening review is the source of both downloads and audio.
 stem=row['stem']
 project=here/row['file']
 direct=project.read_bytes()
 szp1.validate_project(direct)
 (dest/(stem+'.szp1.fun')).write_bytes(direct)
 ids=[szp1.U16.unpack_from(direct,szp1.IDS+4*t)[0] for t in range(4)]
 techniques,count,locks=reviewed_motion(direct,ids)
 raw=out/(stem+'.f32')
 render_audio(project,raw,row.get('channel','mono'))
 samples=encode_preview(stem,row.get('fade',.06))
 bpm=szp1.U16.unpack_from(direct,8)[0]
 steps=direct[97]-64
 sec=len(samples)/44100
 code=direct[3824:3836].rstrip(bytes(1)).decode('ascii')
 i=row['num']
 return dict(engine=target,trackIds=ids,techniques=techniques,motion=count,locks=locks,
             stem=stem,title=row['title'],group=family(i),en=row['en'],code=code,num=i,inst=instrument[i],
             zhInst=reg.names[ids[0]],bpm=bpm,steps=steps,
             bars=waveform(samples),seconds=round(sec),ref=row['ref'],start=0,szp1Sha=hashlib.sha256(direct).hexdigest())

def generate(pair):
 idx,d=pair;i=d['num'];key=d['key'];title=d['title']
 code,en=titles[title]
 code=code[:12].strip() if title not in duplicates else code[:9].strip()+' '+str(i).zfill(2)
 stem=f'{idx:03}'
 wav=out/(stem+'.wav')
 fun=dest/(stem+'.szp1.fun')
 cmd=[str(out/'pack'),code,str(fun),str(wav)]
 if 'tracks' in d:
  cmd.append('--ensemble')
  fields,ids,records=ensemble(d)
 else:
  fields,ids,records=arrange(d)
 fields.append(len(records))
 for lane,step,ctrl,value,lock in records:
  fields.extend([lane,step,parameter(ctrl),value,lock])
 subprocess.run(cmd,input=' '.join(map(str,fields)),text=True,check=True)
 direct=fun.read_bytes()
 szp1.validate_project(direct)
 assert direct[2920]==len(records)
 assert all(direct[2924+3*k:2927+3*k]==bytes([lane*64+step,parameter(ctrl)+128*lock,value])
            for k,(lane,step,ctrl,value,lock) in enumerate(records))
 with wave.open(str(wav)) as f:
  samples=array.array('h',f.readframes(f.getnframes()))
  sec=f.getnframes()/f.getframerate()
 peak=max(max(samples),-min(samples))
 rms=math.sqrt(sum(s*s for s in samples[::16])/(len(samples)//16))
 assert peak>150 and rms>12,(key,peak,rms)
 bars=waveform(samples)
 gain=min(29000/peak,3650/rms)
 subprocess.run(['ffmpeg','-loglevel','error','-y','-i',str(wav),'-af',f'volume={gain:.4f},afade=t=out:st={sec-.055:.4f}:d=0.055','-ac','1','-ar','32000','-b:a','64k',str(dest/(stem+'.mp3'))],check=True)
 print(key,code,round(sec,2),peak,int(rms),flush=True)
 ref=d['source']
 assert ref.startswith('https://')
 techniques=sorted({controls[ids[lane]][ctrl-4] for lane,_,ctrl,_,_ in records if ctrl>=4})
 assert techniques, key
 return dict(engine=target,trackIds=ids,techniques=techniques,motion=len(records),locks=sum(r[4] for r in records),stem=stem,title=title,group=family(i),en=en,code=code,num=i,inst=instrument[i],zhInst=d['name'],bpm=d['bpm'],steps=d['steps'],bars=bars,seconds=round(sec),ref=ref,start=d['start'],szp1Sha=hashlib.sha256(direct).hexdigest())

def publish(row):
 if row['file'].endswith('.szp1.fun'):
  return reviewed(row)
 score=json.loads((here/row['file']).read_text())
 entry=next(e for e in items if e['key']==score['key'])
 assert (entry['num'],entry['title'],entry['url'])==(row['num'],row['title'],row['ref'])
 return generate((int(row['stem']),dict(entry,**score,source=row['ref'],start=0)))

if __name__=='__main__':
 rows=json.loads((here/'published.json').read_text())
 assert rows and len({r['stem'] for r in rows})==len(rows)
 assert all(re.fullmatch(r'[0-9]{3}',r['stem']) for r in rows)
 with ThreadPoolExecutor(5) as pool:records=list(pool.map(publish,rows))
 for key in ['code','szp1Sha']:assert len(set(d[key] for d in records))==len(records),key
 by_stem={r['stem']:r for r in rows}
 for row in rows:
  if 'parts' in row or 'performance' in row:continuous_preview(row,by_stem)
 manifest=dest/'manifest.json'
 if verify:
  expected=json.loads(manifest.read_text())
  if len(records)!=len(expected):
   raise ValueError('Score count differs from the checked-in manifest')
  for actual,saved in zip(records,expected):
   # Waveform heights are rounded from host DSP output and can vary by compiler.
   for field in saved.keys() | actual.keys():
    if field!='bars' and actual.get(field)!=saved.get(field):
     raise ValueError(f"Project {actual['stem']} differs from manifest in {field}")
  print('Verified',len(records),'project hashes and rendered previews')
 else:
  manifest.write_text(json.dumps(records,ensure_ascii=False).replace('}, {','},\n{')+'\n')
