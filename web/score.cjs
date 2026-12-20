// SPDX-License-Identifier: GPL-3.0-only
// Check the compact score codec with the page's own scripts, each example in the
// documents for LLM tools, and the result in the same virtual hardware as Studio.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const root=__dirname+'/../';
const run=(cmd,args)=>JSON.parse(execFileSync(cmd,args,{maxBuffer:1<<26}));
const catalogData={...run(process.env.PYTHON||'python3',[__dirname+'/llm.py','--data']),hant:{},
  panel:run(process.execPath,[__dirname+'/sim/controls.cjs'])};
const page={console,TextEncoder,atob,btoa,Intl,catalogData,models:catalogData.models,navigator:{languages:['en']},location:{pathname:'/'},
  document:{querySelectorAll:()=>[]}};
vm.createContext(page);
vm.runInContext(['browser-language','language','device','controls','project','score'].map(f=>fs.readFileSync(__dirname+'/'+f+'.js','utf8')).join('\n')+
  '\n;globalThis.api={Project,Score,projectFormat};',page);
const {Project,Score}=page.api;
// Values from the page's context have their own Array and Object. Compare plain copies.
const plain=value=>JSON.parse(JSON.stringify(value));
const read=bytes=>plain(Project.readProject(bytes)),link=text=>plain(Score.fromLink(text));
const score=(tracks,more={})=>({format:'sizhu-score',version:1,bpm:120,tracks,...more});
const same=(a,b)=>assert.ok(Buffer.from(a).equals(Buffer.from(b)));
const refuses=(file,pattern)=>assert.throws(()=>Score.encode(file),pattern);

// Fields, steps and the factory sound.
{
  const b=Score.encode(score([
    {instrument:33,notes:'D4 - E4 - F#4v100 0 | A4+D5 Bb3 Cs4 . ',level:80,pan:-10,gate:100,velocity:70,techniques:{vibrato:55}},
    {instrument:248,notes:['C2 0 E2 0 C2 C2','E2 0 C2 0']}],{name:'TEST 1',bpm:72,division:'1/8',bar:6}));
  const file=read(b),[erhu,kit,empty]=file.tracks;
  assert.equal(file.name,'TEST 1');
  assert.equal(file.globals.bpm,72);
  assert.deepEqual(file.tracks.map(t=>t.instrumentId),[33,248,97,248]);
  assert.deepEqual([erhu.parameters.length,kit.parameters.length,empty.parameters.length],[10,10,10]);
  assert.ok(file.tracks.every(t=>t.parameters.division===1&&t.browseId===t.instrumentId&&!t.parameters.mute));
  assert.deepEqual([erhu.parameters.level,erhu.parameters.pan,erhu.parameters.gate,kit.parameters.level,kit.parameters.gate],[80,-10,100,104,127]);
  // Presets loads the same values for the erhu. The score changes only 揉弦.
  const sound=catalogData.panel.factory[33];
  assert.deepEqual(Object.values(erhu.techniques),[sound[110],55,sound[112],sound[113]]);
  assert.deepEqual(Object.values(erhu.body),sound.slice(107,110));
  assert.equal(erhu.parameters.attack,sound[1]);
  const steps=erhu.steps.slice(0,10);
  assert.deepEqual(steps.map(s=>s.type),['note','tie','note','tie','note','rest','note','note','note','rest']);
  assert.deepEqual(steps.map(s=>s.notes),[[62],[],[64],[],[66],[],[69,74],[58],[61],[]]);
  assert.deepEqual(steps.map(s=>s.velocity),[70,0,70,0,100,0,70,70,70,0]);
  assert.deepEqual(kit.steps.slice(0,10).map(s=>s.notes[0]??0),[36,0,40,0,36,36,40,0,36,0]);
  assert.ok(!file.motion.length&&!file.chain.length&&!empty.steps.some(s=>s.notes.length));
  // The result is a normal project: the text JSON codec returns the same bytes.
  same(Project.encode(file),b);
}
// Kouxian uses a permanent ID, not its position in the display list.
{
  const techniques={pluckForce:93,mouthShape:26,tonguePosition:64,reedDamping:12};
  const b=Score.encode(score([{instrument:249,notes:'D2 - - -',techniques}]));
  const file=read(b);
  assert.equal(file.tracks[0].instrumentId,249);
  assert.deepEqual(file.tracks[0].techniques,techniques);
  same(Project.encode(file),b);
}
// A held sung note keeps a separate overtone target and subharmonic.
{
  const techniques={throatPressure:78,harmonics:60,mouthShape:101,subharmonic:25};
  const b=Score.encode(score([{instrument:250,notes:'D3 - - -',techniques}]));
  const file=read(b);
  assert.equal(file.tracks[0].instrumentId,250);
  assert.deepEqual(file.tracks[0].techniques,techniques);
  same(Project.encode(file),b);
}
// A list holds one phrase for each entry. A title replaces the project name in Studio.
{
  const rows=Score.entries([score([{instrument:2,notes:'C4'}],{title:'茉莉花 · 一'}),score([{instrument:2,notes:'D4'}],{name:'PART 2'})],'two.json');
  assert.deepEqual(plain(rows.map(r=>[r.title,r.en])),[['茉莉花 · 一','two.json'],['PART 2','two.json']]);
  assert.ok(Score.is([{},{format:'sizhu-score'}])&&!Score.is({format:'sizhu-project'})&&!Score.is(null));
  assert.throws(()=>Score.entries([score([{instrument:2,notes:'C4'}]),score([{instrument:2,notes:'H4'}])],'x'),/step 1: "H4" is not a note.*phrase 2/);
}
// The link carries the same score as text, or as percent-encoded JSON.
{
  const file=score([{instrument:2,notes:'E4 E4 G4 - A4v110 0 C5+E5 -'},{instrument:109,notes:'C4 - - - G3 - - -'}],
    {name:'MO LI HUA',title:'Jasmine Flower',bpm:72,division:'1/8',bar:4});
  const text='name=MO_LI_HUA&title=Jasmine_Flower&bpm=72&div=1/8&bar=4&t=2:E4,E4,G4,-,A4v110,0,C5+E5,-&t=109:C4,-,-,-,G3,-,-,-';
  assert.deepEqual({...link(text),tracks:0},{...file,tracks:0});
  same(Score.encode(Score.fromLink(text)),Score.encode(file));
  assert.deepEqual(link(encodeURIComponent(JSON.stringify(file))),file);
  assert.deepEqual(link(JSON.stringify([file])),[file]);
  assert.deepEqual(link('bpm=90&t=33:Fs4%20G4').tracks,[{instrument:33,notes:'Fs4 G4'}]);
  for(const [bad,pattern] of [['bpm=72&tempo=3',/unknown field "tempo"/],['bpm=x&t=2:C4',/link: bpm/],['t=guzheng:C4',/instrument ID/],
    ['bpm',/not key=value/],['bpm=72&t=2:C4%',/percent-encoding/]])assert.throws(()=>Score.fromLink(bad),pattern);
  refuses(Score.fromLink('t=2:C4'),/bpm/);
}
// Each refusal names the place, so that the writer can correct the score.
{
  const one=(notes,more)=>score([{instrument:2,notes,...more}]);
  for(const [file,pattern] of [
    [one('C4 H4'),/track 1, step 2: "H4" is not a note/],[one('- C4'),/step 1: "-" has no note to hold/],[one('C4 0 -'),/step 3: "-" has no note/],
    [one('C4+E4+G4+B4+D5'),/4 notes at most/],[one('C4v0'),/velocity/],[one('C4v128'),/velocity/],[one('C4 -v90'),/put "v" on the note/],
    [one('0v90'),/a rest takes no/],[one('C4v'),/"C4v"/],[one('C4v9v9'),/"C4v9v9"/],[one('C4~'),/"C4~" is not a note/],[one('0 0'),/no notes/],[one(''),/0 steps/],[one(Array(65).fill('C4').join(' ')),/65 steps/],
    [{...one('C4 C4 C4 | C4 C4 | C4'),bar:3},/bar 2: 2 steps, expected 3/],[one('G9 A9'),/outside MIDI/],[one('C4',{techniques:{bowPressure:5}}),/Guzheng has no technique "bowPressure"/],
    [one('C4',{techniques:{vibrato:128}}),/vibrato/],[one('C4',{level:128}),/level/],[one('C4',{pan:64}),/pan/],[one('C4',{gate:0}),/gate/],
    [one('C4',{instrumentId:2}),/unknown field "instrumentId"/],[score([{instrument:3,notes:'C4'}]),/unknown instrument 3/],
    [score([{instrument:'erhu',notes:'C4'}]),/unknown instrument "erhu"/],[score([]),/1…4 tracks/],
    [score(Array(5).fill({instrument:2,notes:'C4'})),/1…4 tracks/],[{...one('C4'),bpm:300},/bpm/],[{...one('C4'),version:2},/version 1/],
    [{...one('C4'),name:'A NAME TOO LONG'},/name/],[{...one('C4'),name:'茉莉花'},/name/],[{...one('C4'),division:'1/3'},/division: use 1\/4, 1\/8, 1\/16/],
    [{...one('C4'),tempo:90},/unknown field "tempo"/],[{...one('C4'),division:'2BAR'},/division: use/],
    [{...one('C4 C4 C4 | C4 H4 C4'),bar:3},/track 1, step 5 \(bar 2, step 2\): "H4" is not a note/]]){
    refuses(file,pattern);
  }
  // An incomplete first bar is an upbeat. An incomplete last bar ends the phrase.
  Score.encode({...one('G4 | C5 C5 C5 | E5 E5 E5 | G5 |'),bar:3});
  assert.equal(read(Score.encode(one(Array(64).fill('C4').join(',')))).tracks[0].parameters.length,64);
}
{
  const mixed=score([{engine:'ANALOG',preset:'SAW LEAD',notes:'C3 -',parameters:{insert:'Crush',insertMix:60}},
    {engine:10,notes:'C2 D2'},{engine:'grain',sample:'USR2',notes:'C4'},
    {engine:'SLICE',sample:'USR2',notes:'C4'}],{globals:{reverbType:'Spring'}});
  const raw=Score.encode(mixed),file=read(raw);
  assert.deepEqual(file.tracks.map(t=>t.engineId),[0,10,8,13]);
  assert.deepEqual(file.tracks.map(t=>t.parameters.engine1),[0,0,6,2]);
  assert.equal(file.tracks[0].parameters.insert,5);
  assert.equal(file.globals.reverbType,1);
  same(raw,Project.encode(file));
  file.tracks[0].preset='Saw Lead';
  file.tracks[2].engineId='GRAIN';
  file.tracks[2].parameters.engine1='USR2';
  file.tracks[0].parameters.insert='Crush';
  file.globals.reverbType='Spring';
  same(raw,Project.encode(file));
  file.tracks[2].parameters.engine1=99;
  assert.throws(()=>Project.encode(file),/engine1/);
  for(const [track,pattern] of [[{engine:'DIGITAL'},/unknown engine/],[{engine:4,preset:'wrong'},/preset/],
    [{engine:4,sample:'USR4'},/engine1/],[{engine:'FM6',sample:1},/sample requires/],
    [{engine:'ANALOG',parameters:{engine1:99}},/engine1/],[{engine:4,instrument:2},/either engine/]])
    refuses(score([{...track,notes:'C4'}]),pattern);
}
// The examples in the documents are the ones that an LLM copies.
const published=[];
for(const [name,scores,links] of [['web/llms.txt',1,1],['doc/SCORE-FORMAT.md',3,2]]){
  const text=fs.readFileSync(root+name,'utf8');
  const blocks=[...text.matchAll(/```json\n([\s\S]*?)```/g)].map(m=>JSON.parse(m[1])).filter(Score.is);
  const found=[...text.matchAll(/https:\/\/sizhu\.rollingcode\.org\/#score=([^\s)`"<>]+)/g)].map(m=>Score.fromLink(m[1]));
  assert.ok(blocks.length>=scores&&found.length>=links,name+' needs its examples');
  // The first link of a document is the same music as its first example.
  same(Score.encode(found[0]),Score.encode([].concat(blocks[0])[0]));
  for(const file of [...blocks,...found]){
    for(const row of Score.entries(file,name))published.push([name+' · '+row.title,row.bytes]);
  }
}

// The firmware must accept and play the result.
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/sim/fm1.wasm'));
function play(bytes,seconds){
  const ex=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{random_get:()=>0}}).exports;
  ex._initialize();
  new Uint8Array(ex.memory.buffer,ex.sim_bytes(),3840).set(bytes);
  assert.equal(ex.sim_studio(-1),44100,'The firmware refused the project');
  const left=new Float32Array(ex.memory.buffer,ex.web_out_l(),1024);
  const audio=new Float32Array(Math.ceil(seconds*44100/64)*64),starts=[];
  const second=[];
  let ended=false;
  for(let at=0;at<audio.length&&!ended;at+=64){
    const step=ex.sim_track_step(0);
    if(second.at(-1)!==ex.sim_track_step(1))second.push(ex.sim_track_step(1));
    ended=!!ex.sim_studio_render(64,0);
    audio.set(left.subarray(0,64),at);
    starts[step]??=at;
  }
  return {audio,starts,ended,second,instruments:[0,1,2,3].map(t=>ex.sim_instrument(t))};
}
const level=(audio,from,n)=>Math.sqrt(audio.subarray(from,from+n).reduce((sum,x)=>sum+x*x,0)/n);
// The new models share a project with Felucca sounds and keep their own controls.
{
  const raw=Score.encode(score([
    {instrument:250,notes:'D3 - - -',techniques:{harmonics:60}},
    {instrument:249,notes:'D2 0 A2 0',techniques:{mouthShape:38}},
    {engine:'ANALOG',preset:'SAW LEAD',notes:'D3+A3 - - -'},
    {engine:'DRUM',notes:'C2 0 D2 0'}
  ]));
  const file=read(raw);
  assert.equal(file.tracks[0].techniques.harmonics,60);
  assert.equal(file.tracks[1].techniques.mouthShape,38);
  same(Project.encode(file),raw);
  const {instruments,ended,audio}=play(raw,2);
  assert.deepEqual(instruments,[250,249,0,0]);
  assert.ok(ended&&audio.some(x=>Math.abs(x)>.01)&&audio.every(Number.isFinite));
}
function midi(audio,from,expected){
  // The period with the least difference near the expected pitch.
  const period=44100/(440*2**((expected-69)/12));
  let best=Infinity,found=0;
  for(let lag=Math.floor(period*.8);lag<=period*1.25;lag++){
    let error=0;
    for(let j=from;j<from+2048;j++)error+=(audio[j]-audio[j+lag])**2;
    if(error<best){best=error;found=lag;}
  }
  return 69+12*Math.log2(44100/found/440);
}
{
  // 120 BPM in 1/16 steps: 5,512 samples for each step.
  const notes='C5 - - - 0 0 0 0 E5 G5 A5 - 0 0 0 0';
  const {audio,starts,ended,instruments}=play(Score.encode(score([{instrument:109,notes}])),3);
  assert.deepEqual(instruments,[109,33,97,248]);
  assert.ok(ended,'A phrase of 16 steps ends after two seconds');
  const late=step=>starts[step]+2400;
  for(const [step,note] of [[1,72],[3,72],[8,76],[9,79],[11,81]]){
    assert.ok(Math.abs(midi(audio,late(step),note)-note)<.5,'step '+(step+1)+' plays MIDI '+note);
  }
  // A tie holds the note at full level. A rest lets it end: only the release and the reverb stay.
  const held=level(audio,late(3),2048);
  assert.ok(held>.01&&held>level(audio,late(1),2048)*.5,'The tie holds C5');
  assert.ok(level(audio,late(7),2048)<held*.25&&level(audio,late(15),2048)<held*.25,'The rests let the note end');
  assert.ok(level(audio,late(11),2048)>held*.3,'The tie holds A5');
}
{
  // Four full parts at the default level stay below full scale.
  const line='C4+E4+G4+C5 - D4+F4+A4+D5 - E4+G4+B4+E5 - G4+C5+E5+G5 -';
  const {audio}=play(Score.encode(score([2,33,97,117].map(instrument=>({instrument,notes:line})),{bpm:60})),4);
  const peak=audio.reduce((max,x)=>Math.max(max,Math.abs(x)),0);
  assert.ok(peak>.05&&peak<1,'peak '+peak);
}
{
  // A short part starts again until the longest part ends.
  const {second,ended}=play(Score.encode(score([{instrument:109,notes:'C5 - - - D5 - - - E5 - - -'},{instrument:225,notes:'D4 0 D4 D4'}])),2);
  assert.ok(ended);
  assert.deepEqual(second,[0,1,2,3,0,1,2,3,0,1,2,3]);
}
// One step is the note value that the document gives for each division.
for(const [division,quarter] of Object.entries({'1/4':1,'1/8':2,'1/16':4,'1/32':8,'8T':3,'16T':6,'1/2':.5,'1/1':.25})){
  const {starts,ended}=play(Score.encode(score([{instrument:2,notes:'C4 D4 E4 F4 G4 A4 B4 C5'}],{division,bpm:240})),9);
  const steps=11025/((starts[7]-starts[1])/6);
  assert.ok(ended&&Math.abs(steps/quarter-1)<.02,division+': '+steps+' steps in a quarter note');
}
assert.deepEqual(plain(Score.divisions),['1/4','1/8','1/16','1/32','8T','16T','1/2','1/1']);
for(const [name,bytes] of published){
  const {audio,ended}=play(bytes,40);
  assert.ok(ended&&audio.some(x=>Math.abs(x)>.01)&&audio.every(x=>Math.abs(x)<=1),name);
}
console.log('Score codec, links, refusals, '+published.length+' document examples and simulator playback passed');
