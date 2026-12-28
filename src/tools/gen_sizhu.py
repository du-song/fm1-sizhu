# SPDX-License-Identifier: GPL-3.0-only
"""Build original synthetic cycles from approximate harmonic strengths.
No audio input. Adjust relative strengths at the indicated MIDI register.
The second curve describes a harder attack or a stronger bow / breath.
"""
import math
from pathlib import Path
import random

# id: (pitch, formant tracking, harmonic levels, high frequency emphasis)
# Tracking = 1 keeps body resonances at fixed frequencies over the register.
profiles = {
 0:(66,.38,[100,39,39,25,12,7,8,5,4,3,2,2,3,2,1],3.2),
 1:(75,.61,[80,58,116,12,14,6,6,5,4,3,3,2,2,2],.7),
 4:(51,.45,[57,55,96,34,75,14,16,9,11,9,5,4,6,4,3,2],1.8),
 5:(64,.45,[14,30,112,76,37,24,14,19,10,7,7,4,5,3,3,2],2.3),
 6:(67,.47,[93,42,86,28,10,12,10,7,8,3,2,2],1.9),
 7:(74,.44,[71,87,26,61,31,22,16,13,8,9,6,7,4,2],2.1),
 8:(58,.48,[16,25,112,47,88,34,14,12,11,9,5,4,3,3,2,2],2.4),
 9:(55,.54,[20,47,108,72,32,38,18,5,9,4,2,2,3],2.1),
 10:(53,.18,[100,86,39,29,18,13,8,7,5,3,2,1],1.35),
 11:(65,.45,[53,112,69,34,19,26,7,6,4,1,3,2,1],2.0),
 14:(74,.61,[13,14,110,30,41,23,19,12,3,1,1,1],.85),
 15:(66,.65,[100,18,26,37,32,7,5,4,3,2,2,1],.75),
 16:(78,.69,[18,26,100,31,26,17,7,5,4,4,6,3,2,1],.9),
 17:(81,.54,[100,26,21,10,9,6,4,3,2,2,1,1],1.2),
 18:(71,.42,[100,13,9,4,2,1,1],.6),
 20:(69,.22,[100,2,2,.7,.4],.5),
 21:(75,.37,[100,25,7,5,2,2,1],.75),
 23:(76,.59,[19,49,102,79,36,12,4,6,3,2,2,1],.75),
 24:(69,.62,[86,18,58,82,74,52,36,38,30,10,7,5,3],.95),
 25:(67,.25,[45,94,68,83,12,41,6,24,3,3],.85),
 # CCMUSIC CTIS references, measured partial ratios adjusted for the
 # excitation filter. Entry 45 is the shared harmonic color, never an INST.
 32:(67,.24,[72,110,36,26,6,6,4,2,2,2,2,1],1.7),
 33:(45,.48,[31,74,66,19,10,113,8,5,2,5,2,5,4],1.65),
 34:(72,.38,[100,29,10,17,14,16,33,8,6,14,5,6,4,2,2],.92),
 39:(55,.50,[100,46,23,22,9,7,7,9,7,6,5,4,3,2,1],1.05),
 40:(73,.75,[100,18,12,9,4,4,3,2,2,2,1,1],1.15),
 41:(67,.40,[24,100,59,90,32,14,9,9,4,3,2,2,2,2],.8),
 # 侗笛 and 低音笙. The low sheng solo timbre targets CCMUSIC's
 # di_yin_sheng. The CTIS performance also contains stacked pitches.
 19:(85,.32,[100,48,12,1,2,1,1,.5],.78),
 35:(55,.36,[100,32,25,6,4,3,2,1,1],.68),
 47:(51,.42,[98,96,88,14,15,21,13,8,10,13],1.4),
 45:(72,.08,[100,11,5,6,2,1,.6,.4],.75),
 # 民间热瓦普 and 中音笙, after the shared colour so the earlier cycle
 # rows keep their places. Their sound comes from the register rows below.
 50:(62,.50,[26,82,88,46,40,56,36,22,9,8,7,5,4,3,2],2.2),
 54:(64,.30,[100,24,10,6,4,5,2.5,1.5,1],.7),
}
aliases={}
# One design row for each stored register, in place of a shifted profile.
# CCMUSIC CTIS references: median partial levels of held notes in that
# register, adjusted for the excitation filter. The lowest rawap row
# continues the body resonance below the measured range.
registers={
 # The low rawap course rings near the bridge band even after the
 # higher pick harmonics die away. The upper string is fundamental-led.
 50:{53:[7,27,83,93,135,86,97,138,108,60,40,23,18,13,8,6],
     65:[12,75,77,61,69,74,66,65,22,17,12,8,6,5],
     76:[100,60,22,24,12,10,7,5,4,3,2],
     86:[100,37,8,5,5,4,2],
     98:[100,13,5,3,2]},
 54:{53:[100,45,30,12,8,8,6,4,3,2,2,1],65:[100,24,10,6,4,5,2.5,1.5,1,.6],
     76:[100,38,17,10,4,3,2,1,1],86:[100,55,12,5,2,1,.6],98:[100,28,4,1,.5]},
}

def erhu_lower(open_d):
    # Match the phase of the existing register at the upper end.
    # Separate the low tuned string from the D-string body resonance.
    phase=[0,-.271,-.189,2.449,-.128,.656,-.512,1.064,
           -.845,4.260,-.253,1.985,4.083,-.405,.721,1.214]
    if open_d:
        weights=[[32,36,23,29,25,7,4,4,3,2,2,1,1,1,0,0],
                 [10,33,19,26,50,38,16,6,5,4,3,2,2,2,1,1]]
    else:
        weights=[[21,47,22,21,32,22,10,6,4,3,3,2,1,1,1,1],
                 [15,39,23,25,41,29,14,9,8,6,4,3,2,1,1,1]]
    # On the inner string the skin favours even H2 and the upper
    # shoulder near H6. Preserve the pitch cue at light pressure.
    if open_d:
        ratio=[.85,1.1,.48,.39,.87,1.08,.8,.6,.65]
        weights=[[round(x*(1+0.65*(ratio[min(i,8)]-1))) for i,x in enumerate(row)] for row in weights]
    pair=[]
    for w in weights:
        y=[round(sum(v*math.sin((j+1)*2*math.pi*i/128+phase[j])
                     for j,v in enumerate(w))) for i in range(128)]
        assert max(map(abs,y))<=127
        pair.append(y+[y[0]])
    return pair

def cycles(idx,note,limit):
    if idx==1 and note==53:return erhu_lower(False)
    pivot,weight,h,edge=profiles[idx]
    pick=idx in (0,32,33,45,47,50) or 4<=idx<=11
    # Shift the resonant envelope while retaining string nodes / reed parity.
    ratio=2**((note-pivot)/12)
    a=[]
    for i in range(1, min(32,int(18500/(440*2**((limit-69)/12))))+1):
        k=max(0,min(len(h)-1,i*ratio-1))
        f=k-int(k)
        resonance=h[int(k)]*(1-f)+h[min(len(h)-1,int(k)+1)]*f
        resonance*=min(1,len(h)/(i*ratio))**2
        strength=(1-weight)*(h[i-1] if i<=len(h) else h[-1]*(len(h)/i)**2)+weight*resonance
        if i==1: strength=max(23,h[0]*.75,strength)
        a.append(strength)
    # Synthetic zheng source strengths, grouped by bridge position.
    # Extra rows narrow the transition from wound to treble strings.
    if idx==0:
        zheng={
            53:[17,97,81,57,40,54,23,14],
            57:[25,86,53,48,60,32,23,14],
            60:[31,90,62,27,29,21,11,8],
            62:[90,51,33,23,16,8,4,4],
            65:[97,36,21,21,13,7,4,3],
            69:[71,72,29,16,10,7,4,3],
            73:[89,58,16,12,6,3,2,2],
            76:[98,23,9,10,6,3,2,1],
            86:[100,22,8,6,3,2,1,1],
            98:[100,13,4,2,1,1,1,1]}
        row=zheng[note][:len(a)]
        a[:len(row)]=row
    if idx==5:
        if note==53: a[:7]=[16,28,63,62,68,52,27]
        if note==65: a[:6]=[14,103,68,34,22,15]
        if note==76: a[:8]=[90,61,36,16,13,8,6,4]
    if idx==1 and note==76:
        a[2]*=.80
        a[1]*=.90
    if idx==1 and note==65:
        # Integrate the lower-string 1.6 kHz shoulder into the source
        # pair (H4/H5) to keep two oscillators out of the audio loop.
        a[:7]=[61,64,52,62,42,14,7]
    if idx==40 and note<71:
        # Bring out the bridge resonance on the lower strings.
        for i in range(len(a)):
            a[i]+=65*math.exp(-((i+1)*440*2**((note-69)/12)-1380)**2/230000)
    if idx in registers:
        row=registers[idx][note]
        a=[row[i] if i<len(row) else row[-1]*(len(row)/(i+1))**2 for i in range(len(a))]
    # Smooth the transition to the upper positions before normalizing.
    if idx==1 and note in (65, 76):
        w=[1.65, 0.86, 0.58, 0.53, 0.42, 0.47]
        a=[v*(1+0.55*(w[min(j,len(w)-1)]-1)) for j,v in enumerate(a)]
    if idx==16 and note in (65, 76, 86):
        w=[3.55, 1.45, 0.54, 0.72, 0.82, 0.8]
        a=[v*(1+1*(w[min(j,len(w)-1)]-1)) for j,v in enumerate(a)]
    if idx==5 and note in (65,):
        w=[0.58, 0.99, 1.27, 1.36, 1.38, 1.2]
        a=[v*(1+1*(w[min(j,len(w)-1)]-1)) for j,v in enumerate(a)]
    # On the outer string keep the fourth mode independent of H2/H3.
    if idx==1 and note==65:
        a=[v*(1+0.65*(w-1)) for v,w in zip(a,[1.11,.47,.4,1.04,.72,.83]+[.94]*len(a))]
    if pick:
        soft=[v/(1+(i/3.9)**1.85) for i,v in enumerate(a)]
        loud=[v*(1+edge*(i/(i+7))) for i,v in enumerate(a)]
    else:
        soft=[v/(1+i*.25) for i,v in enumerate(a)]
        loud=[v*(1+edge*i/(i+4)) for i,v in enumerate(a)]
    def scale(v):return [x/math.sqrt(sum(y*y for y in v)) for x in v]
    # Same phases for both cycles, choose a low crest factor pair.
    rng=random.Random({39:36,40:37,41:38,45:32,46:19,47:6}.get(idx,idx)*137+note)
    best=10
    waves=[scale(soft),scale(loud)]
    from numpy import array,arange,pi,sin,abs as magnitude
    theta=2*pi*arange(1,len(a)+1)[:,None]*arange(128)/128
    for _ in range(36):
        phase=array([0]+[rng.random()*2*pi for x in a[1:]])[:,None]
        pair=array(waves)@sin(theta+phase)
        peak=magnitude(pair).max()
        if peak<best:
            best=peak
            result=pair*min(69,125/peak)
    if idx==0 and note==73:
        # B4 to D#5 share this bridge. Keep the initial contact light
        # and let the upper modes ring as the hard cycle fades out.
        from numpy import fft, rint, std
        f=fft.rfft(rint(result))
        f[:,2:9]*=array([[102, 100, 152, 129, 154, 100, 100], [96, 100, 113, 105, 112, 106, 106]])/100
        shaped=fft.irfft(f)
        shaped*=std(rint(result),axis=1)[:,None]/std(shaped,axis=1)[:,None]
        assert magnitude(shaped).max()<127
        result=shaped
    if idx==0 and note==57:
        # Preserve the attack phases. Let upper string modes persist
        # while the third partial gives way to the second after the pluck.
        from numpy.fft import rfft, irfft
        f=rfft(result)
        f[0, 3]*=.81
        f[0, 6:9]*=[1.71, 1.60, 1.28]
        f[1, 3]*=1.145
        f[1, 5]*=.945
        f[1, 6:9]*=[.86, 1.03, .94]
        # G3 to Bb3: shape the bridge resonance and retain a narrow
        # band of upper partials in the string after the initial pluck.
        f[:, 1:9]*=array([[94, 104, 120, 94, 76, 111, 79, 105], [97, 90, 97, 108, 82, 83, 83, 105]])/100.
        f[0, 9:19]*=3.75
        f[1, 9:19]*=2.8
        f[:, 19:21]*=1.45
        f[:, 21:]*=.65
        result=irfft(f)
        result*=min(1, 126/magnitude(result).max())
    if idx==4 and note==53:
        # Retain the paired phases. Shift the lowest guqin register
        # away from the fundamental towards its middle partials.
        from numpy import angle, exp, fft, rint, std
        old=rint(result)
        spectrum=fft.rfft(old)
        spectrum[:,1:6]*=array([40,130,115,150,140])/100
        shaped=fft.irfft(spectrum)
        shaped*=std(old,axis=1)[:,None]/std(shaped,axis=1)[:,None]
        result=rint(shaped)
        result[0]=rint(result[0]*1.10)
        assert magnitude(result).max()<=127
        # Keep the soft cycle and the phase of each partial. The hard
        # cycle carries the upper modes of the longer, wound strings.
        f=fft.rfft(result[1])/64
        f[1:9]=array([4, 11, 34, 31, 34, 34, 13, 11])*exp(1j*angle(f[1:9]))
        f[9:]*=1.3
        w=fft.irfft(f)*64
        w*=min(126/abs(w).max(),50/std(w))
        result[1]=rint(w)
    return [[round(float(x)) for x in list(w)+[w[0]]] for w in result]
# Synthetic spectral anchors by register. Columns H1, H2, H3, H4 and
# root-sum-square magnitude above H4. These are design weights, not samples.
winds=[
    ({60:[94,35,28,9,22],74:[100,19,22,10,20],80:[100,22,27,6,19],83:[100,27,28,4,20],
      84:[100,21,19,4,17],86:[100,22,19,5,19],
      90:[100,15,8,3,15],93:[100,9,10,2,6],95:[100,5,4,2,2],96:[100,5,4,2,1]},
     [10,3,6,1,3,1,2]),
    ({60:[100,36,22,13,14],67:[100,40,25,12,12],69:[100,51,32,16,13],
      72:[100,77,65,24,24],74:[100,86,78,16,32],75:[98,79,65,10,38],
      76:[78,82,94,7,54],77:[100,44,33,5,46],78:[100,20,19,5,26],79:[100,7,25,5,15],80:[100,15,15,7,29],
      81:[100,22,11,10,50],82:[100,18,12,8,32],84:[100,24,14,8,34],
      86:[100,22,11,3,7],88:[100,9,8,2,5],96:[100,7,6,2,1]},
     [19,4,17,3,14,8,3]),
    ({60:[40,83,22,87,26],64:[33,91,17,96,27],68:[25,100,19,92,34],
      72:[24,100,13,55,22],74:[33,80,9,94,30],76:[62,100,11,38,15],
      78:[85,100,13,8,5],82:[100,40,10,5,4],86:[100,70,23,19,6],96:[100,45,10,4,1]},
     [17,12,9,8,6,4,2]),
    ({60:[60,30,91,14,28],64:[54,40,100,12,37],66:[66,15,100,12,50],
      67:[66,8,100,13,64],68:[81,8,100,13,47],70:[95,7,92,14,20],72:[100,11,49,10,5],
      74:[100,12,18,6,3],76:[100,12,12,6,3],96:[100,12,8,3,1]},
     [33,8,18,6,6,3,2])]
def wind_tables(f):
    def energy(x):return math.sqrt(sum(v*v for v in x))
    print('static const int8_t sz_air_upper[5][65] = {',file=f)
    gains=[]
    # An extra upper cycle for the bawu resonance near G4. Reuse
    # the existing oscillator and phase offsets when blending it.
    for spec,weights in winds+[(None,[30,2,30,5,7,2,3])]:
        # Set phases consistently across the two flute variants.
        phases=[.13,1.7,2.92,-1.3,.5,-2.9,.9]
        wave=[sum(w*math.sin(2*math.pi*(i+5)*k/64+phases[i])
                  for i,w in enumerate(weights)) for k in range(65)]
        scale=124/max(map(abs,wave))
        gains.append(128/(scale*energy(weights)))
        print('    {'+','.join(str(round(x*scale)) for x in wave)+'},',file=f)
    print('};\nstatic const uint8_t sz_air_amp[4][37][5] = {',file=f)
    for (spec,_),gain in zip(winds,gains):
        print('    {',file=f)
        for n in range(60,97):
            lo=max(k for k in spec if k<=n)
            hi=min(k for k in spec if k>=n)
            t=(n-lo)/max(1,hi-lo)
            x=[a+(b-a)*t for a,b in zip(spec[lo],spec[hi])]
            # Interpolate through the narrow peak of the lower flute.
            if spec is winds[1][0] and 75<=n<=78:
                x=[(a+2*b+c)/4 for a,b,c in zip(spec[n-1],x,spec[n+1])]
            v=[round(a*122/energy(x)*(gain if i==4 else 1)) for i,a in enumerate(x)]
            assert max(v)<256
            print('        {'+','.join(map(str,v))+'},',file=f)
        print('    },',file=f)
    print('};',file=f)

def erhu_high():
    # Keep the phase and strength of the first two partials from the
    # adjacent register. Revoice H3-H6 for the short outer string.
    from numpy import angle, exp, fft, rint, int16
    cycles_out=[]
    targets=[[24, 26, 12, 7], [31, 30, 17, 9]]
    for w,partial in zip(cycles(1,86,92),targets):
        spec=fft.rfft(w[:-1:2])
        spec[3:7]=[32*a*exp(1j*angle(c)) for a,c in zip(partial,spec[3:7])]
        y=rint(fft.irfft(spec,64)).astype(int16).tolist()
        assert max(map(abs,y))<=127
        cycles_out.extend(y+[y[0]])
    return cycles_out

def erhu_tip(high):
    # Use only the already synthesized cycles. Preserve phase and sample
    # continuity at wrap. No recordings enter these coefficients.
    from numpy import fft, rint
    result = []
    for start in [0, 65]:
        z = fft.rfft(high[start:start+64])
        z[5] *= 1.65
        z[7] *= 2.60
        cycle = rint(fft.irfft(z)).astype(int).tolist()
        assert max(map(abs,cycle)) <= 127
        result.extend(cycle + [cycle[0]])
    return result

def register_bank(idx, extra=()):
    """Use common harmonic phases for every position, including both excitation weights.
    Retain the in-band magnitudes. Minimize worst peak over all positions
    together so that the blend neither nulls out nor needs a per-key limiter."""
    import numpy as np
    rows = [w[::2] if note>=86 else w for note,limit in
            [(53,59),(65,70),(76,81),(86,92),(98,104)] for w in cycles(idx,note,limit)]
    rows.extend(extra)
    # Harmonics of an equivalent 128 sample period. Short tables have
    # already been band limited. Discard only DC and the Nyquist bin.
    mag = np.zeros((len(rows),65))
    for h,cycle in enumerate(rows):
        n = len(cycle)-1
        mag[h,1:n//2] = abs(np.fft.rfft(cycle[:-1])[1:-1])*(128/n)
    # The previous tables ended abruptly at the nominal split. Limit
    # partials to the top of each new overlap, keeping a small bend margin.
    tops = [60,74,82,96,104,68,74,84,88] if idx==1 else [64,75,86,97,104]
    if idx==0: tops.extend([60,64,66,73,76])
    if idx==5: tops.extend([51,55,60])
    assert len(tops)*2==len(rows)
    for k,top in enumerate(tops):
        hz = np.arange(65)*440*2**((top-69)/12)
        mag[2*k:2*k+2] *= np.clip((21000-hz)/3000,0.,1.)
    rng = random.Random(3917+idx)
    best = float('inf')
    for _ in range(512):
        phase = np.array([0.,0.]+[math.tau*rng.random() for _ in range(63)])
        if idx==1:
            phase[2] = -math.tau*11/256   # erhu's separately driven H2
        if idx==4:
            phase[2] = math.tau*31/256
        x = np.fft.irfft(mag*(-1j*np.exp(1j*phase)))
        peak = abs(x).max()
        if peak<best:
            best, chosen = peak, x
    # Leave room for rounding in both interpolation stages.
    out = []
    for x,cycle in zip(chosen,rows):
        w = np.rint(x[::128//(len(cycle)-1)]*min(1.,126/best)).astype(int).tolist()
        assert max(map(abs,w))<=126
        out.append(w+[w[0]])
    return out


def main():
    target=Path(__file__).resolve().parents[1]/'firmware/src/sizhu_waves.h'
    with target.open('w') as f:
        print('/* SPDX-License-Identifier: GPL-3.0-only\n * Generated by tools/gen_sizhu.py. Each cycle repeats its first point at 128 or 64. */',file=f)
        import family
        family.tables(f)
        wind_tables(f)
        high = erhu_high()
        # One phase set per course. Tables model response to a single
        # periodic excitation at different playing positions. No samples.
        def response(soft,firm):
            from numpy import array,arange,pi,sin,abs as mag,rint
            partials=array([soft,firm],float)
            partials/=((partials**2).sum(axis=1)**.5)[:,None]
            rng=random.Random(391)
            best=100
            for _ in range(64):
                ph=array([0,-.27]+[rng.random()*2*pi for i in soft[2:]])
                w=partials@sin(2*pi*arange(1,len(soft)+1)[:,None]*arange(128)/128+ph[:,None])
                peak=mag(w).max()
                if peak<best:
                    buf=rint(w*min(67,124/peak)).astype(int)
                    best=peak
            a,b=buf.tolist()
            return ','.join(map(str,a+[a[0]]+b+[b[0]]))
        # The fifth of the inner string is the open outer string.
        # The skin shoulder near H4 falls away as the finger rises.
        neck=response([100,18,18,6,3,2,1,1,1,1],[91,22,21,39,10,5,4,3,1,1])
        tip = erhu_tip(high)
        n = list(map(int,neck.split(',')))
        extra = [*erhu_lower(True),n[:129],n[129:],high[:65],high[65:],tip[:65],tip[65:]]
        aligned = {1: register_bank(1,extra)}
        for idx in (4,7,8,16,19,20,21,24,32,33,34,35,39,40,41,50,54):
            aligned[idx] = register_bank(idx)
        for name,start,end in [('high',14,18),('neck',12,14),('d',10,12)]:
            buf = [i for row in aligned[1][start:end] for i in row]
            print(f'static const int8_t sz_erhu_{name}[{len(buf)}] = {{'+','.join(map(str,buf))+'};',file=f)
        # Low pipa courses. Compute two responses to a pluck on a
        # stiff string. The bridge transfers more energy at the start,
        # then the strongest losses are around the upper resonances.
        low = []
        for root in (116,155,194):
            def modes(attack):
                w=[]
                for h in range(1,19):
                    f=root*h
                    def peak(center,width):
                        return 1/(1+((f-center)/width)**2)
                    radiation=f**3/(f**3+490**3)
                    wood=.37+.92*peak(685,185)+1.06*peak(876,210)+.83*peak(1110,145)
                    wood+=peak(1320,150)*(.94 if attack else .19)
                    comb=.43+.57*abs(math.sin(h*math.pi*(.098 if attack else .119)))
                    loss=1/(1+(f/(2400 if attack else 1440))**3)
                    w.append(.045/h+radiation*wood*comb*loss/h**.25)
                w[0]=max(w[0],max(w)*.16)
                return w
            values=list(map(int,response(modes(False),modes(True)).split(',')))
            low.extend((values[:129],values[129:]))
        bridge=[w for mid,top in [(57,58),(60,61),(62,63),(69,70),(73,75)]
                for w in cycles(0,mid,top)]
        for idx,name,extras in [(0,'zheng',bridge),(5,'pipa_low',low)]:
            aligned[idx]=register_bank(idx,extras)
            print('static const int8_t sz_'+name+'[][258] = {',file=f)
            for i in range(10,len(aligned[idx]),2):
                pair=aligned[idx][i:i+2]
                print('    {'+','.join(map(str,pair[0]+pair[1]))+'},',file=f)
            print('};',file=f)
        # Above MIDI 81 the source is already band-limited to at most
        # 11 partials. Store these cycles on a 64-point grid.
        print('static const int8_t sz_wave[][3*258+2*130] = {',file=f)
        # Only the soft cycle of the shared touched harmonic is read.
        # Its zone offset is exactly half the paired zone offset.
        assert 45 in profiles and 45 not in family.anchors
        legacy=[i for i in profiles if i!=45 and i not in family.anchors]
        for idx in legacy:
            print('    { /* model',idx,'*/',file=f)
            if idx in aligned:
                for w in aligned[idx][:10]:
                    print('        '+','.join(map(str,w))+',',file=f)
            else:
                for mid,top in [(53,59),(65,70),(76,81),(86,92),(98,104)]:
                    for w in cycles(idx,mid,top):
                        print('        '+','.join(map(str,w[::2] if mid>=86 else w))+',',file=f)
            print('    },',file=f)
        print('};',file=f)
        print('static const int8_t sz_touch[] = {',file=f)
        for mid,top in [(53,59),(65,70),(76,81),(86,92),(98,104)]:
            w=cycles(45,mid,top)[0]
            print('    '+','.join(map(str,w[::2] if mid>=86 else w))+',',file=f)
        print('};',file=f)
        # Short band-limited sources for the oral resonances. The coefficients
        # are our own Q15 synthesis weights, with no recorded cycles. Cosines in
        # the reed are in quadrature with the moving sine peaks. On the half-
        # frequency clock only odd indices add new lines between sung harmonics.
        for name,weights in {
            'reed': [4750,1470,2350,650,1420,630,1240,610,1080,550,980,470,
                     900,405,810,370,735,338,680,310,610,280,535,245,
                     495,216,452,190,403,175,370,158],
            'throat': [3600,4950,7100,1630,880,560,490,420,380,335,295,245,
                       240,225,215,200,190,180,170,150,140,130,120,110],
            'undertone': [6700,0,3700,0,4900,0,3100,0,2100,0,1200,0,
                          950,0,810,0,730,0,660,0,580,0,470,0],
        }.items():
            print('static const int8_t sz_'+name+'[][129] = {',file=f)
            for count in (32,16,8,3,1):
                def cycle(k):
                    angle=math.tau*k/128
                    trig=math.cos if name=='reed' else math.sin
                    return round(sum(a*trig(h*angle) for h,a in enumerate(weights[:count],1))/256)
                w=[cycle(k) for k in range(129)]
                assert w[-1]==w[0] and max(map(abs,w))<=127
                print('    {'+','.join(map(str,w))+'},',file=f)
            print('};',file=f)
        # A voice uses one of the two banks. Negative codes denote
        # family rows (-1 is the first). Wave offsets start at zero.
        families=list(family.anchors)
        assert len(families)<=128 and len(legacy)<=128
        def bank(i):
            idx=aliases.get(i,i)
            if i in families:
                assert idx not in legacy
                return -1-families.index(i)
            return legacy.index(idx) if idx in legacy else 0
        print('static const int8_t sz_index[] = {',file=f)
        # INST slots first. Models after the first 45 take keys from 48.
        # The shared touch, a spare and the da ruan colour stay last.
        from sizhu_registry import slots
        keys=[i if i<45 else i+3 for i in range(len(slots))]+[45,46,47]
        print('    '+','.join(str(bank(i)) for i in keys)+'};',file=f)
if __name__=='__main__': main()
