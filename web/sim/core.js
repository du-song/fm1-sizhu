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
// Both the editor and the embedded instrument use this transport.
// The caller supplies module loading and project sample lookup.
function createSiZhuTransport({loadModule,samplesFor}){
  function closeEngine(sim){
    sim.closed=true;
    sim.node?.port.postMessage({exit:true});
    sim.node?.disconnect();
    sim.audio?.close();
    sim.audio=sim.node=sim.gain=null;
  }
  async function startEngine(sim,project,studio,volume,onFrame,fail,onReady){
    try{
      const audio=sim.audio=new AudioContext({sampleRate:44100});
      const url='data:text/javascript;charset=utf-8,'+encodeURIComponent('('+registerSimulator.toString()+')('+instantiateFM1.toString()+')');
      const [,,module]=await Promise.all([audio.resume(),audio.audioWorklet.addModule(url),loadModule()]);
      if(sim.closed)return;
      const bytes=project();
      const node=sim.node=new AudioWorkletNode(audio,'sizhu-fm1',{
        numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],
        processorOptions:{project:bytes,samples:samplesFor(bytes),studio,module,seed:crypto.getRandomValues(new Uint8Array(64))}
      });
      node.onprocessorerror=fail;
      node.port.onmessage=({data})=>{
        if(sim.closed)return;
        if(data.failed)fail(Error('Invalid project'));
        else {if(data.duration)sim.duration=data.duration;onFrame(data);}
      };
      sim.gain=audio.createGain();sim.gain.gain.value=volume;
      onReady?.(sim);
      node.connect(sim.gain).connect(audio.destination);
    }catch(e){if(!sim.closed)fail(e);}
  }
  return {startEngine,closeEngine};
}
