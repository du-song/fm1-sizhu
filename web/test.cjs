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
  const output={...input,id:'output',send(data){
    if(data[1]===0 && (data.length===10 || data.length===12)) {
      const full=data.length===12;
      if(full && (state.boot || unpack7(data.slice(1,-1)).join()!=='0,89,17,1,0,0,1,254'))return;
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
      else if(r[10]===240){state.boot=false;state.tag=state.current.tag;state.installed=true;}
      else if(r[11]===64)state.served=(state.served||0)+1;
      return;
    }
    const cmd=data[4], a=data.slice(5,-1);
    const reply=r=>respond([240,125,70,76,cmd,...r,247]);
    if(cmd===1)return reply([...new TextEncoder().encode(state.version||'SiZhu '+state.tag.toUpperCase()),0,
      ...(state.canPlay?[0x58,1,82]:[])]);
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
    throw Error('unexpected command '+cmd);
  }};
  const access={inputs:new Map([[0,input]]),outputs:new Map([[0,output]])};
  Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>access});
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 const p=await browser.newPage({viewport:{width:1320,height:900},acceptDownloads:true});
 p.setDefaultTimeout(15000);
 const errors=[];p.on('console',m=>console.log(m.text().slice(0,160)));
 try {
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(simulate);
  await p.goto(process.env.INSTALLER_URL||'http://127.0.0.1:8796');
  const latest=await p.evaluate(()=>firmware[0]);
  const githubTag='sz'+latest.tag.slice(2).padStart(4,'0');
  assert.equal(latest.editor,'SiZhu '+latest.tag.toUpperCase());
  assert.equal(latest.product,'FM-1_8964'+githubTag.slice(2));
  assert.ok(await p.evaluate(()=>window.isSecureContext && catalogData.urls.simWasm));
  assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/assets/')).length),0);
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
      if(projectFormat(b)!=='direct'||s.techniques.some(t=>!techniqueNames[t])||s.trackIds.some((id,i)=>id!==b[3760+4*i]+256*b[3761+4*i]) || !equal(parseProject(exportFile(b,0,'test')),b))throw Error('bad project');
    }
    return [songs.length,firmware.length];
  }));
  assert.deepEqual(await p.evaluate(()=>songs.map(s=>s.title)),published.map(s=>s.title));
  assert.equal(await p.locator('.family .audition').count(),await p.evaluate(()=>new Set(songs.map(s=>s.group)).size));
  const zh=()=>click('[data-lang="zh-Hans"]'),en=()=>click('[data-lang="en"]');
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
  await click('.family a');await p.waitForSelector('.model');
  assert.equal(await p.locator('.model').count(),11);
  const guzheng=p.locator('.model').filter({hasText:'Guzheng'});
  await guzheng.locator('.audition').click();
  await p.waitForFunction(()=>!player.paused);
  assert.equal(await p.evaluate(()=>playing.title),'高山流水');
  await guzheng.locator('.audition').click();
  await click('[data-family="all"]');await p.waitForFunction(()=>document.querySelectorAll('.model').length===45);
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
  await click('.model a');await p.waitForSelector('#filter');
  assert.equal(await p.inputValue('#filter'),'ID 33');
  await p.fill('#filter','');
  assert.equal(await p.locator('.row').count(),published.length);
  await click('[data-view="guide"]');await click('[data-split="1"]');
  assert.equal(await p.locator('#splitKeys .part1').count(),13);
  await p.goBack();await p.waitForSelector('#projects');
  await click('[data-view="home"]');await p.waitForSelector('#home');
  assert.match(await p.innerText('#musicRights'),/original music.*no royalties or credit/);
  await click('#credits');
  assert.match(await p.innerText('#body'),/Previews and the simulator use the SiZhu synthesis engine\./);
  assert.equal(await p.innerText('#body a[href="https://github.com/ccmusic-database"]'),'CCMusic');
  await click('#cancel');
  await zh();await p.reload();assert.equal(await p.innerText('#heading'),'丝竹');
  await p.setViewportSize({width:390,height:844});
  await p.screenshot({path:resolve(tmpdir(),'sizhu-home-mobile.png')});
  await p.setViewportSize({width:1320,height:900});
  assert.match(await p.innerText('#musicRights'),/原创音乐.*不收版税.*不要求署名/);
  await click('#credits');
  assert.match(await p.innerText('#body'),/试听和模拟器均采用丝竹合成引擎。/);
  assert.match(await p.innerText('#body'),/CCMusic 的中国传统乐器音响数据库。/);
  assert.equal(await p.innerText('#body a[href="agpl.txt"]'),'AGPLv3');
  assert.equal(await p.innerText('#body a[href="license.txt"]'),'GPLv3');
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
  assert.equal(await p.getAttribute('#releaseLink','href'),'https://github.com/du-song/fm1-sizhu/releases/download/'+githubTag+'/'+file);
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
  assert.deepEqual(tags,[...new Set(tags)].sort((a,b)=>Number(b.slice(2))-Number(a.slice(2))));
  const other=tags.find(tag=>tag!==latest.tag);
  if(other){
    await p.selectOption('#versions',other);
    assert.equal(await p.innerText('#kicker'),'M-VAVE FM-1');
    assert.ok(await p.isEnabled('#flash'));
    assert.equal(await p.innerText('#releaseStatus'),'');
    await downloadFirmware();
    const tag='sz'+other.slice(2).padStart(4,'0');
    assert.equal(await p.getAttribute('#releaseLink','href'),'https://github.com/du-song/fm1-sizhu/releases/download/'+tag+'/sizhu-'+tag+'.fwsc');
    await p.selectOption('#versions',latest.tag);
    assert.ok(await p.isEnabled('#flash'));
  }else await click('#clearFirmware');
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
  await click('#draftPlay');
  await p.waitForSelector('#draftGrid .sounding');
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
  assert.equal(await p.evaluate(()=>to64(fake.slots[2])),savedDraft.object.data);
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
  assert.equal(project.format,'felucca-project');
  assert.equal(project.firmware,await p.evaluate(()=>catalogData.simulator));
  const raw=Buffer.from(project.object.data,'base64');
  assert.equal(raw.toString('ascii',0,4),'SZP1');
  assert.equal(raw.readUInt16LE(3760),2);
  await p.setInputFiles('#files',[{name:'example.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))}]);
  await check(/Imported 1/);
  project.object.crc=0;
  await p.setInputFiles('#files',[{name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))}]);
  await check(/checksum mismatch/);
  await p.setInputFiles('#files',resolve(__dirname,'music/library/047.szp1.fun'));await check(/Imported 1/);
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
  await p.waitForFunction(()=>location.hash==='#projects' && !$('projects').hidden);
  await click('[data-view="instruments"]');
  const [catalog]=await Promise.all([
    p.waitForEvent('popup'),click('#instruments a[href="/catalog/"]')
  ]);
  catalog.on('pageerror',e=>errors.push(e.message));
  await catalog.waitForLoadState();
  assert.equal(new URL(catalog.url()).pathname,'/catalog/');
  assert.equal(await catalog.innerText('h1'),'Instrument catalog');
  const visible=catalog.locator('tbody tr:visible');
  assert.equal(await visible.count(),248);
  assert.equal(await catalog.locator('thead th').count(),6);
  await catalog.selectOption('#scope','direct');
  assert.equal(await visible.count(),45);
  await catalog.fill('#q','33');
  assert.equal(await visible.count(),1);
  assert.match(await visible.innerText(),/二胡/);
  await catalog.click('#language');
  assert.equal(await catalog.innerText('h1'),'乐器索引');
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
  await catalog.click('#language');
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
  await click('[data-view="projects"]');
  await click('[data-group="All"]');
  for(const lang of ['en','zh'])for(const width of [1380,860,390,320]) {
    if(lang==='zh')await zh();
    await p.setViewportSize({width,height:940});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
    await p.screenshot({path:resolve(tmpdir(),'sizhu-test-'+lang+width+'.png')});
  }
  for(const view of ['home','instruments','guide','firmware']){
    await p.goto((process.env.INSTALLER_URL||'http://127.0.0.1:8796')+'/#'+view);
    await p.reload();
    await p.waitForSelector('#'+view);
    for(const lang of [en,zh]){
      await lang();
      if(view==='firmware'||view==='guide')assert.equal(await p.innerText('#kicker'),'M-VAVE FM-1');
      for(const width of [320,390,760,860,1280]){
        await p.setViewportSize({width,height:900});
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width,view+' '+width);
        if((lang===en && (width===760||width===390||width===1280))||(lang===zh && width===1280))
          await p.screenshot({path:resolve(tmpdir(),'sizhu-'+view+(lang===zh?'-zh':'')+width+'.png')});
      }
    }
  }
  assert.deepEqual(errors,[]);console.log('PASS: Studio playback, editing and draft transfer, project pages, instrument catalog, previews, import/export, checksums, MIDI slots, cancellation, abort, language switching, SZP1, update, viewport widths.');
 }catch(e){console.log(errors,await p.locator('body').innerText().then(t=>t.slice(-1100)));throw e;}
 finally{await browser.close();}
})()
