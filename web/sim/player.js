// SPDX-License-Identifier: GPL-3.0-only
// Isolated virtual hardware. Each dialog gets a new RAM and flash image.
function registerSimulator(){
  class SiZhu extends AudioWorkletProcessor {
    constructor({processorOptions:{module,project,seed}}){
      super();
      const ex=new WebAssembly.Instance(module,{wasi_snapshot_preview1:{
        random_get(ptr,n){
          if(n>seed.length)return 1;
          new Uint8Array(ex.memory.buffer,ptr,n).set(seed.subarray(0,n));
          return 0;
        }
      }}).exports;
      ex._initialize();
      const mem=ex.memory.buffer;
      new Uint8Array(mem,ex.sim_bytes(),3840).set(project);
      if(ex.sim_init()!==sampleRate)throw Error('FM-1 initialization failed');
      this.ex=ex;
      this.lcd=new Uint16Array(mem,ex.sim_screen(),240*240);
      this.left=new Float32Array(mem,ex.web_out_l(),1024);
      this.right=new Float32Array(mem,ex.web_out_r(),1024);
      this.next=0;
      this.keys=[];
      this.keyTime=0;
      this.port.onmessage=({data})=>{
        if('keys' in data)this.keys.push(data.keys);
        if('start' in data)ex.sim_transport(data.start);
        if(data.tempo)ex.sim_tempo(data.tempo);
        if(data.exit)this.done=true;
      };
    }
    process(_,outputs){
      if(this.done)return false;
      if(this.keys.length&&currentTime>=this.keyTime){
        this.ex.web_keys(this.keys.shift());
        this.keyTime=currentTime+.024;
      }
      const [l,r]=outputs[0];
      this.ex.web_render(l.length);
      l.set(this.left.subarray(0,l.length));r.set(this.right.subarray(0,r.length));
      if(currentTime>=this.next){
        const fb=this.lcd.slice();
        this.port.postMessage({fb,step:this.ex.sim_step(),tempo:this.ex.sim_tempo(0)},[fb.buffer]);
        this.next=currentTime+1/24;
      }
      return true;
    }
  }
  registerProcessor('sizhu-fm1',SiZhu);
}
const simulator=$('sim'),lcd=$('lcd').getContext('2d');
const frame=lcd.createImageData(240,240);
let session=null,simModule;
function releaseSimulator(){
  if(!session)return;
  session.node?.port.postMessage({exit:true});
  session.node?.disconnect();
  session.audio?.close();
  session=null;
  document.querySelectorAll('.key.active').forEach(k=>k.classList.remove('active'));
}
simulator.onclose=releaseSimulator;
$('simClose').onclick=()=>simulator.close();
function transport(start){
  session.running=start;
  $('simState').textContent=start?local('Playing on loop','循环播放中'):local('Stopped','已停止');
  $('transport').textContent=start?local('Stop','停止'):local('Play','播放');
}
$('transport').onclick=()=>{
  transport(!session.running);
  session.node.port.postMessage({start:session.running});
};
$('restart').onclick=()=>{
  transport(true);
  session.node.port.postMessage({start:true});
};
$('tempo').oninput=()=>{
  const tempo=Number($('tempo').value);
  $('tempoValue').value=tempo+' BPM';
  session.node?.port.postMessage({tempo});
};
$('volume').oninput=()=>{
  const v=Number($('volume').value);
  $('volumeValue').value=v+'%';
  session.gain?.gain.setTargetAtTime(v/100,session.audio.currentTime,.008);
};
function simFrame({fb,step}){
  for(let i=0;i<fb.length;i++){
    const p=(fb[i]>>>8)|(fb[i]<<8);
    frame.data[i*4]=(p>>11&31)*255/31;
    frame.data[i*4+1]=(p>>5&63)*255/63;
    frame.data[i*4+2]=(p&31)*255/31;
    frame.data[i*4+3]=255;
  }
  lcd.putImageData(frame,0,0);
  const meter=$('stepMeter');
  meter.value=session.running?step+1:0;
  $('stepCount').textContent=meter.value+' / '+meter.max;
}
async function openSimulator(song){
  player.pause();
  releaseSimulator();
  const sim=session={keys:0};
  $('simName').textContent=song.title+' · '+local(song.inst,song.zhInst);
  $('simState').textContent=local('Starting simulator…','正在启动模拟器…');
  $('transport').textContent=local('Stop','停止');
  $('restart').disabled=$('transport').disabled=$('tempo').disabled=true;
  $('stepMeter').max=song.steps;$('stepMeter').value=0;$('stepCount').textContent='';
  $('tempo').value=song.bpm;$('tempo').oninput();$('volume').oninput();
  lcd.clearRect(0,0,240,240);
  simulator.showModal();
  function fail(err){
    if(sim!==session)return;
    console.error(err);
    $('simState').textContent=local('Simulator unavailable. Try desktop Chrome or Edge, or use Preview.','模拟器无法启动。请使用桌面版 Chrome 或 Edge，或点击试听。');
    $('transport').disabled=$('restart').disabled=$('tempo').disabled=true;
    sim.audio?.close();sim.audio=null;sim.gain=null;sim.node=null;
  }
  try{
    const audio=sim.audio=new AudioContext({sampleRate:44100});
    const url='data:text/javascript;charset=utf-8,'+encodeURIComponent('('+registerSimulator.toString()+')()');
    simModule??=assetBytes('simWasm').then(bytes=>WebAssembly.compile(bytes))
      .catch(err=>{simModule=null;throw err;});
    await Promise.all([audio.resume(),audio.audioWorklet.addModule(url),simModule]);
    if(sim!==session)return;
    const node=sim.node=new AudioWorkletNode(audio,'sizhu-fm1',{
      numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],
      processorOptions:{project:from64(song.direct),module:await simModule,seed:crypto.getRandomValues(new Uint8Array(64))}
    });
    node.onprocessorerror=fail;
    node.port.onmessage=({data})=>{
      if(sim!==session||!sim.node)return;
      if(sim.running===undefined){
        transport(true);
        $('restart').disabled=$('transport').disabled=$('tempo').disabled=false;
      }
      simFrame(data);
    };
    sim.gain=audio.createGain();sim.gain.gain.value=Number($('volume').value)/100;
    node.connect(sim.gain).connect(audio.destination);
  }catch(e){fail(e);}
}
function createKeys(){
  const names=['F','F♯','G','G♯','A','A♯','B','C','C♯','D','D♯','E'];
  let white=0;
  for(let i=0;i<27;i++){
    const key=document.createElement('button'),name=names[i%12],black=name.includes('♯');
    key.className='key'+(black?' accidental':'');
    key.setAttribute('aria-label',name+(3+Math.floor((i+5)/12)));
    if(black)key.style.left=100*white/16+'%';
    else {key.textContent=name;white++;}
    function set(down){
      if(!session?.node)return;
      key.classList.toggle('active',down);
      session.keys=down?session.keys|1<<i:session.keys&~(1<<i);
      session.node.port.postMessage({keys:session.keys});
    }
    key.onpointerdown=e=>{key.setPointerCapture(e.pointerId);set(true);};
    key.onlostpointercapture=()=>set(false);
    key.onclick=e=>{if(!e.detail){set(true);set(false);}};
    $('keyboard').append(key);
  }
}
createKeys();
