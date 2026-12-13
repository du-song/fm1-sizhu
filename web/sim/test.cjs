// Exercise each direct-ID SZP1 file through the same virtual hardware as the AudioWorklet.
const fs=require('node:fs'),assert=require('node:assert/strict');
const folder=__dirname+'/../music/library/';
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/fm1.wasm'));
const manifest=require(folder+'manifest.json');
for(const song of manifest){
  const ex=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{
    random_get(ptr,n){require('node:crypto').randomFillSync(new Uint8Array(ex.memory.buffer,ptr,n));return 0;}
  }}).exports;
  ex._initialize();
  const mem=ex.memory.buffer;
  new Uint8Array(mem,ex.sim_bytes(),3840).set(fs.readFileSync(folder+song.stem+'.szp1.fun'));
  assert.equal(ex.sim_init(),44100);
  assert.equal(ex.sim_tempo(0),song.bpm);
  assert.deepEqual([0,1,2,3].map(t=>ex.sim_instrument(t)),song.trackIds,song.title);
  assert.equal(ex.sim_motion(),song.motion);
  const read=()=>Array.from({length:16},(_,i)=>ex.sim_param(i>>2,4+(i&3))).join(',');
  const base=read();
  let peak=0,changed=false;
  const audio=new Float32Array(mem,ex.web_out_l(),1024);
  for(let i=0;i<50||(!changed && i<song.seconds*44);i++){
    ex.web_render(1024);
    if(read()!==base)changed=true;
    for(const x of audio)peak=Math.max(peak,Math.abs(x));
  }
  assert.ok(changed,song.title+' technique controls unchanged');
  assert.ok(peak>.001 && peak<=1,song.title+' '+peak);
  assert.ok(ex.sim_step()>0 && ex.sim_step()<song.steps);
  assert.ok(new Set(new Uint16Array(mem,ex.sim_screen(),57600)).size>4);
  ex.sim_transport(0);ex.web_render(1024);
  ex.sim_tempo(140);
  ex.sim_transport(1);ex.web_render(1024);
  assert.equal(ex.sim_step(),0);
  assert.equal(ex.sim_tempo(0),140);
}
console.log('Simulator instruments, techniques, playback, screen, restart and tempo passed for '+manifest.length+' projects');
