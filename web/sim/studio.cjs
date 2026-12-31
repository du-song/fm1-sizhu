// SPDX-License-Identifier: GPL-3.0-only
// Exercise Studio's sound loader against the real firmware decoder and renderer.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const panel=JSON.parse(execFileSync(process.execPath,[__dirname+'/controls.cjs']));
const engine=require('../../src/registry/engine.json');
const {models}=JSON.parse(execFileSync('python3',[__dirname+'/../instruments.py','--data']));
const page={models,catalogData:{panel,engine},atob,TextEncoder,local:en=>en};
vm.runInNewContext(['device','controls','project'].map(name=>fs.readFileSync(__dirname+'/../'+name+'.js','utf8')).join('\n')+
  '\nthis.api={Project,projectHash,trackControls};',page);
const {Project:P,projectHash,trackControls}=page.api;
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/fm1.wasm'));
const seal=b=>b.writeUInt32LE(projectHash(b),3836);
const b=Buffer.from(panel.blank,'base64'),p=P.base(0);
const step=P.offset(0,0);
b.set([60,0,0,0,1,105],step);
b[p+39]=47;
const rows=[
  {track:0,step:1,param:106,value:33,lock:true},
  {track:0,step:2,param:112,value:41,lock:false},
  {track:0,step:3,param:36,value:43,lock:true},
  {track:1,step:0,param:106,value:248,lock:true}
];
P.writeEvents(b,rows);
b[2921]=3;
let total=0;
for(const [key,bank] of Object.entries(panel.engines)){
  const id=Number(key);
  for(const preset of bank.presets){
    P.applySound(b,0,P.factorySound(id,preset.slot));
    assert.equal(P.engine(b,0),id);
    assert.equal(P.instrument(b,0),0);
    assert.equal(b[p+39],47);
    assert.equal(b[step],60);
    assert.deepEqual(Array.from(P.events(b),e=>({...e})),rows.slice(2));
    seal(b);
    assert.deepEqual(Buffer.from(P.encode(P.readProject(b))),b);
    const ex=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{random_get:()=>0}}).exports;
    ex._initialize();
    const raw=Buffer.from(ex.memory.buffer,ex.sim_bytes(),3840);
    raw.set(b);
    assert.equal(ex.sim_studio(0),44100,bank.name+' '+preset.name);
    const defs=trackControls(b,0);
    for(let k=106;k<114;k++)assert.equal(ex.sim_param(0,k-106),b[p+k]-64,bank.name+' '+preset.name+' '+k);
    const audio=new Float32Array(ex.memory.buffer,ex.web_out_l(),1024);
    for(let i=0;i<5;i++){
      ex.sim_studio_render(1024,1);
      assert.ok(audio.every(Number.isFinite));
    }
    const k=bank.motion.find(i=>i>=106&&!defs[i].options);
    const v=raw[p+k]===64+defs[k].max?defs[k].min:defs[k].max;
    raw[p+k]=64+v;
    seal(raw);
    assert.equal(ex.sim_edit(),1);
    assert.equal(ex.sim_param(0,k-106),v);
    total++;
  }
}
assert.deepEqual(Object.keys(panel.engines).map(Number),[0,2,3,4,5,6,7,8,9,10,11,12,13,14]);
for(const slot of engine.slots){
  P.applySound(b,0,P.factorySound(engine.engine_id,slot));
  seal(b);
  assert.equal(P.instrument(b,0),slot);
  assert.deepEqual(Buffer.from(P.encode(P.readProject(b))),b);
}
console.log('Studio factory presets, mixed tracks, JSON, locks and live controls passed for '+total+' Felucca sounds and '+engine.slots.length+' SiZhu models');

// A silent IMA clip must replace the empty slot's audible fallback tone.
P.applySound(b,0,P.factorySound(4,0));
b[p+106]=64+5;
seal(b);
function samplePeak(load){
  const ex=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{random_get:()=>0}}).exports;
  ex._initialize();
  const mem=ex.memory.buffer;
  Buffer.from(mem,ex.sim_bytes(),3840).set(b);
  if(load){
    const clip=Buffer.from(mem,ex.sim_sample(0),512+4096);
    clip.fill(0);
    clip.write('FSMP');clip[4]=1;clip[6]=1;
    clip.writeUInt32LE(4096,16);
    clip.writeUInt32LE(require('node:zlib').crc32(clip.subarray(512)),20);
    clip.writeUInt32LE(8192,36);clip.writeUInt32LE(8191,44);
    clip.writeUInt32LE(32768,48);clip.writeUInt16LE(60*16,52);clip[58]=127;
  }
  assert.equal(ex.sim_studio(-1),44100);
  const audio=new Float32Array(mem,ex.web_out_l(),1024);
  let peak=0;
  for(let i=0;i<5;i++){
    ex.sim_studio_render(1024,1);
    for(const x of audio)peak=Math.max(peak,Math.abs(x));
  }
  return peak;
}
assert.ok(samplePeak(false)>.01);
assert.ok(samplePeak(true)<.0001);
console.log('Studio previews attached sample audio in WASM');
