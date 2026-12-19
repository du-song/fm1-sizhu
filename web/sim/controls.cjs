// SPDX-License-Identifier: GPL-3.0-only
// Generate once per site build. The editor works without fetching a simulator.
const fs=require('node:fs'),assert=require('node:assert/strict');
const engine=require('../../src/registry/engine.json');
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/fm1.wasm'));
const ex=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{random_get:()=>0}}).exports;
ex._initialize();
ex.web_nor_erase();
ex.web_boot();
const data=Buffer.from(ex.memory.buffer,ex.sim_bytes(),3840);
// The project of a new device: four SiZhu parts without notes. A compact score starts from it.
assert.equal(ex.sim_blank(),1);
const blank=data.toString('base64');
const factory={},names=[],motion=[],formats={},tables=[];
assert.equal(ex.sim_engine(engine.engine_id),engine.slots.length);
for(const [slot,id] of engine.slots.entries()){
  assert.equal(ex.sim_factory(slot),id);
  const values=Array.from(data.subarray(0,114),v=>v===255?null:v-64);
  assert.equal(values[106],slot);
  values[106]=id;
  factory[id]=values;
  names.push(data.toString("ascii",228,data.indexOf(0,228)));
  if(!slot)for(let i=0;i<114;i++)if(data[114+i])motion.push(i);
}
// Deduplicate common scales, including the insert and tempo-sync variants.
function scale(index,insert=0,sync=0){
  const values={};
  for(let v=-64;v<=127;v++){
    if(!ex.sim_display(index,v,insert,sync))continue;
    const label=data.toString('ascii',0,data.indexOf(0));
    if(label!==String(v))values[v]=label;
  }
  if(!Object.keys(values).length)return;
  const text=JSON.stringify(values);
  if(!tables.includes(text))tables.push(text);
  return tables.indexOf(text);
}
function common(...args){
  const [k,insert=0,sync=0]=args;
  formats[[k,insert,sync].join('.')]=scale(...args);
}
for(let k=0;k<114+27;k++)common(k);
for(const k of [1,2,4])common(k,0,1);
for(const type of [1,5,6])for(const k of [97,98,99])common(k,type);
const string=p=>data.toString('ascii',p,data.indexOf(0,p));
const engines={};
for(let id=0;id<engine.control_revisions.length;id++){
  if(id===engine.engine_id)continue;
  const count=ex.sim_engine(id);
  if(!count)continue;
  const name=string(0),presets=[],motion=[];
  let defaults;
  for(let slot=0;slot<count;slot++){
    if(!ex.sim_factory(slot))continue; // retired alias
    const values=Array.from(data.subarray(0,114),v=>v===255?null:v-64);
    if(!defaults){
      defaults=values;
      for(let i=0;i<114;i++)if(data[114+i])motion.push(i);
    }
    const changes=values.flatMap((v,i)=>v===defaults[i]?[]:[i,v]);
    const preset={slot,name:string(228),changes};
    if(name==='FM6')preset.patch=data.toString('base64',244,372);
    presets.push(preset);
  }
  const descriptors=new Map();
  function descriptor(k,a=0,b=0){
    const key=ex.sim_control(k,a,b);
    if(!key)return null;
    if(descriptors.has(key))return descriptors.get(key);
    const d={label:string(3),min:data[0]-64,max:data[1]-64};
    if(data[2]){
      d.options=[];
      for(let v=d.min;v<=d.max;v++)if(ex.sim_choice(k,v))
        d.options.push([v,[string(0),string(24)].filter(Boolean).join(' ')]);
    }else d.scale=scale(106+k);
    descriptors.set(key,d);
    return d;
  }
  const controls=Array.from({length:8},(_,i)=>descriptor(i)),variants=[];
  for(const k of [0,1]){
    for(const [value] of controls[k]?.options||[]){
      for(let i=0;i<8;i++){
        const d=descriptor(i,k?0:value,k?value:0);
        if(d!==controls[i])variants.push([k,value,i,d]);
      }
    }
  }
  engines[id]={name,defaults,presets,motion,controls,variants};
}
console.log(JSON.stringify({factory,names,motion,engines,formats,tables:tables.map(t=>JSON.parse(t)),blank}));
