// SPDX-License-Identifier: GPL-3.0-only
function $(id){return document.getElementById(id);}
const {songs,firmware,catalog}=catalogData;
const esc=t=>String(t).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const paths={
 search:'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15l6 6',
 upload:'M12 16V3m-5 5 5-5 5 5M3 14v6h18v-6',
 download:'M12 3v13m-5-5 5 5 5-5M3 15v5h18v-5',
 refresh:'M21 11a9 9 0 1 0-2 7M21 4v7h-7',
 usb:'M12 21V3m-3 3 3-4 3 4M12 17l-7-5V9m7 5 7-5V6M4 9h2M18 6h2M11 21h2',
 play:'M7 4L20 12L7 20Z', pause:'M6 5h3v14H6zM15 5h3v14h-3z',stop:'M5 5h14v14H5z'
};
const icon=k=>'<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8" fill="'+(['pause','play'].includes(k)?'currentColor':'none')+'"><path d="'+paths[k]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
const player=$('player'),dialog=$('dialog'),library=songs.slice();
let group='All',playing=null,access=null,device=null,busy=false;
const songBytes=s=>s.bytes || from64(s.direct);
const songLabel=s=>[s.title,s.zhInst||s.en].filter(Boolean).join(' · ');
const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
function download(name,obj) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));
  a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
let lastNotice=[];
function notice(text='',error=false,percent) {
  lastNotice=[text,error,percent];
  const n=$('notice');
  n.hidden=!text;n.classList.toggle('error',error);n.querySelector('span').textContent=typeof text==='function'?text():tr(text);
  const p=n.querySelector('progress');p.hidden=percent==null;if(!p.hidden)p.value=percent;
}
function ask(title,html,yes='Confirm',setup=()=>{}) {
  $('question').textContent=tr(title);$('body').innerHTML=html;
  $('accept').textContent=tr(yes);$('accept').hidden=!yes;$('accept').disabled=false;
  $('cancel').textContent=tr(yes?'Cancel':'Close');
  dialog.returnValue='';setup();
  return new Promise(resolve=>{
    dialog.onclose=()=>resolve(dialog.returnValue==='ok');
    $('cancel').onclick=()=>dialog.close();
    $('accept').onclick=()=>dialog.close('ok');
    dialog.showModal();
  });
}
async function task(fn) {
  if(busy)return;
  busy=true;paintDevice();
  try {await fn();}
  catch(e) {notice(errorText(e),true);}
  finally {busy=false;paintDevice();}
}
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue='';}});
function paintDevice() {
  const d=device;
  $('connect').innerHTML=icon('usb')+tr(d?'Connected':'Connect');
  $('connect').title=tr(d?'Disconnect':'Connect');
  $('connection').textContent=d?.version || tr('Disconnected');
  $('connection').classList.toggle('on',!!d);
  $('backup').disabled=busy||!d?.editor;
  $('refresh').disabled=busy||!d?.editor;
  $('deviceTransport').hidden=!d?.canPlay;
  $('devicePlay').disabled=$('deviceStop').disabled=busy||!d?.canPlay;
  $('slots').innerHTML=Array.from('ABCD',(l,k)=>{
    const b=d?.slots?.[k];
    const issue=b?.length?slotIssue(d,b):'';
    const label=b?.length?projectName(b):tr(b?'Empty':!d?'Offline':d.editor?'Refresh to read':'Unavailable');
    const load=local('Load slot ','载入槽位 ')+l,save=local('Export slot ','导出槽位 ')+l;
    return '<div class="slot"><b class="letter">'+l+'</b><span class="'+(b?.length?'':'muted')+'">'+esc(label)+(issue?'<br>'+tr('Protected'):'')+'</span>'+
      (b?.length&&!issue?'<button data-load="'+k+'" aria-label="'+load+'">'+tr('Load')+'</button>':'')+
      (b?.length?'<button data-export="'+k+'" class="iconBtn" title="'+save+'" aria-label="'+save+'">'+icon('download')+'</button>':'')+'</div>';
  }).join('');
  $('flash').textContent=tr(d?.loader?'Review recovery':'Install');
  document.querySelectorAll('#connect,#trySim,#import,#slots button,.install,.simulate,#credits,#versions,#downloadFirmware,#chooseFirmware,#clearFirmware,#languages button').forEach(b=>b.disabled=busy);
  $('flash').disabled=busy||(selectedFile!==null&&!selectedFile.raw);
}
function disconnect() {
  device?.port.close(); device=null;paintDevice();
}
async function connect() {
  requireOK(navigator.requestMIDIAccess,'Open this site in desktop Chrome or Edge for USB MIDI.');
  notice('Looking for your FM-1…');
  access=await navigator.requestMIDIAccess({sysex:true});
  access.onstatechange=()=>{
    if(device && [device.input,device.output].some(p=>p.state==='disconnected')){
      disconnect();notice('USB disconnected. Reconnect and check your slots.',true);
    }
  };
  const d=await findDevice(access);
  device=d;
  if(d.editor) {
    notice('Reading the four project slots…');
    await readSlots(d);
    requireOK(device===d,'Device disconnected.');
    notice(()=>local('Connected to '+d.version+'. Slots A–D refreshed.','已连接 '+d.version+'，槽位 A–D 已刷新。'));
  } else notice(d.loader?'FM-1 in update mode. Resume with the same firmware package.':'FM-1 connected. Install SiZhu firmware to use the project library.');
  paintDevice();
  return d;
}
$('connect').onclick=()=>task(async()=>{
  const d=device;
  if(!d)return connect();
  if(await ask('Disconnect from the FM-1?', '<p>'+esc(d.version)+'</p>', 'Disconnect') && device===d){
    disconnect();notice('Disconnected.');
  }
});
$('refresh').onclick=()=>task(async()=>{await readSlots(device);notice('Slots refreshed.');});
function deviceTransport(op){
  return task(async()=>{
    const d=device;
    requireOK(d?.canPlay,'Device changed. Reconnect first.');
    if(op===1)player.pause();
    const reply=await d.request(82,[op]);
    requireOK(device===d,'Device changed. Reconnect first.');
    requireOK(reply.length===2 && reply[0]===op && reply[1]<=2,
      local('Unexpected playback reply from the FM-1.','FM-1 返回的播放状态异常。'));
    if(op===2)notice(()=>local('Stop sent to the FM-1.','已向 FM-1 发送停止指令。'));
    else if(reply[1]){
      const source=reply[1]===1?'USB':'TRS';
      notice(()=>local('Play sent. The FM-1 needs a '+source+' MIDI clock.','已发送播放指令。FM-1 需要 '+source+' MIDI 时钟。'));
    }else notice(()=>local('Play sent to the FM-1.','已向 FM-1 发送播放指令。'));
  });
}
$('devicePlay').onclick=()=>deviceTransport(1);
$('deviceStop').onclick=()=>deviceTransport(2);
async function backup(d) {
  const archive=await captureBackup((r,opt)=>d.port.request(r,opt),d.version,(x,total)=>notice('Backing up the FM-1…',false,x/total));
  download('SiZhu-backup-'+stamp(),archive);
  return archive;
}
$('backup').onclick=()=>task(async()=>{await backup(device);notice('Complete backup verified. Check your browser downloads.');});
function exportSlot(d,k) {
  download('Felucca-project-'+slotName(k)+'-'+projectName(d.slots[k])+'-'+stamp(),exportFile(d.slots[k],k,d.version));
}
$('slots').onclick=e=>task(async()=>{
  const b=e.target.closest('button');if(!b)return;
  const d=device,k=Number(b.dataset.export??b.dataset.load);
  await readSlots(d);
  requireOK(d.slots[k].length,'Slot is empty.');
  const slot=slotName(k);
  if(b.hasAttribute('data-export')){exportSlot(d,k);notice(()=>local('Exported slot '+slot+' to JSON.','已导出槽位 '+slot+' 的 JSON 文件。'));return;}
  const issue=slotIssue(d,d.slots[k]);
  requireOK(!issue,issue);
  if(!await ask(local('Load slot '+slot+'?','载入槽位 '+slot+'？'), '<p>'+esc(projectName(d.slots[k]))+local(' will replace the current music, including unsaved edits. Stop playback first.',' 将替换当前乐曲，包括未保存的编辑。请先停止播放。')+'</p>','Load'))return;
  const r=await d.request(9,[0,k]);
  requireOK(equal(r,[0,k,1]),'Could not load this slot.');
  notice(()=>d.canPlay?local('Slot '+slot+' loaded. Click Play under Your FM-1.','已载入槽位 '+slot+'。点击“我的 FM-1”中的“播放”。'):
    local('Slot '+slot+' loaded. Press PLAY on the FM-1.','已载入槽位 '+slot+'。请按 FM-1 上的 PLAY 键。'));
});
function matches(q,id,fields){
  const number=q.match(/^id\s*(\d+)$/);
  return number?Number(number[1])===id:fields.concat(id).join(' ').toLowerCase().includes(q);
}
function draw() {
  const q=$('filter').value.toLowerCase().trim();
  const inGroup=(s,g)=>g==='All'||s.group===g;
  const labels=['All','Strings','Bowed','Winds','Percussion'];
  if(library.length>songs.length)labels.push('Imported');
  $('groups').innerHTML=labels.map(g=>'<button aria-pressed="'+(g===group)+'" data-group="'+g+'">'+tr(g)+' <small>'+library.filter(s=>inGroup(s,g)).length+'</small></button>').join('');
  const rows=library.filter(s=>inGroup(s,group)&&matches(q,s.trackIds?.[0],[s.title,s.en,s.inst,s.zhInst,s.bpm,s.code,s.techniques,s.techniques?.map(englishTechnique)]));
  if(activeView==='projects'&&playing && !rows.includes(playing)){playing=null;player.pause();}
  $('songs').innerHTML=rows.map(s=>{
    const active=s===playing&&!player.paused;
    const label=esc(songLabel(s));
    const button=(desc,cls,content)=>'<button class="'+cls+'" aria-label="'+desc+' '+label+'">'+content+'</button>';
    const play=s.bytes?'':button(active?local('Pause','暂停'):local('Preview','试听'),'play',icon(active?'pause':'play'));
    const wave=s.bytes?'':'<div class="listen">'+button(local('Seek in','跳转播放位置'),'wave',s.bars.map(h=>'<i style="height:'+h+'px"></i>').join(''))+'<time>'+time(s.seconds)+'</time></div>';
    const url=s.ref?.includes('www.youtube.com/')?s.ref+'&t='+Math.floor(s.start)+'s':s.ref;
    const source=s.bytes?'':' · <a href="'+esc(url)+'" rel="noopener noreferrer" target="_blank">'+local('Source','参考')+' ↗</a>';
    const id=s.trackIds?' · ID '+s.trackIds[0]:'';
    const gestures=s.techniques?'<small class="gestures" title="'+local(s.locks+' step locks · '+(s.motion-s.locks)+' automation events',s.locks+' 个参数锁 · '+(s.motion-s.locks)+' 个自动化事件')+'">'+esc(s.techniques.map(k=>local(englishTechnique(k),k)).join(' · '))+'</small>':'';
    const sim=s.bytes?'':'<button class="simulate" '+(busy?'disabled':'')+' aria-label="'+local('Play in simulator','在模拟器中播放')+' '+label+'">'+local('Play in simulator','在模拟器中播放')+'</button>';
    return '<article class="row'+(active?' playing':'')+'" data-id="'+s.id+'">'+play+
      '<div class="track"><b>'+esc(s.title)+'</b><span>'+esc(s.en)+'</span><small>'+esc(chinese&&s.zhInst?s.zhInst:s.inst)+id+' · '+s.bpm+' BPM'+source+'</small>'+gestures+sim+'</div>'+wave+
      '<button class="iconBtn" aria-label="'+local('Download ','下载 ')+label+'" title="'+local('Download project JSON','下载项目 JSON')+'">'+icon('download')+'</button><button class="install" '+(busy?'disabled':'')+'>'+tr('Install')+'</button></article>';
  }).join('')||'<p class="pad">'+local('No matching projects. Try another title or instrument.','未找到匹配的项目。请尝试其他曲名或乐器。')+'</p>';
  updateTime();
}
function time(t) {return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');}
function updateTime() {
  if(!playing)return;
  const row=document.querySelector('.row[data-id="'+playing.id+'"]');if(!row)return;
  const fraction=player.currentTime/(player.duration||playing.seconds);
  row.querySelectorAll('i').forEach((e,i)=>e.classList.toggle('played',i<52*fraction));
  row.querySelector('time').textContent=time(player.paused?playing.seconds:player.currentTime);
}
async function preview(s,seek=null) {
  if(playing!==s) {
    playing=s;player.src=catalogData.urls['audio'+s.id];
  } else if(!player.paused && seek===null){player.pause();return;}
  if(seek!==null)player.currentTime=seek*s.seconds;
  try{await player.play();}catch(e){if(e.name!=='AbortError')notice('Could not play the preview.',true);}
}
player.ontimeupdate=updateTime;
function syncPlayer(){
  if(activeView==='projects')draw();
  updateAuditions();
}
player.onended=()=>{playing=null;syncPlayer();};
player.onplay=player.onpause=syncPlayer;
$('groups').onclick=e=>{const b=e.target.closest('button');if(b){group=b.dataset.group;draw();}};
$('filter').oninput=()=>{
  if(location.hash.startsWith('#projects/'))history.replaceState(null,'','#projects');
  draw();
};
$('songs').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const s=library.find(x=>x.id===Number(b.closest('.row').dataset.id));
  if(b.matches('.play'))preview(s);
  if(b.matches('.wave'))preview(s,e.detail?(e.clientX-b.getBoundingClientRect().left)/b.offsetWidth:0);
  if(b.matches('.iconBtn')){
    const bytes=songBytes(s);
    projectFormat(bytes);
    const version=device?.format?device.version:catalogData.simulator;
    download('SiZhu-'+songLabel(s),exportFile(bytes,s.slot,s.firmware||version));
    const name='SZP1';
    notice(()=>local('Downloaded '+songLabel(s)+' as '+name+' project JSON.','已下载 '+songLabel(s)+' 的 '+name+' 项目 JSON。'));
  }
  if(b.matches('.simulate')&&!busy)openSimulator(s);
  if(b.matches('.install'))task(()=>installSong(s));
};
$('import').onclick=()=>$('files').click();
$('files').onchange=()=>task(async()=>{
  const files=Array.from($('files').files);$('files').value='';
  const added=[];
  for(const f of files){
    requireOK(f.size<=65536,'Select individual .fun or project JSON files.');
    const json=/\.json$/i.test(f.name)?JSON.parse(await f.text()):null;
    const bytes=json?parseProject(json):new Uint8Array(await f.arrayBuffer());
    projectFormat(bytes);
    added.push({title:projectName(bytes),en:f.name,inst:'SZP1',bpm:bytes[8]|bytes[9]<<8,group:'Imported',
      id:library.length+added.length,bytes,slot:[0,1,2,3].includes(json?.slot)?json.slot:0,firmware:json?.firmware});
  }
  if(!added.length)return;
  library.push(...added);group='Imported';$('filter').value='';draw();
  notice(()=>local('Imported '+added.length+' project(s) for this session. Nothing was written to the device.','本次已导入 '+added.length+' 个项目，尚未写入设备。'));
});
async function installSong(s) {
  player.pause();
  const d=device||await connect();
  const supported=firmware.map(f=>f.editor).join(' / ');
  requireOK(d.editor && d.format,local('Project transfers require '+supported+'. Check the firmware and reconnect.',
    '传输工程需要 '+supported+'。请检查固件版本并重新连接。'));
  const b=songBytes(s);
  requireOK(d.format && projectFormat(b)===d.format,'This project uses a different SiZhu format.');
  notice('Checking saved projects…');await readSlots(d);
  const preferred=d.slots.findIndex(x=>equal(x,b));
  const first=d.slots.findIndex(x=>!x.length);
  const issues=d.slots.map(x=>slotIssue(d,x));
  const allowed=d.slots.map((x,k)=>!issues[k] || projectChecksumOK(x));
  notice();
  if(!allowed.some(Boolean)){
    const help=local('Slot checksums failed. Back up your device and refresh the slots.','槽位校验失败。请备份设备并刷新槽位。');
    if(await ask('All four slots are protected','<p>'+help+'</p>','Save backup')){
      requireOK(device===d,'Device disconnected.');
      await backup(d);
      notice('Complete backup verified. Check your browser downloads.');
    }
    return;
  }
  // Never preselect an unknown project, even when all four slots are unknown.
  const k0=preferred>=0?preferred:first>=0?first:issues[s.slot]===''?s.slot:issues.indexOf('');
  const buttons=d.slots.map((x,k)=>{
    if(issues[k]){
      return '<label><input type="radio" name="slot" value="'+k+'" '+(allowed[k]?'':'disabled')+'><b class="letter">'+slotName(k)+'</b><span>'+esc(projectName(x))+' · '+esc(tr(issues[k]))+'</span></label>';
    }
    const label=x.length?esc(projectName(x))+' · '+(equal(x,b)?local('Already installed','已安装'):local('Replace','替换')):tr('Empty');
    return '<label><input type="radio" name="slot" value="'+k+'" '+(k===k0?'checked':'')+'><b class="letter">'+slotName(k)+'</b>'+label+'</label>';
  }).join('');
  const custom=s.bytes?'<p>'+local('Imported project. Check the original instrument mapping and user samples.','导入的项目。请核对原乐器映射和用户采样。')+'</p>':'';
  const selected=()=>Number(document.querySelector('[name=slot]:checked')?.value??-1);
  if(!await ask('Choose a project slot','<p>'+esc(songLabel(s))+' · '+'SZP1'+'</p>'+custom+buttons+'<p id="effect"></p>','Install',()=>{
    const choice=()=>{
      const k=selected();
      if(k<0){
        $('effect').textContent=local('Select a slot to back up and overwrite.','请选择要备份并覆盖的槽位。');
        $('accept').disabled=true;
        return;
      }
      const slot=slotName(k),same=equal(d.slots[k],b);
      $('effect').textContent=same?local('This slot already has this project.','此槽位已有相同项目。'):
        issues[k]?local('This project cannot be loaded. Save a full backup before confirming the overwrite.',
          '此工程无法载入。确认覆盖前，请先保存完整备份。'):
        d.slots[k].length?local('A backup will download before replacement. Your current music stays loaded.','替换前会下载备份，当前乐曲保持载入。'):
        local('Only slot '+slot+' will be written. Your current music stays loaded.','仅写入槽位 '+slot+'，当前乐曲保持载入。');
      $('accept').disabled=same;
      $('accept').textContent=d.slots[k].length?local('Back up & review','备份并检查'):local('Install to ','安装至 ')+slot;
    };
    document.querySelectorAll('[name=slot]').forEach(e=>e.onchange=choice);choice();
  }))return;
  const k=selected(),before=d.slots[k],slot=slotName(k);
  requireOK(device===d && allowed[k],'Device changed. Reconnect first.');
  let previousCRC=null;
  if(before.length) {
    const archive=await backup(d);
    const saved=archive.objects[k+2];
    requireOK(equal(from64(saved.data),before),'Contents changed. Check the device again.');
    notice();
    const label=esc(songLabel(s)),old=esc(projectName(before));
    if(issues[k]){
      const warning=local('Check that your backup downloaded. Replacing '+old+' with '+label+' will remove the original from slot '+slot+'. Restoring it may require its original firmware.',
        '请确认备份文件已下载。槽位 '+slot+' 中的 '+old+' 将被 '+label+' 覆盖。恢复原工程可能需要原固件。');
      if(!await ask(local('Overwrite slot '+slot+'?','覆盖槽位 '+slot+'？'),'<p class="warning">'+warning+'</p>',
        local('Overwrite '+slot,'覆盖 '+slot)))return;
      previousCRC=saved.crc;
    }else if(!await ask('Confirm installation','<p>'+local('Check that the complete backup was saved to your computer. Install '+label+' in slot '+slot+' ('+old+')?',
      '请确认完整备份已保存到电脑。是否用 '+label+' 替换槽位 '+slot+' 中的 '+old+'？')+'</p>',local('Install to ','安装至 ')+slot))return;
  }
  requireOK(device===d,'Device changed. Reconnect first.');
  checkPorts(access);
  const now=await listObjects(d);
  requireOK(equal(await getObject(d,now[k+2]),before),'Device contents changed. Review the slot again.');
  await writeProject(d,k,b,previousCRC,f=>notice(()=>local('Writing slot '+slot+' and checking the result…','正在写入并校验槽位 '+slot+'…'),false,f));
  notice(()=>local('Verified '+s.title+' in slot '+slot+'. Click Load to open it on the FM-1.','槽位 '+slot+' 中的 '+s.title+' 已通过校验。点击“载入”在 FM-1 上打开。'));
}
const preferredBuild=firmware[0].tag;
let selectedFile=null;
function renderVersions(){
  const current=$('versions').value||preferredBuild;
  $('versions').innerHTML=firmware.map(f=>'<option value="'+f.tag+'">'+f.label+'</option>').join('');
  $('versions').value=current;
  renderSource();
}
const chosenBuild=()=>firmware.find(f=>f.tag===$('versions').value);
function renderSource(){
  const f=chosenBuild();
  $('downloadFirmware').title=f.filename;
  $('releaseLink').hidden=!catalogData.fromRelease;
  $('releaseLink').href=f.url;
  $('releaseLink').textContent='GitHub Releases · '+f.filename+' ↗';
  $('clearFirmware').hidden=!selectedFile;
  $('releaseStatus').textContent=selectedFile?
    selectedFile.name+' · '+(selectedFile.raw?local('Verified · SHA-256 and FM-1 model','已校验 · SHA-256 和 FM-1 型号'):local('Unverified','未校验')):'';
  $('hash').textContent=f.product+' · '+f.size.toLocaleString('en-US')+' '+local('bytes','字节')+' · SHA-256 '+f.sha;
}
$('downloadFirmware').onclick=()=>{
  const f=chosenBuild(),a=document.createElement('a');
  a.href=catalogData.urls['fw-'+f.tag];
  a.download=f.filename;
  a.click();
};
$('versions').onchange=$('clearFirmware').onclick=()=>{
  selectedFile=null;
  notice();renderSource();paintDevice();
};
$('chooseFirmware').onclick=()=>$('firmwareFile').click();
$('firmwareFile').onchange=()=>task(async()=>{
  const file=$('firmwareFile').files[0];
  $('firmwareFile').value='';
  if(!file)return;
  selectedFile={name:file.name};notice();renderSource();
  const build=chosenBuild();
  requireOK(file.size===build.size,'Incorrect firmware file size.');
  const raw=new Uint8Array(await file.arrayBuffer());
  await firmwareImage(build,raw);
  selectedFile.raw=raw;
  renderSource();
});
$('flash').onclick=()=>task(async()=>{
  player.pause();
  const f=chosenBuild();
  if(selectedFile)requireOK(selectedFile.raw,local('Choose the matching release file.','请选择对应的发布文件。'));
  const image=await firmwareImage(f,selectedFile?.raw);
  const d=device||await connect();
  const version=f.label;
  const warn='<p class="warning">'+esc($('updateWarning').textContent)+'</p>';
  const change='<p>'+esc(d.version)+' → '+version+'</p>';
  notice();
  if(d.editor){
    if(!await ask('Back up before updating',change+'<p>'+local('Stop playback. Save a complete backup before proceeding.','请停止播放，保存完整备份后继续。')+'</p>','Save backup'))return;
    await backup(d);
  }
  const note=d.loader?local('Resume only if this is the same package that was interrupted.','请确认所选固件包与上次中断时相同。'):
    d.editor?local('Check that the backup downloaded successfully.','请确认备份已下载成功。'):local('Save your original data first. This device has no Felucca backup interface.','请先保存原始数据。此设备没有 Felucca 备份接口。');
  const verb=tr(d.loader?'Resume':'Install');
  if(!await ask(verb+' '+version+local('?','？'),change+warn+'<p>'+note+'</p>',verb+local(' firmware','固件')))return;
  requireOK(device===d,'Device changed. Reconnect first.');
  checkPorts(access);
  const current=await d.updater.find(id=>id.text===d.identity);
  requireOK(current && current.link.input.id===d.input.id && current.link.output.id===d.output.id,'The connected device changed. Reconnect before installing.');
  current.link.close(); disconnect();
  const step=(key,n)=>{
    const labels={start:'Starting update',verify:'Verifying firmware',loader:'Waiting for the update loader',write:'Writing firmware',reboot:'Waiting for reboot',done:'Checking installed version'};
    const pct=key==='verify'?Math.min(.1,n/800):key==='write'?.1+.85*Math.min(1,n/1200):key==='loader'?.1:key==='start'?0:.98;
    notice(()=>tr(labels[key])+local('… Keep USB connected.','… 请保持 USB 连接。'),false,pct);
  };
  if(d.loader)requireOK(await d.updater.resume(image,step,f.product),'Recovery interrupted. Reconnect and resume with the same build.');
  else await d.updater.install(image,f.product,step);
  const next=await connect();
  requireOK(next.version===f.editor && next.identity===f.product,local('Device returned as '+next.version+'. Verify the firmware on the device.','设备报告版本为 '+next.version+'。请在设备上核对固件。'));
  notice(()=>local('Installed and verified '+next.version+'.','已安装并校验 '+next.version+'。'));
});
const byPreset=catalog.map(([n,name,f,links,note])=>{
  const works=songs.filter(s=>s.num===Number(n));
  const videos=links.filter(([title])=>!title.includes('示范'));
  return {n,name,f,works,videos,note};
}).filter(r=>r.works.length);
function repertoire(){
  const q=$('lookup').value.toLowerCase().trim();
  $('pieces').innerHTML=byPreset.map(({n,name,f,works,videos,note})=>{
    const first=works[0],enNote=listeningNotes[first.num];
    if(!matches(q,first.trackIds[0],[name,f,first.inst,first.group,...works.flatMap(s=>[s.title,s.en,s.code])]))return '';
    return '<article class="piece"><b>ID '+first.trackIds[0]+'　'+esc(local(first.inst+' · '+name,name))+'</b><span>'+esc(local(first.group,f))+'</span><div>'+
      videos.map(([title,url],i)=>'<a rel="noopener noreferrer" target="_blank" href="'+esc(url)+'">'+esc(local(works[i].en,title))+' ↗</a>').join('')+'</div><p>'+esc(local(enNote,note))+'</p></article>';
  }).join('')||'<p class="pad">'+local('No matches. Try another instrument or title.','没有匹配项，请尝试其他乐器或曲名。')+'</p>';
}
$('lookup').oninput=repertoire;
const routes=['home','instruments','projects','repertoire','guide','firmware'];
let activeView='home',linkedModel=null;
function renderView(){
  const views={
    home:[local('Open-source firmware','开源固件')+' · M-VAVE FM-1',local('SiZhu','丝竹'),
      local('Bring dozens of Chinese instruments and a range of soundscapes to your FM-1. Try it in your browser.','为 FM-1 带来数十种中国乐器与多种环境音。也可直接在浏览器中演奏。')],
    instruments:[local('45 instruments · 8 soundscapes','45 种乐器 · 8 种环境音'),local('Instruments','乐器'),
      local('Explore each instrument’s four PLAY controls and listen to its sound.','查看每件乐器的四个 PLAY 旋钮技法，试听对应选段。')],
    projects:[local('SiZhu · '+songs.length+' excerpts','丝竹 · '+songs.length+' 个选段'),local('Project library','项目库'),local('Play in your browser or transfer a project to your FM-1.','在线演奏，或将工程安装到 FM-1。')],
    firmware:['SiZhu · '+preferredBuild.toUpperCase(),local('Firmware','固件'),local('Back up your projects and update the FM-1 over USB MIDI.','通过 USB MIDI 备份工程并更新 FM-1 固件。')],
    repertoire:[local('SiZhu · '+byPreset.length+' instruments','丝竹 · '+byPreset.length+' 种乐器'),local('Repertoire','名曲选听'),local('Listen to the original performances on external sites.','点击曲名，前往原网站欣赏演奏视频。')],
    guide:['M-VAVE FM-1 · '+catalogData.simulator,local('Playing guide','演奏指南'),local('From your first notes to split keyboards and expressive playing.','从在线试奏到键盘分区与演奏技法。')]
  };
  const home=activeView==='home',libraryView=['projects','repertoire'].includes(activeView);
  const hardware=['projects','firmware'].includes(activeView);
  for(const id of routes)$(id).hidden=id!==activeView;
  $('workspace').hidden=!libraryView&&!hardware;
  $('workspace').classList.toggle('wide',!hardware);
  document.querySelector('aside').hidden=!hardware;
  $('connect').hidden=!hardware;
  $('libraryTabs').hidden=!libraryView;
  $('banner').classList.toggle('front',home);
  $('heroActions').hidden=!home;
  ['kicker','heading','subtitle'].forEach((id,i)=>$(id).textContent=views[activeView][i]);
  document.title=home?local('SiZhu · Chinese instruments for the FM-1','丝竹 · FM-1 中国乐器固件'):views[activeView][1]+' · SiZhu';
  for(const a of document.querySelectorAll('nav a,#libraryTabs a')){
    const section=a.closest('nav')&&libraryView?'projects':activeView;
    if(a.hash==='#'+section)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  if(home)renderHome();
  if(activeView==='instruments'){
    const text=local('Search by instrument, ID or technique','搜索乐器、编号或技法');
    $('modelFilter').placeholder=text;
    $('modelFilter').setAttribute('aria-label',text);
    renderModels();
  }
  if(activeView==='guide')renderSplit();
  if(activeView==='repertoire')repertoire();
  if(activeView==='projects')draw();
}
$('showDevice').onclick=()=>{
  const panel=document.querySelector('aside');
  panel.focus();panel.scrollIntoView({block:'start'});
};
function route(){
  const [page,param]=location.hash.slice(1).split('/');
  player.pause();playing=null;
  const previous=activeView;
  activeView=routes.includes(page)?page:'home';
  if(activeView==='instruments'){
    if(param==='scenes'||(previous!=='instruments'&&param))$('modelFilter').value='';
    modelGroup=param==='scenes'||families.some(f=>f.key===param)?param:'all';
  }
  if(activeView==='projects'){
    if(linkedModel&&$('filter').value==='ID '+linkedModel)$('filter').value='';
    linkedModel=models.find(m=>String(m.id)===param)?.id;
    if(linkedModel){group='All';$('filter').value='ID '+linkedModel;}
  }
  if(!busy)notice();
  if(!busy&&!navigator.requestMIDIAccess&&['projects','firmware'].includes(activeView))
    notice('Previews and downloads are available here. Use desktop Chrome or Edge for USB MIDI.');
  renderView();paintDevice();
  if(previous!==activeView||!param&&activeView!=='instruments'){
    window.scrollTo(0,0);
    $('heading').focus({preventScroll:true});
  }
}
window.addEventListener('hashchange',route);
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]');
  if(a&&a.hash===location.hash){e.preventDefault();window.scrollTo(0,0);}
});
$('trySim').onclick=()=>{if(!busy)openSimulator(songs[0]);};
function renderLanguage(){
  translateHeader();renderVersions();renderView();paintDevice();notice(...lastNotice);
}
$('languages').onclick=e=>{
  const lang=e.target.closest('button')?.dataset.lang;
  if(!lang||busy)return;
  chinese=lang==='zh-Hans';
  try{localStorage.setItem(languageKey,lang);}catch{}
  renderLanguage();
};
$('credits').onclick=()=>ask('Sources & credits','<p>'+local(
  'Each excerpt fits one project slot. The melodies and rhythms were transcribed from recordings, with some bowed solos edited by hand. Accompaniment and ornaments can affect the transcription. Links include alternate performances and short clips. Previews and the simulator use '+catalogData.simulator+'.',
  '每首选段占用一个工程槽位。旋律和节奏来自录音转写，部分弓弦乐独奏经手工修订。伴奏和装饰音可能影响识别。参考链接包含不同演奏版本和试听片段。试听和模拟器均采用 '+catalogData.simulator+' 合成引擎。')+
  '</p><p>'+local('Erhu references','二胡参考资料')+' · <a href="https://zenodo.org/records/11387046" target="_blank" rel="noopener noreferrer">CCOM-HuQin</a> · Ma Shan Zheng / Inter Tight (SIL OFL)</p><p>'+
  local('Check rights separately before reusing the example pieces or arrangements.','示例曲目和编曲的使用权需另行确认。')+'</p><p>'+
  local('Independent SiZhu code','丝竹独立开发的代码')+' · <a href="agpl.txt">AGPLv3</a><br>'+
  '<a href="https://github.com/hugelton/Felucca" target="_blank" rel="noopener noreferrer">Felucca</a>'+local(' and derived code',' 及其衍生代码')+' · <a href="license.txt">GPLv3</a><br>'+
  'Felucca © 2026 Leo Kuroshita, Hügelton Instruments</p><p>'+
  local('File-specific licenses take precedence.','各文件另有许可声明的，以该声明为准。')+' <a href="licensing.txt">'+local('Licensing','许可说明')+'</a> · <a href="attribution.txt">'+local('Attribution','署名')+'</a></p>','');
translateHeader();
renderVersions();
route();
