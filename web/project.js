// SPDX-License-Identifier: GPL-3.0-only
// SiZhu project JSON v1. Only this adapter needs the SZP1 storage layout.
const Project=(()=>{
  const array=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
  const base=t=>68+692*t;
  const offset=(t,s)=>base(t)+116+9*s;
  const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  const instrument=(b,t)=>view(b).getUint16(3760+4*t,true);
  const valid=(ok,key)=>requireOK(ok,local('Invalid project field · ','工程字段无效 · ','專案欄位無效 · ')+key);
  function int(v,min,max,key){
    valid(Number.isInteger(v)&&v>=min&&v<=max,key+' ('+min+'…'+max+')');
    return v;
  }
  function flag(v,key){
    valid(typeof v==='boolean',key);
    return Number(v);
  }
  function list(v,n,key){
    valid(Array.isArray(v)&&v.length===n,key);
    return v;
  }
  function keys(obj,names,field){
    valid(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===names.length&&names.every(k=>Object.hasOwn(obj,k)),field);
  }
  const conditions=['1/2','2/2','1/3','2/3','3/3','1/4','2/4','3/4','4/4','fill','notFill'];
  const types=['note','tie','rest'];
  function readStep(b,p){
    const meta=b[p+4],n=meta&7,c=b[p+8]&127;
    const pitches=array(4,i=>b[p+i]&127);
    const nudge=pitches.reduce((v,_,i)=>v|((b[p+i]>>7)<<i),0);
    const step={type:types[meta>>3&3],notes:pitches.slice(0,n),velocity:b[p+5]&127,
      accent:!!(meta&32),slide:!!(meta&64),nudge:nudge>7?nudge-16:nudge,
      ratchet:1+(b[p+5]>>7)+2*(b[p+8]>>7),chance:c>=102?conditions[c-102]:c===101?0:c||100,
      drumHits:b[p+6],drumAccents:b[p+7]};
    if(c===100)step.explicit100=true;
    if(pitches.slice(n).some(Boolean))step.unusedNotes=pitches.slice(n);
    return step;
  }
  function writeStep(b,p,s){
    valid(s&&types.includes(s.type)&&Array.isArray(s.notes)&&s.notes.length<=4,'step');
    if(Object.hasOwn(s,'explicit100'))valid(s.explicit100===true&&s.chance===100,'explicit100');
    const nudge=int(s.nudge,-8,7,'nudge'),r=int(s.ratchet,1,4,'ratchet')-1;
    const extra=s.unusedNotes??[];
    valid(Array.isArray(extra)&&extra.length<=4-s.notes.length,'unusedNotes');
    const pitches=s.notes.concat(extra);
    for(let i=0;i<4;i++)b[p+i]=(i<pitches.length?int(pitches[i],0,127,'notes'):0)|((nudge>>i&1)<<7);
    b[p+4]=s.notes.length|(types.indexOf(s.type)<<3)|(flag(s.accent,'accent')<<5)|(flag(s.slide,'slide')<<6);
    b[p+5]=int(s.velocity,0,127,'velocity')|((r&1)<<7);
    b[p+6]=int(s.drumHits,0,255,'drumHits');
    b[p+7]=int(s.drumAccents,0,255,'drumAccents');
    valid(!(s.drumAccents&~s.drumHits),'drumAccents');
    const chance=conditions.includes(s.chance)?102+conditions.indexOf(s.chance):int(s.chance,0,100,'chance');
    b[p+8]=(chance===100&&!s.explicit100?0:chance||101)|((r>>1)<<7);
  }

  // The event list keeps storage order, even when earlier steps were recorded later.
  function events(b){
    const v=view(b);
    return array(b[2920],i=>{
      const p=2924+i*3,at=i>>3,mask=1<<(i%8),direct=b[3776+at]&mask;
      return {track:b[p]>>6,step:b[p]&63,param:direct?106:b[p+1]&127,
        value:direct?v.getUint16(p+1,true):v.getInt8(p+2),lock:!!(direct?b[3792+at]&mask:b[p+1]&128)};
    });
  }
  function writeEvents(b,rows){
    requireOK(rows.length<=128,local('All 128 events are used. Remove one first.','128 条事件已用满，请先移除一条。','128 個事件已全部用完，請先移除一個。'));
    const v=view(b),seen=new Set();
    b[2920]=rows.length;
    b.fill(0,2924,3308);b.fill(0,3776,3808);
    rows.forEach(({track,step,param,value,lock},i)=>{
      const p=2924+i*3,at=i>>3,mask=1<<(i%8);
      b[p]=int(track,0,3,'track')*64+int(step,0,63,'step');
      const key=b[p]*128+param;
      valid(controls.automatable(param)&&!seen.has(key),'event');
      seen.add(key);
      if(param===106&&instrument(b,track)){
        b[3776+at]|=mask;
        if(lock)b[3792+at]|=mask;
        v.setUint16(p+1,int(value,1,65535,'instrumentId'),true);
      }else{
        b[p+1]=param|(lock?128:0);
        b[p+2]=int(value,-64,127,'value');
      }
    });
  }
  function effective(rows,t,s,param,initial){
    let last=-1;
    for(const e of rows){
      if(e.track!==t||e.param!==param||e.step>s||e.step<last||(e.lock&&e.step!==s))continue;
      initial=e.value;last=e.step;
    }
    return initial;
  }
  function midi(b){
    const packed=b[3309]|b[3310]<<8|b[3311]<<16;
    return array(4,t=>{
      const x=packed>>(5*t)&31;
      return x===16?'omni':x===17?'off':(x+t)%16+1;
    });
  }
  function setMidi(b,route,channels){
    const fields=list(channels,4,'midi').map((x,t)=>x==='omni'?16:x==='off'?17:(int(x,1,16,'channel')+15-t)%16);
    const packed=fields.reduce((v,x,t)=>v|(x<<(5*t)),route===5?1<<23:0);
    const first=fields[0],block=first&&first<16&&!(first%4)&&fields.every(x=>x===first)?first/4+1:0;
    view(b).setInt16(36,route===5?block:route,true);
    for(let i=0;i<3;i++)b[3309+i]=packed>>(8*i);
  }
  function readChain(b){
    return array(16,i=>({slots:Array.from(b.slice(2840+5*i,2844+5*i),v=>'ABCD-'[v]),repeat:b[2844+5*i]}));
  }
  function writeChain(b,rows,count){
    b[2836]=int(count,0,16,'chain.length');
    list(rows,16,'chain').forEach((row,i)=>{
      valid(row&&Array.isArray(row.slots),'chain');
      list(row.slots,4,'slots').forEach((slot,t)=>{
        valid(['A','B','C','D','-'].includes(slot),'slot');
        b[2840+5*i+t]='ABCD-'.indexOf(slot);
      });
      b[2844+5*i]=int(row.repeat,i<count?1:0,16,'repeat');
    });
  }
  // FM6 single voice, including the patch retained on tracks using other engines.
  // Group the SysEx fields by operator, without exposing the packed bit fields.
  function readVoice(data){
    const operators=array(6,k=>{
      const op=data.slice(17*k,17*k+17);
      return {rates:op.slice(0,4),levels:op.slice(4,8),breakpoint:op[8],leftDepth:op[9],rightDepth:op[10],
        leftCurve:op[11]&3,rightCurve:op[11]>>2,rateScaling:op[12]&7,detune:op[12]>>3,
        ampSensitivity:op[13]&3,velocitySensitivity:op[13]>>2,output:op[14],
        fixed:!!(op[15]&1),coarse:op[15]>>1,fine:op[16]};
    });
    return {name:String.fromCharCode(...data.slice(118)).replace(/\0+$/,''),algorithm:data[110],
      feedback:data[111]&7,keySync:!!(data[111]&8),pitchRates:data.slice(102,106),pitchLevels:data.slice(106,110),
      lfoRate:data[112],lfoDelay:data[113],pitchDepth:data[114],ampDepth:data[115],
      lfoSync:!!(data[116]&1),wave:data[116]>>1&7,pitchSensitivity:data[116]>>4,transpose:data[117],operators};
  }
  function voiceData(f){
    valid(f&&typeof f.name==='string'&&f.name.length<=10,'fm6.name');
    const small=(x,max)=>int(x,0,max,'fm6');
    const envelope=v=>list(v,4,'fm6 envelope').map(x=>small(x,127));
    const data=[];
    for(const op of list(f.operators,6,'fm6.operators')){
      valid(op,'operator');
      data.push(...envelope(op.rates),...envelope(op.levels),op.breakpoint,op.leftDepth,op.rightDepth,
        small(op.leftCurve,3)|(small(op.rightCurve,3)<<2),small(op.rateScaling,7)|(small(op.detune,15)<<3),
        small(op.ampSensitivity,3)|(small(op.velocitySensitivity,7)<<2),op.output,
        flag(op.fixed,'fixed')|(small(op.coarse,31)<<1),op.fine);
    }
    data.push(...envelope(f.pitchRates),...envelope(f.pitchLevels),small(f.algorithm,31),
      small(f.feedback,7)|(flag(f.keySync,'keySync')<<3),f.lfoRate,f.lfoDelay,f.pitchDepth,f.ampDepth,
      flag(f.lfoSync,'lfoSync')|(small(f.wave,7)<<1)|(small(f.pitchSensitivity,7)<<4),f.transpose,
      ...array(10,i=>f.name.charCodeAt(i)||0));
    return data;
  }
  function patch(b,t){
    const v=view(b);
    return array(128,i=>v.getUint16(3312+t*112+(7*i>>3),true)>>(7*i%8)&127);
  }
  function writePatch(b,t,data){
    const start=3312+t*112;
    b.fill(0,start,start+112);
    list(data,128,'fm6').forEach((x,i)=>{
      const pos=start+(7*i>>3),value=int(x,0,127,'fm6')<<(7*i%8);
      b[pos]|=value;b[pos+1]|=value>>8;
    });
  }
  const engine=(b,t)=>b[base(t)+114];
  // Match motion_sound_loaded in motion.c. Only the old engine's private
  // parameters lose their meaning. Repack direct IDs and lock bits together.
  function privateEvent(e,t){
    const k=e.param;
    return e.track===t&&(k>=106||k>=61&&k<=80||k>=83&&k<=90);
  }
  function factorySound(id,slot){
    const {factory,engines}=catalogData.panel;
    if(id===catalogData.engine.engine_id)return {id,slot,values:factory[slot]};
    const bank=engines[id],preset=bank.presets.find(x=>x.slot===slot);
    const values=bank.defaults.slice();
    for(let i=0;i<preset.changes.length;i+=2)values[preset.changes[i]]=preset.changes[i+1];
    return {id,slot,values,patch:preset.patch};
  }
  function applySound(b,t,{id,slot,values,patch}){
    const sz=id===catalogData.engine.engine_id,p=base(t);
    const {control_revisions,slots}=catalogData.engine;
    const mask=sz?catalogData.panel.factory[slot]:catalogData.panel.engines[id]?.defaults;
    valid(mask&&(sz?slots.includes(slot):Number.isInteger(slot)&&slot>=0&&slot<254),'sound');
    const keep=engine(b,t)===id?null:events(b).filter(e=>!privateEvent(e,t));
    b[p+114]=id;b[p+115]=sz?0:slot;b[3808+t]=control_revisions[id];
    b[3814+t]=b[3818+t]=0; // Loading a factory sound detaches the previous User Bank slot.
    for(const pos of [3760,3762])view(b).setUint16(pos+4*t,sz?slot:0,true);
    const defs=trackControls(b,t);
    mask.forEach((v,k)=>{
      if(v===null)return;
      const d=defs[k];
      b[p+k]=sz&&k===106?64:64+int(values[k],d.min,d.max,d.key);
    });
    if(patch)writePatch(b,t,Array.from(from64(patch)));
    if(keep)writeEvents(b,keep);
  }
  // SZP1 has references only. Associate the optional audio with each
  // immutable draft snapshot so undo can share large, unchanged clips.
  const attachments=new WeakMap(),empty=[];
  const samples=b=>attachments.get(b)||empty;
  function setSamples(b,clips){
    if(clips.length)attachments.set(b,clips);
    else attachments.delete(b);
  }
  function copy(b){
    const next=b.slice();
    setSamples(next,samples(b));
    return next;
  }
  const sameSamples=(a,b)=>samples(a)===samples(b)||samples(a).length===samples(b).length&&
    samples(a).every(({slot,bytes})=>samples(b).some(s=>s.slot===slot&&equal(bytes,s.bytes)));
  const same=(a,b)=>equal(a,b)&&sameSamples(a,b);
  const temperaments=['equal','pythagorean','just'];
  function readProject(b){
    projectFormat(b);
    const v=view(b),rows=events(b);
    const globals=Object.fromEntries(controls.globals.map(({key},i)=>[key,v.getInt16(8+2*i,true)]));
    if(b[3311]&128)globals.midiRoute=5;
    const tracks=array(4,t=>{
      const p=base(t),instrumentId=instrument(b,t),defs=controls.forModel(instrumentId);
      const params=(start,end)=>Object.fromEntries(defs.slice(start,end).map(({key},i)=>[key,b[p+start+i]-64]));
      return {engineId:b[p+114],controlRevision:b[3808+t],preset:b[p+115],
        instrumentId,browseId:v.getUint16(3762+t*4,true),
        ...(b[3818+t]?{userPreset:{slot:b[3818+t],tag:b[3814+t]}}:{}),
        ...(instrumentId?{body:params(107,110),techniques:params(110,114)}:{}),
        parameters:params(0,instrumentId?106:114),motionEnabled:!!(b[2921]&(1<<t)),
        steps:array(64,i=>readStep(b,offset(t,i))),fm6:readVoice(patch(b,t))};
    });
    const motion=rows.map(({track:t,step:s,param,value,lock})=>{
      const event={track:t+1,step:s+1,mode:lock?'lock':'automation'};
      const id=tracks[t].instrumentId;
      if(id&&param===106)return {...event,instrumentId:value};
      const active=id?effective(rows,t,s,106,id):0;
      const key=controls.forModel(active)[param].key;
      return id&&param>=110?{...event,techniqueId:key,value}:{...event,parameter:key,value};
    });
    // Equal temperament has no entry: files of earlier releases stay as they were.
    const tuning=b[3812]?{tuning:{temperament:temperaments[b[3812]],tonic:b[3813]}}:{};
    return {format:'sizhu-project',version:1,name:String.fromCharCode(...b.slice(3824,3836)).split('\0')[0],
      ...(samples(b).length?{samples:samples(b).map(Samples.toJSON)}:{}),
      selectedTrack:b[62]+1,physRevision:b[64],globals,...tuning,midiChannels:midi(b),tracks,motion,
      chain:{length:b[2836],rows:readChain(b)}};
  }
  // Accept panel names on input, keep the original numeric v1 keys on export.
  function parameter(d,value){
    if(typeof value==='string'&&d.options){
      const options=d.options.map((opt,i)=>Array.isArray(opt)?opt:[i,opt]);
      value=options.find(([,text])=>String(text).toLowerCase()===value.toLowerCase())?.[0];
    }
    return int(value,d.min,d.max,d.key);
  }
  function encode(file){
    valid(file?.format==='sizhu-project'&&file.version===1,'version');
    const b=new Uint8Array(3840),v=view(b);
    b.set([83,90,80,49]);v.setUint32(4,b.length,true);
    valid(typeof file.name==='string'&&/^[ -~]{0,12}$/.test(file.name),'name');
    b.set(new TextEncoder().encode(file.name),3824);
    b[62]=int(file.selectedTrack,1,4,'selectedTrack')-1;b[63]=4;
    b[64]=int(file.physRevision,0,2,'physRevision');b[66]=114;
    keys(file.globals,controls.globals.map(d=>d.key),'globals');
    controls.globals.forEach(({key},i)=>{
      const setting=i<12||i===14||i===24;
      v.setInt16(8+2*i,setting?parameter(controls.globals[i],file.globals[key]):int(file.globals[key],-32768,32767,key),true);
    });
    setMidi(b,v.getInt16(36,true),file.midiChannels);
    if(file.tuning!==undefined){
      valid(file.tuning,'tuning');
      keys(file.tuning,['temperament','tonic'],'tuning');
      b[3812]=temperaments.indexOf(file.tuning.temperament);
      valid(b[3812]<3,'temperament');
      b[3813]=int(file.tuning.tonic,0,b[3812]?11:0,'tonic');
    }
    list(file.tracks,4,'tracks').forEach((a,t)=>{
      valid(a,'track');
      const p=base(t),id=int(a.instrumentId,0,65535,'instrumentId');
      let eid=a.engineId;
      if(typeof eid==='string'){
        const name=eid.toUpperCase();
        eid=name==='SIZHU'?catalogData.engine.engine_id:
          Number(Object.entries(catalogData.panel.engines).find(([,bank])=>bank.name===name)?.[0]);
      }
      b[p+114]=int(eid,0,15,'engineId');
      valid(!!id===(b[p+114]===catalogData.engine.engine_id),'instrumentId');
      const preset=typeof a.preset==='string'?catalogData.panel.engines[eid]?.presets.find(
        sound=>sound.name.toUpperCase()===a.preset.toUpperCase())?.slot:a.preset;
      b[p+115]=int(preset,0,255,'preset');
      b[3808+t]=int(a.controlRevision,1,255,'controlRevision');
      if(a.userPreset!==undefined){
        keys(a.userPreset,['slot','tag'],'userPreset');
        b[3818+t]=int(a.userPreset.slot,1,32,'userPreset.slot');
        b[3814+t]=int(a.userPreset.tag,0,255,'userPreset.tag');
      }
      v.setUint16(3760+t*4,id,true);v.setUint16(3762+t*4,int(a.browseId,0,65535,'browseId'),true);
      const defs=trackControls(b,t);
      function params(obj,start,end){
        const fields=defs.slice(start,end);
        keys(obj,fields.map(d=>d.key),'T'+(t+1)+' '+fields.map(d=>d.key).slice(0,4).join(', '));
        fields.forEach((d,i)=>b[p+start+i]=parameter(d,obj[d.key])+64);
      }
      params(a.parameters,0,id?106:114);
      if(id){b[p+106]=64;params(a.body,107,110);params(a.techniques,110,114);}
      b[2921]|=flag(a.motionEnabled,'motionEnabled')<<t;
      list(a.steps,64,'steps').forEach((s,i)=>writeStep(b,offset(t,i),s));
      writePatch(b,t,voiceData(a.fm6));
    });
    valid(file.chain,'chain');
    writeChain(b,file.chain.rows,file.chain.length);
    valid(Array.isArray(file.motion)&&file.motion.length<=128,'motion');
    // Resolve all instrument changes first, including a lock later in the file.
    const rows=file.motion.map(e=>{
      valid(e&&['lock','automation'].includes(e.mode),'mode');
      const track=int(e.track,1,4,'track')-1,step=int(e.step,1,64,'step')-1;
      const row={track,step,lock:e.mode==='lock'};
      if(Object.hasOwn(e,'instrumentId')){
        keys(e,['track','step','mode','instrumentId'],'instrument event');
        valid(instrument(b,track),'instrument event');
        return {...row,param:106,value:int(e.instrumentId,1,65535,'instrumentId')};
      }
      return row;
    });
    rows.forEach((row,i)=>{
      if(row.param===106)return;
      const e=file.motion[i],id=instrument(b,row.track);
      const defs=trackControls(b,row.track,rows,row.step);
      const field=Object.hasOwn(e,'techniqueId')?'techniqueId':'parameter';
      keys(e,['track','step','mode',field,'value'],'event');
      const k=defs.findIndex(d=>d.key===e[field]);
      valid(controls.automatable(k)&&!(id&&k===106)&&!!(id&&k>=110)===(field==='techniqueId'),field);
      row.param=k;row.value=parameter(defs[k],e.value);
    });
    writeEvents(b,rows);
    v.setUint32(3836,projectHash(b),true);
    projectFormat(b);
    if(file.samples!==undefined)setSamples(b,Samples.fromJSON(file.samples));
    return b;
  }
  return {base,offset,view,samples,setSamples,copy,same,sameSamples,instrument,engine,privateEvent,factorySound,applySound,patch,writePatch,readVoice,voiceData,readStep,writeStep,conditions,events,writeEvents,effective,
    readChain,writeChain,midi,setMidi,readProject,encode};
})();
function exportFile(b,slot,firmware){
  return {...Project.readProject(b),slot,firmware,created:new Date().toISOString()};
}
