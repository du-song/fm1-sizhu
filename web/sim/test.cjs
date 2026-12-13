// Exercise each direct-ID SZP1 file through the same virtual hardware as the AudioWorklet.
const fs=require('node:fs'),assert=require('node:assert/strict');
const folder=__dirname+'/../music/library/';
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/fm1.wasm'));
const manifest=require(folder+'manifest.json');
// The opening of 二泉映月 is a single fall from E5 to C♯5. Estimate the
// period in short windows so a missing pitch lock or retrigger is audible
// to the test even when the project format still round-trips.
function checkFall(audio){
  const pitches=[];
  for(const ms of [50,150,250,350,450]){
    const start=Math.round(ms*44.1)-900;
    let best=Infinity,period=0;
    for(let lag=60;lag<=88;lag++){
      let error=0;
      for(let i=start;i<start+1800;i++)error+=(audio[i]-audio[i+lag])**2;
      if(error<best){best=error;period=lag;}
    }
    pitches.push(69+12*Math.log2(44100/(period*440)));
  }
  assert.ok(pitches[0]>75.5 && Math.abs(pitches[4]-73)<.35 &&
    pitches.slice(1).every((v,i)=>v<pitches[i] && pitches[i]-v<1.45),
    '二泉映月 opening slide '+pitches.join(', '));
}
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
  const opening=song.title==='二泉映月'?new Float32Array(22*1024):null;
  for(let i=0;i<50||(!changed && i<song.seconds*44);i++){
    ex.web_render(1024);
    if(opening && i<22)opening.set(audio,i*1024);
    if(read()!==base)changed=true;
    for(const x of audio)peak=Math.max(peak,Math.abs(x));
  }
  if(opening)checkFall(opening);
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
