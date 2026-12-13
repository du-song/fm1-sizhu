// Keep pitches, velocities, nudges, gates and E1–E3 identical. Remove only K1–K4 motion.
const fs=require('node:fs'),assert=require('node:assert/strict');
const folder=__dirname+'/../music/library/';
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/fm1.wasm'));
const manifest=require(folder+'manifest.json');
function withoutTechniques(bytes){
  const plain=Buffer.from(bytes);
  // The direct-ID and lock bitmaps follow the record indices when compacting.
  const marked=(offset,i)=>bytes[offset+(i>>3)]&(1<<(i&7));
  plain.fill(0,3776,3808);
  let n=0;
  for(let k=0;k<bytes[2920];k++){
    const pos=2924+3*k;
    if(!marked(3776,k)&&(bytes[pos+1]&127)>=110)continue;
    for(const offset of [3776,3792]){
      if(marked(offset,k))plain[offset+(n>>3)]|=1<<(n&7);
    }
    bytes.copy(plain,2924+3*n++,pos,pos+3);
  }
  plain[2920]=n;
  plain.fill(0,2924+3*n,3308);
  return signed(plain);
}
function signed(plain){
  let hash=2166136261;
  for(const v of plain.subarray(0,3836))hash=Math.imul(hash^v,16777619);
  plain.writeUInt32LE(hash>>>0,3836);
  return plain;
}
function engine(bytes,page=null){
  const ex=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{
    random_get(ptr,n){new Uint8Array(ex.memory.buffer,ptr,n).fill(42);return 0;}
  }}).exports;
  ex._initialize();
  const mem=ex.memory.buffer;
  const raw=new Uint8Array(mem,ex.sim_bytes(),3840);
  raw.set(bytes);
  assert.equal(page===null?ex.sim_init():ex.sim_studio(page),44100);
  const audio=new Float32Array(mem,ex.web_out_l(),1024);
  const render=()=>{ex.web_render(1024);return audio;};
  render.edit=b=>{raw.set(b);return ex.sim_edit();};
  render.ex=ex;
  return render;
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
// Each Studio page loops within the visible steps, including the final short page.
for(const song of manifest){
  const data=fs.readFileSync(folder+song.stem+'.szp1.fun');
  const full=engine(data,-1);
  full.ex.sim_tempo(240);
  const pass=()=> {
    for(let i=0;i<12*(song.steps+1);i++){
      if(full.ex.sim_studio_render(1024,0))return i+1;
    }
    assert.fail('No automatic stop for '+song.title);
  };
  const expected=full.ex.sim_step_frames()*song.steps;
  if(song.stem==='068')assert.equal(expected,61*3675); // Three steps per beat at 240 BPM
  assert.ok(Math.abs(pass()*1024-expected)<2048,song.title);
  for(let start=0;start<song.steps;start+=8){
    const loop=engine(data,start);
    const size=Math.min(8,song.steps-start);
    loop.ex.sim_tempo(240);
    const seen=new Set();
    for(let i=0;i<12*(size+1);i++){
      assert.equal(loop.ex.sim_studio_render(1024,1),0);
      const step=loop.ex.sim_track_step(0);
      assert.ok(step>=start && step<start+size);
      if(step===start && seen.size===size)break;
      seen.add(step);
    }
    assert.equal(seen.size,size);
    assert.equal(loop.ex.sim_track_step(0),start);
    let ended=false;
    for(let i=0;i<12*(size+1) && !ended;i++)ended=loop.ex.sim_studio_render(1024,0);
    assert.ok(ended,'Loop off should stop at the next boundary');
    assert.equal(loop.ex.sim_track_step(0),start);
  }
}
const source=fs.readFileSync(folder+'150.szp1.fun');
const a=engine(source,0),b=engine(source,0);
assert.equal(difference(a,b,5),false);
const edit=Buffer.from(source);
edit[184+9]^=1;
assert.equal(b.edit(edit),0);
assert.equal(b.edit(signed(edit)),1);
assert.equal(a.ex.sim_step(),b.ex.sim_step());
assert.ok(difference(a,b,44),'Live pitch edit must change the rendered audio');
edit.writeUInt16LE(120,8);
edit.writeUInt16LE(33,3760);
edit.writeUInt16LE(33,3762);
assert.equal(b.edit(signed(edit)),1);
assert.equal(b.ex.sim_tempo(0),120);
assert.equal(b.ex.sim_instrument(0),33);
console.log('Studio single passes, page loops, live edits and checksum validation passed.');
