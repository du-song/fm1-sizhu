// SPDX-License-Identifier: GPL-3.0-only
// Both banks load only the sound. Firmware param_kept() supplies the mask.
function createPresets({state,edit,render,select,button,field,hint}){
  const storageKey='sizhu.studio.presets.v1';
  const {factory,engines}=catalogData.panel;
  const {base,instrument,engine}=Project;
  const sz=catalogData.engine.engine_id;
  const slots=catalogData.engine.slots;
  let bank='factory',choice=null,selected=0,usb=null,localBank=[],unavailable=false;
  const code=i=>'U'+String(i+1).padStart(2,'0');
  const favorite=x=>x?'★ ':'';
  const modelName=id=>{
    const m=models.find(m=>m.id===id);
    return m?local(m.en,m.zh):'?';
  };
  const soundName=row=>row.instrumentId?modelName(row.instrumentId):engines[row.engineId].name;
  function readLocal(){
    const data=JSON.parse(localStorage.getItem(storageKey)||'[]');
    requireOK(Array.isArray(data)&&data.every(x=>typeof x?.name==='string'&&(slots.includes(x.instrumentId)||!x.instrumentId&&engines[x.engineId])&&x.values),
      local('Invalid browser preset library.','浏览器音色库格式有误。','瀏覽器音色庫格式有誤。'));
    return data;
  }
  try{localBank=readLocal();}catch{unavailable=true;}
  function saveLocal(rows){
    requireOK(JSON.stringify(readLocal())===JSON.stringify(localBank),local('Presets changed in another tab. Reload before saving.','其它标签页已修改音色库，请刷新后保存。','其他分頁已修改音色庫，請重新整理後再儲存。'));
    localStorage.setItem(storageKey,JSON.stringify(rows));
    localBank=rows;
  }
  function sound(b,t){
    const id=instrument(b,t),defs=controls.forModel(id),engineId=engine(b,t);
    const values={},mask=id?factory[id]:engines[engineId].defaults;
    mask.forEach((v,i)=>{if(v!==null&&(!id||i!==106))values[defs[i].key]=b[base(t)+i]-64;});
    if(id)return {instrumentId:id,values};
    return {engineId,slot:b[base(t)+115],values,...(engineId===12?{patch:to64(Project.patch(b,t))}:{})};
  }
  function apply(sound){
    const {track:t,b}=state();
    requireOK(sound.id===engine(b,t),local('Choose the matching engine first.','请先选择相应引擎。','請先選擇對應的引擎。'));
    edit(next=>Project.applySound(next,t,sound));
  }
  function loadLocal(row){
    const values=controls.forModel(row.instrumentId).map(d=>row.values[d.key]);
    apply({id:row.instrumentId?sz:row.engineId,slot:row.instrumentId||row.slot,values,patch:row.patch});
  }
  async function nameDialog(name,deviceSlot=false,replace=false){
    const intro=deviceSlot?local('Saving stops playback. The FM-1 also stores a 16-step phrase with the sound.',
      '保存时真机会停止播放，并随音色保存前 16 步的简化乐句。',
      '儲存時實機會停止播放，並隨音色儲存前 16 步的簡化樂句。'):local('Stored in this browser on this site.','保存在当前浏览器的本站数据中。','儲存在此瀏覽器的本站資料中。');
    const ok=await ask(replace?local('Replace '+name+'?','覆盖 '+name+'？','覆寫 '+name+'？'):local('Save sound','保存音色','儲存音色'),
      '<p>'+intro+'</p><label>'+local('Name','名称','名稱')+'<input id="soundName" maxlength="'+(deviceSlot?12:40)+'" value="'+esc(name)+'"></label>'+
      (deviceSlot?'<small>'+local('1–12 printable ASCII characters','1–12 个可打印 ASCII 字符','1–12 個可列印 ASCII 字元')+'</small>':''),
      replace?local('Replace','覆盖','覆寫'):local('Save','保存','儲存'),()=>{
        const el=$('soundName');
        el.oninput=()=>$('accept').disabled=!el.value.trim()||(deviceSlot&&!/^[ -~]{1,12}$/.test(el.value));
        el.oninput();
      });
    return ok?$('soundName').value.trim():null;
  }
  function manage(fn){
    return ()=>task(async()=>{await fn();render();},true);
  }
  function browserBank(b,t){
    if(unavailable)return hint(local('Browser storage is unavailable.','浏览器存储不可用。','無法使用瀏覽器儲存空間。'));
    const selectedRow=localBank[selected];
    const save=replace=>manage(async()=>{
      const data=sound(b,t);
      const name=await nameDialog(replace?selectedRow.name:soundName(data),false,replace);
      if(!name)return;
      const rows=localBank.slice(),at=replace?selected:rows.length;
      rows[at]={...data,name,favorite:replace&&!!selectedRow.favorite};
      saveLocal(rows);selected=at;
    });
    let html=button('saveLocal',local('Save as new','另存音色'),save(false));
    if(!selectedRow)return html+hint(local('Save a sound to reuse it in another sketch.','保存当前音色，即可在其它草稿中使用。','儲存目前的音色，即可在其他草稿中使用。'));
    const options=localBank.map((x,i)=>[i,favorite(x.favorite)+x.name+' · '+soundName(x)]);
    const matching=(selectedRow.instrumentId?sz:selectedRow.engineId)===engine(b,t);
    if(!matching)html+=hint(local('Choose the matching engine to apply this sound.','请切换到相应引擎后载入音色。','請切換到對應的引擎後載入音色。'));
    return field(local('Saved in this browser','浏览器音色','瀏覽器音色'),select('localSound',selected,options,v=>{selected=Number(v);render();}))+
      '<div class="scope">'+button('useLocal',local('Apply','载入','載入'),()=>loadLocal(selectedRow),undefined,!matching)+html+
      button('replaceLocal',local('Overwrite','覆盖','覆寫'),save(true))+
      button('starLocal',local('Favorite','收藏'),()=>{saveLocal(localBank.map(x=>x===selectedRow?{...x,favorite:!x.favorite}:x));render();},!!selectedRow.favorite)+
      button('deleteLocal',local('Delete','删除','刪除'),manage(async()=>{
        if(await ask(local('Delete this browser preset?','删除这个浏览器音色？','刪除這個瀏覽器音色？'),'<p>'+esc(selectedRow.name)+'</p>',local('Delete','删除','刪除'))){
          saveLocal(localBank.filter(x=>x!==selectedRow));selected=0;
        }
      }))+'</div>';
  }

  const check=ok=>requireOK(ok,local('Unexpected FM-1 preset reply. Refresh the list.','真机预设回复异常，请刷新列表。','實機回傳的預設音色資料異常，請重新讀取列表。'));
  async function listUSB(){
    const d=device,rows=[];
    await verifyEditor(d);
    for(const start of [0,16]){
      const a=await d.request(16,[start,16]);
      check(a[0]===start&&a[1]===16&&a[2]===32);
      let p=3;
      for(let i=0;i<16;i++){
        const used=a[p++],engine=a[p++],end=a.indexOf(0,p);
        check(used<=1&&end>=p&&end-p<=12);
        rows.push({used,engine,name:bytesText(a.slice(p,end))});p=end+1;
      }
      check(a.length===p+16);
    }
    const stars=await d.request(37,[16,...v14(0),32]);
    check(stars.length===37&&equal(stars.slice(0,5),[0,16,...v14(0),32]));
    rows.forEach((row,i)=>row.favorite=!!stars[i+5]);
    check(device===d);
    usb={d,rows,index:usb?.d===d?usb.index:0};
  }
  async function readUSB(d,i,row){
    const a=await d.request(17,[i]);
    const end=a.indexOf(0,3);
    check(a[0]===i&&a[1]===row.used&&a[2]===row.engine&&end>=3&&end<=15&&
      bytesText(a.slice(3,end))===row.name&&a.length===end+1+228+34&&a.at(-2)===0);
    return a;
  }
  // UP_PUT uses the firmware's local INST index, never the permanent ID.
  function pack(b,t,i,name,category){
    const out=[i,sz,...new TextEncoder().encode(name),0];
    for(let k=0;k<114;k++)out.push(...v14(k===106?slots.indexOf(instrument(b,t)):b[base(t)+k]-64));
    for(let s=0;s<16;s++){
      const a=Project.readStep(b,Project.offset(t,s));
      const note=a.type==='note'?a.notes[0]||0:0;
      out.push(note,a.type==='tie'?4:note?Number(a.accent)+2*a.slide+8*(a.ratchet-1):0);
    }
    return [...out,...Array(17).fill(0),category];
  }
  function deviceBank(b,t){
    if(!device?.studio)return hint(local('Connect a supported SiZhu FM-1 to manage its user sounds.','连接支持的丝竹 FM-1 后可管理机身用户音色。','連接支援的絲竹 FM-1 後，即可管理機身的使用者音色。'));
    const refresh=button('listUSB',local('Read 32 slots','读取 32 个槽位','讀取 32 個槽位'),manage(listUSB));
    if(usb?.d!==device)return refresh;
    const {d,index:i,rows}=usb,row=rows[i];
    const picker=field(local('FM-1 user presets','真机用户预设','實機使用者預設音色'),select('usbSound',i,rows.map((x,k)=>code(k)+' · '+
      (x.used?favorite(x.favorite)+x.name+(x.engine===sz?'':local(' (other engine)','（其它引擎）','（其他引擎）')):tr('Empty'))),v=>{usb.index=Number(v);render();}));
    if(row.used&&row.engine!==sz)return picker+'<div class="scope">'+refresh+'</div>'+hint(local('Other engines are read-only.','其它引擎的预设仅供查看。','其他引擎的預設音色僅供檢視。'));
    const write=erase=>manage(async()=>{
      if(!erase)requireOK(d.instruments.has(instrument(b,t)),missingInstrument());
      const before=await readUSB(d,i,row);
      const name=erase?null:await nameDialog(row.used?row.name:catalogData.panel.names[slots.indexOf(instrument(b,t))],true,row.used);
      if(erase?!await ask(local('Erase '+code(i)+'?','清除 '+code(i)+'？'),'<p>'+esc(row.name)+local(' will be permanently erased. Playback stops.',' 将永久删除，播放会停止。',' 將永久刪除，播放會停止。')+'</p>',local('Erase','清除')):!name)return;
      check(device===d&&equal(before,await readUSB(d,i,row)));
      const data=erase?[i]:pack(b,t,i,name,before.at(-1));
      const result=await d.request(erase?21:18,data);
      check(equal(result,[i,0]));
      await listUSB();
      const after=await readUSB(d,i,usb.rows[i]);
      if(erase)check(!after[1]);
      else check(after[1]&&equal(after.slice(2,-2),data.slice(1,-18)));
      notice(()=>local('Verified '+code(i)+' on FM-1.','真机 '+code(i)+' 已回读验证。','實機 '+code(i)+' 已讀回並通過驗證。'));
    });
    return picker+'<div class="scope">'+button('useUSB',local('Apply','载入','載入'),manage(async()=>{
      const a=await readUSB(d,i,row),start=a.indexOf(0,3)+1;
      const values=Array.from({length:114},(_,k)=>read14(a,start+2*k));
      values[106]=slots[values[106]];
      apply({id:sz,slot:values[106],values});
    }),undefined,!row.used)+button('storeUSB',local('Save to ','保存到 ','儲存到 ')+code(i),write(false))+
    button('starUSB',local('Favorite','收藏'),manage(async()=>{
      await readUSB(d,i,row);
      const args=[16,...v14(i),Number(!row.favorite)];
      const a=await d.request(38,args);
      check([0,3,4].includes(a[0])&&equal(a.slice(1),args));
      await listUSB();
      check(usb.rows[i].favorite!==row.favorite);
      if(a[0])notice(a[0]===4?local('Favorite queued until Stop.','停止播放后将保存收藏。','停止播放後將儲存收藏。'):local('Favorite is in RAM only.','收藏仅在内存中生效。','收藏僅在記憶體中生效。'),a[0]===3);
    }),row.favorite,!row.used)+button('eraseUSB',local('Erase','清除'),write(true),undefined,!row.used)+refresh+'</div>';
  }
  function html(b,t){
    const id=instrument(b,t),eid=engine(b,t),group=engines[eid];
    if(!id&&!group)return hint(local('Choose an engine above to replace this legacy sound.','请先选择引擎以替换旧版音色。','請先選擇引擎以取代舊版音色。'));
    const name=id?modelName(id):group.name;
    if(!id&&live.active)return hint(local('End sync to load a sound.','请结束同步后再载入音色。','請結束同步後再載入音色。'));
    const tabs=[['factory',local('Factory','出厂','出廠')],['local',local('Browser','浏览器','瀏覽器')]];
    if(id)tabs.push(['usb','FM-1']);
    if(!id&&bank==='usb')bank='factory';
    const top='<div class="scope"><strong>T'+(t+1)+' · '+esc(name)+'</strong>'+tabs.map(([key,text])=>
      button('bank-'+key,text,()=>{bank=key;choice=null;selected=0;render();},bank===key)).join('')+'</div>'+
      hint(local('Loading a sound keeps the notes, pattern, mix and automation.','载入音色保留音符、节奏、音量、声像、静音和自动化。','載入音色保留音符、節奏、音量、聲相、靜音和自動化。'));
    if(bank==='local')return top+browserBank(b,t);
    if(bank==='usb')return top+deviceBank(b,t);
    const options=id?live.models.map(m=>[m.id,modelName(m.id)+' · '+m.id]):group.presets.map(p=>[p.slot,p.name]);
    const slot=id||group.presets.find(p=>p.slot===b[base(t)+115])?.slot||options[0][0];
    if(choice?.eid!==eid||choice.track!==t)choice=null;
    return top+field(local('Factory sound','出厂音色','出廠音色'),select('factorySound',choice?.slot??slot,
      options,v=>choice={eid,track:t,slot:Number(v)}))+
      '<div class="scope">'+button('useFactory',local('Apply sound','载入音色','載入音色'),()=>apply(Project.factorySound(eid,choice?.slot??slot)))+
      button('restoreFactory',local('Restore defaults','恢复出厂音色','還原出廠音色'),()=>{choice=null;apply(Project.factorySound(eid,slot));render();})+'</div>';
  }
  return {html};
}
