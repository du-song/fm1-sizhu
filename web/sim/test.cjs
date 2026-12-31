// Exercise each direct-ID SZP1 file through the same virtual hardware as the AudioWorklet.
const fs=require('node:fs'),assert=require('node:assert/strict');
const folder=__dirname+'/../music/library/';
const wasm=new WebAssembly.Module(fs.readFileSync(__dirname+'/fm1.wasm'));
for(const name of ['track','home','page','play','rec','octave','load']){
  assert(WebAssembly.Module.exports(wasm).some(e=>e.kind==='function'&&e.name==='panel_'+name),name)
}
const manifest=require(folder+'manifest.json');
// The approved erhu score starts with a 900 ms rest, five short notes
// and a sustained A3. Measure the actual pitches between bow changes.
function checkOpening(audio){
  assert.ok(audio.subarray(0,38000).every(x=>Math.abs(x)<.001));
  for(const [i,note] of [64,62,64,60,59,57].entries()){
    const start=Math.round((1.02+.30*i)*44100);
    const expected=44100/(440*2**((note-69)/12));
    let best=Infinity,period=0;
    for(let lag=Math.floor(expected*.85);lag<=expected*1.15;lag++){
      let error=0;
      for(let j=start;j<start+2050;j++)error+=(audio[j]-audio[j+lag])**2;
      if(error<best){best=error;period=lag;}
    }
    assert.ok(Math.abs(12*Math.log2(expected/period))<.6,'二泉映月 opening note '+i);
  }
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
  const blocks=song.title==='二泉映月'?114:50;
  const opening=song.title==='二泉映月'?new Float32Array(blocks*1024):null;
  for(let i=0;i<blocks||(!changed && i<song.seconds*44);i++){
    ex.web_render(1024);
    if(opening && i<blocks)opening.set(audio,i*1024);
    if(read()!==base)changed=true;
    for(const x of audio)peak=Math.max(peak,Math.abs(x));
  }
  if(opening)checkOpening(opening);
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

// Exercise live edits with real WASM, including the first eight-step page.
// A held automation event overrides a default until the event is removed.
{
  const ex=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{
    random_get(ptr,n){require('node:crypto').randomFillSync(new Uint8Array(ex.memory.buffer,ptr,n));return 0;}
  }}).exports;
  ex._initialize();
  const b=Buffer.from(ex.memory.buffer,ex.sim_bytes(),3840);
  b.set(fs.readFileSync(folder+manifest[0].stem+'.szp1.fun'));
  function seal(){
    let hash=2166136261;
    for(const x of b.subarray(0,3836))hash=Math.imul(hash^x,16777619);
    b.writeUInt32LE(hash>>>0,3836);
  }
  b.fill(0,2920,3308);
  b.fill(0,3776,3808);
  b[68+110]=64+11;
  seal();
  assert.equal(ex.sim_studio(0),44100);
  ex.sim_studio_render(1024,1);
  assert.equal(ex.sim_param(0,4),11);
  const update=expected=>{
    seal();
    assert.equal(ex.sim_edit(),1);
    assert.equal(ex.sim_param(0,4),expected);
  };
  b[68+110]=64+34;
  update(34);
  b.set([2,1,0,0,0,110,78,8,110,55],2920);
  update(78);
  assert.equal(ex.sim_motion(),1);
  b[68+110]=64+19;
  update(78);
  b[2926]=96;
  update(96);
  b[2921]=0;
  update(19);
  b[2921]=1;
  update(96);
  b[2920]=0;
  update(19);
  assert.equal(ex.sim_motion(),0);
  console.log('Studio live defaults, page limits, automation edits and removal passed');
}
