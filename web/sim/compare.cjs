// Keep pitches, velocities, nudges, gates and E1–E3 identical. Remove only K1–K4 motion.
const fs=require('node:fs'),assert=require('node:assert/strict');
const folder=__dirname+'/../music/library/';
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/fm1.wasm'));
const manifest=require(folder+'manifest.json');
function withoutTechniques(bytes){
  const plain=Buffer.from(bytes);
  let n=0;
  for(let k=0;k<bytes[2920];k++){
    const pos=2924+3*k;
    if((bytes[pos+1]&127)<110)bytes.copy(plain,2924+3*n++,pos,pos+3);
  }
  plain[2920]=n;
  plain.fill(0,2924+3*n,3308);
  let hash=2166136261;
  for(const v of plain.subarray(0,3836))hash=Math.imul(hash^v,16777619);
  plain.writeUInt32LE(hash>>>0,3836);
  return plain;
}
function engine(bytes){
  const ex=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{
    random_get(ptr,n){new Uint8Array(ex.memory.buffer,ptr,n).fill(42);return 0;}
  }}).exports;
  ex._initialize();
  const mem=ex.memory.buffer;
  new Uint8Array(mem,ex.sim_bytes(),3840).set(bytes);
  assert.equal(ex.sim_init(),44100);
  const audio=new Float32Array(mem,ex.web_out_l(),1024);
  return ()=>{ex.web_render(1024);return audio;};
}
function difference(a,b,blocks){
  for(let k=0;k<blocks;k++){
    const x=a(),y=b();
    let energy=0;
    for(let i=0;i<x.length;i++)energy+=(x[i]-y[i])**2;
    if(energy>1e-5)return true;
  }
  return false;
}
for(const song of manifest){
  const data=fs.readFileSync(folder+song.stem+'.szp1.fun');
  if(song===manifest[0])assert.equal(difference(engine(data),engine(data),50),false);
  assert.ok(difference(engine(data),engine(withoutTechniques(data)),Math.ceil(song.seconds*44)),song.title);
}
console.log('K1–K4 motion changes rendered audio for all '+manifest.length+' projects.');
