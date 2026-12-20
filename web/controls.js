// SPDX-License-Identifier: GPL-3.0-only
// These public IDs are independent of translated labels and PLAY knob order.
const techniqueIds={
  '喉压':'throatPressure','低音':'subharmonic',
  '拨力':'pluckForce','口型':'mouthShape','舌位':'tonguePosition','阻尼':'reedDamping',
  '摇指':'fingerTremolo','揉弦':'vibrato','刮奏':'glissando','泛音':'harmonics',
  '颤弓':'bowTremolo','弓压':'bowPressure','滑音':'slide','吐音':'tonguing',
  '气震音':'breathVibrato','花舌':'flutterTongue','笛型':'diziType','琴型':'ruanType',
  '滚奏':'roll','击点':'strikePosition','击力':'strikeForce','止音':'damping',
  '吟猱':'pitchInflection','按弦':'stoppedStrings','轮指':'fingerRoll','绞弦':'twistedStrings',
  '扫弦':'strum','闷音':'palmMuting','弹挑':'alternatePicking','拨弦':'pluck',
  '轮音':'hammerRoll','颤竹':'hammerTremolo','反竹':'reverseMallet','气声':'breathNoise',
  '震音':'tremolo','和音':'harmony','副管':'dronePipe','颤音':'trill','鼓边':'rimStroke'
};

// SZP1 control revision 1. Order follows core.h, ranges and choices follow params.c.
const controls=(()=>{
  const number=(key,zh,min=0,max=127)=>({key,zh,min,max});
  const bipolar=(key,zh)=>number(key,zh,-64,63);
  const choice=(key,zh,values='Off On')=>{
    const options=values.split(' ');
    return {...number(key,zh,0,options.length-1),options};
  };
  const division='1/4 1/8 1/16 1/32 8T 16T 1/2 1/1 2BAR 4BAR';
  const destinations='Off Pitch Cut Shape Amp Pan Dist Chorus Delay Reverb Rate Vibrato E1 E2 E3 E4 E5 E6 E7 E8 Depth Velocity Time';
  const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i+1));
  const track=[
    number('level','音量'),number('attack','起音'),number('decay','衰减'),number('sustain','持续'),number('release','释音'),
    bipolar('envFilter','包络 → 滤波'),bipolar('envPitch','包络 → 音高'),bipolar('envShape','包络 → 波形'),bipolar('envFx','包络 → 效果'),
    number('lfoRate','LFO 速度'),choice('lfoWave','波形','Sin Tri Saw Square S&H'),number('lfoPhase','相位'),number('lfoFade','淡入'),
    bipolar('lfoPitch','LFO → 音高'),bipolar('lfoFilter','LFO → 滤波'),bipolar('lfoShape','LFO → 波形'),number('lfoAmp','LFO → 振幅'),
    choice('arpMode','琶音模式','Off Up Down UpDown Random Order Repeat DownUp Up+8 Conv Divg Pinky Thumb Walk Chord'),
    choice('arpRate','速率',division),number('arpOctaves','八度',1,4),number('arpGate','门长',1),number('arpSwing','摇摆',0,100),
    number('arpProbability','概率'),choice('arpHold','保持'),choice('arpOrder','顺序','Note Play'),
    choice('root','主音','C C♯ D D♯ E F F♯ G G♯ A A♯ B'),
    choice('scale','音阶','Chr Maj Min Dor Mix Pen MPen Harm Phry Lyd Loc Mel Blues Whole DimHW DimWH'),
    choice('quantize','音高量化','Off Snap White Seq Seq+T'),number('transpose','移调',-24,24),
    number('length','步数',1,64),choice('division','每步时值',division),number('swing','摇摆',0,100),number('gate','门长',1),
    number('distortion','失真'),number('chorus','合唱'),number('delay','延迟'),number('reverb','混响'),
    choice('voice','发声模式','Poly Mono Legato Unison'),number('glide','滑音时间'),bipolar('pan','声像'),choice('mute','静音'),
    choice('glideMode','滑音模式','Rate Time'),choice('priority','优先级','Last Low High'),choice('allocation','分配','Rotate Reuse'),
    number('detune','失谐'),choice('slicer','切片','Off Gate Stutter'),number('slicePattern','节奏型',1,16),
    choice('sliceRate','速率','1/8 1/16 1/32 8T 16T 32T'),number('sliceDepth','深度'),
    ...range(4,i=>[choice('mod'+i+'Source','调制源 '+i,'Off LFO Env Velocity Key Random Wheel AT Expression S&H Slew'),
      choice('mod'+i+'Target','目标 '+i,destinations),bipolar('mod'+i+'Amount','深度 '+i)]).flat(),
    ...range(4,i=>['Attack','Decay','Sustain','Release','Level'].map(k=>number('fm'+i+k,'FM '+i+' '+k))).flat(),
    choice('chord','和弦','Off Dia3 Dia7 Maj Min Dom7 Maj7 Min7 Sus4 Power'),choice('voicing','排列','Close Open Inv1 Inv2 +Oct'),
    ...range(8,i=>number('drum'+i+'Level','鼓道 '+i+' 音量')),
    choice('lfoSync','LFO 同步','Off 4BAR 2BAR 1/1 1/2 1/4 1/8 8T 1/16 16T 1/32'),
    choice('lfoTrigger','触发','Note Free'),choice('lfoPolarity','极性','Bi Uni'),
    choice('timingQuantize','时间量化'),number('spread','声场宽度'),
    choice('insert','插入效果','Off Soft Hard Fold Fuzz Crush Phaser Flanger Chorus'),
    number('insertA','效果 A'),number('insertB','效果 B'),number('insertC','效果 C'),number('insertMix','干湿比'),
    choice('filterType','滤波器','LP BP HP'),choice('envSync','包络同步'),
    number('pressureSensitivity','触后灵敏度',0,10),choice('pressureTarget','触后目标',destinations),bipolar('pressureAmount','触后深度'),
    ...range(8,i=>number('engine'+i,'引擎 '+i,-64))
  ];
  const body=[number('position','发声位置'),number('tone','音色'),number('ring','余韵')];
  const globals=[
    number('bpm','速度',40,240),number('swing','全局摇摆',0,100),choice('clock','时钟','Internal USB TRS'),number('tune','调音（音分）',-50,50),
    choice('delayTime','延迟时间',division+' 1/8D 1/16D 1/4D'),number('delayFeedback','延迟反馈',0,120),
    number('delayColor','延迟音色'),number('delayMix','延迟混合'),number('reverbSize','空间大小'),number('reverbDamping','混响阻尼'),
    number('chorusRate','合唱速率'),number('chorusDepth','合唱深度'),choice('midi','MIDI','USB TRS'),number('sync','同步'),
    choice('midiRoute','MIDI 输入','CH1–4 Selected CH5–8 CH9–12 CH13–16 Track'),
    ...'info slot name load save engineSelect engineGo clearSequence initSound'.split(' ').map(k=>number(k,k)),
    choice('reverbType','混响类型','Room Spring Hall'),number('drumLevel','鼓音量'),number('drumReverb','鼓混响')
  ];
  function forModel(id){
    if(!id)return track;
    const m=models.find(m=>m.id===id);
    requireOK(m,local('Unknown instrument ID ','未知乐器 ID ','未知樂器 ID ')+id);
    return [...track.slice(0,106),number('instrumentId','乐器',1,65535),...body,
      ...m.knobs.map(k=>number(techniqueIds[k],k))];
  }
  // motion_param() in motion.c
  const automatable=i=>i>=0 && (i<=16 || i>=33&&i<=36 || [38,39,44].includes(i) ||
    i>=61&&i<=80 || i>=83&&i<=90 || i>=95&&i<=100 || i>=106&&i<=113);
  return {track,globals,forModel,automatable};
})();

// The project JSON always uses engine1…engine8 for Felucca. Only the
// inspector needs the current panel labels, ranges and display scales.
function trackControls(b,t,rows=[],step=0){
  const p=Project.base(t),id=Project.instrument(b,t);
  const value=k=>Project.effective(rows,t,step,k,b[p+k]-64);
  if(id)return controls.forModel(Project.effective(rows,t,step,106,id));
  const engine=catalogData.panel.engines[b[p+114]];
  if(!engine)return controls.track;
  const slots=engine.controls.slice();
  for(const [selector,mode,k,d] of engine.variants)
    if(value(106+selector)===mode)slots[k]=d;
  return controls.track.map((d,k)=>{
    const slot=slots[k-106];
    return slot?{...d,...slot,table:catalogData.panel.tables[slot.scale]}:d;
  });
}
