// SPDX-License-Identifier: GPL-3.0-only
// Isolated virtual hardware. Each dialog gets a new RAM and flash image.
function instantiateFM1({module,project,samples,seed}){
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
  for(const {slot,bytes} of samples){
    const ptr=ex.sim_sample(slot-1);
    if(!ptr)throw Error('Invalid sample slot');
    new Uint8Array(mem,ptr,0x14000).set(bytes);
  }
  return ex;
}
function registerSimulator(instantiateFM1){
  class SiZhu extends AudioWorkletProcessor {
    constructor({processorOptions}){
      super();
      const {studio}=processorOptions;
      const ex=instantiateFM1(processorOptions);
      const mem=ex.memory.buffer;
      if((studio?ex.sim_studio(studio.page):ex.sim_init())!==sampleRate)throw Error('FM-1 initialization failed');
      this.studio=studio;
      if(studio){
        this.duration=ex.sim_frames()/sampleRate;
        // Reuse the sequencer's MIDI export buffer. Drain it with the
        // existing display update, never once per sample or per voice.
        this.events=new DataView(mem,ex.sim_midi());
      }
      this.ex=ex;
      this.lcd=new Uint16Array(mem,ex.sim_screen(),240*240);
      this.left=new Float32Array(mem,ex.web_out_l(),1024);
      this.right=new Float32Array(mem,ex.web_out_r(),1024);
      this.next=0;
      this.keys=[];
      this.keyTime=0;
      this.port.onmessage=({data})=>{
        if(studio && 'loop' in data)studio.loop=data.loop;
        if(studio && data.project){
          new Uint8Array(mem,ex.sim_bytes(),3840).set(data.project);
          if(!ex.sim_edit())this.port.postMessage({failed:true});
        }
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
      if(this.studio){
        if(this.ex.sim_studio_render(l.length,this.studio.loop)){
          // Fade to silence at the boundary before a new attack can sound.
          for(let i=0;i<l.length;i++){
            const gain=1-i/l.length;
            l[i]=this.left[i]*gain;
            r[i]=this.right[i]*gain;
          }
          this.port.postMessage({ended:true});
          return false;
        }
      }else this.ex.web_render(l.length);
      l.set(this.left.subarray(0,l.length));r.set(this.right.subarray(0,r.length));
      if(currentTime>=this.next){
        if(this.studio){
          const count=this.ex.sim_midi_count(),notes=[];
          for(let i=0;i<count*8;i+=8){
            const velocity=this.events.getUint8(i+6);
            if(velocity)notes.push({track:this.events.getUint8(i+4),pitch:this.events.getUint8(i+5),velocity});
          }
          this.port.postMessage({duration:this.duration,notes,steps:[0,1,2,3].map(t=>this.ex.sim_track_step(t))});
        }else{
          const fb=this.lcd.slice();
          this.port.postMessage({fb,step:this.ex.sim_step(),tempo:this.ex.sim_tempo(0)},[fb.buffer]);
        }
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
  closeEngine(session);
  session=null;
  document.querySelectorAll('.key.active').forEach(k=>k.classList.remove('active'));
}
simulator.onclose=releaseSimulator;
$('simClose').onclick=()=>simulator.close();
// A link under the keyboard opens a page behind this window: close it first, which stops its sound.
$('simNote').addEventListener('click',e=>{if(e.target.closest('a'))simulator.close();});
function transport(start){
  session.running=start;
  $('simState').textContent=start?local('Playing on loop','循环播放中','循環播放中'):local('Stopped','已停止');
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
function openSimulator(song){
  studio.stop();
  player.pause();
  releaseSimulator();
  const sim=session={keys:0};
  $('simName').textContent=term(song.title)+' · '+local(song.inst,song.zhInst);
  $('simState').textContent=local('Starting simulator…','正在启动模拟器…','正在啟動模擬器…');
  $('transport').textContent=local('Stop','停止');
  $('restart').disabled=$('transport').disabled=$('tempo').disabled=true;
  $('stepMeter').max=song.steps;$('stepMeter').value=0;$('stepCount').textContent='';
  $('tempo').value=song.bpm;$('tempo').oninput();$('volume').oninput();
  lcd.clearRect(0,0,240,240);
  simulator.showModal();
  function fail(err){
    if(sim!==session)return;
    console.error(err);
    $('simState').textContent=local('Simulator unavailable. Try desktop Chrome or Edge, or use Preview.','模拟器无法启动。请使用桌面版 Chrome 或 Edge，或点击试听。','模擬器無法啟動。請使用桌面版 Chrome 或 Edge，或點選試聽。');
    $('transport').disabled=$('restart').disabled=$('tempo').disabled=true;
    closeEngine(sim);
  }
  startEngine(sim,()=>songBytes(song),false,Number($('volume').value)/100,data=>{
    if(sim.running===undefined){
      transport(true);
      $('restart').disabled=$('transport').disabled=$('tempo').disabled=false;
    }
    simFrame(data);
  },fail);
}
function closeEngine(sim){
  sim.closed=true;
  sim.node?.port.postMessage({exit:true});
  sim.node?.disconnect();
  sim.audio?.close();
  sim.audio=sim.node=sim.gain=null;
}
function simulatorModule(){
  return simModule??=assetBytes('simWasm').then(bytes=>WebAssembly.compile(bytes))
    .catch(err=>{simModule=null;throw err;});
}
async function startEngine(sim,project,studio,volume,onFrame,fail,onReady){
  try{
    const audio=sim.audio=new AudioContext({sampleRate:44100});
    const url='data:text/javascript;charset=utf-8,'+encodeURIComponent('('+registerSimulator.toString()+')('+instantiateFM1.toString()+')');
    const [,,module]=await Promise.all([audio.resume(),audio.audioWorklet.addModule(url),simulatorModule()]);
    if(sim.closed)return;
    const bytes=project();
    const node=sim.node=new AudioWorkletNode(audio,'sizhu-fm1',{
      numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],
      processorOptions:{project:bytes,samples:Project.samples(bytes),studio,module,seed:crypto.getRandomValues(new Uint8Array(64))}
    });
    node.onprocessorerror=fail;
    node.port.onmessage=({data})=>{
      if(sim.closed)return;
      if(data.failed)fail(Error('Invalid project'));
      else onFrame(data);
    };
    sim.gain=audio.createGain();sim.gain.gain.value=volume;
    onReady?.(sim);
    node.connect(sim.gain).connect(audio.destination);
  }catch(e){if(!sim.closed)fail(e);}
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
