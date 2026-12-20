// SPDX-License-Identifier: GPL-3.0-only
function $(id){return document.getElementById(id);}
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
const player=$('player'),dialog=$('dialog'),library=songs.slice();
const studio=createStudio();
let group='All',playing=null,access=null,device=null,busy=false;
let waitingScore=null;
const songBytes=s=>s.bytes || from64(s.direct);
const songLabel=s=>[term(s.title),term(s.zhInst)||s.en].filter(Boolean).join(' · ');
const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
function download(name,obj) {
  saveBlob(name+'.json',new Blob([JSON.stringify(obj,null,obj.format==='sizhu-project'?2:0)],{type:'application/json'}));
}
function saveBlob(name,blob){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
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
async function task(fn,keepLive=false) {
  if(busy)return;
  studio.stop();busy=true;paintDevice();
  try {if(!keepLive)await live.stop(true);await fn();}
  catch(e) {notice(errorText(e),true);}
  finally {
    busy=false;paintDevice();
    // A score link that came during the task opens now, if it is still in the address.
    const text=waitingScore;waitingScore=null;
    if(text!==null&&location.hash==='#score='+text)openScore(text);
  }
}
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue='';}});
function paintDevice() {
  const d=device;
  $('studio').inert=busy;live.paint();
  $('connect').innerHTML=icon('usb')+tr(d?'Connected':'Connect');
  $('connect').title=tr(d?'Disconnect':'Connect');
  $('connection').textContent=d?.version || tr('Disconnected');
  $('connection').classList.toggle('on',!!d);
  $('backup').disabled=busy||!d?.editor;
  $('refresh').disabled=busy||!d?.editor;
  $('deviceTransport').hidden=!d?.canPlay;
  $('devicePlay').disabled=$('deviceStop').disabled=busy||!d?.canPlay;
  Samples.paint(d,busy);
  $('slots').innerHTML=Array.from('ABCD',(l,k)=>{
    const b=d?.slots?.[k];
    const issue=b?.length?slotIssue(d,b):'';
    const label=b?.length?projectName(b):tr(b?'Empty':!d?'Offline':d.editor?'Refresh to read':'Unavailable');
    const load=local('Load slot ','载入槽位 ','載入槽位 ')+l,save=local('Export slot ','导出槽位 ','匯出槽位 ')+l;
    return '<div class="slot"><b class="letter">'+l+'</b><span class="'+(b?.length?'':'muted')+'">'+esc(label)+(issue?'<br>'+tr('Protected'):'')+'</span>'+
      (b?.length&&!issue?'<button data-load="'+k+'" aria-label="'+load+'">'+tr('Load')+'</button>':'')+
      (b?.length?'<button data-export="'+k+'" class="iconBtn" title="'+save+'" aria-label="'+save+'">'+icon('download')+'</button>':'')+'</div>';
  }).join('');
  $('flash').textContent=tr(d?.loader?'Review recovery':'Install');
  document.querySelectorAll('#connect,#draftInstall,#draftPlay,#trySim,#import,#slots button,.install,.simulate,#credits,#versions,#downloadFirmware,#chooseFirmware,#clearFirmware,#chooseStock,#languages button').forEach(b=>b.disabled=busy);
  $('flash').disabled=busy||(selectedFile!==null&&!selectedFile.raw);
  $('restoreStock').disabled=busy||!stockFile?.image;
}
function disconnect() {
  live.stop();device?.port.close(); device=null;paintDevice();studio.render();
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
    notice(()=>local('Connected to '+d.version+'. Slots A–D refreshed.','已连接 '+d.version+'，槽位 A–D 已刷新。','已連線至 '+d.version+'，並重新讀取槽位 A–D。'));
  } else notice(d.loader?'FM-1 in update mode. Resume with the same firmware package.':'FM-1 connected. Install SiZhu firmware to transfer projects.');
  paintDevice();studio.render();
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
$('sampleSlots').onclick=e=>{
  const button=e.target.closest('button[data-upload-slot]');
  if(button)task(()=>Samples.open(device,Number(button.dataset.uploadSlot)));
};
function deviceTransport(op){
  return task(async()=>{
    const d=device;
    requireOK(d?.canPlay,'Device changed. Reconnect first.');
    if(op===1)player.pause();
    const reply=await d.request(82,[op]);
    requireOK(device===d,'Device changed. Reconnect first.');
    requireOK(reply.length===2 && reply[0]===op && reply[1]<=2,
      local('Unexpected playback reply from the FM-1.','FM-1 返回的播放状态异常。','FM-1 回傳的播放狀態異常。'));
    if(op===2)notice(()=>local('Stop sent to the FM-1.','已向 FM-1 发送停止指令。','已向 FM-1 傳送停止指令。'));
    else if(reply[1]){
      const source=reply[1]===1?'USB':'TRS';
      notice(()=>local('Play sent. The FM-1 needs a '+source+' MIDI clock.','已发送播放指令。FM-1 需要 '+source+' MIDI 时钟。','已傳送播放指令。FM-1 需要 '+source+' MIDI 時鐘。'));
    }else notice(()=>local('Play sent to the FM-1.','已向 FM-1 发送播放指令。','已向 FM-1 傳送播放指令。'));
  },true);
}
$('liveSync').onclick=()=>task(live.toggle,true);
$('devicePlay').onclick=()=>deviceTransport(1);
$('deviceStop').onclick=()=>deviceTransport(2);
async function backup(d) {
  const archive=await captureBackup((r,opt)=>d.port.request(r,opt),d.version,(x,total)=>notice('Backing up the FM-1…',false,x/total));
  download('SiZhu-backup-'+stamp(),archive);
  return archive;
}
$('backup').onclick=()=>task(async()=>{await backup(device);notice('Complete backup verified. Check your browser downloads.');});
async function exportSlot(d,k) {
  const b=d.slots[k];
  let file;
  try{
    file=exportFile(b,k,d.version);
    // A device export must always have an exact way back, including unknown extensions.
    if(!equal(parseProject(file),b))throw Error('Noncanonical slot');
  }
  catch{
    // Unknown or damaged slots still need an exact archival copy.
    download('Felucca-project-'+slotName(k)+'-'+stamp(),legacyFile(b,k,d.version));
    notice(()=>local('Unrecognized slot. Saved an exact Felucca archive.','无法解析槽位，已保存原始 Felucca 归档。','無法解析此槽位，已儲存原始 Felucca 封存檔。'));
    return;
  }
  const clips=[];
  for(const slot of Samples.referenced(b)){
    if(d.samples?.[slot-1]?.size)clips.push(Samples.toJSON(await Samples.read(d,slot)));
  }
  if(clips.length)file.samples=clips;
  download('SiZhu-'+slotName(k)+'-'+projectName(b)+'-'+stamp(),file);
  notice(()=>local('Exported slot '+slotName(k)+' as text JSON.','已导出槽位 '+slotName(k)+' 的文本 JSON。','已匯出槽位 '+slotName(k)+' 的文字格式 JSON。'));
}
$('slots').onclick=e=>task(async()=>{
  const b=e.target.closest('button');if(!b)return;
  const d=device,k=Number(b.dataset.export??b.dataset.load);
  await readSlots(d);
  requireOK(d.slots[k].length,'Slot is empty.');
  const slot=slotName(k);
  if(b.hasAttribute('data-export')){return exportSlot(d,k);}
  const issue=slotIssue(d,d.slots[k]);
  requireOK(!issue,issue);
  if(!await ask(local('Load slot '+slot+'?','载入槽位 '+slot+'？','載入槽位 '+slot+'？'), '<p>'+esc(projectName(d.slots[k]))+local(' will replace the current music, including unsaved edits. Stop playback first.',' 将替换当前乐曲，包括未保存的编辑。请先停止播放。',' 將取代目前的樂曲，包括尚未儲存的編輯。請先停止播放。')+'</p>','Load'))return;
  const r=await d.request(9,[0,k]);
  requireOK(equal(r,[0,k,1]),'Could not load this slot.');
  notice(()=>d.canPlay?local('Slot '+slot+' loaded. Click Play under Your FM-1.','已载入槽位 '+slot+'。点击“我的 FM-1”中的“播放”。','已載入槽位 '+slot+'。點選「我的 FM-1」中的「播放」。'):
    local('Slot '+slot+' loaded. Press PLAY on the FM-1.','已载入槽位 '+slot+'。请按 FM-1 上的 PLAY 键。','已載入槽位 '+slot+'。請按 FM-1 上的 PLAY 鍵。'));
});
function draw() {
  const q=$('filter').value.toLowerCase().trim();
  const inGroup=(s,g)=>g==='All'||s.group===g;
  const labels=['All',...new Set(songs.map(s=>s.group))];
  if(library.length>songs.length)labels.push('Imported');
  $('groups').innerHTML=labels.map(g=>'<button aria-pressed="'+(g===group)+'" data-group="'+g+'">'+tr(g)+' <small>'+library.filter(s=>inGroup(s,g)).length+'</small></button>').join('');
  const rows=library.filter(s=>inGroup(s,group)&&matches(q,s.trackIds?.[0],[s.title,s.en,s.inst,s.zhInst,s.bpm,s.code,s.techniques,s.techniques?.map(englishTechnique)]));
  if(activeView==='projects'&&playing && !rows.includes(playing)){playing=null;player.pause();}
  $('songs').innerHTML=rows.map(s=>{
    const full=catalogData.urls['full'+s.id];
    const fullActive=full&&s===playing&&!player.paused&&player.getAttribute('src')===full;
    const active=s===playing&&!player.paused&&!fullActive;
    const label=esc(songLabel(s));
    const button=(desc,cls,content)=>'<button class="'+cls+'" aria-label="'+desc+' '+label+'">'+content+'</button>';
    const play=s.bytes?'':button(active?local('Pause','暂停','暫停'):local('Preview','试听','試聽'),'play',icon(active?'pause':'play'));
    const fullLabel=fullActive?local('Pause full preview','暂停连听','暫停連續播放'):local('Play all parts','连听各段','連續播放各段');
    const listenAll=full?button(fullLabel,'fullPreview',icon(fullActive?'pause':'play')+fullLabel):'';
    const wave=s.bytes?'':'<div class="listen">'+button(local('Seek in','跳转播放位置','調整播放位置'),'wave',s.bars.map(h=>'<i style="height:'+h+'px"></i>').join(''))+'<time>'+time(s.seconds)+'</time></div>';
    const url=s.ref?.includes('www.youtube.com/')?s.ref+'&t='+Math.floor(s.start)+'s':s.ref;
    const source=s.bytes?'':' · <a href="'+esc(url)+'" rel="noopener noreferrer" target="_blank">'+local('Source','参考','參考')+' ↗</a>';
    const id=s.trackIds?.[0]?' · ID '+s.trackIds[0]:'';
    const gestures=s.techniques?'<small class="gestures" title="'+local(s.locks+' step locks · '+(s.motion-s.locks)+' automation events',s.locks+' 个参数锁 · '+(s.motion-s.locks)+' 个自动化事件',s.locks+' 個參數鎖 · '+(s.motion-s.locks)+' 個自動化事件')+'">'+esc(s.techniques.map(k=>local(englishTechnique(k),k)).join(' · '))+'</small>':'';
    const edit=button(local('Edit','编辑','編輯'),'edit',local('Edit','编辑','編輯'));
    const sim=s.bytes?'':'<button class="simulate" '+(busy?'disabled':'')+' aria-label="'+local('Play in simulator','在模拟器中播放','在模擬器中播放')+' '+label+'">'+local('Play in simulator','在模拟器中播放','在模擬器中播放')+'</button>';
    return '<article class="row'+(active?' playing':'')+'" data-id="'+s.id+'">'+play+
      '<div class="track"><b>'+esc(term(s.title))+'</b><span>'+esc(s.en)+'</span><small>'+esc(chinese&&s.zhInst?term(s.zhInst):s.inst)+id+' · '+s.bpm+' BPM'+source+'</small>'+gestures+listenAll+sim+'</div>'+wave+edit+
      '<button class="iconBtn" aria-label="'+local('Download ','下载 ','下載 ')+label+'" title="'+local('Download project JSON','下载项目 JSON','下載專案 JSON')+'">'+icon('download')+'</button><button class="install" '+(busy?'disabled':'')+'>'+tr('Install')+'</button></article>';
  }).join('')||'<p class="pad">'+local('No matching projects. Try another title or instrument.','未找到匹配的项目。请尝试其他曲名或乐器。','找不到符合的專案。請改用其他曲名或樂器。')+'</p>';
  updateTime();
}
function time(t) {return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');}
function updateTime() {
  if(!playing)return;
  if(player.getAttribute('src')===catalogData.urls['full'+playing.id])return;
  const row=document.querySelector('.row[data-id="'+playing.id+'"]');if(!row)return;
  const fraction=player.currentTime/(player.duration||playing.seconds);
  row.querySelectorAll('i').forEach((e,i)=>e.classList.toggle('played',i<52*fraction));
  row.querySelector('time').textContent=time(player.paused?playing.seconds:player.currentTime);
}
async function preview(s,seek=null,allParts=activeView==='instruments') {
  studio.stop();
  const full=allParts&&catalogData.urls['full'+s.id];
  const src=full||catalogData.urls['audio'+s.id];
  if(playing!==s||player.getAttribute('src')!==src) {
    playing=s;player.src=src;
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
  if(location.hash.startsWith('#instrument='))history.replaceState(null,'',location.pathname);
  draw();
};
$('songs').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const s=library.find(x=>x.id===Number(b.closest('.row').dataset.id));
  if(b.matches('.play'))preview(s);
  if(b.matches('.fullPreview'))preview(s,null,true);
  if(b.matches('.wave'))preview(s,e.detail?(e.clientX-b.getBoundingClientRect().left)/b.offsetWidth:0);
  if(b.matches('.edit'))studio.select(s,true);
  if(b.matches('.iconBtn'))downloadSong(s);
  if(b.matches('.simulate')&&!busy)openSimulator(s);
  if(b.matches('.install'))task(()=>installSong(s));
};
function downloadSong(s){
  const bytes=songBytes(s);
  projectFormat(bytes);
  const version=device?.format?device.version:catalogData.simulator;
  const file=exportFile(bytes,s.slot,s.firmware||version);
  try{parseProject(file);}
  catch{
    download('Felucca-project-'+songLabel(s),legacyFile(bytes,s.slot,s.firmware||version));
    notice(()=>local('Some values are outside the text format. Saved an exact Felucca archive.',
      '部分数值超出文本格式的范围，已保存原始 Felucca 归档。',
      '部分數值超出文字格式的範圍，已儲存原始 Felucca 封存檔。'));
    return;
  }
  download('SiZhu-'+songLabel(s),file);
  notice(()=>local('Downloaded '+songLabel(s)+' as SiZhu text JSON.','已下载 '+songLabel(s)+' 的丝竹文本 JSON。','已下載 '+songLabel(s)+' 的絲竹文字格式 JSON。'));
}
// One row of the Imported group. The caller sets the id when the row joins the library.
function imported({bytes,title,en,slot=0,firmware}){
  projectFormat(bytes);
  const trackIds=[0,1,2,3].map(t=>Project.instrument(bytes,t)),lead=models.find(m=>m.id===trackIds[0]);
  return {title,en,inst:lead?.en||catalogData.panel.engines[Project.engine(bytes,0)]?.name||'SZP1',zhInst:lead?.zh,trackIds,bpm:bytes[8]|bytes[9]<<8,group:'Imported',bytes,slot,firmware};
}
// A #score= link opens as a sketch. The same link does not add the sketch a second time.
function openScore(text){
  try{
    let first;
    for(const row of Score.entries(Score.fromLink(text),'sizhu-score').map(imported)){
      let s=library.find(x=>x.bytes&&Project.same(x.bytes,row.bytes));
      if(!s){
        s=row;s.id=library.length;
        library.push(s);
      }
      first??=s;
    }
    group='Imported';$('filter').value='';draw();studio.select(first,true);
    notice(()=>local('Opened the score from the link as a sketch. Click Play to hear it. Nothing was written to the device.',
      '已将链接中的乐谱打开为草稿。点击“试听”即可播放，尚未写入设备。',
      '已將連結中的樂譜開啟為草稿。點選「試聽」即可播放，尚未寫入裝置。'));
  }catch(e){notice(errorText(e),true);}
}
$('import').onclick=()=>$('files').click();
// The parts, the bars and the step grid cannot change after the import. The dialog sets them.
let midiNote=null;
async function importMidi(name,raw){
  const song=Midi.parse(raw);
  requireOK(song.parts.length,local('This MIDI file has no notes.','此 MIDI 文件没有音符。','這個 MIDI 檔案沒有音符。'));
  const busiest=song.parts.map((_,i)=>i).sort((a,b)=>song.parts[b].notes.length-song.parts[a].notes.length).slice(0,4);
  const options={parts:busiest,start:null,count:4,division:null};
  const ids=song.parts.map(p=>p.match.id);
  const divisions=controls.track.find(d=>d.key==='division').options;
  const partTitle=p=>p.name||(p.drums?local('Drums','鼓组','鼓組'):local('Track ','音轨 ','音軌 ')+(p.track+1));
  const source=p=>p.drums?local('Channel 10','通道 10'):p.program==null?local('No program','无音色号','無音色編號'):'GM '+(p.program+1)+' '+Midi.gmNames[p.program];
  const choices=models.map(m=>'<option value="'+m.id+'">'+esc(local(m.en,m.zh))+'</option>').join('');
  const rows=song.parts.map((p,i)=>'<div class="midiPart"><label><input type="checkbox" data-part="'+i+'"'+(busiest.includes(i)?' checked':'')+'><span><b>'+
    esc(partTitle(p))+'</b><small>'+esc(source(p))+' · '+p.notes.length+local(' notes',' 个音符',' 個音符')+' · '+pitchName(p.low)+'–'+pitchName(p.high)+
    '</small></span></label><select data-model="'+i+'" aria-label="'+esc(local('Instrument for ','乐器：','樂器：')+partTitle(p))+'">'+choices+'</select></div>').join('');
  const html='<p>'+local('Select a maximum of four tracks. Each track gets the nearest SiZhu instrument, and you can change it.',
    '最多选择四个音轨。每个音轨已匹配最接近的丝竹乐器，可以更改。','最多選擇四個音軌。每個音軌已配對最接近的絲竹樂器，可以更改。')+'</p><div class="midiParts">'+rows+
    '</div><div class="midiRange"><label>'+local('Start bar','起始小节','起始小節')+'<input type="number" id="midiStart" min="1"></label><label>'+
    local('Projects','工程数','專案數')+'<select id="midiCount">'+[1,2,3,4].map(n=>'<option>'+n+'</option>').join('')+'</select></label><label>'+
    local('Step','每步时值','每步時值')+'<select id="midiStep"><option value="">'+local('Auto','自动','自動')+'</option>'+
    Midi.grids.map(([d])=>'<option value="'+d+'">'+divisions[d]+'</option>').join('')+'</select></label></div><p id="midiSummary" role="status"></p>';
  let p;
  function paint(){
    const boxes=[...$('body').querySelectorAll('[data-part]')];
    options.parts=boxes.filter(x=>x.checked).map(x=>Number(x.dataset.part));
    for(const x of boxes)x.disabled=!x.checked&&options.parts.length>=4;
    for(const s of $('body').querySelectorAll('[data-model]'))s.disabled=!options.parts.includes(Number(s.dataset.model));
    $('accept').disabled=!options.parts.length;
    if(!options.parts.length){
      $('midiSummary').textContent=local('Select one to four tracks.','请选择一至四个音轨。','請選擇一至四個音軌。');
      return;
    }
    p=Midi.plan(song,options);
    $('midiStart').max=p.bars;
    if(document.activeElement!==$('midiStart'))$('midiStart').value=p.from+1;
    const more=p.bars-(p.to-p.from),other=song.parts.length-options.parts.length;
    const lost=Midi.lost(song,p,options.parts.map(i=>({part:i,id:ids[i]})));
    $('midiSummary').textContent=local('Bars '+(p.from+1)+'–'+p.to+' of '+p.bars+' · '+p.projects+' project(s) of '+p.length+' steps · '+divisions[p.division]+' · '+p.bpm+' BPM',
      '第 '+(p.from+1)+'–'+p.to+' 小节，共 '+p.bars+' 小节 · '+p.projects+' 个工程，各 '+p.length+' 步 · '+divisions[p.division]+' · '+p.bpm+' BPM',
      '第 '+(p.from+1)+'–'+p.to+' 小節，共 '+p.bars+' 小節 · '+p.projects+' 個專案，各 '+p.length+' 步 · '+divisions[p.division]+' · '+p.bpm+' BPM')+
      (more||other?local(' · Not imported: '+other+' track(s), '+more+' bar(s)',' · 未导入：'+other+' 个音轨，'+more+' 小节',' · 未匯入：'+other+' 個音軌，'+more+' 小節'):'')+
      (lost?local(' · '+lost+' note(s) do not fit this step. A shorter step keeps them.',' · '+lost+' 个音符落不进这个时值，改用更短的时值可以保留。',' · '+lost+' 個音符無法對上這個時值，改用較短的時值即可保留。'):'');
  }
  const ok=await ask(local('Import MIDI','导入 MIDI','匯入 MIDI'),html,local('Import','导入','匯入'),()=>{
    $('midiCount').value=4;
    for(const s of $('body').querySelectorAll('[data-model]'))s.value=ids[s.dataset.model];
    $('body').onchange=e=>{
      if(e.target.dataset.model)ids[e.target.dataset.model]=Number(e.target.value);
      options.count=Number($('midiCount').value);
      options.division=$('midiStep').value?Number($('midiStep').value):null;
      paint();
    };
    $('midiStart').oninput=()=>{
      const bar=$('midiStart').valueAsNumber;
      options.start=Number.isInteger(bar)&&bar>0?bar-1:null;
      paint();
    };
    paint();
  });
  $('body').onchange=null;
  if(!ok)return [];
  const lost=song.changes?local(' The first tempo and time signature apply to all bars.',' 全曲使用开头的速度和拍号。',' 全曲使用開頭的速度和拍號。'):'';
  midiNote=()=>local(' MIDI bars '+(p.from+1)+'–'+p.to+' of '+p.bars+'. Pitch bend and controllers are not imported.',
    ' MIDI 第 '+(p.from+1)+'–'+p.to+' 小节，共 '+p.bars+' 小节。弯音和控制器未导入。',' MIDI 第 '+(p.from+1)+'–'+p.to+' 小節，共 '+p.bars+' 小節。彎音和控制器未匯入。')+lost;
  return Midi.build(song,p,options.parts.map(i=>({part:i,id:ids[i]})),name.replace(/\.[^.]*$/,''));
}
$('files').onchange=()=>task(async()=>{
  const files=Array.from($('files').files);$('files').value='';
  const added=[];
  midiNote=null;
  for(const f of files){
    requireOK(f.size<=1024*1024,'Select individual .fun, project JSON or MIDI files.');
    const isJSON=/\.json$/i.test(f.name);
    const json=isJSON?JSON.parse(await f.text()):null;
    if(Score.is(json)){
      added.push(...Score.entries(json,f.name).map(imported));
      continue;
    }
    const raw=isJSON?null:new Uint8Array(await f.arrayBuffer());
    const sets=isJSON?[parseProject(json)]:Midi.is(raw)?await importMidi(f.name,raw):[raw];
    // The parts of one MIDI file go to slots A to D in sequence.
    sets.forEach((bytes,k)=>added.push(imported({bytes,title:projectName(bytes),en:f.name+(sets.length>1?' · '+(k+1)+'/'+sets.length:''),
      slot:[0,1,2,3].includes(json?.slot)?json.slot:sets.length>1?k:0,firmware:typeof json?.firmware==='string'?json.firmware:undefined})));
  }
  added.forEach((s,i)=>s.id=library.length+i);
  if(!added.length)return;
  library.push(...added);group='Imported';$('filter').value='';draw();studio.select(added[0],true);
  const note=midiNote??(()=>'');
  notice(()=>local('Imported '+added.length+' project(s) for this session. Nothing was written to the device.','本次已导入 '+added.length+' 个项目，尚未写入设备。','本次已匯入 '+added.length+' 個專案，尚未寫入裝置。')+note());
});
async function installSong(s) {
  player.pause();
  const d=device||await connect();
  const supported=[...new Set(firmware.map(f=>f.editor))].join(' / ');
  requireOK(d.editor && d.format,local('Project transfers require '+supported+'. Check the firmware and reconnect.',
    '传输工程需要 '+supported+'。请检查固件版本并重新连接。',
    '傳輸專案需要 '+supported+'。請檢查韌體版本並重新連接。'));
  const b=songBytes(s);
  requireOK(d.format && projectFormat(b)===d.format,'This project uses a different SiZhu format.');
  await checkProjectBank(d,b);
  notice('Checking saved projects…');await readSlots(d);
  const preferred=d.slots.findIndex(x=>equal(x,b));
  const first=d.slots.findIndex(x=>!x.length);
  const issues=d.slots.map(x=>slotIssue(d,x));
  const allowed=d.slots.map((x,k)=>!issues[k] || projectChecksumOK(x));
  notice();
  if(!allowed.some(Boolean)){
    const help=local('Slot checksums failed. Back up your device and refresh the slots.','槽位校验失败。请备份设备并刷新槽位。','槽位驗證失敗。請備份裝置並重新讀取槽位。');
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
    const label=x.length?esc(projectName(x))+' · '+(equal(x,b)?local('Already installed','已安装','已安裝'):local('Replace','替换','取代')):tr('Empty');
    return '<label><input type="radio" name="slot" value="'+k+'" '+(k===k0?'checked':'')+'><b class="letter">'+slotName(k)+'</b>'+label+'</label>';
  }).join('');
  const custom=Project.samples(b).length?'<p class="warning">'+local('Installation writes the project only. Upload the attached samples to the matching USR slots separately.',
    '安装仅写入工程。请将附带的采样另行上传到对应 USR 槽位。','安裝只寫入專案。請將附帶的取樣另行上傳到對應的 USR 槽位。')+'</p>':s.group==='Imported'?'<p>'+local('Imported project. Check the original instrument mapping and user samples.','导入的项目。请核对原乐器映射和用户采样。','這是匯入的專案。請核對原本的樂器對應和使用者取樣。')+'</p>':'';
  const selected=()=>Number(document.querySelector('[name=slot]:checked')?.value??-1);
  if(!await ask('Choose a project slot','<p>'+esc(songLabel(s))+' · '+'SZP1'+'</p>'+custom+buttons+'<p id="effect"></p>','Install',()=>{
    const choice=()=>{
      const k=selected();
      if(k<0){
        $('effect').textContent=local('Select a slot to back up and overwrite.','请选择要备份并覆盖的槽位。','請選擇要備份並覆寫的槽位。');
        $('accept').disabled=true;
        return;
      }
      const slot=slotName(k),same=equal(d.slots[k],b);
      $('effect').textContent=same?local('This slot already has this project.','此槽位已有相同项目。','此槽位已有相同專案。'):
        issues[k]?local('This project cannot be loaded. Save a full backup before confirming the overwrite.',
          '此工程无法载入。确认覆盖前，请先保存完整备份。',
          '此專案無法載入。確認覆寫前，請先儲存完整備份。'):
        d.slots[k].length?local('A backup will download before replacement. Your current music stays loaded.','替换前会下载备份，当前乐曲保持载入。','取代前會先下載備份，目前的樂曲仍保持載入。'):
        local('Only slot '+slot+' will be written. Your current music stays loaded.','仅写入槽位 '+slot+'，当前乐曲保持载入。','只會寫入槽位 '+slot+'，目前的樂曲仍保持載入。');
      $('accept').disabled=same;
      $('accept').textContent=d.slots[k].length?local('Back up & review','备份并检查','備份並檢查'):local('Install to ','安装至 ','安裝至 ')+slot;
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
        '请确认备份文件已下载。槽位 '+slot+' 中的 '+old+' 将被 '+label+' 覆盖。恢复原工程可能需要原固件。',
        '請確認備份檔案已下載。槽位 '+slot+' 中的 '+old+' 將被 '+label+' 覆寫。還原原專案可能需要原本的韌體。');
      if(!await ask(local('Overwrite slot '+slot+'?','覆盖槽位 '+slot+'？','覆寫槽位 '+slot+'？'),'<p class="warning">'+warning+'</p>',
        local('Overwrite '+slot,'覆盖 '+slot,'覆寫 '+slot)))return;
      previousCRC=saved.crc;
    }else if(!await ask('Confirm installation','<p>'+local('Check that the complete backup was saved to your computer. Install '+label+' in slot '+slot+' ('+old+')?',
      '请确认完整备份已保存到电脑。是否用 '+label+' 替换槽位 '+slot+' 中的 '+old+'？',
      '請確認完整備份已儲存到電腦。是否以 '+label+' 取代槽位 '+slot+' 中的 '+old+'？')+'</p>',local('Install to ','安装至 ','安裝至 ')+slot))return;
  }
  requireOK(device===d,'Device changed. Reconnect first.');
  checkPorts(access);
  const now=await listObjects(d);
  requireOK(equal(await getObject(d,now[k+2]),before),'Device contents changed. Review the slot again.');
  await writeProject(d,k,b,previousCRC,f=>notice(()=>local('Writing slot '+slot+' and checking the result…','正在写入并校验槽位 '+slot+'…','正在寫入並驗證槽位 '+slot+'…'),false,f));
  notice(()=>local('Verified '+s.title+' in slot '+slot+'. Click Load to open it on the FM-1.','槽位 '+slot+' 中的 '+s.title+' 已通过校验。点击“载入”在 FM-1 上打开。','槽位 '+slot+' 中的 '+term(s.title)+' 已通過驗證。點選「載入」即可在 FM-1 上開啟。'));
}
const preferredBuild=firmware[0].tag;
let selectedFile=null;
// The official M-VAVE file that the visitor selected for a return to stock firmware.
let stockFile=null;
const stockLabel=k=>local('M-VAVE stock firmware ','M-VAVE 原厂固件 ','M-VAVE 原廠韌體 ')+k.version;
function renderVersions(){
  const current=$('versions').value||preferredBuild;
  $('versions').innerHTML=versionsHTML();
  $('versions').value=current;
  renderSource();
}
const chosenBuild=()=>firmware.find(f=>f.tag===$('versions').value);
function renderSource(){
  const f=chosenBuild();
  $('downloadFirmware').title=f.filename;
  $('mainWarning').hidden=!f.commit;
  $('mainWarning').textContent=f.commit?local(
    'Experimental build '+f.commit.slice(0,8)+'. The FM-1 will display '+f.editor+'.',
    '实验版 '+f.commit.slice(0,8)+'。FM-1 将显示 '+f.editor+'。',
    '實驗版 '+f.commit.slice(0,8)+'。FM-1 將顯示 '+f.editor+'。'):'';
  $('releaseLink').hidden=!f.commit&&!catalogData.fromRelease;
  $('releaseLink').href=f.url;
  $('releaseLink').textContent=f.commit?'GitHub · main · '+f.commit.slice(0,8)+' ↗':'GitHub Releases · '+f.filename+' ↗';
  $('clearFirmware').hidden=!selectedFile;
  $('releaseStatus').textContent=selectedFile?
    selectedFile.name+' · '+(selectedFile.raw?local('Verified · SHA-256 and FM-1 model','已校验 · SHA-256 和 FM-1 型号','已驗證 · SHA-256 和 FM-1 型號'):local('Unverified','未校验','未驗證')):'';
  $('hash').textContent=f.product+' · '+f.size.toLocaleString('en-US')+' '+local('bytes','字节','位元組')+' · SHA-256 '+f.sha;
  $('stockStatus').textContent=!stockFile?'':stockFile.name+' · '+(stockFile.image?
    local('Verified · official '+stockFile.version+' · SHA-256','已校验 · 官方 '+stockFile.version+' · SHA-256','已驗證 · 官方 '+stockFile.version+' · SHA-256'):local('Unverified','未校验','未驗證'));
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
$('chooseStock').onclick=()=>$('stockFile').click();
$('stockFile').onchange=()=>task(async()=>{
  const file=$('stockFile').files[0];
  $('stockFile').value='';
  if(!file)return;
  stockFile={name:file.name};notice();renderSource();
  // The official files are smaller than 1 MiB. A larger file stops at the size check.
  const official=await validateStockPackage(new Uint8Array(await file.slice(0,1<<20).arrayBuffer()));
  stockFile={name:file.name,...official};
  renderSource();
});
$('flash').onclick=()=>task(async()=>{
  player.pause();
  const f=chosenBuild();
  if(selectedFile)requireOK(selectedFile.raw,local('Choose the matching release file.','请选择对应的发布文件。','請選擇對應的發行版檔案。'));
  const image=await firmwareImage(f,selectedFile?.raw);
  const label=()=>f.commit?buildLabel(f)+' · '+f.commit.slice(0,8):f.editor;
  await installFirmware({label,product:f.product,editor:f.editor,image});
});
$('restoreStock').onclick=()=>task(async()=>{
  player.pause();
  const official=stockFile;
  requireOK(official?.image,local('Choose the official FM-1.fwsc file first.','请先选择官方 FM-1.fwsc 文件。','請先選擇官方 FM-1.fwsc 檔案。'));
  await installFirmware({label:()=>stockLabel(official),product:official.product,image:official.image,stock:true});
});
// One procedure installs a SiZhu release (editor: the name it reports) or the official stock file (stock: true).
// label gives the name of the firmware in the current language.
async function installFirmware({label,product,editor,image,stock=false}){
  const d=device||await connect();
  const version=label();
  const warn=(stock?'<p class="warning">'+esc($('stockWarning').textContent)+'</p>':'')+'<p class="warning">'+esc($('updateWarning').textContent)+'</p>';
  const change='<p>'+esc(d.version)+' → '+version+'</p>';
  notice();
  if(d.editor){
    if(!await ask('Back up before updating',change+'<p>'+local('Stop playback. Save a complete backup before proceeding.','请停止播放，保存完整备份后继续。','請停止播放，並先儲存完整備份再繼續。')+'</p>','Save backup'))return;
    await backup(d);
  }
  const note=d.loader?local('Resume only if this is the same package that was interrupted.','请确认所选固件包与上次中断时相同。','請確認所選韌體檔與上次中斷時相同。'):
    d.editor?local('Check that the backup downloaded successfully.','请确认备份已下载成功。','請確認備份已下載成功。'):local('Save your original data first. This device has no Felucca backup interface.','请先保存原始数据。此设备没有 Felucca 备份接口。','請先儲存原始資料。此裝置沒有 Felucca 備份介面。');
  const verb=tr(d.loader?'Resume':stock?'Restore':'Install');
  if(!await ask(verb+' '+version+local('?','？'),change+warn+'<p>'+note+'</p>',verb+local(' firmware','固件','韌體')))return;
  requireOK(device===d,'Device changed. Reconnect first.');
  checkPorts(access);
  const current=await d.updater.find(id=>id.text===d.identity);
  requireOK(current && current.link.input.id===d.input.id && current.link.output.id===d.output.id,'The connected device changed. Reconnect before installing.');
  current.link.close(); disconnect();
  const step=(key,n)=>{
    const labels={start:'Starting update',verify:'Verifying firmware',loader:'Waiting for the update loader',write:'Writing firmware',reboot:'Waiting for reboot',done:'Checking installed version'};
    const pct=key==='verify'?Math.min(.1,n/800):key==='write'?.1+.85*Math.min(1,n/1200):key==='loader'?.1:key==='start'?0:.98;
    notice(()=>tr(labels[key])+local('… Keep USB connected.','… 请保持 USB 连接。','… 請保持 USB 連接。'),false,pct);
  };
  if(d.loader)requireOK(await d.updater.resume(image,step,product),'Recovery interrupted. Reconnect and resume with the same build.');
  else await d.updater.install(image,product,step);
  const next=await connect();
  // Stock firmware has no editor name: the product ID and the absence of the editor identify it.
  requireOK(next.identity===product && (stock?!next.editor:next.version===editor),local('Device returned as '+next.version+'. Verify the firmware on the device.','设备报告版本为 '+next.version+'。请在设备上核对固件。','裝置回報的版本為 '+next.version+'。請在裝置上核對韌體。'));
  if(stock)notice(()=>local('Restored and verified '+label()+' ('+next.identity+').','已恢复并校验 '+label()+'（'+next.identity+'）。','已還原並驗證 '+label()+'（'+next.identity+'）。'));
  else notice(()=>local('Installed and verified '+next.version+'.','已安装并校验 '+next.version+'。','已安裝並驗證 '+next.version+'。'));
}
let activeView='home',activeModel=null,linkedModel=null;
// The title, description and addresses in the document head follow the page.
function renderHead(text){
  const set=(selector,name,value)=>document.querySelector(selector)?.setAttribute(name,value);
  const here=lang=>siteOrigin+pagePath(activeView,activeModel?.slug,lang);
  document.title=text.title;
  set('meta[name="description"]','content',text.description);
  set('meta[property="og:title"]','content',text.title);
  set('meta[property="og:description"]','content',text.description);
  set('meta[property="og:url"]','content',here(language));
  set('link[rel="canonical"]','href',here(language));
  for(const lang of Object.keys(languagePaths))set('link[hreflang="'+lang+'"]','href',here(lang));
  set('link[hreflang="x-default"]','href',here('en'));
  for(const a of document.querySelectorAll('[data-lang]')){
    a.href=pagePath(activeView,activeModel?.slug,a.dataset.lang)+location.hash;
    if(a.dataset.lang===language)a.setAttribute('aria-current','true');
    else a.removeAttribute('aria-current');
  }
}
function renderView(){
  const text=viewText(activeView,activeModel),state=viewState(activeView,activeModel);
  demo.view(activeView==='guide');             // the live demo runs only on the guide; its sound stops elsewhere
  if(activeView==='guide')demo.render();
  for(const [id,hidden] of Object.entries(state.hidden))$(id).hidden=hidden;
  $('banner').classList.toggle('front',state.front);
  for(const id of ['kicker','heading','subtitle'])$(id).textContent=text[id];
  renderHead(text);
  for(const a of document.querySelectorAll('nav a')){
    if(a.dataset.view===activeView)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  if(activeView==='home')renderHome();
  if(activeView==='instruments'){
    const text=local('Search by instrument, ID or technique','搜索乐器、编号或技法','搜尋樂器、編號或技法');
    $('modelFilter').placeholder=text;
    $('modelFilter').setAttribute('aria-label',text);
    if(activeModel){
      $('model').innerHTML=instrumentHTML(activeModel);
      if(playing&&!$('model').querySelector('[data-sample="'+playing.id+'"]'))player.pause();
      updateAuditions();
    }else renderModels();
  }
  if(activeView==='guide')renderSplit();
  if(activeView==='projects'){studio.render();draw();}
}
$('showDevice').onclick=()=>{
  const panel=$('devicePanel');
  panel.focus();panel.scrollIntoView({block:'start'});
};
// Addresses from before the site had one page for each section: /#projects, /#instruments/strings, /#projects/33.
function oldAddress(){
  const old=location.hash.match(/^#(home|firmware|instruments|projects|guide|repertoire)(?:\/(.*))?$/);
  if(!old)return;
  const view=old[1]==='repertoire'?'projects':old[1],param=old[2]||'';
  // The earlier site read a family after #instruments/ and an instrument ID after #projects/.
  const part=view==='instruments'&&(param==='scenes'||families.some(f=>f.key===param))?'#'+param:
    view==='projects'&&models.some(m=>String(m.id)===param)?'#instrument='+param:'';
  history.replaceState(null,'',pagePath(view)+part);
}
let started=false;
function route(){
  oldAddress();
  // The address gives the language. At the first load, an address without a language part
  // serves the visitor's own language. After that it is English, because each link in the
  // page carries the current language.
  const lang=addressLanguage()||(started?'en':language);
  if(!started&&!addressLanguage()&&lang!=='en')history.replaceState(null,'',languagePaths[lang]+location.pathname+location.search+location.hash);
  started=true;
  if(lang!==language){setLanguage(lang);translateHeader();renderVersions();}
  const score=location.hash.startsWith('#score=')?location.hash.slice(7):null;
  // A score link opens in Studio from each page: /#score=… is the published form.
  if(score!==null&&readPath(location.pathname)?.view!=='projects')history.replaceState(null,'',pagePath('projects')+location.hash);
  const at=readPath(location.pathname)||{view:'home',model:null};
  const param=score===null?decodeURIComponent(location.hash.slice(1)):'';
  studio.stop();player.pause();playing=null;
  const previous=activeView,previousModel=activeModel;
  if(previous==='projects')live.stop();
  activeView=at.view;activeModel=at.model;
  if(activeView==='instruments'){
    if(param==='scenes'||(previous!=='instruments'&&param))$('modelFilter').value='';
    modelGroup=param==='scenes'||families.some(f=>f.key===param)?param:'all';
  }
  if(activeView==='projects'){
    if(linkedModel&&$('filter').value==='ID '+linkedModel)$('filter').value='';
    linkedModel=models.find(m=>'instrument='+m.id===param)?.id;
    if(linkedModel){
      group='All';$('filter').value='ID '+linkedModel;
      const match=songs.find(s=>s.trackIds[0]===linkedModel);
      if(match)studio.select(match);
    }
  }
  if(!busy)notice();
  if(!busy&&!navigator.requestMIDIAccess&&['projects','firmware'].includes(activeView))
    notice('Previews and downloads are available here. Use desktop Chrome or Edge for USB MIDI.');
  renderView();paintDevice();
  if(previous!==activeView||previousModel!==activeModel||!param&&activeView!=='instruments'){
    window.scrollTo(0,0);
    $('heading').focus({preventScroll:true});
  }
  if(score!==null){if(busy)waitingScore=score;else openScore(score);}
}
// Go to a page of the site without a new load: a connected FM-1, the drafts and the imports stay.
function go(address){
  history.pushState(null,'',address);
  route();
}
window.addEventListener('popstate',route);
document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const a=e.target.closest('a[href]');
  if(!a||a.target==='_blank'||a.origin!==location.origin||a.hasAttribute('download')||!readPath(a.pathname))return;
  e.preventDefault();
  if(a.dataset.lang){
    // The language changes in place: the notice, the playback and the draft stay.
    if(busy)return;
    try{localStorage.setItem(languageKey,a.dataset.lang);}catch{}
    setLanguage(a.dataset.lang);
    history.replaceState(null,'',pagePath(activeView,activeModel?.slug)+location.hash);
    renderLanguage();
    return;
  }
  if(a.pathname===location.pathname&&a.hash===location.hash)window.scrollTo(0,0);
  else go(a.pathname+a.hash);
});
$('trySim').onclick=()=>{if(!busy)openSimulator(songs[0]);};
function renderLanguage(){
  translateHeader();renderVersions();renderView();paintDevice();notice(...lastNotice);
}
const ccmusicLink='<a href="https://github.com/ccmusic-database" target="_blank" rel="noopener noreferrer">CCMusic</a>';
$('credits').onclick=()=>ask('Sources & credits','<p>'+local(
  'The sketches use the linked scores as starting points. Each fits one project slot. Previews and the simulator use the SiZhu synthesis engine.',
  '示例草稿参考所附乐谱编配，每份占用一个工程槽位。试听和模拟器均采用丝竹合成引擎。',
  '範例草稿參考所附樂譜編配，每份佔用一個專案槽位。試聽和模擬器均採用絲竹合成引擎。')+
  '</p><p>Ma Shan Zheng / Inter Tight (SIL OFL)</p><p>'+
  local('The main reference for the SiZhu sound engine was '+ccmusicLink+'’s database of traditional Chinese instrument sounds.',
    '丝竹声音引擎研发过程中主要参考了 '+ccmusicLink+' 的中国传统乐器音响数据库。',
    '絲竹聲音引擎研發過程中主要參考了 '+ccmusicLink+' 的中國傳統樂器音響資料庫。')+'</p><p>'+
  local('Independent SiZhu code','丝竹独立开发的代码','絲竹獨立開發的程式碼')+' · <a href="/agpl.txt">AGPLv3</a><br>'+
  '<a href="https://github.com/hugelton/Felucca" target="_blank" rel="noopener noreferrer">Felucca</a>'+local(' and derived code',' 及其衍生代码',' 及其衍生程式碼')+' · <a href="/license.txt">GPLv3</a><br>'+
  'Felucca © 2026 Leo Kuroshita, Hügelton Instruments</p><p>'+
  local('File-specific licenses take precedence.','各文件另有许可声明的，以该声明为准。','各檔案另有許可聲明的，以該聲明為準。')+' <a href="/licensing.txt">'+local('Licensing','许可说明','許可說明')+'</a> · <a href="/attribution.txt">'+local('Attribution','署名')+'</a></p>','');
translateHeader();
renderVersions();
route();
