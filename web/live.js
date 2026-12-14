// SPDX-License-Identifier: GPL-3.0-only
// SZ47 editor wire values use local engine ordinals and signed, biased 14-bit values.
const v14=x=>[(x+8192)&127,(x+8192)>>7];
const read14=(a,i)=>(a[i]|a[i+1]<<7)-8192;
async function verifyEditor(d){
  const {names}=catalogData.panel;
  const check=ok=>requireOK(ok,local('Incompatible FM-1 instrument table.','真机乐器表不兼容。','實機樂器表不相容。'));
  check(d?.studio&&device===d);
  if(d.verified)return;
  const a=await d.request(10,[15]);
  check(a[0]===15&&a[1]===names.length);
  let p=2;
  for(const name of names){
    const end=a.indexOf(0,p);
    check(end>=p&&bytesText(a.slice(p,end))===name);
    p=end+1;
  }
  d.verified=true;
}

const live=(()=>{
  const {base,view,offset,instrument,conditions}=Project;
  const {slots}=catalogData.engine;
  const globals=[0,1,2,3,4,5,6,7,8,9,10,11,14,24];
  const tracks=[0,1,2,3];
  const globalValue=(b,k)=>k===14&&(b[3311]&128)?5:view(b).getInt16(8+2*k,true);
  const channel=x=>x==='omni'?16:x==='off'?17:x-1;
  const check=ok=>requireOK(ok,local('Sync interrupted. Check the FM-1 and restart sync.',
    '同步中断，请核对真机后重新开启同步。',
    '同步中斷，請檢查實機後重新開始同步。'));
  const stepTypes=['note','tie','rest'];
  let session=null;
  function paint(){
    $('liveBar').hidden=!device?.studio;
    $('liveSync').setAttribute('aria-pressed',!!session);
    $('liveSync').textContent=session?local('End sync','结束同步','結束同步'):local('Sync with FM-1','与真机同步','與實機同步');
    $('liveHelp').textContent=session?
      local('Live · Edits affect the current FM-1 project. Switching drafts ends sync.',
        '双向同步中 · 编辑会立即改变真机当前工程。切换草稿即结束同步。',
        '雙向同步中 · 編輯會立即改變實機目前的專案。切換草稿即會結束同步。'):
      local('Start a new draft from the current FM-1 project.','从真机当前工程新建独立草稿。','以實機目前的專案建立一份獨立草稿。');
  }
  function stepData(b,t,i){
    const p=offset(t,i),s=Project.readStep(b,p);
    return [s.notes.length,...b.slice(p,p+4).map(v=>v&127),stepTypes.indexOf(s.type),
      Number(s.accent)+2*s.slide,s.velocity,s.drumHits&127,s.drumAccents&127,
      (s.drumHits>>7)|((s.drumAccents>>7)<<1),typeof s.chance==='number'?s.chance:100,
      s.ratchet,s.nudge+8,conditions.indexOf(s.chance)+1];
  }
  function readStep(b,t,i,a){
    check(a.length===17&&a[0]===t&&a[1]===i&&a[2]<=4&&a[16]<=conditions.length);
    Project.writeStep(b,offset(t,i),{type:stepTypes[a[7]],notes:a.slice(3,3+a[2]),unusedNotes:a.slice(3+a[2],7),
      accent:!!(a[8]&1),slide:!!(a[8]&2),velocity:a[9],drumHits:a[10]|((a[12]&1)<<7),
      drumAccents:a[11]|((a[12]&2)<<6),chance:a[16]?conditions[a[16]-1]:a[13],ratchet:a[14],nudge:a[15]-8});
  }
  const eventKey=e=>(e.track*64+e.step)*128+e.param;
  const events=b=>new Map(Project.events(b).map(e=>[eventKey(e),e]));
  const sameEvent=(x,y)=>x?.value===y.value&&x.lock===y.lock;
  async function sendMotion(request,prev,b){
    const before=events(prev),after=events(b);
    let mask=b[2921]^prev[2921];
    async function motion(t,...args){
      const a=await request(64,[t,...args]);
      check(a[0]===t&&!a[1]);
      mask|=1<<t;
    }
    for(const [key,e] of before)if(!after.has(key))await motion(e.track,4,e.step,e.param);
    for(const [key,e] of after)if(!sameEvent(before.get(key),e)){
      const value=e.param===106&&instrument(b,e.track)?slots.indexOf(e.value):e.value;
      await motion(e.track,e.lock?5:3,e.step,e.param,...v14(value));
    }
    for(const t of tracks)if(mask>>t&1)await motion(t,1,b[2921]>>t&1);
  }
  function readMotion(b,t,a){
    const n=a[3]+128*a[4];
    check(a[0]===t&&!a[1]&&a[2]<=1&&n<=128&&a.length===7+n*5);
    b[2921]=(b[2921]&~(1<<t))|(a[2]<<t);
    const old=events(b),rows=[];
    for(let i=0;i<n;i++){
      const p=7+i*4,param=a[p+1],v=read14(a,p+2);
      rows.push({track:t,step:a[p],param,value:param===106&&instrument(b,t)?slots[v]:v,lock:!!a[7+4*n+i]});
    }
    const others=[...old.values()].filter(e=>e.track!==t);
    if(others.length+n!==old.size||rows.some(e=>!sameEvent(old.get(eventKey(e)),e)))
      Project.writeEvents(b,others.concat(rows));
  }
  const chain=b=>[b[2836],...b.slice(2840,2840+5*b[2836])];
  function readChain(b,a,op){
    check(a[0]===op&&!a[1]&&a[2]<=16&&a.length===6+5*a[2]);
    requireOK(!a[3],local('Stop Song playback and restart sync.','请停止播放歌曲链后重新开启同步。','請停止歌曲鏈播放後重新開始同步。'));
    b[2836]=a[2];b.set(a.slice(6),2840);
  }
  async function send(request,prev,b){
    const echo=async(cmd,args)=>check(equal(await request(cmd,args),args));
    if(prev[62]!==b[62])check((await request(27,[b[62]]))[0]===b[62]);
    for(const k of globals)if(globalValue(prev,k)!==globalValue(b,k))
      await echo(3,[1,k,...v14(globalValue(b,k))]);
    const channels=Project.midi(b),old=Project.midi(prev);
    for(const t of tracks){
      if(channels[t]!==old[t]){
        const args=[26+t,...v14(channel(channels[t]))];
        check(equal(await request(73,args),[0,...args]));
      }
      const p=base(t);
      if(instrument(prev,t)!==instrument(b,t))await echo(31,[t,106,...v14(slots.indexOf(instrument(b,t)))]);
      for(let k=0;k<114;k++)if(b[p+k]!==prev[p+k])await echo(31,[t,k,...v14(b[p+k]-64)]);
      for(let i=0;i<64;i++){
        const pos=offset(t,i);
        if(!equal(b.subarray(pos,pos+9),prev.subarray(pos,pos+9)))await echo(30,[t,i,...stepData(b,t,i)]);
      }
    }
    await sendMotion(request,prev,b);
    if(!equal(chain(prev),chain(b))){
      const a=await request(33,[5,...chain(b)]);
      check(a[0]===5&&!a[1]&&equal([a[2],...a.slice(6)],chain(b)));
    }
  }
  // WATCH reports sounding values, including playback modulation. Read the
  // motion base instead, so a sounding lock cannot become a track default.
  async function readTrack(request,b,t){
    const a=await request(29,[t]),p=base(t);
    check(a.length===231&&a[0]===t&&a[1]===b[p+114]);
    for(let k=0;k<114;k++){
      const v=read14(a,3+2*k);
      if(k===106&&a[1]===15){
        check(slots[v]&&slots[a[2]]);
        view(b).setUint16(3760+t*4,slots[v],true);
        view(b).setUint16(3762+t*4,slots[a[2]],true);
      }else{
        check(v>=-64&&v<=127);
        b[p+k]=v+64;
      }
    }
    if(a[1]!==15)b[p+115]=a[2];
  }
  async function readGlobals(request,b,channels){
    const a=await request(4,[]);
    check(a.length===2+2*(114+27));
    const midi=Project.midi(b);
    if(channels)for(const t of tracks){
      const x=await request(72,[26+t]),v=read14(x,3);
      check(x.length>=9&&x[0]===26+t&&x[1]===26+t&&v>=0&&v<=17);
      midi[t]=v===17?'off':v===16?'omni':v+1;
    }
    for(const k of globals){
      const v=read14(a,230+2*k);
      if(k===14)Project.setMidi(b,v,midi);
      else view(b).setInt16(8+2*k,v,true);
    }
  }
  async function receive(request,b,dirty){
    if(dirty.has('reload')){
      const a=await request(27,[]);
      check(a[0]<4&&a[1]===4);
      const same=a[0]===b[62];
      b[62]=a[0];
      // A preset or pattern load can change steps without individual pushes.
      for(const t of same?tracks:[a[0]]){
        dirty.add(t);
        for(let i=0;i<64;i++)dirty.add(4+64*t+i);
      }
      dirty.add('poll');
    }
    if(dirty.has('poll')){
      check(equal(await request(22,[3]),[3]));
      readChain(b,await request(33,[4]),4);
    }
    if(dirty.has('global')||dirty.has('poll'))await readGlobals(request,b,dirty.has('poll'));
    for(const t of tracks){
      if(dirty.has(t)||dirty.has('poll'))await readTrack(request,b,t);
      if(dirty.has('poll'))readMotion(b,t,await request(64,[t,8]));
    }
    for(const k of dirty)if(typeof k==='number'&&k>=4){
      const t=(k-4)>>6,i=(k-4)&63;
      readStep(b,t,i,await request(30,[t,i]));
    }
  }
  function schedule(s){
    if(s.running||s.timer||s.ending||session!==s)return;
    s.timer=setTimeout(()=>{
      if(!s.before&&studio.editing){
        s.timer=null;
        schedule(s);
      }else s.work=flush(s);
    },24);
  }
  async function flush(s){
    s.timer=null;
    if(session!==s)return;
    s.running=true;
    const request=(cmd,args)=>{check(session===s);return s.d.request(cmd,args);};
    try{
      if(s.before){
        const prev=s.before;s.before=null;
        await send(request,prev,s.next);
      }else if(s.dirty.size){
        const todo=s.dirty;s.dirty=new Set();
        const b=studio.bytes().slice();
        await receive(request,b,todo);
        if(session!==s)return;
        // A local edit in flight wins. Re-read pending panel changes after it.
        if(s.before||studio.editing)for(const k of todo)s.dirty.add(k);
        else studio.receive(b);
      }
    }catch(e){
      if(session===s){
        stop();
        notice(local('Sync stopped. ','已停止同步。')+errorText(e),true);
      }
    }finally{
      s.running=false;
      if(s.before||s.dirty.size)schedule(s);
    }
  }
  function change(prev,b){
    const s=session;
    s.before??=prev;s.next=b;
    s.track=b[62];
    schedule(s);
  }
  async function stop(drain=false){
    const s=session;
    if(!s)return;
    if(drain){
      s.ending=true;
      clearTimeout(s.timer);
      await s.work;
      if(session!==s)return;
      if(s.before)await flush(s);
      if(session!==s)return;
    }
    session=null;
    clearTimeout(s.timer);clearInterval(s.interval);s.d.push=null;
    paint();studio.render();
    await s.d.request(22,[0],1000).catch(()=>{});
    return true;
  }
  async function toggle(){
    if(session){
      if(await stop(true))notice(local('Sync ended. Draft retained.','已结束同步，草稿已保留。','已結束同步，草稿已保留。'));
      return;
    }
    const d=device;
    if(!await ask(local('Start two-way sync?','开启双向同步？','開啟雙向同步？'),'<p>'+local(
      'Playback stops. A new draft opens from the FM-1. Edits change the current project immediately and may autosave. Slots A–D stay untouched.',
      '将停止播放，从真机新建一份草稿。编辑会立即改变真机当前工程，真机可能自动保存。不会覆盖 A–D 槽位。',
      '將停止播放，並從實機建立一份新草稿。編輯會立即改變實機目前的專案，實機可能自動儲存。A–D 槽位不受影響。')+'</p>',local('Start sync','开启同步','開啟同步')))return;
    await verifyEditor(d);
    const s={d,dirty:new Set()};
    const push=(cmd,a)=>{
      if(cmd===23)s.dirty.add(a[0]?'global':s.track);
      else if(cmd===24){s.track=a[2];s.dirty.add('reload');}
      else if(cmd===26&&a[1]<4&&a[0]<64)s.dirty.add(4+64*a[1]+a[0]);
      else if(cmd===32&&a[0]<4)s.dirty.add(a[0]);
      else return;
      schedule(s);
    };
    d.push=push;
    try{
      check(equal(await d.request(22,[3]),[3]));
      const bytes=await getObject(d,(await listObjects(d))[0]);
      projectFormat(bytes);
      check(device===d&&activeView==='projects'&&bytes[62]<4);
      // Finish the initial reconciliation before unlocking the form. This
      // also catches changes received during a multi-packet backup read.
      const initial=s.dirty;
      s.dirty=new Set();
      initial.add('poll');
      await receive(d.request,bytes,initial);
      view(bytes).setUint32(3836,projectHash(bytes),true);
      projectFormat(bytes);
      check(device===d&&activeView==='projects');
      const title=projectName(bytes),trackIds=tracks.map(t=>instrument(bytes,t));
      const number=1+library.filter(s=>s.snapshot).length;
      const song={title,en:'FM-1 #'+number+' · '+title,inst:'FM-1',trackIds,bpm:globalValue(bytes,0),group:'Imported',
        id:library.length,bytes,snapshot:true,slot:0,firmware:d.version};
      library.push(song);studio.select(song,true);draw();
      s.track=bytes[62];session=s;studio.render();paint();
      const poll=()=>{
        s.dirty.add('poll');schedule(s);
        if(studio.editing&&!s.running&&!s.ending)d.request(22,[3]).catch(()=>{if(session===s)stop();});
      };
      s.interval=setInterval(poll,1000);
      if(s.dirty.size)schedule(s);
      notice();
    }catch(e){
      d.push=null;await d.request(22,[0],1000).catch(()=>{});throw e;
    }
  }
  return {toggle,stop,change,paint,get active(){return !!session;}};
})();
