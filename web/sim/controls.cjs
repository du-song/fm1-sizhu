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
  formats[[index,insert,sync].join('.')]=tables.indexOf(text);
}
for(let k=0;k<114+27;k++)scale(k);
for(const k of [1,2,4])scale(k,0,1);
for(const type of [1,5,6])for(const k of [97,98,99])scale(k,type);
console.log(JSON.stringify({factory,names,motion,formats,tables:tables.map(t=>JSON.parse(t)),blank}));
