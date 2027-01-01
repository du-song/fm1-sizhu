# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Run from project root, after compiling tests/sizhu.c."""
import json, subprocess, wave, tempfile
from pathlib import Path
import numpy as np
from oral_spectrum import partials as oral_partials

ids = json.loads(Path('registry/engine.json').read_text())['slots']
slots = len(ids)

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
    drops=[]
    for k in [0,*range(4,14),*range(27,32)]:
        x=render(k,Path(tmp)/'tone.wav',60)
        drops.append(20*np.log10(rms(x[1000:7000])/max(.01,rms(x[-9000:]))))
    print('Held decay dB, early to ~3s',min(drops),max(drops))
    assert max(map(abs,errors))<10 and min(drops)>6

# Jinghu. Compare the bridge resonance and the energy between partials
# independently. A brighter EQ alone should not pass both checks.
with tempfile.TemporaryDirectory() as tmp:
    def jinghu(note,pressure):
        x=render(ids.index(42),Path(tmp)/'jinghu.wav',note,0,0,0,pressure,96)
        assert abs(cents(x,note))<10
        x=x[6600:28650]
        power=abs(np.fft.rfft(x*np.hanning(len(x))))**2
        hz=np.fft.rfftfreq(len(x),1/44100)
        h=hz/(440*2**((note-69)/12))
        def level(mask):
            return 10*np.log10(power[mask].sum()/power.sum())
        gap=level((hz>1500)&(hz<12000)&(abs(h-np.rint(h))>.22))
        return gap,level(abs(h-5)<.13),level(abs(h-6)<.13)

    body={}
    for note in [76,81,83,86]:
        light,normal,firm=[jinghu(note,p) for p in [20,70,120]]
        assert -36<normal[0]<-27 and light[0]+3<normal[0]<firm[0]-2
        assert firm[0]<-22 and light[2]<firm[2]
        body[note]=normal
    assert -20<body[81][1]<-14 and -26<body[83][1]<-19
    assert body[81][2]>body[83][2]+6
    print('Jinghu bridge resonance, intonation and bow pressure passed')

# Pluck D2 once. Opening the mouth moves the low focus from H5 to H10,
# then moving the tongue moves just the upper focus from H16 to H30.
with tempfile.TemporaryDirectory() as tmp:
    def reed(force=90, damping=0):
        return render(ids.index(249),Path(tmp)/'reed.wav',38,force,damping,26,16,110,90,127)
    x=reed()
    f0=440*2**((38-69)/12)
    for start, lower, upper in [(0.12,5,16), (0.60,10,16), (1.08,10,30)]:
        y=x[int(start*44100):int((start+.22)*44100)]
        fft=abs(np.fft.rfft(y*np.hanning(len(y)),65536))
        peaks=fft[np.rint(np.arange(31)*f0*65536/44100).astype(int)]
        assert np.argmax(peaks[3:14])+3==lower
        assert np.argmax(peaks[14:])+14==upper
        assert peaks[1]>.4*max(peaks)
        assert abs(cents(x[int(start*44100):],38))<2
    assert rms(reed(127)[:4000])>1.6*rms(reed(0)[:4000])
    assert rms(x[22050:33075])>10*rms(reed(damping=127)[22050:33075])
    print('Kouxian held D2, independent formants, pluck force and damping passed')

    # Same 0.3..1 s analysis window as Wang et al. (2025), Fig. 5.
    # D#3 is near the reed in the figure. These are two manually selected
    # settings for the observed peaks, not a conversion from ml to knobs.
    for mouth,tongue,h1,h2 in [(38,32,6,18),(77,96,9,26)]:
        x=render(ids.index(249),Path(tmp)/'reed.wav',51,88,0,mouth,tongue,110)
        a,f=oral_partials(x,440*2**((51-69)/12),.30,.70)
        assert np.argmax(a[3:14])+3==h1 and np.argmax(a[14:])+14==h2
        assert abs(f[1]-155.56)<.5
        # A comb between peaks, even with the initial click gone.
        assert np.count_nonzero(a>a.max()*.032)>=22
    x=render(ids.index(249),Path(tmp)/'reed.wav',38,88,0,44,64,110)
    def high_band(start):
        a,_=oral_partials(x,f0,start,.2)
        return max(a[14:])/max(a[1:14])
    assert high_band(.09)>1.8*high_band(1.60)
    print('Kouxian D#3 resonances, partial density and high-band decay passed')

# One sung D3. Move H8 to H12, narrow the mouth and add alternate
# glottal cycles. Inspect both the keyed F0 and the half-spaced spectrum.
with tempfile.TemporaryDirectory() as tmp:
    x=render(ids.index(250),Path(tmp)/'voice.wav',50,78,0,40,64,110,80,127,110)
    f0=440*2**((50-69)/12)
    for start,h in [(.15,8),(.61,12),(1.10,12),(1.60,12)]:
        a,f=oral_partials(x,f0/2,start,.20)
        assert abs(f[2]-f0)<.6 and abs(f[2*h]/h-f0)<.6
        assert np.argmax(a)==2*h
        if start<1.35:
            assert a[1]<.015*a[2]
        else:
            assert a[1]>a[2] and min(a[23],a[25])>.1*a[24]
        if start==.61:
            unfocused=a[24]/a[6]
        if start==1.10:
            assert a[24]/a[6]>3*unfocused
            assert a[24]>5*max(a[22],a[26])
    # A full turn crosses 13 distinct integer partials on the same key.
    for h in range(4,17):
        x=render(ids.index(250),Path(tmp)/'voice.wav',50,78,0,(h-4)*10,127,110)
        a,f=oral_partials(x,f0,.50,.25)
        assert np.argmax(a)==h and abs(f[h]/h-f0)<.6
    print('Khoomei H4..16, fixed drone, mouth focus and lower octave passed')

out=Path('build/audio')
out.mkdir(exist_ok=True)
for k in range(slots):
    render(k,out/f'{k:02}.wav')
render(-1,out/'Moon-Gate.wav')

# The kit uses fixed pitches in pad order. Check strong early modes rather
# than fitting a single F0 to an inharmonic gong or cymbal.
kit = read(out / '03.wav')
for ms, expected in [(0, 68), (710, 1855), (1150, 664), (1600, 380), (1740, 343), (2870, 2369)]:
    a = int(ms * 44.1)
    z = kit[a:a + 2650]
    fft = abs(np.fft.rfft(z * np.hanning(len(z)), 65536))
    peak = np.argmax(fft) * 44100 / 65536
    print('Kit strike', ms, 'ms, strongest mode', round(peak), 'Hz')
    assert abs(peak - expected) < max(10, 0.045 * expected)
# On the kit gong the central pitch must fall between two early windows.
def boss(ms):
    a = round(ms*44.1)
    fft = abs(np.fft.rfft(kit[a:a+2650]*np.hanning(2650),44100))
    return 280 + np.argmax(fft[280:421])
assert 36 <= boss(1600) - boss(1950) <= 78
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
