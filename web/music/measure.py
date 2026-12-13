"""Measure performance gestures from the same 20 ms spectral frames as the score."""
import json
from pathlib import Path
import numpy as np
from scipy.signal import find_peaks
from list import out

def strength(y, low, high):
    # Only accept periodic modulation if it spans roughly two cycles.
    if len(y)<12:return 0,0
    t=np.arange(len(y))/50
    y=y-np.polyval(np.polyfit(t,y,1),t)
    window=np.hanning(len(y))
    freq=np.arange(max(low,85/len(y)),high+.01,.25)
    if not len(freq):return 0,0
    a=2*np.abs(np.exp(-2j*np.pi*freq[:,None]*t)@(window*y))/window.sum()
    k=a.argmax()
    if a[k]<.72*np.std(y):return 0,0
    return a[k],freq[k]

def measure(row):
    z=np.load(out/(row['key']+'.npz'))
    assert str(z['source']).endswith(row['source'])
    bands=z['bands'].astype(float)
    hz=z['hz'].astype(float)
    mag=z['amp'].astype(float)
    energy=np.linalg.norm(bands,axis=1)
    scale=np.quantile(energy,.85)+1e-7
    high=np.linalg.norm(bands[:,4:],axis=1)/(energy+1e-7)
    onset=np.maximum(0,np.diff(np.log(.04+bands/(np.quantile(bands,.9,axis=0)+1e-6)),axis=0,prepend=0)).sum(axis=1)
    onset/=np.quantile(onset,.97)+1e-6
    bright=np.log(.015+high)
    beat=60/row['bpm']/2**row['division']
    tick=beat*50/16
    first=(row['start']-.05)*50
    start=max(0,round(first))
    end=min(len(hz),round(first+row['steps']*beat*50))
    region=bright[start:end]
    center=np.median(region)
    spread=max(.30,np.std(region))
    samples=[]
    for time,note,vel,duration in row['events']:
        a=min(len(hz)-1,max(0,round(first+time*tick)))
        b=min(len(hz),max(a+3,round(first+(time+duration)*tick)))
        head=slice(max(0,a-1),min(b,a+4))
        # Track a fundamental and matching overtones in cents relative to
        # each scored pitch. Reject unrelated peaks and low confidence frames.
        f=440*2**((note-69)/12)
        ratio=hz[a:b]/f
        harm=np.clip(np.rint(ratio),1,6)
        cents=1200*np.log2(np.maximum(ratio,.0001)/harm)
        weights=mag[a:b]*np.exp(-(cents/94)**2)/harm
        peak=weights.max(axis=1)
        c=cents[np.arange(b-a),weights.argmax(axis=1)]
        good=(peak>.14*mag[a:b,0])&(np.abs(c)<110)
        c=np.interp(np.arange(len(c)),np.where(good)[0],c[good]) if good.any() else np.zeros_like(c)
        bend=vib=0
        if len(c)>=6 and np.mean(good)>.59:
            bend=max(0,np.median(c[3:8])-np.median(c[:2]))
            vib,_=strength(c[2:],4,8)
        # Fast amplitude pulses suggest repeated excitation within a held
        # note. Separate written notes are already retriggered by the sequencer.
        env=energy[a:b]/scale
        pulse,rate=strength(np.log(.05+env),7,16)
        attacks=len(find_peaks(onset[a:b],height=.34,prominence=.23,distance=3)[0])
        roll=round(rate*10) if pulse>.105 and attacks>=2 else 0
        rise=np.mean(env[-max(1,len(env)//3):])-np.mean(env[:max(1,len(env)//3)])
        color=(np.mean(bright[head])-center)/spread
        transient=onset[head].max()
        # Support for H2 and the fifth, used only by models with the
        # corresponding harmonic, secondary pipe or chord control.
        def partial(r):
            return np.mean((mag[a:b]*np.exp(-((ratio/r-1)/.025)**2)).max(axis=1)/(mag[a:b,0]+1e-8))
        samples.append([round(np.clip(64+color*26,0,127)),round(min(127,transient*95)),
                        round(min(99,bend)),round(min(65,vib)),roll,round(np.clip(60*rise,-63,63)),
                        round(100*partial(2)),round(100*partial(1.5))])
    return samples

def enrich(rows):
    for r in rows:
        r['expression']=measure(r)
    return rows

if __name__=='__main__':
    path=Path(__file__).with_name('phrases.json')
    rows=enrich(json.loads(path.read_text()))
    path.write_text(json.dumps(rows,ensure_ascii=False).replace('}, {','},\n{')+'\n')
    print(len(rows),'measured performances')
