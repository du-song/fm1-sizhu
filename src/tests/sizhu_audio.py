# SPDX-License-Identifier: GPL-3.0-only
"""Run from project root, after compiling tests/sizhu.c."""
import json, subprocess, wave, tempfile
from pathlib import Path
import numpy as np

slots = len(json.loads(Path('registry/engine.json').read_text())['slots'])

def read(file):
    with wave.open(str(file),'rb') as w:
        assert (w.getframerate(),w.getnchannels(),w.getsampwidth())==(44100,2,2)
        x=np.frombuffer(w.readframes(w.getnframes()),'<i2').astype(float).reshape(-1,2)
        assert np.max(abs(x))<32767 and np.std(x)>20
        return x.mean(axis=1)

def rms(x):
    return np.sqrt(np.mean(x*x))

def cents(x,note):
    ref=440*2**((note-69)/12)
    z=x[1300:27500]
    mag=abs(np.fft.rfft(z*np.hanning(len(z)),262144))
    center=ref*262144/44100
    k=int(center*.94)+np.argmax(mag[int(center*.94):int(center*1.06)])
    a,b,c=mag[k-1:k+2]
    assert b>mag.max()*.1
    return 1200*np.log2((k+.5*(a-c)/(a-2*b))/center)

def harmonic_cents(x,note):
    ref=440*2**((note-69)/12)
    z=x[1300:27500]
    mag=abs(np.fft.rfft(z*np.hanning(len(z)),262144))
    best=None
    for h in range(1,7):
        center=h*ref*262144/44100
        if center*1.03>len(mag)-2: break
        k=int(center*.97)+np.argmax(mag[int(center*.97):int(center*1.03)])
        if best is None or mag[k]>best[0]: best=(mag[k],k,center)
    b,k,center=best
    a,c=mag[k-1],mag[k+1]
    assert b>mag.max()*.1
    return 1200*np.log2((k+.5*(a-c)/(a-2*b+c))/center)

def render(k,file,*args):
    subprocess.run(['build/sz',str(k),str(file),*map(str,args)],check=True)
    return read(file)

with tempfile.TemporaryDirectory() as tmp:
    errors=[]
    for k in [0,1,2,*range(4,27)]:
        for note in (45,60,69,81):
            x=render(k,Path(tmp)/'tone.wav',note)
            errors.append(cents(x,note))
    print('Pitch tests',len(errors),'worst absolute cents',max(map(abs,errors)))
    # The later pitched models and the tuned yunluo. A bowed or low plucked
    # note can have a weak fundamental. Measure the strongest of H1 to H6.
    later=[]
    for k in [*range(32,36),*range(39,42),45,*range(46,50),51]:
        for note in (45,53,60,69,76,81,88):
            x=render(k,Path(tmp)/'tone.wav',note)
            later.append(harmonic_cents(x,note))
    print('Later pitch tests',len(later),'worst absolute cents',max(map(abs,later)))
    assert max(map(abs,later))<5
    drops=[]
    for k in [0,*range(4,14),*range(27,32)]:
        x=render(k,Path(tmp)/'tone.wav',60)
        drops.append(20*np.log10(rms(x[1000:7000])/max(.01,rms(x[-9000:]))))
    print('Held decay dB, early to ~3s',min(drops),max(drops))
    assert max(map(abs,errors))<10 and min(drops)>6
out=Path('build/audio')
out.mkdir(exist_ok=True)
for k in range(slots):
    render(k,out/f'{k:02}.wav')
render(-1,out/'Moon-Gate.wav')

# The kit uses fixed pitches in pad order. Check strong early modes rather
# than fitting a single F0 to an inharmonic gong or cymbal.
kit = read(out / '03.wav')
for ms, expected in [(0, 68), (710, 1855), (1150, 664), (1600, 613), (2870, 2369)]:
    a = int(ms * 44.1)
    z = kit[a:a + 2650]
    fft = abs(np.fft.rfft(z * np.hanning(len(z)), 65536))
    peak = np.argmax(fft) * 44100 / 65536
    print('Kit strike', ms, 'ms, strongest mode', round(peak), 'Hz')
    assert abs(peak - expected) < max(10, 0.045 * expected)
# Check the three pitched lead sounds in representative registers.
# D5, velocity 110: H2/H1 and H3/H1 medians from 41 annotated D5s
# in the CCOM train set. Keep the same tolerance for all three leads.
for index, note, ratios in [(0, 67, (.34, .22)), (1, 74, (.275, .498)), (2, 93, (.10, .08))]:
    with tempfile.TemporaryDirectory() as tmp:
        x = render(index, Path(tmp) / 'tone.wav', note)
    y = x[1200:17300]
    spectrum = abs(np.fft.rfft(y * np.hanning(len(y)), 65536))
    k = 440 * 2 ** ((note - 69) / 12) * 65536 / 44100
    h = [max(spectrum[round(j*k)-20:round(j*k)+21]) for j in (1, 2, 3)]
    rel = np.array(h[1:]) / h[0]
    print('Harmonics 2, 3 relative to fundamental', index, rel)
    assert max(abs(rel - ratios)) < .18

# Check register-specific tone changes on dry plucks. These loose bounds
# distinguish the new cycles from the published SZ41 bank.
with tempfile.TemporaryDirectory() as tmp:
    def partials(index, note, start):
        x = render(index, Path(tmp)/'pluck.wav', note)
        spectrum = abs(np.fft.rfft(x[start:start+8820] * np.hanning(8820), 44100))
        f0 = 440 * 2 ** ((note-69)/12)
        return [max(spectrum[round(i*f0)-12:round(i*f0)+13]) for i in range(1,10)]

    zheng = partials(0, 57, 13000)  # A3, upper modes persist after the attack
    assert .05 < zheng[8]/zheng[1] < .14
    qin = partials(4, 45, 13000)    # A2, wound string still carries H4 through H6
    assert min(qin[3:6]) > .30 * qin[2]
    pipa = partials(5, 76, 1000)    # E5, fundamental leads the upper course
    assert .12 < pipa[2]/pipa[0] < .40
print('Guzheng, guqin and pipa register checks passed')

# Compare like-for-like held notes. A roll must remain energized late in
# the note. A harmonic reduces upper partials. Slides approach from below.
def peak(x,ms,f0,lo=.76,hi=1.18):
    start=round(ms*44.1)
    y=x[start:start+2304]
    mag=abs(np.fft.rfft(y*np.hanning(len(y)),44100))
    left=int(f0*lo)
    return left+np.argmax(mag[left:int(f0*hi)])
with tempfile.TemporaryDirectory() as tmp:
    def hold(k,t=0,g=0,v=0):
        return render(k,Path(tmp)/'held.wav',69,t,g,v)
    for k in [0,5]:
        plain=hold(k)
        rolled=hold(k,104)
        assert rms(rolled[100000:120000])>rms(plain[100000:120000])*2
        assert rms(hold(k,104,127)[100000:120000])>rms(plain[100000:120000])*2
    for k in [0,4]:
        def upper(x):
            y=abs(np.fft.rfft(x[900:9000]*np.hanning(8100),44100))
            return np.linalg.norm(y[700:])/np.linalg.norm(y[380:500])
        assert upper(hold(k,0,127))<upper(hold(k))*.55
    for k,t,g in [(4,127,0),(1,0,127)]:
        x=hold(k,t,g)
        print('Slide',k,peak(x,22,440),peak(x,450,440))
        assert peak(x,22,440)<422 and abs(peak(x,450,440)-440)<8
    trill=hold(26,0,127)
    tr=[int(peak(trill,ms,440)) for ms in (120,185,245,320,380,470,550)]
    print('Bawu',tr)
    assert max(tr)>477 and min(tr)<454
    sweep=hold(5,0,127)
    y=abs(np.fft.rfft(sweep[2800:10800]*np.hanning(8000),44100))
    assert min(max(y[n-7:n+8]) for n in [587,659])>y.max()*.012
    assert np.std(hold(1,0,0,100)-hold(1))>200
print('Technique audio checks passed')

# Every PLAY knob must affect the rendered sound with all other controls equal.
# K1/K2/K3/K4 map to arguments 0/2/3/1 of the host probe.
with tempfile.TemporaryDirectory() as tmp:
    def test_sound(i,values):
        return render(i,Path(tmp)/'case.wav',65,*values)
    for i in range(slots):
        normal=test_sound(i,[0,0,0,0])
        for j in range(4):
            args=[0]*4
            args[j]=127
            altered=test_sound(i,args)
            assert np.max(abs(normal-altered))>5,(i,j)
    for k in [2,6]:
        a,b,c=[test_sound(k,[0,g,0,0]) for g in [0,64,127]]
        assert all(rms(x-y)>15 for x,y in ((a,b),(b,c),(a,c)))
        assert rms(b)>min(rms(a),rms(c))*.4
print(slots*4,'PLAY settings and both family blends passed')
