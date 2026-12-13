"""Translate measured gestures into bounded, instrument-specific SiZhu motion."""
import sys
from list import root,out
import subprocess
sys.path.insert(0,str(root/'web'))
from target import source,target
sys.path.insert(0,str(source/'tools'))
import sizhu_registry as reg
import szp1

reg.validate()
reg.check_models()
assert reg.make_header()==(reg.ROOT/'firmware/src/sizhu_index.h').read_text()
controls={int(r['id']):[r[f'K{i}'] for i in range(1,5)] for r in reg.rows('play.csv')}
assert set(controls)==set(reg.slots)
by_name={reg.names[uid]:uid for uid in reg.slots}

# Query the engine for each preset's starting position, tone and decay.
patches={}
for line in subprocess.check_output([str(out/'pack'),'--patches'],text=True).splitlines():
    uid,*patch=map(int,line.split())
    patches[uid]=patch
assert set(patches)==set(controls)

def track_ids(row):
    # The guide number is a display position. Resolve by registered name.
    name=row['name']
    parts={'打击乐组':['打击乐组','大鼓','大锣','钹'],
           '板鼓':['板鼓','板鼓','大锣','小锣'],
           '大锣':['大锣','板鼓','钹','小锣'],
           '小锣':['小锣','板鼓','小锣','南梆子'],
           '南梆子':['南梆子','板鼓','南梆子','板鼓']}
    return [by_name[key] for key in parts.get(name,[name]*4)]

def motions(row,ids,played):
    # K1..4 correspond to E4..7. P_E0 (instrument) must never be modulated.
    assert len(played)==len(row['events'])==len(row['expression'])
    candidates=[]
    def add(priority,ctrl,value,span=1,lock=True):
        value=max(0,min(127,round(value)))
        records=[(lane,s,ctrl,value,int(lock)) for s in range(j,j+min(span,held))]
        candidates.append((priority,records))
    sec=60/row['bpm']/2**row['division']/16
    for ix,((lane,j,held),evt,x) in enumerate(zip(played,row['events'],row['expression'])):
        time,p,v,duration=evt
        bright,attack,bend,vib,pulse,swell,h2,fifth=x
        k1,k2,k3,k4=controls[ids[lane]]
        position,tone,ring=patches[ids[lane]]
        length=duration*sec
        gap=(row['events'][ix+1][0]-time)*sec if ix+1<len(played) else 1
        prev=row['events'][ix-1] if ix else None
        connected=prev and (time-prev[0]-prev[3])*sec<.072
        up=connected and 0<p-prev[1]<=4
        # One primary control per note. Secondary gestures and sustained
        # changes compete as complete units for the remaining 128-record pool.
        if k3=='击力':
            add(110,6,22+.55*v+.23*attack)
            add(64+abs(bright-64)*.62,5,(bright-23)*.91)
            if gap<.16 or swell<-15:add(57+attack*.14,7,16+max(0,.16-gap)*290-swell*.4)
        elif k3=='弓压':
            add(110,6,27+.39*v+.27*(bright-44)+.13*attack)
            if held>1 and abs(swell)>8:
                j+=1;held-=1
                add(67,6,30+.4*v+.55*swell,held)
                j-=1;held+=1
        elif k1=='吐音':
            # Tonguing in this DSP reattacks a held note periodically.
            # Shape individual attacks with a tone or air lock instead.
            if k3=='气声':add(110,6,18+.55*bright+.19*attack)
            else:add(110,2,tone+.23*(v-87)+.39*(bright-64)+.12*(attack-65))
            if k3=='花舌' and pulse and bright>74 and length>.26:
                add(91,6,22+.32*bright,held)
            if k3=='副管' and fifth>24 and length>.18:add(84,6,.66*fifth,held)
            if k4=='和音' and fifth>26 and length>.15:add(86,7,.78*fifth,held)
            if k4 in ('颤音','震音') and (vib>=11 or pulse) and length>.24:
                add(84,7,12+.64*vib+.17*pulse,held)
        elif k3=='按弦':
            add(110,6,14+.3*attack+.37*v-.38*h2)
        elif k3 in ('弹挑','拨弦','闷音','反竹'):
            if k3=='闷音':value=7+max(0,.26-length)*231+max(0,-swell)*.3
            elif k3=='反竹':value=9+.36*(127-bright)+max(0,60-attack)*.4
            else:value=17+.37*attack+.43*bright
            add(110,6,value)
        else:
            add(110,1,position+.55*(bright-64)-.17*(attack-65))
            if k4=='扫弦' and attack>103 and bright>72 and (v>=96 or attack+bright>=188):
                add(91,7,27+.42*(attack-70))
            if k3=='刮奏' and v>108 and attack>108 and bright>88 and length>.19:
                add(89,6,76)
            if k3=='绞弦' and attack>95 and bright>86 and h2>60:
                add(83,6,18+.31*bright)
        if k2 in ('揉弦','吟猱','气震音','颤竹') and length>=.13:
            depth=min(86,7+vib*1.65+min(length,.8)*22)
            if k2=='颤竹':depth=15+.35*bright
            if held>1 and length>.32:
                # Let the attack speak before the finger or air pulse develops.
                j+=1;held-=1
                add(78+min(vib,20),5,depth,held)
                j-=1;held+=1
            else:add(62+min(vib,24),5,depth)
        if '滑音' in (k1,k3,k4) and length>.09 and (bend>=13 or up):
            # Firmware slides approach from below. Avoid scooping every note.
            ctrl=4+controls[ids[lane]].index('滑音')
            add(88+min(10,bend/3),ctrl,min(63,5+.63*bend+(9 if up else 0)))
        if k4=='泛音' and h2>58 and length>.12:
            add(83,7,12+.71*(h2-45),held)
        if k4=='止音' and k3!='击力' and (gap<.2 or swell<-14):
            add(77,7,15+max(0,.2-gap)*186+.48*max(0,-swell))
        if pulse and k1 in ('摇指','轮指','轮音','滚奏','颤弓','吐音') and length>.24:
            # Invert the engine's sample period. Avoid doubling written attacks.
            period=441000/pulse
            roll=(8010-period)/46 if ids[lane]==2 else (8890-period)/51
            if k1 not in ('颤弓','吐音') or (pulse>=90 and attack>53):
                add(94,4,min(110,max(28,roll)),held)
        # Carry tone across subsequent notes. The loop resets motion each pass.
        if k1!='吐音' and (j==0 or abs(bright-64)>22):
            add(55+abs(bright-64)*.32,2,tone+.42*(bright-64)+.13*(v-90),lock=False)
        if ix==0 or (length>.27 and abs(swell)>8):
            add(101 if ix==0 else 58,3,ring+.57*swell,lock=False)
    used={}
    for _,block in sorted(candidates,key=lambda pair:-pair[0]):
        if len(used)+len(block)>128:continue
        if any(r[:3] in used for r in block):continue
        for r in block:used[r[:3]]=r
    return sorted(used.values())
