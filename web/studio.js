// SPDX-License-Identifier: GPL-3.0-only
// SZP1 offsets follow project.c. A draft always owns its bytes, including on import.
const pitchName=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
function createStudio(){
  const drafts=new Map();
  const tracks=[0,1,2,3];
  const {base,offset,view}=Project;
  const pitch=pitchName;
  const notes=Array.from({length:128},(_,i)=>'<option value="'+i+'">'+pitch(i)+'</option>').join('');
  const songMenu=$('draftSong'),grid=$('draftGrid'),pages=$('draftPages');
  const loop=$('draftLoop'),pageOnly=$('draftPageOnly');
  const instrument=$('draftInstrument'),mute=$('draftMute'),bpm=$('draftBpm');
  const down=$('pitchDown'),up=$('pitchUp');
  const note=$('draftPitch'),velocity=$('draftVelocity'),voice=$('draftVoice');
  let dragging,song,draft,track,step,part,engine,original=false,heads=[];
  const bytes=()=>draft.bytes;
  const length=t=>Math.max(1,Math.min(64,bytes()[base(t)+29]-64));
  const editable=t=>bytes()[base(t)+114]===catalogData.engine.engine_id && !bytes()[base(t)+115];
  const muted=t=>bytes()[base(t)+40]===65;
  const model=t=>models.find(m=>m.id===view(bytes()).getUint16(3760+t*4,true));
  const start=()=>step-step%8;
  const count=pos=>Math.min(4,bytes()[pos+4]&7);
  const kind=pos=>(bytes()[pos+4]>>3)&3;
  const hearing=()=>original?draft.source:bytes();

  const advanced=createAdvanced(()=>({b:bytes(),track,step,part,editable:editable(track)}),edit,pitch);
  function syncPage(){
    const allowed=tracks.every(t=>editable(t)&&length(t)===length(0)&&bytes()[base(t)+30]===bytes()[base(0)+30]);
    pageOnly.parentElement.hidden=!allowed;
    if(!allowed)pageOnly.checked=false;
    step=Math.min(step,length(track)-1);
  }
  function select(s,focus=false){
    if(live.active&&song!==s)return task(()=>select(s,focus));
    stop();
    player.pause();
    song=s;
    if(!drafts.has(s)){
      const source=songBytes(s);
      drafts.set(s,{source,bytes:source.slice(),history:[]});
    }
    draft=drafts.get(s);
    pageOnly.checked=false;

    track=s.snapshot?bytes()[62]:tracks.find(editable)??0;
    step=part=0;
    for(let i=0;i<Math.min(8,length(track));i++){
      if(count(offset(track,i))){step=i;break;}
    }
    render();
    if(focus){
      songMenu.focus({preventScroll:true});
      $('studio').scrollIntoView({block:'start'});
    }
  }
  function markPlayback(steps,force=false){
    if(!force && steps.length && steps.every((i,t)=>i===heads[t]))return;
    heads=steps;
    for(const cell of grid.querySelectorAll('[data-step]')){
      cell.classList.toggle('sounding',heads[cell.dataset.track]===Number(cell.dataset.step));
    }
    for(const page of pages.children)page.classList.toggle('sounding',Number(page.dataset.start)===Math.floor(heads[track]/8)*8);
    $('draftPosition').textContent=heads.length?'T'+(track+1)+' · '+(heads[track]+1)+' / '+length(track):local('Steps','步进','步進');
  }
  function sequence(){
    const total=Math.max(...tracks.map(length));
    const marks=new Set(Project.events(bytes()).map(e=>64*e.track+e.step));
    pages.innerHTML=Array.from({length:Math.ceil(total/8)},(_,i)=>{
      const n=i*8;
      return '<button data-start="'+n+'" aria-pressed="'+(n===start())+'">'+(n+1)+'–'+Math.min(n+8,total)+'</button>';
    }).join('');
    let html='<span></span>';
    for(let i=start();i<start()+8;i++)html+='<small>'+(i<total?i+1:'')+'</small>';
    for(const t of tracks){
      const name=model(t),label=name?local(name.en,name.zh):'SZP1';
      html+='<button class="lane part'+t+'" data-track="'+t+'" aria-pressed="'+(track===t)+'" title="'+esc(label)+'">T'+(t+1)+'<span>'+esc(label)+'</span>'+(muted(t)?' ×':'')+'</button>';
      for(let i=start();i<start()+8;i++){
        const pos=offset(t,i),tie=kind(pos)===1,hit=kind(pos)===0&&count(pos)>0;
        const off=i>=length(t),active=t===track&&i===step;
        const text=off?'':hit?pitch(bytes()[pos]&127)+(count(pos)>1?'+':''):tie?'—':'·';
        const marked=marks.has(t*64+i)&&!off;
        const desc=(hit?text:tie?local('Tie','延音'):local('Rest','休止'))+(marked?local(' · Events',' · 有事件'):'');
        html+='<button class="cell part'+t+(marked?' marked':'')+(hit?' hit':'')+(muted(t)?' silent':'')+'" data-track="'+t+'" data-step="'+i+
          '" aria-label="T'+(t+1)+' · '+(i+1)+' · '+desc+'" aria-pressed="'+active+'" '+(off?'disabled':'')+'>'+text+'</button>';
      }
    }
    grid.innerHTML=html;
    markPlayback(heads,true);
  }
  function inspector(){
    const pos=offset(track,step),canEdit=editable(track),hit=!kind(pos)&&count(pos)>0;
    $('draftTrack').textContent='T'+(track+1)+' · '+local('Instrument','乐器','樂器');
    $('draftStep').textContent=local('Step '+(step+1)+' · Pitch','第 '+(step+1)+' 步 · 音高');
    instrument.disabled=note.disabled=!canEdit;
    instrument.innerHTML=canEdit?models.map(m=>'<option value="'+m.id+'">'+esc(local(m.en,m.zh))+'</option>').join(''):'<option>SZP1</option>';
    if(canEdit)instrument.value=model(track).id;
    mute.setAttribute('aria-pressed',muted(track));
    if(!hit||part>=count(pos))part=0;
    $('chord').hidden=!canEdit||!hit||count(pos)<2;
    voice.innerHTML=Array.from({length:count(pos)},(_,i)=>'<option value="'+i+'">'+pitch(bytes()[pos+i]&127)+'</option>').join('');
    voice.value=part;
    note.innerHTML='<option value="rest">'+local('Rest','休止')+'</option><option value="tie">'+local('Tie','延音')+'</option>'+notes;
    note.value=hit?bytes()[pos+part]&127:kind(pos)===1?'tie':'rest';
    down.disabled=!canEdit||note.value==='0';
    up.disabled=!canEdit||note.value==='127';
    down.title=hit?local('Down a semitone','降低半音'):local('Add C4','添加 C4','新增 C4');
    up.title=hit?local('Up a semitone','升高半音'):local('Add C4','添加 C4','新增 C4');
    velocity.disabled=!canEdit||!hit;
    velocity.value=(bytes()[pos+4]&32)?127:(bytes()[pos+5]&127)||96;
    $('draftValue').value=velocity.disabled?'–':velocity.value;
    advanced();
    $('draftHint').textContent=!canEdit?local('Only regular SiZhu tracks support note and instrument edits.','仅普通丝竹音轨支持修改音符和乐器。','只有一般的絲竹音軌可以修改音符和樂器。'):
      original?local('Playing the original. Edit a step to return to your draft.','正在播放原稿。编辑任意一步即可切回草稿。','正在播放原稿。編輯任意一步即可切回草稿。'):
      local('Select a cell to edit it. Save a copy before reloading this page.','点格子改音符。草稿仅在当前页面保留，刷新前请下载。','點選格子即可修改音符。草稿只保留在目前頁面，重新整理前請先下載。');
  }
  function transport(){
    $('draftPlay').innerHTML=icon(engine?'stop':'play')+(engine?local('Stop','停止'):local('Play','试听','試聽'));
    $('draftCompare').textContent=original?local('Hear draft','听草稿','聽草稿'):local('Hear original','听原稿','聽原稿');
    $('draftCompare').setAttribute('aria-pressed',original);
  }
  function render(){
    dragging=null;
    if(!song)return select(songs[0]);
    songMenu.innerHTML=library.map(s=>{
      const d=drafts.get(s);
      const mark=d&&!equal(d.bytes,d.source)?local(' · Edited',' · 已修改'):'';
      return '<option value="'+s.id+'">'+esc(s.bytes?s.en:local(s.en,s.title))+mark+'</option>';
    }).join('');
    songMenu.value=song.id;
    bpm.value=view(bytes()).getUint16(8,true);
    $('draftUndo').disabled=!draft.history.length;
    $('draftCompare').disabled=$('draftReset').disabled=equal(bytes(),draft.source);
    if(live.active)$('draftReset').disabled=true;
    syncPage();sequence();inspector();transport();
  }
  function audition(previous){
    if(!engine)return;
    const timing=tracks.some(t=>[29,30].some(i=>previous[base(t)+i]!==hearing()[base(t)+i]));
    if(timing || engine.options.page!==(pageOnly.checked?start():-1)){
      closeEngine(engine);markPlayback([]);play();
    }else engine.node?.port.postMessage({project:hearing()});
  }
  function receive(next){
    view(next).setUint32(3836,projectHash(next),true);
    if(equal(next,bytes()))return;
    projectFormat(next);
    draft.history.length=0; // Undo must never revert the panel's edits.
    update(next,false);
  }
  function update(next,send=true,drag=null){
    if(live.active){
      if(send)live.change(bytes(),next);
      if(next[62]!==bytes()[62]){track=next[62];part=0;}
    }
    const previous=hearing();
    draft.bytes=next;
    original=false;
    syncPage();audition(previous);
    // Keep the slider mounted until release, with one undo entry per drag.
    dragging=drag;
    if(!drag)render();
  }
  function edit(change,drag=null){
    const next=bytes().slice();
    change(next,offset(track,step));
    // Live TRACK_PARAM can change INST but cannot move the panel's preset cursor.
    if(live.active)for(const t of tracks){
      const cursor=3762+t*4;
      view(next).setUint16(cursor,view(bytes()).getUint16(cursor,true),true);
    }
    view(next).setUint32(3836,projectHash(next),true);
    if(equal(next,bytes())){
      if(dragging&&!drag)render();
      return;
    }
    projectFormat(next);
    if(!dragging||dragging!==drag)draft.history.push(bytes());
    if(draft.history.length>64)draft.history.shift();
    update(next,true,drag);
  }
  function stop(){
    if(!engine)return;
    closeEngine(engine);
    engine=null;original=false;
    markPlayback([]);transport();inspector();
  }
  function play(){
    player.pause();
    engine={options:{page:pageOnly.checked?start():-1,loop:loop.checked}};
    transport();
    startEngine(engine,hearing,engine.options,.8,({steps,ended})=>{
      if(ended)stop();
      else markPlayback(steps);
    },()=>{
      stop();
      $('draftHint').textContent=local('Could not play this project. Check the file or try Chrome or Edge.','无法试听。请检查工程文件，或使用 Chrome 或 Edge。','無法試聽。請檢查專案檔案，或使用 Chrome 或 Edge。');
    });
  }
  loop.onchange=()=>{
    if(!engine)return;
    engine.options.loop=loop.checked;
    engine.node?.port.postMessage({loop:loop.checked});
  };
  pageOnly.onchange=()=>{
    if(!engine)return;
    closeEngine(engine);
    markPlayback([]);
    play();
  };
  songMenu.onchange=()=>select(library[Number(songMenu.value)]);
  grid.onclick=e=>{
    const cell=e.target.closest('button');
    if(!cell)return;
    track=Number(cell.dataset.track);
    step=Math.min(length(track)-1,Number(cell.dataset.step??step));
    part=0;
    if(live.active)edit(b=>b[62]=track);
    sequence();inspector();
    grid.querySelector('button[data-track="'+track+'"]'+(cell.classList.contains('lane')?'.lane':'[data-step="'+step+'"]')).focus({preventScroll:true});
  };
  pages.onclick=e=>{
    const page=e.target.closest('button');
    if(!page)return;
    step=Number(page.dataset.start);part=0;
    if(step>=length(track))track=tracks.find(t=>length(t)>step);
    if(live.active)edit(b=>b[62]=track);
    sequence();inspector();
    if(pageOnly.checked)pageOnly.onchange();
    pages.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  };
  bpm.onchange=()=>{
    if(!bpm.validity.valid){bpm.value=view(bytes()).getUint16(8,true);return;}
    edit(b=>view(b).setUint16(8,bpm.valueAsNumber,true));
  };
  instrument.onchange=()=>edit(b=>{
    const id=Number(instrument.value);
    for(const pos of [3760,3762])view(b).setUint16(pos+4*track,id,true);
  });
  mute.onclick=()=>edit(b=>b[base(track)+40]=muted(track)?64:65);
  voice.onchange=()=>{part=Number(voice.value);inspector();};
  note.onchange=()=>edit((b,pos)=>{
    // Keep nudge bits in the pitches, ratchets in velocity/chance and all motion records.
    const flags=b[pos+4]&96;
    if(note.value==='rest'||note.value==='tie'){
      b[pos+4]=flags|(note.value==='tie'?8:16);
    }else{
      b[pos+part]=(b[pos+part]&128)|Number(note.value);
      b[pos+4]=flags|(kind(pos)?1:count(pos)||1);
    }
  });
  function adjustPitch(delta){
    note.value=Number.isFinite(Number(note.value))?Number(note.value)+delta:60;
    note.onchange();
  }
  down.onclick=()=>adjustPitch(-1);
  up.onclick=()=>adjustPitch(1);
  velocity.oninput=()=>{
    $('draftValue').value=velocity.value;
    if(live.active)setVelocity(velocity);
  };
  velocity.onchange=()=>setVelocity(null);
  const setVelocity=drag=>edit((b,pos)=>{
    b[pos+4]&=~32; // An accent overrides the stored velocity.
    b[pos+5]=(b[pos+5]&128)|Number(velocity.value);
  },drag);
  $('draftUndo').onclick=()=>update(draft.history.pop());
  $('draftReset').onclick=()=>edit(b=>b.set(draft.source));
  $('draftPlay').onclick=()=>engine?stop():play();
  $('draftCompare').onclick=()=>{
    if(busy)return;
    const previous=hearing();
    original=!original;
    if(original&&pageOnly.checked&&tracks.some(t=>draft.source[base(t)+29]-64<=start()||
      [29,30].some(i=>draft.source[base(t)+i]!==draft.source[base(0)+i])))pageOnly.checked=false;
    if(engine)audition(previous);
    else play();
    transport();inspector();
  };
  function copy(){
    const lead=model(0);
    return {...song,title:song.title+local(' (draft)','（草稿）'),zhInst:lead?.zh,bytes:bytes()};
  }
  $('draftSave').onclick=()=>downloadSong(copy());
  $('draftInstall').onclick=()=>task(()=>installSong(copy()));
  // A WATCH refresh must not replace a partially typed number or name.
  const form=$('studio');
  let typing=null;
  form.addEventListener('input',e=>{
    if(e.target.matches('input[type=number],input[type=text]'))typing=e.target;
  });
  form.addEventListener('focusout',()=>typing=null);
  return {select,render,stop,bytes,receive,get editing(){
    return !!dragging||typing===document.activeElement;
  }};
}
