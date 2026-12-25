// Run with Node and Playwright from the workspace root. Fake MIDI ports only.
const { chromium } = require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {resolve}=require('node:path');
const published=require('./music/published.json');
const {tmpdir}=require('node:os');
function simulate(){
  function convert(bytes,from,to){
    const out=[];let acc=0,bits=0;
    for(const v of bytes){acc|=v<<bits;bits+=from;while(bits>=to){out.push(acc&((1<<to)-1));acc>>>=to;bits-=to;}}
    if(bits && from>to)out.push(acc);return out;
  }
  const pack7=b=>convert(b,8,7),unpack7=b=>convert(b,7,8);
  const ids=[0,1,2,3,4,5,6,7,8,9,32,33,34];
  const state=window.fake={writeCount:0,beginCount:0,abortCount:0,boot:false,transport:[],loads:0};
  window.addEventListener('DOMContentLoaded',()=>{
    state.current=firmware[0];
    state.tag=state.current.tag;
  });
  const slots=state.slots=Object.fromEntries(ids.map(id=>[id,new Uint8Array()]));
  slots[0]=slots[1]=new Uint8Array([22]);
  let pending;
  const input={id:'input',name:'Felucca',state:'connected',async open(){}};
  const respond=data=>queueMicrotask(()=>input.onmidimessage?.({data:Uint8Array.from(data)}));
  // A separate, mutable device project. The normal slot tests emulate older
  // firmware without the tagged WATCH extension.
  state.enableStudio=()=>{
    state.current=firmware.find(f=>f.editor===catalogData.simulator);
    state.tag=state.current.tag;
    const b=slots[0]=from64(songs[0].direct),{base,view}=Project;
    b[62]=0;b[2921]=0;Project.writeEvents(b,[]);
    view(b).setUint32(3836,projectHash(b),true);
    const ids=catalogData.engine.slots;
    const values=[0,1,2,3].map(t=>Array.from({length:114},(_,i)=>i===106?
      ids.indexOf(Project.instrument(b,t)):b[base(t)+i]-64));
    const globals=Array.from({length:27},(_,i)=>view(b).getInt16(8+2*i,true));
    const push=(cmd,args)=>respond([240,125,70,76,cmd,...args,247]);
    state.moves=[];
    state.turn=(k,baseValue,playing)=>{
      values[0][k]=baseValue;
      push(23,[0,k,...v14(playing)]);
    };
    state.editor=(cmd,a,reply)=>{
      const t=a[0],k=a[1];
      if(cmd===22){state.watch=t;return reply([t]);}
      if(cmd===29)return reply([t,15,values[t][106],...values[t].flatMap(v14)]);
      if(cmd===4)return reply([15,0,...values[0].flatMap(v14),...globals.flatMap(v14)]);
      if(cmd===72)return reply([t,t,1,...v14(t-26),0,64,17,64]);
      if(cmd===33)return reply([4,0,0,0,0,0]);
      if(cmd===64)return reply([t,0,0,0,0,0,1]);
      if(cmd===31||cmd===3){
        const v=read14(a,2);
        state.moves.push([cmd,t,k,v]);
        if(state.reject)return reply([t,k,...v14(0)]);
        (cmd===3?globals:values[t])[k]=v;
        return reply(a);
      }
      throw Error('unexpected live editor command '+cmd);
    };
  };
  const output={...input,id:'output',send(data){
    if(data[1]===0 && (data.length===10 || data.length===12)) {
      const full=data.length===12;
      // Stock firmware and the loader ignore the query for the full identity.
      if(full && (state.boot || input.name==='FM-1' || unpack7(data.slice(1,-1)).join()!=='0,89,17,1,0,0,1,254'))return;
      const id=state.product||state.current.product;
      const m=new Uint8Array(34); m.set([0,89,17]);
      m.set(new TextEncoder().encode(state.boot?'ota-FM-1_900':full?id:id.slice(0,8)),6);
      m.set([0xef,0x40,0x14],30); // flash ID after the NUL-terminated identity
      respond([240,...pack7(m),247]);return;
    }
    if(data[1]===34 && data.length===6) {
      console.log('Upgrade, boot loader = '+state.boot);const start=state.boot?240:224;
      const block=(addr,len)=>{
        const m=[0,89,48,8,0,0,0,0,0,0,addr,len,0,0];
        m.push(~(addr+len)&255);respond([240,...pack7(m),247]);
      };
      block(0,64);block(start,0);return;
    }
    if(data[1]!==125){
      const r=unpack7(data.slice(1,-1));
      console.log('OTA reply address high byte '+r[10]);if(r[10]===224)state.boot=true;
      else if(r[10]===240){
        state.boot=false;state.installed=true;
        if(!state.next)state.current=chosenBuild();
        state.tag=state.current.editor.split(' ')[1].toLowerCase();
        // fake.next names the firmware that starts after the write: a stock product ID, or '' for SiZhu.
        if(state.next!==undefined){
          state.product=state.next||undefined;input.name=output.name=state.next?'FM-1':'Felucca';
          delete state.next;
        }
      }
      else if(r[11]===64)state.served=(state.served||0)+1;
      return;
    }
    const cmd=data[4], a=data.slice(5,-1);
    const reply=r=>respond([240,125,70,76,cmd,...r,247]);
    if(cmd===1)return reply([...new TextEncoder().encode(state.version||'SiZhu '+state.tag.toUpperCase()),0,
      ...(state.editor?[16,114,27,64,106,83,1,3]:[]),...(state.canPlay?[0x58,1,82]:[])]);
    if(cmd===10&&a[0]===15){
      const names=catalogData.panel.names.slice(0,state.instrumentCount);
      return reply([15,names.length,...names.flatMap(x=>[...new TextEncoder().encode(x),0])]);
    }
    if(cmd===82){
      if(!state.canPlay||a.length!==1||![1,2].includes(a[0]))throw Error('bad playback command');
      state.transport.push(a[0]);
      return reply([a[0],state.clock||0]);
    }
    if(cmd===65)return reply([1,0,ids.length,...ids.flatMap(id=>[id,...bkU32(slots[id].length),...bkU32(bkCrc(slots[id]))])]);
    if(cmd===66){
      const off=bkR32(a,1),n=a[6]+128*a[7];
      return reply([a[0],0,...a.slice(1),...bkPack(slots[a[0]].slice(off,off+n))]);
    }
    if(cmd===11){
      state.sampleBegins=(state.sampleBegins||0)+1;
      slots[32+a[0]]=new Uint8Array();
      pending={k:a[0],offset:512,bytes:new Uint8Array(81920).fill(255)};
      return reply([a[0],0]);
    }
    if(cmd===12){
      const pos=a[1]+128*a[2]+16384*a[3];
      if(a[0]!==pending.k||pos!==pending.offset||pos%256)throw Error('bad sample address');
      const b=bkUnpack(a.slice(4),Math.floor((a.length-4)*7/8));
      pending.bytes.set(b,pos);pending.offset+=b.length;
      if(state.badOffset)return reply([a[0],0,0,0,0]);
      return reply([...a.slice(0,4),0]);
    }
    if(cmd===13){
      const header=bkUnpack(a.slice(1),480),v=new DataView(header.buffer);
      if(a[0]!==pending.k||v.getUint32(16,true)!==pending.offset-512||
        bkCrc(pending.bytes.slice(512,pending.offset))!==v.getUint32(20,true))throw Error('bad sample header');
      pending.bytes.set(header);
      if(state.badReadback)pending.bytes[512]^=1;
      slots[32+a[0]]=pending.bytes.slice(0,pending.offset);
      return reply([a[0],0]);
    }
    if(cmd===67){
      const [op,id]=a;
      if(id<2||id>5)throw Error('wrong target');
      if(op===0){state.beginCount++;pending={data:new Uint8Array(bkR32(a,2)),crc:bkR32(a,7)};}
      if(op===1){
        if(state.fail)return reply([1,id,2]);
        pending.data.set(bkUnpack(a.slice(7),256),bkR32(a,2));
      }
      if(op===2||op===4){
        if(op===4){
          if(Number(state.tag.slice(2))<45||a.length!==7||bkR32(a,2)!==bkCrc(slots[id]))return reply([op,id,5]);
          state.replaced=id;
        }else if(slots[id].length&&slotIssue(device,slots[id]))return reply([op,id,2]);
        if(bkCrc(pending.data)!==pending.crc)throw Error('write CRC');
        slots[id]=pending.data;state.writeCount++;
      }
      if(op===3)state.abortCount++;
      return reply([op,id,0]);
    }
    if(cmd===9){state.loads++;state.load=a[1];return reply([...a,1]);}
    if(state.editor)return state.editor(cmd,a,reply);
    throw Error('unexpected command '+cmd);
  }};
  const access={inputs:new Map([[0,input]]),outputs:new Map([[0,output]])};
  Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>access});
}
async function sampleTests(p){
  const click=s=>p.locator(s).first().click();
  const idle=()=>p.waitForFunction(()=>!busy);
  const button='[data-upload-slot="1"]';
  const wave=Buffer.alloc(44+22050*8*4);
  wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8);
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(2,22);
  wave.writeUInt32LE(22050,24);wave.writeUInt32LE(88200,28);
  wave.writeUInt16LE(4,32);wave.writeUInt16LE(16,34);
  wave.write('data',36);wave.writeUInt32LE(wave.length-44,40);
  for(let i=0;i<22050*8;i++)wave.writeInt16LE((i%97-48)*600,44+4*i);
  const load=async()=>{
    await p.setInputFiles('#sampleFile',{name:'Tone F#3.wav',mimeType:'audio/wav',buffer:wave});
    await p.waitForSelector('#sampleWave');
  };
  await p.goto(new URL('/firmware/',process.env.INSTALLER_URL||'http://127.0.0.1:8796').href);
  assert.deepEqual(await p.locator('#sampleSlots .letter').allTextContents(),['1','2','3']);
  assert.ok(await p.isDisabled(button));
  await click('#connect');await idle();
  await click(button);
  await p.setInputFiles('#sampleFile',{name:'bad.wav',mimeType:'audio/wav',buffer:Buffer.from('bad')});
  await p.waitForFunction(()=>$('sampleStatus').textContent.includes('Cannot decode'));
  assert.ok(await p.isDisabled('#accept'));
  await load();
  assert.equal(await p.inputValue('#sampleRoot'),'54');
  assert.equal(await p.inputValue('#sampleEnd'),'7.000');
  await p.fill('#sampleStart','1');await p.fill('#sampleEnd','8');
  await click('#samplePreview');assert.equal(await p.innerText('#samplePreview'),'Stop');
  await click('#accept');await idle();
  assert.match(await p.innerText('#notice'),/Slot 2 verified/);
  // src/tools/sampleio.py user_slot with the same downmixed 7 seconds at F#3.
  assert.deepEqual(await p.evaluate(()=>{
    const b=fake.slots[33];
    return [bkCrc(b.slice(0,480)),bkCrc(b.slice(512)),b.length,fake.slots[32].length,fake.slots[34].length];
  }),[0xfab2e11f,0xf047969b,512+77175,0,0]);
  await click('#refresh');await idle();
  assert.match(await p.innerText('#sampleSlots'),/TONE F#3\s+7\.00 s/);
  await click('nav [data-view="projects"]');
  // Start a mixed project without modifying the sketch, attach the same
  // sample by USB and by file, then make sure a text export is portable.
  const choose=(id,value)=>p.selectOption('#'+id,String(value));
  const change=async(id,value)=>{
    await p.fill('#'+id,String(value));await p.press('#'+id,'Tab');
    assert.equal(await p.inputValue('#'+id),String(value));
  };
  await click('#draftNew');
  assert.equal(await p.locator('#draftEngine option').count(),15);
  await choose('draftEngine',4);await click('#pitchUp');
  await click('#advanced summary');await click('#adv-samples');
  await click('#adv-read2');await idle();await click('#adv-use2');
  await click('#adv-attach1');await load();await click('#accept');await idle();
  await click('#draftUndo');assert.equal(await p.locator('#adv-remove1').count(),0);
  await click('#draftRedo');await click('#adv-upload1');await click('#cancel');await idle();
  assert.equal(await p.evaluate(()=>fake.sampleBegins),1);
  await click('#adv-fx');
  for(let i=1;i<=8;i++)await choose('adv-value96',i);
  await change('adv-value97',71);await choose('adv-global24',1);
  await click('#adv-stepScope');await choose('adv-value96',5);
  await change('adv-value97',38);await choose('adv-mode97','automation');
  await click('#adv-project');await choose('adv-temper',2);await choose('adv-tonic',7);
  await click('#draftGrid [data-track="1"][data-step="0"]');
  await choose('draftEngine',12);await choose('draftInstrument',1);
  await click('#adv-voice');await click('#adv-op1');await change('adv-fm-output',87);
  await click('#adv-sounds');await click('#adv-bank-local');await click('#adv-saveLocal');await click('#accept');await idle();
  await choose('draftInstrument',3);await click('#adv-useLocal');await click('#adv-deleteLocal');await click('#accept');await idle();
  await click('#draftGrid [data-track="2"][data-step="0"]');
  await choose('draftEngine',10);await click('#adv-step');await choose('adv-drum7',2);
  await click('#adv-pad0-1');await click('#adv-pad0-1');
  await click('#adv-copy');await click('#draftGrid [data-track="2"][data-step="2"]');await click('#adv-paste');
  assert.deepEqual(await p.evaluate(()=>[1,2].map(i=>studio.bytes()[Project.offset(2,i)+7])),[1,128]);
  await click('#adv-clear');
  await click('#adv-play');await click('#adv-trackScope');await change('adv-value90',90);
  await click('#draftGrid [data-track="3"][data-step="0"]');
  await choose('draftEngine',0);await choose('adv-value106',5);
  assert.match(await p.innerText('#advancedPanel'),/SYNC/i);
  await click('#adv-track');await choose('adv-group',2);await choose('adv-param101',2);
  const [saved]=await Promise.all([p.waitForEvent('download'),click('#draftSave')]);
  const file=JSON.parse(fs.readFileSync(await saved.path()));
  assert.equal(file.format,'sizhu-project');
  assert.deepEqual(file.tracks.map(t=>t.engineId),[4,12,10,0]);
  assert.deepEqual(file.tuning,{temperament:'just',tonic:7});
  assert.equal(file.tracks[0].parameters.engine1,6);
  assert.equal(file.tracks[0].parameters.insert,8);
  assert.equal(file.tracks[1].fm6.operators[5].output,87);
  assert.equal(file.tracks[2].steps[0].drumAccents,128);
  assert.equal(file.tracks[2].parameters.drum8Level,90);
  assert.equal(file.tracks[3].parameters.filterType,2);
  assert.ok(file.motion.some(e=>e.parameter==='insertA'&&e.value===38&&e.mode==='automation'));
  assert.equal(file.samples.length,2);
  assert.equal(file.samples.find(s=>s.slot===2).crc32,0xf047969b);
  await click('#draftReset');
  await p.setInputFiles('#files',{name:'mixed.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))});
  await idle();
  assert.deepEqual(await p.evaluate(()=>Project.readProject(studio.bytes())),await p.evaluate(f=>Project.readProject(parseProject(f)),file));
  assert.deepEqual(await p.evaluate(()=>Project.readProject(studio.bytes()).samples),file.samples);
  assert.deepEqual(await p.evaluate(samples=>Project.readProject(Score.encode({
    format:'sizhu-score',version:1,bpm:90,samples,tracks:[{engine:'SLICE',sample:'USR2',notes:'C4'}]
  })).samples,file.samples),file.samples);
  await p.evaluate(()=>{fake.slots[2]=studio.bytes().slice();});
  await click('#refresh');await idle();
  const [slotExport]=await Promise.all([p.waitForEvent('download'),click('[data-export="0"]')]);
  await idle();
  assert.deepEqual(JSON.parse(fs.readFileSync(await slotExport.path())).samples,file.samples.filter(s=>s.slot===2));
  assert.equal(await p.evaluate(()=>fake.sampleBegins),1);
  assert.ok(await p.evaluate(f=>{
    for(const change of [s=>s[0].crc32++,s=>s[0].zones[0].frames=999999,s=>s[0].slot=s[1].slot,s=>s[0].ima='!']){
      const copy=structuredClone(f);change(copy.samples);
      try{parseProject(copy);return false;}catch{}
    }
    return true;
  },file));
  await p.setViewportSize({width:360,height:800});
  for(const t of [0,1,2,3]){
    await click('#draftGrid [data-track="'+t+'"][data-step="0"]');
    for(const tab of ['play','step','track','fx','samples',...(t===1?['voice']:[])]){
      await click('#adv-'+tab);
      assert.ok(await p.evaluate(()=>$('studio').scrollWidth<=$('studio').clientWidth),t+' '+tab);
    }
  }
  await p.setViewportSize({width:1320,height:900});
  await click('#draftPlay');await p.waitForSelector('#draftGrid .sounding');
  await click('#draftPlay');
  await click('#advanced summary');
  console.log('PASS: Studio engines, FM6, drum lanes, FX, and sample JSON round trip.');
  await p.check('#draftPageOnly');await p.check('#draftLoop');
  const downloadMedia=async format=>{
    await click('#draftDownload');
    assert.match(await p.innerText('#mediaSummary'),/Current page/);
    if(format==='video'){
      assert.equal(await p.inputValue('#mediaScene'),'silk');
      assert.ok(await p.evaluate(()=>Array.from($('mediaScene').options).every((option,i)=>{
        const scene=$('visualModes').children[i];
        return option.value===scene.dataset.scene&&option.text===scene.textContent;
      })&&$('mediaScene').length===$('visualModes').children.length));
      await p.selectOption('#mediaScene','koi');
    }
    const [media]=await Promise.all([p.waitForEvent('download'),click('[data-format="'+format+'"]')]);
    await p.waitForSelector('#mediaDialog',{state:'hidden'});
    return fs.readFileSync(await media.path());
  };
  const mid=await downloadMedia('mid');
  assert.equal(mid.toString('ascii',0,4),'MThd');
  const parts=await p.evaluate(bytes=>Midi.parse(new Uint8Array(bytes)).parts,Array.from(mid));
  assert.equal(parts[0].notes[0].pitch,60);
  assert.ok(parts.find(x=>x.channel===9).notes.length>=2);
  const audioExt=await p.evaluate(()=>recordingType(false)?.ext);
  if(audioExt){
    const audio=await downloadMedia('audio');
    assert.ok(audio.length>1000);
    if(audioExt==='m4a'){
      assert.equal(audio.toString('ascii',4,8),'ftyp');
      assert.ok(audio.includes('mp4a'));
      assert.ok(!audio.includes('vide'));
    }else assert.equal(audio.readUInt32BE(0),0x1a45dfa3);
  }
  if(await p.evaluate(()=>!!recordingType(true))){
    await click('#visualToggle');
    await click('#visualModes [data-scene="silk"]');
    await click('#visualToggle');
    const video=await downloadMedia('video');
    assert.ok(video.length>1000 && (video.toString('ascii',4,8)==='ftyp'||video.readUInt32BE(0)===0x1a45dfa3));
  }
  console.log('PASS: Studio media downloads with page selection and loop enabled.');
  const review=async()=>{
    await click(button);await load();await p.fill('#sampleName','Voice');
    const [file]=await Promise.all([p.waitForEvent('download'),click('#accept')]);
    const old=JSON.parse(fs.readFileSync(await file.path())).objects.find(o=>o.id===33);
    assert.equal(old.crc,await p.evaluate(()=>bkCrc(fake.slots[33])));
    await p.waitForFunction(()=>$('question').textContent.includes('Replace slot 2'));
  };
  await review();await click('#cancel');await idle();
  assert.equal(await p.evaluate(()=>fake.sampleBegins),1);
  await review();await p.evaluate(()=>fake.slots[33][512]^=1);
  await click('#accept');await idle();
  assert.match(await p.innerText('#notice'),/changed/);
  assert.equal(await p.evaluate(()=>fake.sampleBegins),1);
  await p.evaluate(()=>fake.slots[33][512]^=1);
  assert.ok(await p.isDisabled(button));
  await click('#refresh');await idle();
  await review();await click('#accept');await idle();
  assert.match(await p.innerText('#sampleSlots'),/VOICE/);
  await p.evaluate(()=>fake.badOffset=true);
  await click('[data-upload-slot="0"]');await load();await click('#accept');await idle();
  assert.match(await p.innerText('#notice'),/could not be verified/);
  assert.ok(await p.isDisabled('[data-upload-slot="0"]'));
  assert.equal(await p.evaluate(()=>fake.slots[32].length),0);
  await p.evaluate(()=>{fake.badOffset=false;fake.badReadback=true;});
  await click('[data-upload-slot="2"]');await load();
  await p.fill('#sampleEnd','0.503');
  await click('#accept');await idle();
  assert.match(await p.innerText('#notice'),/readback differs/);
  assert.ok(await p.isDisabled('[data-upload-slot="2"]'));
  console.log('PASS: Web MIDI sample preview, trim, encoding, verify, backup, cancellation, stale slot and offset checks.');
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 const p=await browser.newPage({viewport:{width:1320,height:900},acceptDownloads:true});
 p.setDefaultTimeout(15000);
 const errors=[];p.on('console',m=>console.log(m.text().slice(0,160)));
 try {
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(simulate);
  await sampleTests(p);
  await p.goto(process.env.INSTALLER_URL||'http://127.0.0.1:8796');
  const latest=await p.evaluate(()=>firmware[0]);
  const githubTag='sz'+latest.tag.slice(2).padStart(4,'0');
  // SZ52 is the first release under a sizhu-NNNN tag (src/tools/sizhu_identity.py).
  const releaseTag=tag=>(Number(tag.slice(2))<52?'sz':'sizhu-')+tag.slice(2).padStart(4,'0');
  assert.equal(latest.editor,'SiZhu '+latest.tag.toUpperCase());
  assert.equal(latest.product,'FM-1_8964'+githubTag.slice(2));
  assert.ok(await p.evaluate(()=>window.isSecureContext && catalogData.urls.simWasm));
  // The page starts with its script, data and style. Audio, firmware and the simulator load when the visitor asks.
  assert.deepEqual(await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/assets/'))
    .map(r=>r.name.replace(/^.*\/assets\/|-[0-9a-f]{16}/g,'')).sort()),['app.js','data.js','site.css']);
  assert.deepEqual(await p.evaluate(async()=>{
    const d=await findDevice(await navigator.requestMIDIAccess());
    d.port.close();
    return [d.identity,d.version,d.format];
  }),[latest.product,latest.editor,'direct']);
  const wait=()=>p.waitForFunction(()=>!busy);
  const click=selector=>p.locator(selector).first().click();
  const check=async text=>{await wait();assert.match(await p.innerText('#notice'),text);};
  console.log(await p.evaluate(async()=>{
    for(const f of firmware){
      if(firmwareFormat(f.editor,f.product)!=='direct')throw Error('missing project support');
      await firmwareImage(f);
    }
    for(const s of songs){
      const b=from64(s.direct);
      if(projectFormat(b)!=='direct'||s.techniques.some(t=>!techniqueNames[t])||s.trackIds.some((id,i)=>id!==b[3760+4*i]+256*b[3761+4*i]) || !equal(parseProject(JSON.parse(JSON.stringify(exportFile(b,0,'test')))),b))throw Error('bad project');
    }
    return [songs.length,firmware.length];
  }));
  // Every instrument maps four distinct public IDs. Event order must not affect
  // the technique used during a one-step instrument change.
  assert.ok(await p.evaluate(()=>models.every(m=>{
    const keys=controls.forModel(m.id).slice(110).map(d=>d.key);
    return keys.every(Boolean)&&new Set(keys).size===4;
  })));
  assert.ok(await p.evaluate(()=>{
    const f=exportFile(songBytes(songs[0]),0,'test');
    f.motion=[
      {track:1,step:4,mode:'lock',techniqueId:'bowPressure',value:127},
      {track:1,step:5,mode:'automation',techniqueId:'flutterTongue',value:9},
      {track:1,step:4,mode:'lock',instrumentId:33},
      {track:1,step:2,mode:'automation',instrumentId:97},
      {track:1,step:1,mode:'lock',parameter:'pan',value:-64}
    ];
    const bytes=parseProject(f);
    const out=exportFile(bytes,0,'test');
    return equal(bytes,parseProject(out))&&JSON.stringify(out.motion)===JSON.stringify(f.motion);
  }));
  // Temperament and tonic use bytes 3812 and 3813. Equal temperament adds no JSON entry and leaves both at zero.
  assert.deepEqual(await p.evaluate(()=>{
    const bytes=songBytes(songs[0]),f=exportFile(bytes,0,'test'),plain=!('tuning' in f)&&equal(parseProject(f),bytes);
    const rows=[['equal',0],['pythagorean',0],['pythagorean',11],['just',7]].map(([temperament,tonic])=>{
      const b=parseProject({...f,tuning:{temperament,tonic}}),out=exportFile(b,0,'test');
      return [b[3812],b[3813],out.tuning?.temperament??null,out.tuning?.tonic??null,equal(parseProject(out),b)];
    });
    return [plain,...rows];
  }),[true,[0,0,null,null,true],[1,0,'pythagorean',0,true],[1,11,'pythagorean',11,true],[2,7,'just',7,true]]);
  for(const tuning of [{temperament:'meantone',tonic:0},{temperament:'just',tonic:12},{temperament:'equal',tonic:1},
                       {temperament:'just'},{temperament:'just',tonic:0,extra:1}]){
    await assert.rejects(p.evaluate(tuning=>parseProject({...exportFile(songBytes(songs[0]),0,'test'),tuning}),tuning),
      /Invalid project field/);
  }
  for(const [offset,value] of [[3812,3],[3813,1],[3813,12],[3814,1],[3823,1]]){
    await assert.rejects(p.evaluate(([offset,value])=>{
      const b=songBytes(songs[0]).slice();
      if(offset===3813&&value===12)b[3812]=1;
      b[offset]=value;
      new DataView(b.buffer).setUint32(3836,projectHash(b),true);
      projectFormat(b);
    },[offset,value]),/Unsupported SZP1/);
  }
  // Only a release after SZ48 can take a project with a temperament.
  assert.deepEqual(await p.evaluate(()=>{
    const plain=songBytes(songs[0]).slice(),tempered=plain.slice();
    tempered[3812]=2;
    return ['SiZhu SZ48','SiZhu SZ49','SiZhu SZ100','FELUCCA 1.8',undefined].map(v=>[temperamentOK(v,plain),temperamentOK(v,tempered)]);
  }),[[true,false],[true,true],[true,true],[true,false],[true,false]]);
  for(const test of ['duplicate','route','technique','value','version','full','unknown']){
    await assert.rejects(p.evaluate(test=>{
      const f=exportFile(songBytes(songs[0]),0,'test');
      if(test==='duplicate')f.motion.push(f.motion[0]);
      if(test==='route')Object.assign(f.tracks[0].parameters,{mod1Source:1,mod1Target:12,mod1Amount:-1});
      if(test==='technique')f.motion=[{track:1,step:1,mode:'lock',techniqueId:'bowPressure',value:127}];
      if(test==='value')f.tracks[0].steps[0].nudge=8;
      if(test==='version')f.version=2;
      if(test==='full')f.motion=Array(129).fill(f.motion[0]);
      if(test==='unknown')f.tracks[0].instrumentId=65535;
      parseProject(f);
    },test),/Invalid project field|modulation|Unknown instrument/);
  }
  assert.deepEqual(await p.evaluate(()=>songs.map(s=>s.title)),published.map(s=>s.title));
  assert.equal(await p.locator('.family .audition').count(),await p.evaluate(()=>new Set(songs.map(s=>s.group)).size));
  const zh=()=>click('[data-lang="zh-Hans"]'),en=()=>click('[data-lang="en"]'),hant=()=>click('[data-lang="zh-Hant"]');
  await assert.rejects(p.evaluate(()=>firmwareImage({...firmware[0],product:'FM-1_000'})),/Incorrect firmware identity/);
  assert.equal(await p.innerText('#heading'),'SiZhu');
  assert.equal(await p.locator('.family').count(),4);
  assert.ok(await p.isHidden('aside'));
  await p.waitForFunction(()=>[...document.querySelectorAll('.family img')].every(i=>i.naturalWidth>0));
  await p.screenshot({path:resolve(tmpdir(),'sizhu-home.png')});
  await p.locator('.fmPanel').scrollIntoViewIfNeeded();
  await p.waitForFunction(()=>[...document.querySelectorAll('.fmPanel img')].every(i=>i.naturalWidth>0));
  const checkLesson=async(name,tip,index)=>{
    assert.equal(await p.innerText('#lessonControls [aria-pressed=true]'),name);
    assert.match(await p.innerText('#lessonTips p:visible'),tip);
    const screen=await p.locator('.fmScreen').boundingBox();
    const strip=await p.locator('#lessonScreen').boundingBox();
    assert.ok(Math.abs(strip.x+index*screen.width-screen.x)<1);
    assert.ok(Math.abs(strip.width-4*screen.width)<1);
  };
  await checkLesson('Guzheng',/tremolo/,0);
  await click('[aria-controls="erhuTip"]');
  await checkLesson('Erhu',/bow/,1);
  await zh();
  await checkLesson('二胡',/颤弓/,1);
  await p.locator('[aria-controls="qudiTip"]').press('Enter');
  await checkLesson('曲笛',/花舌/,2);
  await en();
  await checkLesson('Qudi',/tonguing/,2);
  await click('[aria-controls="guzhengTip"]');
  await checkLesson('Guzheng',/tremolo/,0);
  await click('.family.strings .audition');await p.waitForFunction(()=>!player.paused);
  assert.equal(await p.evaluate(()=>playing.title),'高山流水');
  await click('.family .audition');await p.waitForFunction(()=>player.paused);
  await click('#trySim');await p.waitForFunction(()=>session?.running);
  await click('#simClose');
  // The note under the keyboard links to the guide: the window closes, its sound stops, the guide shows.
  await click('#trySim');await p.waitForFunction(()=>session?.running);
  await click('#simNote a[href$="/guide/"]');
  await p.waitForFunction(()=>!session&&!document.getElementById('sim').open&&activeView==='guide');
  await p.goBack();await p.waitForFunction(()=>activeView==='home');
  await click('.family a');await p.waitForSelector('.model');
  assert.equal(await p.locator('.model').count(),13);
  const reed=p.locator('.model').filter({hasText:'Kouxian'});
  assert.match(await reed.innerText(),/ID 249/);
  assert.deepEqual(await reed.locator('.knobs span').allTextContents(),['K1pluck force','K2mouth shape','K3tongue position','K4reed damping']);
  const guzheng=p.locator('.model').filter({hasText:'Guzheng'});
  await guzheng.locator('.audition').click();
  await p.waitForFunction(()=>!player.paused);
  assert.equal(await p.evaluate(()=>playing.title),'高山流水');
  await guzheng.locator('.audition').click();
  await click('[data-family="all"]');await p.waitForFunction(()=>document.querySelectorAll('.model').length===54);
  const throat=p.locator('.model').filter({hasText:'Khoomei'});
  assert.match(await throat.innerText(),/ID 250/);
  assert.deepEqual(await throat.locator('.knobs span').allTextContents(),['K1throat pressure','K2harmonics','K3mouth shape','K4lower octave']);
  // Instrument auditions play all the parts. The studio still previews one slot.
  for(const [id,entry] of published.entries()){
    if(!entry.parts)continue;
    const button='#models [data-sample="'+id+'"]';
    if(entry.previewFor){
      const model=p.locator('.model').filter({hasText:'ID '+entry.previewFor});
      assert.equal(await model.locator('[data-sample="'+id+'"]').count(),1,entry.title);
    }
    await click(button);
    await p.waitForFunction(stem=>!player.paused&&player.currentTime>0&&
      player.currentSrc.includes('/music/'+stem+'-full.mp3'),entry.stem);
    const duration=await p.evaluate(()=>player.duration);
    const total=await p.evaluate(parts=>songs.filter(s=>parts.includes(s.stem))
      .reduce((sum,s)=>sum+s.seconds,0),entry.parts);
    assert.ok(Math.abs(duration-total)<=entry.parts.length*.5,entry.title);
    await click(button);
  }
  await click('[data-family="scenes"]');await p.waitForSelector('#models',{state:'hidden'});
  assert.equal(await p.locator('#sceneNames span:visible').count(),8);
  await click('[data-family="all"]');await p.waitForSelector('#models');
  await p.fill('#modelFilter','bow pressure');
  assert.ok(await p.locator('.model').count()>0);
  await p.fill('#modelFilter','ID 33');
  await click('.model > a');await p.waitForSelector('#filter');
  assert.equal(await p.inputValue('#filter'),'ID 33');
  await p.fill('#filter','');
  assert.equal(await p.locator('.row').count(),published.length);
  assert.equal(await p.locator('.fullPreview').count(),published.filter(s=>s.parts||s.performance).length);
  for(const [id,entry] of published.entries()){
    if(!entry.performance)continue;
    const row='.row[data-id="'+id+'"]';
    await click(row+' .fullPreview');
    await p.waitForFunction(stem=>!player.paused&&player.currentTime>0&&
      player.currentSrc.includes('/music/'+stem+'-full.mp3'),entry.stem);
    assert.ok(await p.evaluate(id=>player.duration>songs[id].seconds,id),entry.title);
    await click(row+' .fullPreview');
    await p.waitForFunction(()=>player.paused);
    await click(row+' .play');
    await p.waitForFunction(stem=>!player.paused&&player.currentTime>0&&
      player.currentSrc.includes('/music/'+stem+'.mp3'),entry.stem);
    await click(row+' .play');
  }
  await click('[data-view="guide"]');await click('[data-split="1"]');
  assert.equal(await p.locator('#splitKeys .part1').count(),13);
  await p.goBack();await p.waitForSelector('#projects');
  await click('[data-view="home"]');await p.waitForSelector('#home');
  assert.match(await p.innerText('#musicRights'),/original music.*no royalties or credit/);
  const repoURL='https://github.com/du-song/fm1-sizhu';
  const checkCreditLinks=async(page,source,references)=>{
    assert.match(await page.innerText('footer > span'),/^SiZhu (丝竹|絲竹)$/);
    assert.equal(await page.locator('footer a[href="'+repoURL+'"]').count(),0);
    assert.equal(await page.getAttribute('header .repo','href'),repoURL);
    assert.equal(await page.innerText('#body a[href="'+repoURL+'"]'),source);
    assert.equal(await page.innerText('#body a[href="'+repoURL+'/blob/main/doc/REFERENCES.md"]'),references);
    assert.doesNotMatch(await page.innerText('#body'),/project slot|工程槽位|專案槽位/i);
    assert.match(await page.innerText('#body p:last-child'),/Ma Shan Zheng \/ Inter Tight \(SIL OFL\)/);
  };
  await click('#credits');
  await checkCreditLinks(p,'Source code','Full reference list');
  assert.equal(await p.locator('#body a[href^="https://www.clevelandart.org/art/"]').count(),6);
  assert.match(await p.innerText('#body'),/Previews and the simulator use the SiZhu synthesis engine\./);
  assert.match(await p.innerText('#body'),/Research reference · CCMusic/);
  assert.equal(await p.innerText('#body a[href="https://github.com/ccmusic-database"]'),'CCMusic');
  assert.match(await p.innerText('#body p:last-child'),/Fonts · Ma Shan Zheng/);
  await click('#cancel');
  await zh();await p.reload();assert.equal(await p.innerText('#heading'),'丝竹');
  await p.setViewportSize({width:390,height:844});
  await p.screenshot({path:resolve(tmpdir(),'sizhu-home-mobile.png')});
  await p.setViewportSize({width:1320,height:900});
  assert.match(await p.innerText('#musicRights'),/原创音乐.*不收版税.*不要求署名/);
  await click('#credits');
  assert.match(await p.innerText('#body'),/试听和模拟器均采用丝竹合成引擎。/);
  assert.match(await p.innerText('#body'),/研究参考 · CCMusic/);
  await checkCreditLinks(p,'源代码','完整参考文献');
  assert.match(await p.innerText('#body p:last-child'),/字体 · Ma Shan Zheng/);
  assert.equal(await p.innerText('#body a[href="/agpl.txt"]'),'AGPLv3');
  assert.equal(await p.innerText('#body a[href="/license.txt"]'),'GPLv3');
  await click('#cancel');
  assert.equal(await p.inputValue('#versions'),latest.tag);
  assert.equal(await p.locator('nav [data-view="firmware"] + [data-view="instruments"]').count(),1);
  await click('[data-view="firmware"]');
  await p.waitForSelector('#firmware');
  assert.equal(await p.innerText('#kicker'),'M-VAVE FM-1');
  assert.equal(await p.locator('#firmware select').count(),1);
  assert.equal(await p.innerText('#downloadFirmware'),'下载固件');
  assert.equal(await p.innerText('#flash'),'安装');await en();
  assert.equal(await p.innerText('#flash'),'Install');
  assert.equal(await p.innerText('#downloadFirmware'),'Download');
  assert.ok(await p.isEnabled('#flash'));
  const downloadFirmware=async()=>{
    const f=await p.evaluate(()=>chosenBuild());
    const [dl]=await Promise.all([p.waitForEvent('download'),click('#downloadFirmware')]);
    assert.equal(dl.suggestedFilename(),f.filename);
    const path=await dl.path();
    const bytes=fs.readFileSync(path);
    assert.equal(bytes.length,f.size);
    assert.equal(require('node:crypto').createHash('sha256').update(bytes).digest('hex'),f.sha);
    assert.ok(await p.evaluate(()=>!access&&!device));
    return path;
  };
  const file='sizhu-'+githubTag+'.fwsc';
  assert.equal(await p.getAttribute('#releaseLink','href'),'https://github.com/du-song/fm1-sizhu/releases/download/'+releaseTag(latest.tag)+'/'+file);
  let releaseFile=await downloadFirmware();
  if(process.env.TEST_GITHUB_DOWNLOADS==='1'){
    await click('#firmware summary');
    const [dl]=await Promise.all([p.waitForEvent('download'),click('#releaseLink')]);
    assert.equal(dl.suggestedFilename(),file);
    releaseFile=await dl.path();
  }
  await p.setInputFiles('#firmwareFile',releaseFile);await wait();
  assert.match(await p.innerText('#releaseStatus'),/Verified/);
  assert.ok(await p.isEnabled('#flash'));
  const corrupt=fs.readFileSync(releaseFile);
  corrupt[0]^=1;
  await p.setInputFiles('#firmwareFile',{name:file,mimeType:'application/octet-stream',buffer:corrupt});
  await check(/SHA-256 mismatch/);
  assert.ok(await p.isDisabled('#flash'));
  await p.setInputFiles('#firmwareFile',{name:'tiny.fwsc',mimeType:'application/octet-stream',buffer:Buffer.alloc(1)});
  await check(/Incorrect firmware file size/);
  assert.ok(await p.isDisabled('#flash'));
  await click('#clearFirmware');
  assert.ok(await p.isEnabled('#flash'));
  await p.setInputFiles('#firmwareFile',releaseFile);await wait();
  await zh();assert.match(await p.innerText('#releaseStatus'),/已校验/);await en();
  const tags=await p.locator('#versions option').evaluateAll(options=>options.map(o=>o.value));
  assert.deepEqual(tags,await p.evaluate(()=>firmware.map(f=>f.tag)));
  const stable=tags.filter(tag=>tag!=='main');
  assert.deepEqual(stable,[...new Set(stable)].sort((a,b)=>Number(b.slice(2))-Number(a.slice(2))));
  const main=await p.evaluate(()=>firmware.find(f=>f.tag==='main'));
  if(main){
    assert.deepEqual(tags,[latest.tag,'main',...stable.slice(1)]);
    assert.ok(await p.isHidden('#mainWarning'));
    await p.selectOption('#versions','main');
    assert.equal(await p.innerText('#releaseStatus'),'');
    assert.equal(await p.innerText('#versions option:checked'),'Latest main build');
    assert.equal(main.filename,'sizhu-main-'+main.commit.slice(0,8)+'.fwsc');
    assert.equal(await p.getAttribute('#releaseLink','href'),'https://github.com/du-song/fm1-sizhu/tree/'+main.commit);
    assert.ok((await p.innerText('#mainWarning')).includes(main.commit.slice(0,8)));
    assert.ok((await p.textContent('#hash')).includes(main.sha));
    await zh();assert.match(await p.innerText('#mainWarning'),/实验版/);
    await hant();assert.match(await p.innerText('#mainWarning'),/實驗版/);
    await en();assert.equal(await p.inputValue('#versions'),'main');
    const mainFile=await downloadFirmware();
    if(main.sha!==latest.sha){
      await p.setInputFiles('#firmwareFile',releaseFile);await check(/SHA-256 mismatch/);
      assert.ok(await p.isDisabled('#flash'));
    }
    await p.setInputFiles('#firmwareFile',mainFile);await wait();
    assert.match(await p.innerText('#releaseStatus'),/Verified/);
    await p.selectOption('#versions',latest.tag);
    assert.ok(await p.isHidden('#mainWarning'));
    assert.equal(await p.innerText('#releaseStatus'),'');
  }
  const other=stable[1];
  if(other){
    await p.selectOption('#versions',other);
    assert.equal(await p.innerText('#kicker'),'M-VAVE FM-1');
    assert.ok(await p.isEnabled('#flash'));
    assert.equal(await p.innerText('#releaseStatus'),'');
    await downloadFirmware();
    const tag='sz'+other.slice(2).padStart(4,'0');
    assert.equal(await p.getAttribute('#releaseLink','href'),'https://github.com/du-song/fm1-sizhu/releases/download/'+releaseTag(other)+'/sizhu-'+tag+'.fwsc');
    await p.selectOption('#versions',latest.tag);
    assert.ok(await p.isEnabled('#flash'));
  }else if(!main)await click('#clearFirmware');
  await p.screenshot({path:resolve(tmpdir(),'sizhu-release.png')});
  await p.setViewportSize({width:390,height:940});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  await p.setViewportSize({width:1320,height:900});
  await click('[data-view="projects"]');await zh();
  assert.equal(await p.locator('#versions option').count(),tags.length);
  assert.equal(await p.innerText('#heading'),'编曲室');
  assert.equal(await p.locator('#draftSong option').count(),published.length);
  assert.equal(await p.locator('#libraryTabs,#repertoire,a[href="#repertoire"]').count(),0);
  assert.equal(await p.locator('.row .track a').count(),published.length);
  assert.equal(await p.isChecked('#draftLoop'),false);
  assert.equal(await p.innerText('#draftPlay'),'试听');
  assert.equal(await p.isVisible('#advancedPanel'),false);
  await click('#advanced summary');
  const setNumber=async(selector,n)=>{
    await p.fill(selector,String(n));await p.press(selector,'Tab');
    assert.equal(await p.inputValue(selector),String(n));
  };
  await p.selectOption('#adv-value106','33');
  assert.match(await p.innerText('#advancedPanel'),/弓压/);
  await setNumber('#adv-value112',91);
  assert.equal(await p.inputValue('#adv-mode112'),'lock');
  await p.selectOption('#adv-mode112','automation');
  await click('#adv-trackScope');
  await setNumber('#adv-value110',33);
  await click('#adv-stepScope');
  await click('#adv-step');
  await click('#adv-addNote');
  await setNumber('#adv-nudge',-5);
  await setNumber('#adv-ratchet',4);
  await p.selectOption('#adv-chance','1/3');
  await p.selectOption('#adv-slide','1');
  await click('#adv-track');
  await setNumber('#adv-param39',-17);
  await p.selectOption('#adv-group','1');
  await setNumber('#adv-param29',16);
  assert.ok(await p.isHidden('#draftPageOnly'));
  await click('#adv-project');
  await setNumber('#adv-global3',-12);
  await setNumber('#adv-sections',1);
  await p.selectOption('#adv-slot0-1','C');
  await p.selectOption('#adv-global14','5');
  await p.selectOption('#adv-midi2','off');
  await p.setViewportSize({width:360,height:820});
  for(const tab of ['project','track','step','play']){
    await click('#adv-'+tab);
    assert.ok(await p.evaluate(()=>$('advanced').scrollWidth<=$('advanced').clientWidth));
  }
  await p.setViewportSize({width:1320,height:900});
  const [advancedDownload]=await Promise.all([p.waitForEvent('download'),click('#draftSave')]);
  const edited=JSON.parse(fs.readFileSync(await advancedDownload.path()));
  const lane=edited.tracks[0],first=lane.steps[0];
  assert.equal(lane.parameters.pan,-17);
  assert.equal(lane.parameters.length,16);
  assert.equal(lane.techniques.fingerTremolo,33);
  assert.equal(first.notes.length,2);
  assert.equal(first.nudge,-5);
  assert.equal(first.ratchet,4);
  assert.equal(first.chance,'1/3');
  assert.equal(first.slide,true);
  assert.equal(edited.globals.tune,-12);
  assert.equal(edited.chain.rows[0].slots[1],'C');
  assert.equal(edited.midiChannels[2],'off');
  assert.ok(edited.motion.some(e=>e.instrumentId===33&&e.mode==='lock'));
  assert.ok(edited.motion.some(e=>e.techniqueId==='bowPressure'&&e.mode==='automation'&&e.value===91));
  assert.ok(await p.evaluate(file=>projectFormat(parseProject(file))==='direct',edited));
  await p.selectOption('#adv-mode112','inherit');
  await click('#draftUndo');
  assert.equal(await p.inputValue('#adv-value112'),'91');
  await click('#draftReset');
  assert.ok(await p.isVisible('#draftPageOnly'));
  await p.selectOption('#draftSong',String(await p.evaluate(()=>songs.find(s=>s.motion===128).id)));
  const availableMode=await p.evaluate(()=>[110,111,112,113,107,108,109,106].find(i=>$('adv-mode'+i).value==='inherit'));
  await p.selectOption('#adv-mode'+availableMode,'lock');
  assert.match(await p.innerText('#editStatus'),/128/);
  assert.equal(await p.inputValue('#adv-mode'+availableMode),'inherit');
  assert.ok(await p.isDisabled('#draftUndo'));
  await click('#advanced summary');
  // The last two steps of Yimeng provide a short pass for both modes.
  await p.selectOption('#draftSong',String(published.findIndex(s=>s.stem==='151')));
  await click('#draftPageOnly');
  await click('#draftPages [data-start="32"]');
  await click('#draftPlay');
  await p.waitForSelector('#draftGrid [data-step="33"].sounding');
  await p.waitForFunction(()=>$('draftPlay').textContent==='试听');
  assert.equal(await p.locator('#draftGrid .sounding').count(),0);
  await click('#draftPlay');
  await p.waitForSelector('#draftGrid [data-step="33"].sounding');
  await click('#draftLoop');
  await p.waitForSelector('#draftGrid [data-step="32"].sounding');
  await click('#draftLoop');
  await p.waitForFunction(()=>$('draftPlay').textContent==='试听');
  await p.selectOption('#draftSong','0');
  await p.screenshot({path:resolve(tmpdir(),'sizhu-studio.png')});
  await click('#draftGrid [data-track="2"][data-step="0"]');
  await click('#draftPageOnly');
  await click('#draftLoop');
  // Play and edit through mode changes, collapse and a page restart.
  assert.equal(await p.isVisible('#visualStage'),false);
  assert.ok(await p.evaluate(()=>{
    const toggle=$('visualToggle'),download=$('draftDownload');
    return toggle.previousElementSibling===download && toggle.offsetTop===download.offsetTop &&
      document.querySelector('.draftTop').getBoundingClientRect().bottom===document.querySelector('.sequence').getBoundingClientRect().top;
  }));
  await p.hover('#visualToggle');
  // Let the shared button background transition finish before checking contrast.
  assert.ok(await p.evaluate(async()=>{
    const toggle=$('visualToggle');
    await Promise.all(toggle.getAnimations().map(a=>a.finished));
    const style=getComputedStyle(toggle);
    const luminance=color=>color.match(/\d+/g).slice(0,3).reduce((sum,value,i)=>{
      const s=value/255;
      return sum+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
    },0);
    return (luminance(style.color)+.05)/(luminance(style.backgroundColor)+.05)>=4.5;
  }));
  await click('#visualToggle');
  assert.equal(await p.getAttribute('#visualToggle','aria-expanded'),'true');
  // Every painting has a distinct resting frame, even before audio starts.
  assert.equal(await p.evaluate(async()=>{
    const thumb=document.createElement('canvas');
    thumb.width=48;thumb.height=24;
    const frames=new Set();
    for(const name of ['hills','sail','koi','bamboo','plum','silk','cursive']){
      $('visualModes').querySelector('[data-scene="'+name+'"]').click();
      if(studioScrolls[name]){
        await loadStudioScroll(name);
        if(!studioScrolls[name].images?.every(image=>image.naturalWidth))throw Error('Missing handscroll for '+name);
      }
      thumb.getContext('2d').drawImage($('visualCanvas'),0,0,48,24);
      frames.add(thumb.toDataURL());
    }
    return frames.size;
  }),7);
  // WebKit can read canvas sources at the end of the frame. Replaying the
  // draws then must leave the same strokes as drawing each one immediately.
  assert.ok(await p.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=360;canvas.height=184;
    const ctx=canvas.getContext('2d'),draw=ctx.drawImage.bind(ctx);
    const paint=createStudioPaintings(ctx,canvas.width,canvas.height);
    const queue=[];
    ctx.drawImage=(...args)=>{
      const transform=ctx.getTransform();
      queue.push(()=>{ctx.setTransform(transform);draw(...args);});
      draw(...args);
    };
    for(const t of [0,.1,2,0]){
      ctx.resetTransform();queue.length=0;
      paint('cursive',t,0,0,[],[],{beat:0,travel:t});
      const immediate=canvas.toDataURL();
      ctx.resetTransform();ctx.clearRect(0,0,canvas.width,canvas.height);
      for(const replay of queue)replay();
      if(canvas.toDataURL()!==immediate)return false;
    }
    return true;
  }),'Deferred drawing must not repeat the previous column of cursive script');
  await click('#visualModes [data-scene="wave"]');
  // The brush wordmark must be in the canvas itself for video exports.
  assert.ok(await p.evaluate(()=>{
    const c=$('visualCanvas');
    const corner=c.getContext('2d').getImageData(0,0,c.width*.22,c.height*.23).data;
    const peak=corner.reduce((max,v,i)=>i%4===0?Math.max(max,v):max,0);
    return peak>80&&peak<175;
  }));
  const waveChanges=()=>{
    const c=$('visualCanvas'),ctx=c.getContext('2d');
    // Omit the wordmark, meter readout and center line.
    const top=ctx.getImageData(Math.ceil(c.width*.22),Math.ceil(c.height*.17),Math.floor(c.width*.76),Math.floor(c.height*.30)).data;
    return top.some((v,i)=>i%4===0&&v>195);
  };
  assert.equal(await p.evaluate(waveChanges),false);
  await click('#draftPlay');
  await p.waitForSelector('#draftGrid .sounding');
  await p.waitForFunction(waveChanges);
  await click('#visualModes [data-scene="bands"]');
  assert.equal(await p.getAttribute('#visualModes [data-scene="bands"]','aria-pressed'),'true');
  await p.waitForFunction(()=>{
    const c=$('visualCanvas');
    const contours=c.getContext('2d').getImageData(0,c.height*.22,c.width,c.height*.53).data;
    // Look for the vermilion trace above the baseline.
    return contours.some((v,i)=>i%4===0&&v>200&&v>contours[i+1]);
  });
  await click('#visualToggle');
  assert.equal(await p.isVisible('#visualStage'),false);
  assert.ok(await p.locator('#draftGrid .sounding').count());
  await click('#visualToggle');
  await click('#visualModes [data-scene="hills"]');
  await click('#pitchUp');
  assert.equal(await p.inputValue('#draftPitch'),'43');
  await p.selectOption('#draftPitch','72');
  await p.fill('#draftVelocity','81');
  await p.selectOption('#draftInstrument','33');
  await p.fill('#draftBpm','117');await p.press('#draftBpm','Tab');
  await click('#draftMute');
  await click('#draftUndo');
  assert.equal(await p.getAttribute('#draftMute','aria-pressed'),'false');
  await click('#draftCompare');
  assert.equal(await p.getAttribute('#draftCompare','aria-pressed'),'true');
  await click('#draftCompare');
  await click('#draftPages [data-start="8"]');
  await p.waitForSelector('#draftGrid [data-step="9"].sounding');
  await click('#draftPlay');
  await p.setViewportSize({width:320,height:770});
  assert.ok(await p.evaluate(()=>$('studio').scrollWidth<=$('studio').clientWidth));
  await click('#visualToggle');
  await p.setViewportSize({width:1320,height:900});
  assert.equal(await p.locator('#draftGrid .sounding').count(),0);
  await click('#draftPages [data-start="0"]');
  await p.selectOption('#draftPitch','tie');
  await click('#draftUndo');
  await en();
  assert.equal(await p.inputValue('#draftPitch'),'72');
  await p.selectOption('#draftSong','1');
  await click('.row .edit');
  assert.equal(await p.inputValue('#draftBpm'),'117');
  const [draftDownload]=await Promise.all([p.waitForEvent('download'),click('#draftSave')]);
  const savedDraft=JSON.parse(fs.readFileSync(await draftDownload.path()));
  assert.ok(await p.evaluate(file=>{
    const edited=parseProject(file),source=songBytes(songs[0]);
    const pos=184+2*692;
    source[pos]=(source[pos]&128)|72;
    source[pos+5]=(source[pos+5]&128)|81;
    source[8]=117;
    source[3768]=source[3770]=33;
    return equal(edited.slice(0,3836),source.slice(0,3836));
  },savedDraft));
  assert.ok(await p.evaluate(()=>!access&&!fake.writeCount));
  await click('#draftInstall');
  await p.waitForSelector('#dialog[open]');
  assert.match(await p.innerText('#body'),/draft/);
  await click('#accept');await check(/Verified.*slot A/);
  assert.ok(await p.evaluate(f=>equal(fake.slots[2],parseProject(f)),savedDraft));
  const [slotDownload]=await Promise.all([p.waitForEvent('download'),click('[data-export="0"]')]);
  const slotProject=JSON.parse(fs.readFileSync(await slotDownload.path()));
  assert.equal(slotProject.format,'sizhu-project');
  assert.deepEqual(slotProject.tracks,savedDraft.tracks);
  await wait();
  await click('#draftReset');
  assert.equal(await p.inputValue('#draftBpm'),'44');
  assert.ok(await p.isDisabled('#draftReset'));
  await p.setInputFiles('#files',[{name:'draft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(savedDraft))}]);
  await check(/Imported 1/);
  await click('#draftGrid [data-track="2"][data-step="0"]');
  assert.equal(await p.inputValue('#draftInstrument'),'33');
  assert.equal(await p.inputValue('#draftVelocity'),'81');
  await click('#draftPlay');await p.waitForSelector('#draftGrid .sounding');
  await click('#draftGrid [data-track="1"][data-step="0"]');
  await p.selectOption('#draftPitch','60');
  await click('[data-view="guide"]');await p.waitForSelector('#guide');
  assert.equal(await p.locator('#draftGrid .sounding').count(),0);
  // The guide's live demo: the firmware runs in the page, draws its screen and moves on, and a seek reaches the SPACE page.
  await p.waitForFunction(()=>document.querySelectorAll('#demoScenes button').length===7);
  await click('#demoBig');
  await p.waitForFunction(()=>{
    const d=document.getElementById('demoLcd').getContext('2d').getImageData(0,0,240,240).data;
    let n=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]>60)n++;
    return n>5000;
  },null,{timeout:20000});
  await p.waitForFunction(()=>Number(document.getElementById('demoSeek').value)>1,null,{timeout:20000});
  await click('#demoScenes button:nth-child(7)');
  assert.equal(await p.getAttribute('#demoScenes button:nth-child(7)','aria-pressed'),'true');
  await p.$eval('#demoSeek',s=>{s.value=45;s.dispatchEvent(new Event('change'));});
  await p.waitForFunction(()=>document.getElementById('demoModeBtn').textContent==='FX'&&Number(document.getElementById('demoSeek').value)>=45,null,{timeout:20000});
  assert.match(await p.innerText('#demoCapText'),/SHIMMER/);
  await click('#demoPlay');
  assert.equal(await p.getAttribute('#demoPlay','aria-label'),'Play');
  // Paused, the firmware's screen is not sent or drawn again.
  assert.equal(await p.evaluate(async()=>{
    const later=ms=>new Promise(r=>setTimeout(r,ms)),proto=CanvasRenderingContext2D.prototype,put=proto.putImageData;
    let n=0;
    await later(300);
    proto.putImageData=function(...a){n++;return put.apply(this,a);};
    await later(400);
    proto.putImageData=put;
    return n;
  }),0);
  await p.reload();
  await click('[data-view="projects"]');await zh();
  await p.fill('#filter','ID 1');assert.equal(await p.locator('.row').count(),1);
  await p.fill('#filter','ID 33');
  assert.ok(await p.locator('.row').count());
  assert.match(await p.locator('.gestures').first().innerText(),/弓压/);
  await p.fill('#filter','bow pressure');
  assert.ok(await p.locator('.row').count());
  await p.fill('#filter','彩云追月');
  assert.equal(await p.locator('.row').count(),3);
  await click('.play');
  await p.waitForFunction(()=>!player.paused&&player.currentSrc.includes('/music/057.mp3')&&player.duration<20);
  await p.fill('#filter','Bengawan Solo');
  assert.equal(await p.locator('.row').count(),1);
  assert.match(await p.innerText('.row'),/美丽的梭罗河[\s\S]*洞箫 · ID 109/);
  await click('.play');await p.waitForFunction(()=>!player.paused&&player.duration>22&&player.duration<24);
  await p.fill('#filter','鸭子拌嘴');
  assert.equal(await p.locator('.row').count(),2);
  assert.match(await p.locator('.row').first().innerText(),/慢板主题[\s\S]*64 BPM/);
  assert.match(await p.locator('.row').last().innerText(),/快板争吵[\s\S]*116 BPM/);
  await p.fill('#filter','月光下的凤尾竹');
  assert.equal(await p.locator('.row').count(),3);
  await p.fill('#filter','夜深沉');
  await click('.play');await p.waitForFunction(()=>!player.paused&&player.duration>30&&player.duration<31);
  await p.fill('#filter','茉莉花');assert.equal(await p.locator('.row').count(),1);
  await p.fill('#filter','');
  await click('.simulate');
  await p.waitForFunction(()=>session?.running && $('stepMeter').value>=2);
  await p.screenshot({path:resolve(tmpdir(),'sizhu-sim.png')});
  await click('#transport');await p.waitForFunction(()=>$('stepMeter').value===0);
  await click('.key');await p.fill('#tempo','130');await click('#restart');
  await p.waitForFunction(()=>$('stepMeter').value>2);
  await click('#simClose');await p.waitForFunction(()=>!session);
  assert.ok(await p.evaluate(()=>!access&&!fake.writeCount));
  await click('.play');await p.waitForFunction(()=>player.currentTime>0);await en();
  assert.equal(await p.locator('.row').count(),published.length);
  assert.ok(await p.evaluate(()=>!player.paused));await click('.play');
  await click('[data-group="All"]');await click('.play');await p.waitForFunction(()=>!player.paused);await p.fill('#filter','guqin');assert.ok(await p.evaluate(()=>player.paused));assert.equal(await p.locator('.row').count(),1);
  await p.fill('#filter','');
  const [download]=await Promise.all([p.waitForEvent('download'),click('.row .iconBtn')]);
  const project=JSON.parse(fs.readFileSync(await download.path()));
  assert.equal(project.format,'sizhu-project');
  assert.equal(project.version,1);
  assert.ok(!project.object);
  assert.equal(project.tracks[0].instrumentId,2);
  assert.ok(Object.hasOwn(project.tracks[0].techniques,'fingerTremolo'));
  assert.equal(project.firmware,await p.evaluate(()=>catalogData.simulator));
  const raw=Buffer.from(await p.evaluate(file=>Array.from(parseProject(file)),project));
  assert.equal(raw.toString('ascii',0,4),'SZP1');
  assert.equal(raw.readUInt16LE(3760),2);
  await p.setInputFiles('#files',[{name:'example.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))}]);
  await check(/Imported 1/);
  const legacy=await p.evaluate(()=>legacyFile(songBytes(songs[0]),0,catalogData.simulator));
  assert.ok(await p.evaluate(file=>equal(parseProject(file),songBytes(songs[0])),legacy));
  legacy.object.crc=0;
  await p.setInputFiles('#files',[{name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))}]);
  await check(/checksum mismatch/);
  // A MIDI file made here. Each track is a list of [delta ticks, ...bytes], 480 ticks to a quarter note.
  const smf=(tracks,format=1)=>{
    const number=n=>{const out=[n&127];while(n>>=7)out.unshift(n&127|128);return out;};
    const chunk=(id,body)=>[...Buffer.from(id),0,0,body.length>>8,body.length&255,...body];
    return Buffer.from([...chunk('MThd',[0,format,0,tracks.length,1,224]),
      ...tracks.flatMap(t=>chunk('MTrk',[...t.flatMap(([d,...e])=>[...number(d),...e]),0,255,47,0]))]);
  };
  const named=text=>[0,255,3,Buffer.byteLength(text),...Buffer.from(text)];
  // notes: [start, length, pitch]
  const line=(channel,notes)=>{
    let last=0;
    return notes.flatMap(([t,n,pitch])=>[[t,144|channel,pitch,90],[t+n,128|channel,pitch,0]]).sort((x,y)=>x[0]-y[0]||x[1]-y[1])
      .map(([t,...e])=>{const d=t-last;last=t;return [d,...e];});
  };
  const quarters=(n,pitch)=>Array.from({length:n},(_,i)=>[i*480,432,pitch+i%5]);
  const midi=smf([[[0,255,81,3,9,137,104],[0,255,88,4,4,2,24,8],named('Test Song')],                 // 96 BPM in 4/4
    [named('二胡'),...line(0,quarters(40,67))],
    [named('Koto part'),[0,193,107],...line(1,[[0,120,60],[0,120,64],[0,120,67],[0,120,72],[0,120,76],[480,960,62],
      ...Array.from({length:60},(_,i)=>[1920+i*120,60,60+i%12])])],
    [[0,194,73],...line(2,Array.from({length:30},(_,i)=>[i*240,120,58+i%4]))],
    [named('Kit'),...line(9,Array.from({length:80},(_,i)=>[i*240,60,[36,42,38,42][i%4]]))],
    [[0,195,0],...line(3,[[0,480,48],[7200,960,50]])],
    [named('Qu Di'),...line(4,quarters(12,74))]]);
  await p.setInputFiles('#files',[{name:'Test Song.mid',mimeType:'audio/midi',buffer:midi}]);
  await p.waitForSelector('#dialog[open]');
  const matched=()=>p.evaluate(()=>[...document.querySelectorAll('[data-model]')].map(s=>[s.disabled,Number(s.value)]));
  assert.deepEqual(await matched(),[[false,33],[false,2],[false,109],[false,248],[true,95],[true,97]]);
  assert.match(await p.innerText('.midiPart:nth-child(2)'),/Koto part\s+GM 108 Koto · 66 notes · C4–E5/);
  assert.equal(await p.innerText('#midiSummary'),'Bars 1–10 of 10 · 3 project(s) of 64 steps · 1/16 · 96 BPM · Not imported: 2 track(s), 0 bar(s)');
  assert.ok(await p.isDisabled('[data-part="5"]'));
  await p.uncheck('[data-part="2"]');await p.check('[data-part="5"]');
  await p.selectOption('[data-model="1"]','95');
  await p.fill('#midiStart','2');await p.selectOption('#midiCount','1');
  assert.equal(await p.innerText('#midiSummary'),'Bars 2–5 of 10 · 1 project(s) of 64 steps · 1/16 · 96 BPM · Not imported: 2 track(s), 6 bar(s)');
  await click('#accept');await check(/Imported 1 project.* MIDI bars 2–5 of 10\. Pitch bend/);
  const cells=(t,n=8)=>t.steps.slice(0,n).map(x=>x.type==='note'?x.notes.join('+'):x.type==='tie'?'-':'.').join(' ');
  const fromMidi=await p.evaluate(()=>{
    const {title,en,trackIds}=library.at(-1);
    return {title,en,trackIds,file:Project.readProject(studio.bytes())};
  });
  assert.deepEqual([fromMidi.title,fromMidi.en,fromMidi.trackIds,fromMidi.file.globals.bpm],['Test Song','Test Song.mid',[33,95,248,97],96]);
  assert.deepEqual(fromMidi.file.tracks.map(t=>cells(t)),['71 - - - 67 - - -','60 61 62 63 64 65 66 67','60 . 62 . 61 . 62 .','78 - - - 74 - - -']);
  assert.deepEqual(fromMidi.file.tracks.map(t=>[t.parameters.length,t.parameters.division,t.parameters.level]),Array(4).fill([64,2,88]));
  assert.equal(fromMidi.file.tracks[3].techniques.diziType,127);
  assert.equal(fromMidi.file.motion.length,0);
  // Without the dialog: three projects, a chord of five notes, and a note that continues into the next project.
  const built=await p.evaluate(data=>{
    const song=Midi.parse(Uint8Array.from(data));
    return Midi.build(song,Midi.plan(song,{parts:[1,4],start:null,count:4,division:null}),[{part:1,id:2},{part:4,id:95}],'曲 Long file name')
      .map(b=>({name:projectName(b),tracks:Project.readProject(b).tracks}));
  },[...midi]);
  assert.deepEqual(built.map(x=>x.name),['Long file 1','Long file 2']);
  assert.equal(cells(built[0].tracks[0],12),'60+67+72+76 . . . 62 - - - - - - -');
  assert.equal(cells({steps:built[0].tracks[1].steps.slice(60)},4)+' | '+cells(built[1].tracks[1],5),'50 - - - | 50 - - - .');
  // An eighth-note line with one sixteenth between two notes. At 1/8 steps the sixteenth has no step of its own: it must not make a chord.
  assert.deepEqual(await p.evaluate(data=>{
    const song=Midi.parse(Uint8Array.from(data)),tracks=[{part:0,id:33}];
    return [1,2].map(division=>{
      const plan=Midi.plan(song,{parts:[0],start:null,count:1,division});
      return [Midi.lost(song,plan,tracks),Project.readProject(Midi.build(song,plan,tracks,'x')[0]).tracks[0].steps.slice(0,2<<division).map(x=>x.notes.join('+')).join(' ')];
    });
  },[...smf([[[0,192,110],...line(0,[[0,240,60],[240,120,62],[360,120,63],[480,240,64],[480,240,67],[490,240,71],[720,240,65]])]])]),
    [[1,'60 62 64+67+71 65'],[0,'60  62 63 64+67+71  65 ']]);
  // Each GM program has a model in this bank. Spot-check the close relatives and the four families.
  const programs=await p.evaluate(data=>Midi.parse(Uint8Array.from(data)).parts.map(x=>[x.match.by,models.some(m=>m.id===x.match.id)?x.match.id:0,x.match.k4??null]),
    [...smf(Array.from({length:128},(_,i)=>[[0,192|i%9,i],...line(i%9,[[0,480,67]])]))]);
  assert.ok(programs.length===128 && programs.every(([by,id])=>by==='gm'&&id));
  assert.deepEqual([107,106,105,111,46,15,75,77,79,0].map(i=>programs[i][1]),[2,22,22,129,9,95,110,109,115,95]);
  assert.deepEqual([40,24,73,19].map(i=>programs[i].slice(1)),[[33,null],[12,null],[97,127],[120,null]]);
  // Format 0 with running status: two channels, and the song title is not an instrument name. 300 BPM in 3/4 with triplets.
  assert.deepEqual(await p.evaluate(data=>{
    const song=Midi.parse(Uint8Array.from(data)),{bpm,division,length,bars}=Midi.plan(song,{parts:[0,1],start:null,count:4,division:null});
    return [song.parts.map(x=>[x.channel,x.notes.length,x.match.by]),bpm,division,length,bars];
  },[...smf([[[0,255,81,3,3,13,64],[0,255,88,4,3,2,24,8],named('二胡 Song'),[0,144,60,90],[160,60,0],[0,62,90],[160,62,0],[0,145,72,90],[160,72,0]]],0)]),
    [[[0,2,'guess'],[1,1,'guess']],150,5,63,1]);
  // A track name in Big5 or GBK, in a file without a code page.
  assert.deepEqual(await p.evaluate(data=>Midi.parse(Uint8Array.from(data)).parts.map(x=>[x.name,x.match.by,x.match.id]),
    [...smf([[[0,255,3,4,0xb4,0xad,0xb5,0x5e],...line(0,[[0,480,67]])],[[0,255,3,4,0xdf,0xef,0xc4,0xc5],...line(1,[[0,480,67]])]])]),
    [['揚琴','name',95],['唢呐','name',129]]);
  await p.setInputFiles('#files',[{name:'empty.mid',mimeType:'audio/midi',buffer:smf([[named('Silence')]])}]);await check(/no notes/);
  // An impossible tempo and time signature: the first is left out, the second is 4/4. Notes without an end stay in linear time.
  assert.deepEqual(await p.evaluate(([zero,open])=>{
    const song=Midi.parse(Uint8Array.from(zero)),{bpm,length}=Midi.plan(song,{parts:[0],start:null,count:1,division:null});
    return [song.tempo,song.meter,bpm,length,Midi.parse(Uint8Array.from(open)).parts[0].notes.length];
  },[[...smf([[[0,255,81,3,0,0,0],[0,255,88,4,0,2,24,8],...line(0,quarters(16,67))]])],
    [...smf([Array.from({length:16000},()=>[1,144,60,90])])]]),[120,[4,4],120,64,16000]);
  await p.setInputFiles('#files',resolve(__dirname,'music/library/047.szp1.fun'));await check(/Imported 1/);
  // A compact score becomes a project from the new-device project and the factory sounds.
  const compact={format:'sizhu-score',version:1,name:'TEST SCORE',title:'Test score',bpm:96,division:'1/8',bar:4,
    tracks:[{instrument:33,notes:'A4 - B4 D5 | E5v110 - 0 0',techniques:{vibrato:70}},{instrument:248,notes:'D4 0 D4+D#4 D4'}]};
  const scoreFile=file=>p.setInputFiles('#files',[{name:'score.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))}]);
  await scoreFile([compact,{...compact,name:'TEST 2',title:'Test score 2'}]);
  await check(/Imported 2/);
  assert.deepEqual(await p.evaluate(()=>{
    const [a,b]=library.slice(-2),raw=a.bytes,base=Project.base,exported=exportFile(studio.bytes(),0,catalogData.simulator);
    return {titles:[a.title,b.title],groups:[a.group,b.group],names:[projectName(raw),projectName(b.bytes)],bpm:a.bpm,
      selected:equal(studio.bytes(),raw),ids:a.trackIds,lengths:[0,1,2,3].map(t=>raw[base(t)+29]-64),
      division:raw[base(0)+30]-64,vibrato:exported.tracks[0].techniques.vibrato,
      steps:exported.tracks[0].steps.slice(0,8).map(x=>x.type[0]+x.notes.join('+')+(x.velocity||'')),
      kit:exported.tracks[1].steps[2].notes,
      factory:catalogData.panel.factory[33].every((v,i)=>v===null||i===106||[29,30,32,110,111,112,113].includes(i)||raw[base(0)+i]===64+v)};
  }),{titles:['Test score','Test score 2'],groups:['Imported','Imported'],names:['TEST SCORE','TEST 2'],bpm:96,selected:true,
    ids:[33,248,97,248],lengths:[8,4,8,8],division:1,vibrato:70,
    steps:['n69'+96,'t','n71'+96,'n74'+96,'n76'+110,'t','r','r'],kit:[62,63],factory:true});
  // Both simultaneous plucks should reach the visualizer in the same frame.
  assert.deepEqual(await p.evaluate(async()=>{
    const sim={};
    try{
      return await new Promise((resolve,reject)=>{
        startEngine(sim,()=>studio.bytes(),{page:-1,loop:false},0,({notes})=>resolve(notes),reject);
      });
    }finally{closeEngine(sim);}
  }),[{track:0,pitch:69,velocity:96},{track:1,pitch:62,velocity:96}]);
  assert.match(await p.locator('.row',{hasText:'Test score 2'}).innerText(),/Test score 2\nscore\.json\nErhu · ID 33 · 96 BPM/);
  await click('#draftPlay');await p.waitForSelector('#draftGrid .sounding');await click('#draftPlay');
  await scoreFile({...compact,tracks:[{instrument:33,notes:'A4 - | H4 -'}]});
  await check(/Invalid score · track 1, step 3 \(bar 2, step 1\): "H4" is not a note/);
  await scoreFile({...compact,tracks:[{instrument:3,notes:'A4'}]});
  await check(/Invalid score · track 1: unknown instrument 3/);
  await click('[data-group="All"]');await click('#connect');await check(/Connected/);
  const disconnectFM1=async()=>{
    await click('#connect');
    assert.equal(await p.innerText('#question'),'Disconnect from the FM-1?');
    assert.equal(await p.innerText('#accept'),'Disconnect');
    await click('#accept');await check(/Disconnected/);
    assert.equal(await p.innerText('#connect'),'Connect');
  };
  assert.equal(await p.innerText('#connect'),'Connected');
  await zh();await check(/已连接/);
  assert.equal(await p.innerText('#connect'),'已连接');
  await click('#connect');assert.equal(await p.innerText('#accept'),'断开连接');
  await click('#cancel');await wait();
  assert.equal(await p.innerText('#connect'),'已连接');
  assert.ok(await p.isEnabled('#backup'));
  await click('.install');await p.waitForSelector('dialog[open]');
  assert.equal(await p.innerText('#question'),'选择项目槽位');
  assert.equal(await p.innerText('#accept'),'安装至 A');
  await click('#cancel');await en();await wait();assert.equal(await p.evaluate(()=>fake.beginCount),0);
  await click('.install');await click('#accept');await check(/Verified.*slot A/);
  await click('[data-load="0"]');await click('#accept');await check(/loaded/);
  assert.equal(await p.evaluate(()=>fake.load),0);
  assert.ok(await p.isHidden('#deviceTransport'));
  await check(/Press PLAY on the FM-1/);
  await disconnectFM1();await p.evaluate(()=>fake.canPlay=true);
  await click('#connect');await check(/Connected/);
  await click('[data-load="0"]');await click('#accept');await check(/Click Play/);
  assert.deepEqual(await p.evaluate(()=>fake.transport),[]);
  await click('#devicePlay');await check(/Play sent/);
  await click('#deviceStop');await check(/Stop sent/);
  await zh();assert.equal(await p.innerText('#devicePlay'),'播放');
  await p.evaluate(()=>fake.clock=1);
  await click('#devicePlay');await check(/USB MIDI 时钟/);
  await click('#deviceStop');await check(/停止指令/);
  await en();
  assert.deepEqual(await p.evaluate(()=>[fake.loads,fake.transport]),[2,[1,2,1,2]]);
  await p.evaluate(()=>fake.clock=0);
  await p.locator('.install').nth(1).click();await click('[name=slot][value="0"]');
  const [backup]=await Promise.all([p.waitForEvent('download'),click('#accept')]);
  assert.equal(JSON.parse(fs.readFileSync(await backup.path())).format,'felucca-backup');
  await p.waitForFunction(()=>$('question').textContent==='Confirm installation');await click('#cancel');await wait();
  assert.equal(await p.evaluate(()=>fake.writeCount),1);
  await p.evaluate(()=>fake.fail=true);await p.locator('.install').nth(1).click();await click('#accept');await check(/validation/);
  assert.equal(await p.evaluate(()=>fake.abortCount),1);await p.evaluate(()=>fake.fail=false);
  await click('[data-group="Winds"]');await click('.install');await click('#accept');
  await check(/Verified.*slot B/);assert.equal(await p.evaluate(()=>fake.slots[32].length),0);
  await disconnectFM1();await p.evaluate(()=>fake.tag='sz10');await click('#connect');await check(/Connected/);
  await click('.install');await check(/Project transfers require SiZhu/);
  assert.equal(await p.evaluate(()=>fake.writeCount),2);
  await disconnectFM1();await p.evaluate(()=>{fake.tag=fake.current.tag;fake.product='FM-1_89640010';});
  await click('#connect');await check(/Connected/);
  await click('.install');await check(/Project transfers require SiZhu/);
  assert.equal(await p.evaluate(()=>fake.writeCount),2);
  await disconnectFM1();await p.evaluate(()=>delete fake.product);await click('#connect');await check(/Connected/);
  await click('[data-group="Strings"]');await p.locator('.install').nth(1).click();await click('#accept');await check(/Verified.*slot C/);
  await p.evaluate(()=>{fake.slots[4][65]=1;});
  await click('[data-group="Bowed"]');await click('.install');
  assert.equal(await p.locator('[name=slot]:disabled').count(),1);
  await click('#accept');await check(/Verified.*slot D/);
  assert.equal(await p.evaluate(()=>projectFormat(fake.slots[5])),'direct');
  assert.equal(await p.evaluate(()=>fake.slots[5][65]),0);
  assert.equal(await p.evaluate(()=>fake.slots[5][3808]),1);
  assert.ok(await p.evaluate(()=>!slotIssue(device,fake.slots[2]) && slotIssue(device,fake.slots[4])==='Project checksum mismatch.'));
  const attempts=await p.evaluate(()=>{
    for(const id of [2,3,5]){
      const bytes=fake.slots[id];
      if(id===2)bytes.set(new TextEncoder().encode('FUNA'));
      if(id===3)bytes[65]=1;
      if(id===5)bytes[3808]=99;
      let hash=2166136261;
      for(const x of bytes.subarray(0,-4))hash=Math.imul(hash^x,16777619);
      new DataView(bytes.buffer).setUint32(3836,hash,true);
    }
    return fake.beginCount;
  });
  await disconnectFM1();
  // Unsupported firmware can still be backed up and upgraded.
  await p.evaluate(()=>{fake.tag='sz44';fake.product='FM-1_89640044';});
  await click('#connect');await check(/Connected/);
  assert.equal(await p.evaluate(()=>device.format),null);
  assert.ok(await p.isHidden('#deviceTransport'));
  await click('.install');await check(/Project transfers require SiZhu/);
  assert.equal(await p.evaluate(()=>fake.beginCount),attempts);
  assert.equal(await p.locator('[data-load]').count(),0);
  assert.equal(await p.locator('[data-export]').count(),4);
  const [oldSlot]=await Promise.all([p.waitForEvent('download'),click('[data-export="0"]')]);
  const archive=JSON.parse(fs.readFileSync(await oldSlot.path()));
  assert.equal(archive.format,'felucca-project');
  assert.equal(archive.object.data,await p.evaluate(()=>to64(fake.slots[2])));
  await wait();
  const [oldBackup]=await Promise.all([p.waitForEvent('download'),click('#backup')]);
  assert.equal(JSON.parse(fs.readFileSync(await oldBackup.path())).firmware,'SiZhu SZ44');
  await wait();
  await disconnectFM1();await p.evaluate(()=>{fake.tag=fake.current.tag;delete fake.product;});
  await click('#connect');await check(/Connected/);
  const corruptSlots=()=>p.evaluate(()=>{for(const id of [2,3,5])fake.slots[id][20]^=1;});
  await corruptSlots();
  await click('.install');await p.waitForSelector('dialog[open]');
  assert.equal(await p.innerText('#question'),'All four slots are protected');
  assert.match(await p.innerText('#body'),/Slot checksums failed/);
  await click('#cancel');await wait();
  await corruptSlots();
  const reviewOverwrite=async()=>{
    await click('.install');await p.waitForSelector('dialog[open]');
    assert.equal(await p.locator('[name=slot]:checked').count(),0);
    assert.equal(await p.locator('[name=slot]:disabled').count(),1);
    assert.ok(await p.isDisabled('#accept'));
    await click('[name=slot][value="0"]');
    const [file]=await Promise.all([p.waitForEvent('download'),click('#accept')]);
    await p.waitForFunction(()=>$('question').textContent.includes(' A')&&dialog.open);
    return JSON.parse(fs.readFileSync(await file.path())).objects;
  };
  await zh();
  const objects=await reviewOverwrite();
  assert.equal(await p.innerText('#question'),'覆盖槽位 A？');
  assert.equal(await p.innerText('#accept'),'覆盖 A');
  assert.deepEqual(objects.slice(2,6).map(o=>o.data),await p.evaluate(()=>[2,3,4,5].map(i=>to64(fake.slots[i]))));
  await click('#cancel');await wait();
  assert.equal(await p.evaluate(()=>fake.beginCount),attempts);
  await en();await reviewOverwrite();
  assert.equal(await p.innerText('#question'),'Overwrite slot A?');
  await p.evaluate(()=>fake.slots[2][20]^=1);
  await click('#accept');await check(/Device contents changed/);
  assert.equal(await p.evaluate(()=>fake.beginCount),attempts);
  await p.evaluate(()=>fake.slots[2][20]^=1);
  await reviewOverwrite();await click('#accept');await check(/Verified.*slot A/);
  assert.equal(await p.evaluate(()=>fake.replaced),2);
  assert.equal(await p.evaluate(()=>projectFormat(fake.slots[2])),'direct');
  assert.deepEqual(objects.slice(3,6).map(o=>o.data),await p.evaluate(()=>[3,4,5].map(i=>to64(fake.slots[i]))));
  await click('#refresh');await check(/Slots refreshed/);
  await click('.simulate');await p.waitForFunction(()=>session?.running);
  assert.equal(await p.innerText('#transport'),'Stop');
  await p.keyboard.press('Escape');await p.waitForFunction(()=>!session);
  assert.equal(await p.evaluate(()=>fake.writeCount),5);
  await p.evaluate(()=>location.hash='repertoire');
  await p.waitForFunction(()=>location.pathname.endsWith('/studio/') && !location.hash && !$('projects').hidden);
  await click('[data-view="instruments"]');
  assert.equal(await p.getAttribute('footer [data-sound]','href'),'/sound/');
  await require('./sound/test.cjs')(browser,p.url());
  const [catalog]=await Promise.all([
    p.waitForEvent('popup'),click('#instruments a[href="/catalog/"]')
  ]);
  catalog.on('pageerror',e=>errors.push(e.message));
  await catalog.waitForLoadState();
  assert.equal(new URL(catalog.url()).pathname,'/catalog/');
  assert.equal(await catalog.innerText('h1'),'Instrument catalog');
  assert.equal(await catalog.getAttribute('header [data-view="guide"]','href'),'/guide/');
  const visible=catalog.locator('tbody tr:visible');
  assert.equal(await visible.count(),250);
  assert.equal(await catalog.locator('thead th').count(),6);
  await catalog.selectOption('#scope','direct');
  assert.equal(await visible.count(),54);
  await catalog.fill('#q','33');
  assert.equal(await visible.count(),1);
  assert.match(await visible.innerText(),/二胡/);
  await catalog.click('[data-lang="zh-Hans"]');
  assert.equal(await catalog.innerText('h1'),'乐器索引');
  assert.equal(await catalog.getAttribute('footer [data-sound]','href'),'/zh-hans/sound/');
  await catalog.click('#credits');
  await checkCreditLinks(catalog,'源代码','完整参考文献');
  assert.match(await catalog.innerText('#body'),/研究参考 · CCMusic/);
  assert.match(await catalog.innerText('#body p:last-child'),/字体 · Ma Shan Zheng/);
  await catalog.click('#cancel');
  assert.equal(await visible.count(),1);
  await catalog.click('#clear');
  await catalog.selectOption('#scope','endpoint');
  assert.equal(await visible.count(),4);
  await catalog.fill('#slot','2');
  assert.equal(await visible.count(),2);
  await catalog.fill('#q','曲笛');
  assert.match(await visible.innerText(),/02 · K4=127/);
  await catalog.click('#clear');
  await catalog.fill('#slot','19');
  assert.equal(await visible.count(),1);
  assert.match(await visible.innerText(),/侗笛/);
  await catalog.setViewportSize({width:360,height:800});
  assert.ok(await catalog.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await catalog.click('[data-lang="en"]');
  await catalog.close();
  await click('[data-view="firmware"]');await en();
  const warning=await p.innerText('#updateWarning');
  assert.match(warning,/USB.*hardware recovery/);
  assert.doesNotMatch(warning,/saved sounds|project compatibility/i);
  assert.equal(await p.inputValue('#versions'),latest.tag);
  await zh();assert.equal(await p.inputValue('#versions'),latest.tag);
  await p.setInputFiles('#firmwareFile',releaseFile);await wait();
  await click('#flash');await p.waitForSelector('dialog[open]');
  assert.match(await p.innerText('#updateWarning'),/USB.*硬件工具恢复/);
  assert.doesNotMatch(await p.innerText('#updateWarning'),/音色|项目兼容性/);
  assert.equal(await p.innerText('#question'),'更新前备份');await click('#cancel');await en();await click('#flash');await click('#accept');
  await p.waitForFunction(()=>$('question').textContent.startsWith('Install SiZhu'));
  assert.equal(await p.innerText('#body .warning'),warning);
  await click('#accept');await p.waitForFunction(()=>!busy,null,{timeout:20000});await check(/Installed and verified/);
  assert.deepEqual(await p.evaluate(()=>[fake.installed,fake.served]),[true,2]);
  // The device is not found by the last check: the page lets the connection go, and a new one works.
  await p.evaluate(()=>{device.identity+='?';});
  await click('#flash');await click('#accept');
  await p.waitForFunction(()=>$('question').textContent.startsWith('Install SiZhu'));
  await click('#accept');await check(/Reconnect before installing/);
  assert.deepEqual(await p.evaluate(()=>[device,fake.served]),[null,2]);
  await click('#connect');await wait();await click('#refresh');await check(/Slots refreshed/);
  if(main){
    await p.selectOption('#versions','main');
    await click('#flash');await p.waitForSelector('dialog[open]');
    assert.equal(await p.innerText('#question'),'Back up before updating');
    await click('#accept');
    await p.waitForFunction(()=>$('question').textContent.startsWith('Install Latest main build'));
    assert.ok((await p.innerText('#question')).includes(main.commit.slice(0,8)));
    await click('#accept');await p.waitForFunction(()=>!busy,null,{timeout:20000});await check(/Installed and verified/);
    assert.deepEqual(await p.evaluate(()=>[fake.served,device.identity,device.version]),[4,main.product,main.editor]);
    await p.selectOption('#versions',latest.tag);
  }
  // Return to stock firmware. The page accepts only the unmodified official M-VAVE file.
  assert.equal(await p.innerText('#stock summary'),'Restore stock firmware');
  await click('#stock summary');
  assert.ok(await p.isDisabled('#restoreStock'));
  assert.equal(await p.getAttribute('#stock a','href'),'https://www.m-vave.com/download');
  await p.setInputFiles('#stockFile',releaseFile);
  await check(/unmodified official FM-1 V15 or V16/);
  assert.match(await p.innerText('#stockStatus'),/ · Unverified$/);
  await p.setInputFiles('#stockFile',{name:'FM-1.fwsc',mimeType:'application/octet-stream',buffer:Buffer.alloc(699956)});
  await check(/unmodified official FM-1 V15 or V16/);
  await p.setInputFiles('#stockFile',{name:'large.fwsc',mimeType:'application/octet-stream',buffer:Buffer.alloc((1<<20)+1)});
  await check(/unmodified official FM-1 V15 or V16/);
  assert.ok(await p.isDisabled('#restoreStock'));
  await zh();
  assert.deepEqual(await p.locator('#stock summary,#chooseStock,#restoreStock').allInnerTexts(),['恢复原厂固件','选择官方文件','恢复原厂固件']);
  assert.match(await p.innerText('#notice'),/未经修改的官方 FM-1 V15 或 V16 文件/);
  assert.match(await p.innerText('#stockStatus'),/未校验/);
  assert.match(await p.innerText('#stockWarning'),/原厂固件无法打开丝竹工程/);
  await hant();
  assert.deepEqual(await p.locator('#stock summary,#chooseStock,#restoreStock').allInnerTexts(),['還原原廠韌體','選擇官方檔案','還原原廠韌體']);
  assert.match(await p.innerText('#notice'),/未經修改的官方 FM-1 V15 或 V16 檔案/);
  await en();
  // The official file cannot be in the repository. SIZHU_STOCK_FWSC gives its path for the complete procedure.
  if(process.env.SIZHU_STOCK_FWSC){
    await p.setInputFiles('#stockFile',process.env.SIZHU_STOCK_FWSC);await wait();
    assert.match(await p.innerText('#stockStatus'),/Verified · official V1[56] · SHA-256/);
    assert.ok(await p.isEnabled('#restoreStock'));
    const product=await p.evaluate(()=>stockFile.product);
    assert.match(product,/^FM-1_01[56]$/);
    await p.evaluate(product=>{fake.installed=false;fake.served=0;fake.next=product;},product);
    await click('#restoreStock');await p.waitForSelector('dialog[open]');
    assert.equal(await p.innerText('#question'),'Back up before updating');
    const [saved]=await Promise.all([p.waitForEvent('download'),click('#accept')]);
    assert.match(saved.suggestedFilename(),/^SiZhu-backup-/);
    await p.waitForFunction(()=>$('question').textContent.startsWith('Restore M-VAVE stock firmware V1'));
    assert.deepEqual(await p.locator('#body .warning').allInnerTexts(),[await p.innerText('#stockWarning'),warning]);
    assert.equal(await p.innerText('#accept'),'Restore firmware');
    await click('#accept');await p.waitForFunction(()=>!busy,null,{timeout:20000});
    await check(/Restored and verified M-VAVE stock firmware V1[56] \(FM-1_01[56]\)/);
    assert.deepEqual(await p.evaluate(()=>[fake.installed,fake.served,!!device.editor,device.identity,$('connection').textContent]),
      [true,2,false,product,product]);
    assert.ok(await p.isDisabled('#backup'));
    await zh();assert.match(await p.innerText('#notice'),/已恢复并校验 M-VAVE 原厂固件 V1[56]/);await en();
    // An interrupted return continues from the update loader with the same official file.
    await disconnectFM1();
    await p.evaluate(product=>{fake.boot=true;fake.installed=false;fake.next=product;},product);
    await click('#connect');await check(/FM-1 in update mode/);
    assert.equal(await p.innerText('#flash'),'Review recovery');
    await click('#restoreStock');
    await p.waitForFunction(()=>$('question').textContent.startsWith('Resume M-VAVE stock firmware V1'));
    assert.match(await p.innerText('#body'),/same package that was interrupted/);
    assert.equal(await p.locator('#body .warning').count(),2);
    await click('#accept');await p.waitForFunction(()=>!busy,null,{timeout:20000});
    await check(/Restored and verified M-VAVE stock firmware V1[56]/);
    assert.ok(await p.evaluate(()=>fake.installed&&!fake.boot&&!device.editor&&!device.loader));
    // SiZhu installs again from stock firmware, which has no backup interface.
    await p.evaluate(()=>{fake.installed=false;fake.next='';});
    await click('#flash');
    await p.waitForFunction(()=>$('question').textContent.startsWith('Install SiZhu'));
    assert.match(await p.innerText('#body'),/no Felucca backup interface/);
    await click('#accept');await p.waitForFunction(()=>!busy,null,{timeout:20000});await check(/Installed and verified/);
    assert.ok(await p.evaluate(()=>fake.installed&&device.editor&&!fake.product));
  }else console.log('Stock restore: refusal tests only. Set SIZHU_STOCK_FWSC to the official FM-1.fwsc for the complete procedure.');
  await click('[data-view="projects"]');
  await click('[data-group="All"]');
  for(const lang of ['en','zh','hant'])for(const width of [1380,860,390,320]) {
    if(lang==='zh')await zh();
    if(lang==='hant')await hant();
    await p.setViewportSize({width,height:940});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
    await p.screenshot({path:resolve(tmpdir(),'sizhu-test-'+lang+width+'.png')});
  }
  {
    // A score link opens as a sketch in Studio. A reload opens the same sketch and adds no second row.
    const site=process.env.INSTALLER_URL||'http://127.0.0.1:8796';
    await en();
    await p.goto(site+'/#score=name=LINK_TEST&title=Link_test&bpm=90&div=1/8&t=97:D5,E5,Fs5,A5,B5,-,A5,-&t=248:D4,0,D4,D4');
    await p.reload();
    await p.waitForSelector('#projects');
    await check(/Opened the score from the link as a sketch\. Click Play/);
    const opened=()=>p.evaluate(()=>{
      const rows=library.filter(s=>s.group==='Imported'),b=studio.bytes();
      return {rows:rows.length,title:rows[0].title,name:projectName(b),bpm:rows[0].bpm,ids:[0,1].map(t=>Project.instrument(b,t)),
        notes:exportFile(b,0,catalogData.simulator).tracks[0].steps.slice(0,8).map(x=>x.type[0]+x.notes.join('+')),
        hash:location.hash.slice(0,7),view:activeView,group};
    });
    const expected={rows:1,title:'Link test',name:'LINK TEST',bpm:90,ids:[97,248],
      notes:['n74','n76','n78','n81','n83','t','n81','t'],hash:'#score=',view:'projects',group:'Imported'};
    assert.deepEqual(await opened(),expected);
    assert.equal(await p.locator('.row').count(),1);
    await click('#draftPlay');await p.waitForSelector('#draftGrid .sounding');
    await p.waitForFunction(()=>$('draftPlay').textContent==='Play');
    // The same link again, as a browser does when the person opens it a second time in the tab.
    await p.evaluate(()=>window.dispatchEvent(new PopStateEvent('popstate')));
    await check(/Opened the score/);
    assert.deepEqual(await opened(),expected);
    await zh();await check(/已将链接中的乐谱打开为草稿/);
    await hant();await check(/已將連結中的樂譜開啟為草稿/);await en();
    await p.goto(site+'/#score=bpm=90&t=97:D5,H5');await p.reload();await p.waitForSelector('#projects');
    await check(/Invalid score · track 1, step 2: "H5" is not a note/);
    assert.equal(await p.evaluate(()=>library.filter(s=>s.group==='Imported').length),0);
    await p.goto(site+'/#score='+encodeURIComponent(JSON.stringify({format:'sizhu-score',version:1,bpm:90,
      tracks:[{instrument:97,notes:'D5 E5 F#5 A5 B5 - A5 -',techniques:{breathVibrato:60}}]})));
    await p.reload();await p.waitForSelector('#projects');
    await check(/Opened the score/);
    assert.equal(await p.evaluate(()=>exportFile(studio.bytes(),0,catalogData.simulator).tracks[0].techniques.breathVibrato),60);
  }
  {
    // Text from a link is data: another person can write the link. No part of it becomes markup.
    const site=process.env.INSTALLER_URL||'http://127.0.0.1:8796',hostile='<img src=x onerror="window.hit=1">',enc=encodeURIComponent;
    const clean=async()=>{
      assert.equal(await p.evaluate(()=>window.hit),undefined);
      assert.equal(await p.locator('img[src="x"]').count(),0);
    };
    const open=async text=>{await p.goto(site+'/#score='+text);await p.reload();await p.waitForSelector('#projects');};
    const json=more=>enc(JSON.stringify({format:'sizhu-score',version:1,bpm:90,tracks:[{instrument:97,notes:'D5 E5'}],...more}));
    for(const text of ['bpm=90&title='+enc(hostile)+'&t=97:D5,E5',json({title:hostile,name:'<img src=x>',source:hostile})]){
      await open(text);
      await check(/Opened the score/);
      assert.equal(await p.evaluate(()=>library.find(s=>s.group==='Imported').title),hostile);
      assert.match(await p.locator('.row').innerText(),/<img src=x onerror=/);
      await clean();
      await click('#draftPlay');await p.waitForSelector('#draftGrid .sounding');await click('#draftPlay');
      for(const lang of [zh,hant,en]){await lang();await clean();}
      const saved=p.waitForEvent('download');
      await click('.row button[title="Download project JSON"]');await (await saved).cancel();await wait();
      await clean();
    }
    assert.equal(await p.evaluate(()=>projectName(studio.bytes())),'<img src=x>');
    for(const text of ['bpm=90&t=97:'+enc(hostile),'bpm=90&'+enc(hostile)+'=1&t=97:D5','bpm=90&t='+enc(hostile)+':D5','bpm=90&div='+enc(hostile)+'&t=97:D5',
      json({tracks:[{instrument:hostile,notes:'D5'}]}),json({[hostile]:1}),json({tracks:[{instrument:97,notes:'D5',techniques:{[hostile]:1}}]}),
      json({division:hostile}),json({name:hostile})]){
      await open(text);
      await check(/Invalid score/);
      for(const lang of [zh,hant,en]){await lang();await clean();}
    }
    // A link that comes while a task runs opens when the task ends.
    await open('bpm=90&t=97:D5,E5');await check(/Opened the score/);
    assert.equal(await p.evaluate(async()=>{
      let release;
      const running=task(()=>new Promise(done=>release=done));
      await new Promise(r=>setTimeout(r,50));
      location.hash='#score=bpm=100&name=LATER&t=2:C4,D4';
      await new Promise(r=>setTimeout(r,50));
      const before=library.filter(s=>s.group==='Imported').length;
      release();await running;
      return before+' '+library.filter(s=>s.group==='Imported').length+' '+projectName(studio.bytes());
    }),'1 2 LATER');
  }
  {
    // Each address has its own file. Without script, the file gives the title, the heading and the
    // text that the page shows after the script starts. Studio and its editor are the exception.
    const site=process.env.INSTALLER_URL||'http://127.0.0.1:8796',home='https://sizhu.rollingcode.org';
    const read=()=>({title:document.title,lang:document.documentElement.lang,
      description:document.querySelector('meta[name=description]').content,
      shared:['og:title','og:description','og:url'].map(k=>document.querySelector('meta[property="'+k+'"]').content).join('|'),
      canonical:document.querySelector('link[rel=canonical]').href,
      alternates:[...document.querySelectorAll('link[rel=alternate][hreflang]')].map(l=>l.hreflang+' '+l.href).join('|'),
      h1:[...document.querySelectorAll('h1')].map(h=>h.innerText).join('|'),
      current:[...document.querySelectorAll('[aria-current]')].map(a=>a.getAttribute('href')+' '+a.getAttribute('aria-current')).join('|'),
      links:[...document.querySelectorAll('header a[href^="/"]')].map(a=>a.getAttribute('href')).join(' '),
      parts:['header','#banner','#home','#instruments','#guide','#firmware','footer'].map(s=>{
        const e=document.querySelector(s);return s+': '+(e&&e.checkVisibility()?e.innerText.replace(/\s+/g,' ').trim():'');})});
    const slugs=await p.evaluate(()=>models.map(m=>m.slug));
    assert.equal(new Set(slugs).size,54);
    const facts={};
    for(const [prefix,lang,sketch] of [['','en',/High Mountains, Flowing Water/],['/zh-hans','zh-Hans',/高山流水/],['/zh-hant','zh-Hant',/古箏/]]){
      const plain=await browser.newContext({javaScriptEnabled:false,viewport:{width:1320,height:900}});
      const full=await browser.newContext({viewport:{width:1320,height:900}});
      const a=await plain.newPage(),b=await full.newPage(),failed=[];
      b.on('pageerror',e=>failed.push(e.message));
      for(const path of ['/','/firmware/','/instruments/','/studio/','/guide/','/instruments/'+slugs[0]+'/','/instruments/'+slugs[51]+'/'].map(x=>prefix+x)){
        await a.goto(site+path);
        const file=facts[path]=await a.evaluate(read);
        assert.equal(file.lang,lang,path);
        assert.equal(file.canonical,home+path);
        assert.equal(file.shared,[file.title,file.description,home+path].join('|'));
        assert.ok(file.h1&&!file.h1.includes('|')&&file.title&&file.description,path);
        assert.ok(file.alternates.includes(lang+' '+home+path)&&file.alternates.split('|').length===4,path);
        const data=JSON.parse(await a.locator('script[type="application/ld+json"]').textContent());
        if(path===prefix+'/')assert.equal(data['@graph'][1].url,home+path);
        else assert.equal(data.itemListElement.at(-1).item,home+path);
        if(path.endsWith('/studio/'))assert.match(await a.innerText('#songs'),sketch);
        // The address gives the language: the browser language of this test is English.
        await b.goto(site+path);await b.waitForFunction(()=>typeof started!=='undefined'&&started);
        assert.equal(new URL(b.url()).pathname,path);
        assert.deepEqual(await b.evaluate(read),file,path);
      }
      assert.deepEqual(failed,[]);
      await plain.close();await full.close();
    }
    for(const field of ['title','description'])
      assert.equal(new Set(Object.values(facts).map(f=>f.lang+f[field])).size,21,field);

    // A link changes the page without a new load: the draft stays, and the head follows the address.
    await p.setViewportSize({width:1320,height:900});
    await p.goto(site+'/studio/');await p.waitForSelector('#projects');
    await setNumber('#draftBpm',131);
    await p.evaluate(()=>window.sameLoad=true);
    const at=async path=>{
      await p.waitForFunction(path=>location.pathname===path,path);
      assert.deepEqual(await p.evaluate(()=>[window.sameLoad,document.title,document.documentElement.lang,
        document.querySelector('link[rel=canonical]').href,$('heading').innerText]),
      [true,facts[path].title,facts[path].lang,home+path,facts[path].h1],path);
    };
    await click('nav a[data-view="instruments"]');await at('/instruments/');
    assert.ok(await p.evaluate(()=>!$('modelList').hidden&&$('model').hidden&&$('projects').hidden));
    await click('.modelTitle a[href="/instruments/'+slugs[0]+'/"]');await at('/instruments/'+slugs[0]+'/');
    assert.ok(await p.evaluate(()=>$('modelList').hidden&&!$('model').hidden));
    await p.goBack();await at('/instruments/');
    assert.ok(await p.evaluate(()=>!$('modelList').hidden&&$('model').hidden));
    await p.goForward();await at('/instruments/'+slugs[0]+'/');
    await hant();await at('/zh-hant/instruments/'+slugs[0]+'/');
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('nav a[data-view]')].every(a=>a.getAttribute('href').startsWith('/zh-hant/'))));
    await click('nav a[data-view="projects"]');await at('/zh-hant/studio/');
    assert.equal(await p.inputValue('#draftBpm'),'131');
    await en();await at('/studio/');
    assert.equal(await p.inputValue('#draftBpm'),'131');

    // The links of the earlier one-page site go to the new addresses.
    for(const [old,address,check] of [['/#home','/',()=>!$('home').hidden],['/#firmware','/firmware/',()=>!$('firmware').hidden],
      ['/#guide','/guide/',()=>!$('guide').hidden],['/#instruments','/instruments/',()=>modelGroup==='all'],
      ['/#instruments/strings','/instruments/#strings',()=>modelGroup==='strings'],['/#instruments/scenes','/instruments/#scenes',()=>modelGroup==='scenes'],
      ['/#projects','/studio/',()=>!$('projects').hidden&&!$('filter').value],['/#projects/33','/studio/#instrument=33',()=>$('filter').value==='ID 33'],
      ['/#repertoire','/studio/',()=>!$('projects').hidden],
      // A part that the earlier site did not know is dropped.
      ['/#instruments/33','/instruments/',()=>modelGroup==='all'],['/#projects/9999','/studio/',()=>!$('filter').value]]){
      const context=await browser.newContext(),page=await context.newPage();
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(site+old);
      await page.waitForFunction(address=>location.pathname+location.hash===address,address);
      assert.ok(await page.evaluate(check),old);
      await context.close();
    }
    // A link with a cut percent sequence opens the page, and the scripts after the router run.
    for(const [cut,view] of [['/studio/#50%','projects'],['/instruments/#%E5%BC','instruments']]){
      const context=await browser.newContext(),page=await context.newPage();
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(site+cut);
      await page.waitForFunction(id=>!$(id).hidden,view);
      assert.equal(await page.evaluate(()=>session),null);
      await context.close();
    }
    for(const [locale,address] of [['zh-CN','/zh-hans/guide/'],['zh-TW','/zh-hant/guide/'],['en-GB','/guide/']]){
      const context=await browser.newContext({locale}),page=await context.newPage();
      await page.goto(site+'/#guide');
      await page.waitForFunction(address=>location.pathname===address,address);
      assert.equal(await page.title(),facts[address].title);
      await context.close();
    }

    // The sitemap lists each page once, and each listed address has a file.
    await p.goto(site+'/');
    const listed=await p.evaluate(async()=>[...(await (await fetch('/sitemap.xml')).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]));
    assert.equal(listed.length,3*(6+54)+1);
    for(const path of ['/sound/','/zh-hans/sound/','/zh-hant/sound/','/catalog/']){
      assert.ok(listed.includes(home+path),path);
    }
    assert.equal(new Set(listed).size,listed.length);
    assert.ok(Object.keys(facts).every(path=>listed.includes(home+path)));
    assert.deepEqual(await p.evaluate(async listed=>{
      const missing=[];
      for(const address of listed)if(!(await fetch(new URL(address).pathname)).ok)missing.push(address);
      return missing;
    },listed),[]);
    assert.match(await p.evaluate(async()=>(await fetch('/robots.txt')).text()),/^Sitemap: https:\/\/sizhu\.rollingcode\.org\/sitemap\.xml$/m);
    const missing=await p.evaluate(async()=>(await fetch('/404.html')).text());
    assert.ok(missing.includes('name="robots" content="noindex"')&&missing.includes('href="/zh-hant/studio/"')&&/<h1>[^<]+<\/h1>/.test(missing));
    // An address that is not a page gives the 404 page, not the first page.
    const other=await browser.newContext(),absent=await other.newPage();
    assert.equal((await absent.goto(site+'/instruments/no-such-instrument/')).status(),404);
    assert.equal(await absent.innerText('h1'),'Page not found');
    await other.close();
  }
  for(const view of ['home','instruments','guide','firmware']){
    await p.goto((process.env.INSTALLER_URL||'http://127.0.0.1:8796')+'/#'+view);
    await p.reload();
    await p.waitForSelector('#'+view);
    for(const lang of [en,zh,hant]){
      await lang();
      if(view==='firmware'||view==='guide')assert.equal(await p.innerText('#kicker'),'M-VAVE FM-1');
      for(const width of [320,390,760,860,1280]){
        await p.setViewportSize({width,height:900});
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width,view+' '+width);
        if((lang===en && (width===760||width===390||width===1280))||(lang!==en && width===1280))
          await p.screenshot({path:resolve(tmpdir(),'sizhu-'+view+(lang===zh?'-zh':lang===hant?'-hant':'')+width+'.png')});
      }
    }
  }
  // Traditional Chinese. None of these characters may remain in Traditional mode,
  // except in the 丝竹 wordmark and the 简 language button. They are the characters on
  // this site that Taiwan never writes, from OpenCC's data/dictionary/STCharacters.txt
  // (a Simplified character whose Traditional forms exclude itself). 痴 is the Taiwan standard form.
  const simplifiedOnly='与专丝两个为丽乌乐习争仅从优会传体储儿关内册写军况凉减凤击创删别剧动势区协单卧压参双发变叠号吕听启呐响唢唤嗳围国圆场块坠埙壮声壳处备复头学宝实宫宽对导寿将尔尝属带并庄库应开异弹强归当录态悬户扫扬护报担拟拨择换摆摇数断无旧时晋暂机权条来标树样档检横气汉没沧测浏渐渔湿滚满滤滩澜灯灵点热爱状独环现电盏盖盘码禄离称税竖筚筛筝签简箫类约级线组细绍结给络绞统继续编缠缩网罗脑脚腾节芜芦苏莱获萧萨蛮补装见览触认议记许设访证识试该语误说请读调谐谢谱败质赛赣跃轨转轮载辑输边过运还这进远连迟选遥释钟钮钵钹铁铃铓铙铛铜铰链销锁锡锣键镈镲长门闪闭问间闷阳阶际陇随隐静韵页项顺预频题颤风馈马驱验鱼鸟鸣鸭鸿齐龙';
  const leftovers=(page,skip)=>page.evaluate(([chars,skip])=>{
    const hidden=[...document.querySelectorAll(skip)];
    hidden.forEach(e=>e.style.visibility='hidden');
    let text=document.body.innerText;
    for(const e of document.querySelectorAll('[placeholder],[aria-label],[title]'))
      if(e.checkVisibility()&&!hidden.some(h=>h.contains(e)))text+=[e.placeholder,e.getAttribute('aria-label'),e.title].join(' ');
    hidden.forEach(e=>e.style.visibility='');
    return [...new Set([...text].filter(c=>chars.includes(c)))].join('');
  },[simplifiedOnly,skip]);
  const pageSkip='#languages,.front #heading,.logo';
  // Data names in the JS need entries in web/hant.tsv, like the names that build.py checks.
  assert.deepEqual(await p.evaluate(()=>{
    const names=[...controls.track,...controls.globals,...controls.forModel(97)].map(d=>d.zh)
      .concat(families.flatMap(f=>[f.zh,...f.types]),sceneNames,Object.keys(techniqueNames),'（无效）');
    return names.flatMap(s=>String(s).match(/[㐀-鿿]+/g)||[]).filter(run=>!Object.hasOwn(hantNames,run));
  }),[]);
  for(const view of ['home','instruments','guide','firmware','projects']){
    await p.goto((process.env.INSTALLER_URL||'http://127.0.0.1:8796')+'/#'+view);
    await p.waitForSelector('#'+view);
    await hant();
    assert.equal(await p.evaluate(()=>document.documentElement.lang),'zh-Hant');
    assert.equal(await leftovers(p,pageSkip),'',view);
  }
  assert.equal(await p.innerText('nav a[data-view="firmware"]'),'韌體');
  assert.match(await p.innerText('#songs'),/古箏 · ID 2/);
  await p.fill('#filter','古箏');
  const traditionalMatches=await p.locator('#songs .row').count();
  await p.fill('#filter','古筝');
  assert.equal(await p.locator('#songs .row').count(),traditionalMatches);
  assert.ok(traditionalMatches>0);
  await p.fill('#filter','');
  await click('#advanced summary');
  for(const tab of ['play','step','track','project','sounds']){
    await click('#adv-'+tab);
    assert.equal(await leftovers(p,pageSkip),'','Studio '+tab);
  }
  await click('#advanced summary');
  await click('#credits');await p.waitForSelector('dialog[open]');
  await checkCreditLinks(p,'原始碼','完整參考文獻');
  assert.equal(await leftovers(p,pageSkip),'','credits');
  await click('#cancel');
  await p.reload();await p.waitForSelector('#projects');
  assert.equal(await p.evaluate(()=>[document.documentElement.lang,localStorage.getItem('sizhu.installer.language')].join()),'zh-Hant,zh-Hant');
  assert.equal(await p.innerText('#heading'),'編曲室');
  // Without a saved choice, the first supported browser language wins.
  assert.deepEqual(await p.evaluate(()=>[['zh-TW'],['zh-HK'],['zh-MO'],['zh-Hant-CN'],['zh'],['zh-CN'],['zh-SG'],['zh-Hans-HK'],
    ['ja','zh-TW'],['en-GB','zh-TW'],['fr','de'],[]].map(tags=>{
    Object.defineProperty(navigator,'languages',{value:tags,configurable:true});
    return browserLanguage();
  })),['zh-Hant','zh-Hant','zh-Hant','zh-Hant','zh-Hans','zh-Hans','zh-Hans','zh-Hans','zh-Hant','en','en','en']);
  for(const [locale,expected,heading] of [['zh-TW','zh-Hant','丝竹'],['zh-HK','zh-Hant','丝竹'],['zh-CN','zh-Hans','丝竹'],['en-US','en','SiZhu']]){
    const context=await browser.newContext({locale,viewport:{width:390,height:900}});
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(process.env.INSTALLER_URL||'http://127.0.0.1:8796');
    assert.deepEqual(await page.evaluate(()=>[document.documentElement.lang,localStorage.getItem('sizhu.installer.language')]),[expected,null],locale);
    assert.equal(await page.innerText('#heading'),heading);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390,locale);
    if(locale==='zh-TW'){
      assert.equal(await page.innerText('#kicker'),'開源韌體 · M-VAVE FM-1');
      assert.equal(await leftovers(page,pageSkip),'');
      await page.screenshot({path:resolve(tmpdir(),'sizhu-home-hant390.png')});
      await page.goto((process.env.INSTALLER_URL||'http://127.0.0.1:8796')+'/catalog/');
      assert.equal(await page.innerText('h1'),'樂器索引');
      assert.equal(await leftovers(page,'#languages,header b'),'','catalog');
      const rows=page.locator('tbody tr:visible');
      await page.fill('#q','古筝');
      assert.match(await rows.first().innerText(),/古箏 · Guzheng/);
      await page.fill('#q','古箏');
      assert.match(await rows.first().innerText(),/古箏/);
      await page.fill('#q','');
      await page.selectOption('#family','弹拨');
      assert.equal(await page.locator('#family option:checked').innerText(),'彈撥');
      assert.ok(await rows.count()>10);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.click('[data-lang="en"]');
      assert.equal(await page.innerText('h1'),'Instrument catalog');
      await page.reload();
      assert.equal(await page.evaluate(()=>document.documentElement.lang),'en');
    }
    await context.close();
  }
  await zh();
  // Factory, browser bank and live edits are independent of offline drafts.
  await p.setViewportSize({width:360,height:820});
  await click('[data-view="projects"]');
  await click('#advanced summary');await click('#adv-sounds');
  assert.equal(await p.locator('#adv-factorySound option').count(),54);
  assert.ok(await p.evaluate(()=>$('advanced').scrollWidth<=$('advanced').clientWidth));
  await p.evaluate(()=>window.initialSketch=studio.bytes().slice());
  await p.selectOption('#adv-factorySound','33');await click('#adv-useFactory');
  assert.ok(await p.evaluate(()=>{
    const b=studio.bytes(),t=0,p=Project.base(t),defs=catalogData.panel.factory[33];
    return Project.instrument(b,t)===33&&defs.every((v,i)=>i===106||b[p+i]===(v===null?initialSketch[p+i]:64+v))&&
      equal(b.slice(p+116,3760),initialSketch.slice(p+116,3760));
  }));
  await click('#adv-bank-local');await click('#adv-saveLocal');
  await p.fill('#soundName','二胡测试');await click('#accept');await wait();
  await click('#adv-starLocal');
  assert.match(await p.innerText('#adv-localSound'),/★ 二胡测试/);
  await p.selectOption('#draftInstrument','2');await click('#adv-useLocal');
  assert.equal(await p.inputValue('#draftInstrument'),'33');
  await click('#adv-deleteLocal');await click('#accept');await wait();
  assert.equal(await p.locator('#adv-localSound').count(),0);
  // The released SZ51 has the same first 52 slots. Keep those sounds editable
  // and reject newer track defaults and instrument locks before any slot write.
  await p.evaluate(()=>{fake.instrumentCount=52;fake.enableStudio();});
  await click('#connect');await wait();await click('#liveSync');await click('#cancel');await wait();
  assert.equal(await p.evaluate(()=>fake.watch),undefined);
  await click('#liveSync');await click('#accept');await wait();
  assert.ok(await p.evaluate(()=>live.active&&fake.watch===3&&!fake.writeCount));
  assert.equal(await p.locator('#draftInstrument option').count(),52);
  assert.deepEqual(await p.evaluate(async()=>{
    const score=id=>Score.encode({format:'sizhu-score',version:1,bpm:96,
      tracks:[{instrument:id,notes:'D3 -'},{engine:'ANALOG',notes:'D2 -'}]});
    const old=score(33);
    Project.writeEvents(old,[{track:1,step:0,param:106,value:1,lock:true}]);
    const fit=instrumentsFit(device,old);
    const locked=score(33);
    Project.writeEvents(locked,[{track:0,step:1,param:106,value:250,lock:true}]);
    Project.view(locked).setUint32(3836,projectHash(locked),true);
    const before=fake.beginCount,blocked=[];
    for(const b of [score(249),score(250),locked]){
      try{await writeProject(device,0,b,null,()=>{});}
      catch(e){blocked.push(e.message===missingInstrument());}
    }
    return [fit,blocked,fake.beginCount-before];
  }),[true,[true,true,true],0]);
  await click('#adv-play');await click('#adv-trackScope');
  await p.evaluate(()=>{
    const slider=$('adv-range110');
    for(const v of [34,71,83]){slider.value=v;slider.dispatchEvent(new Event('input',{bubbles:true}));}
  });
  await p.waitForFunction(()=>fake.moves.some(m=>m.join()==='31,0,110,83'));
  await p.dispatchEvent('#adv-range110','change');
  await p.evaluate(()=>fake.turn(110,19,123));
  await p.waitForFunction(()=>$('adv-value110').value==='19');
  assert.ok(await p.isDisabled('#draftUndo'));
  await setNumber('#draftBpm',177);
  // The space between the slots is not a button: sync goes on.
  await p.evaluate(()=>$('slots').click());await wait();
  assert.ok(await p.evaluate(()=>live.active));
  // Playback that ends under a held slider lets the slider go.
  await click('#draftPlay');
  assert.deepEqual(await p.evaluate(()=>{
    const slider=$('adv-range110');
    slider.value=19;slider.dispatchEvent(new Event('input',{bubbles:true}));
    slider.value=20;slider.dispatchEvent(new Event('input',{bubbles:true}));
    const held=studio.editing;
    studio.stop();
    return [held,studio.editing,$('draftUndo').disabled];
  }),[true,false,false]);
  await click('#liveSync');await wait();
  assert.ok(await p.evaluate(()=>!live.active&&!fake.watch&&!fake.writeCount&&fake.moves.some(m=>m.join()==='3,1,0,177')));
  assert.equal(await p.locator('#draftInstrument option').count(),54);
  await p.selectOption('#draftSong','0');
  assert.equal(await p.inputValue('#draftInstrument'),'33');
  await click('#liveSync');await click('#accept');await wait();
  await p.evaluate(()=>fake.reject=true);
  await setNumber('#draftBpm',163);
  await p.waitForFunction(()=>!live.active&&!fake.watch);
  assert.ok(await p.evaluate(()=>$('notice').classList.contains('error')&&!fake.writeCount));
  assert.deepEqual(errors,[]);console.log('PASS: Presets, live sync, Studio playback, editing and draft transfer, project pages, instrument catalog, previews, import/export, checksums, MIDI slots, cancellation, abort, language switching and detection, Traditional Chinese, SZP1, update, viewport widths.');
 }catch(e){console.log(errors,await p.locator('body').innerText().then(t=>t.slice(-1100)));throw e;}
 finally{await browser.close();}
})()
