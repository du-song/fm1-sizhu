// SPDX-License-Identifier: AGPL-3.0-only
// Mirror front panel inputs. The firmware selects voices, plays, replies, advances and packs each take.
function makeListening(){
 const r=riverUI,keyboard='asdfghjkl;',held=new Map(),rows=[],knobs=[],keys=[],historyKey='liushang.listen.recent.v1',savedKey='liushang.listen.saved.v1'
 let scanned=null,chapter=-1,bar=-1,reply='',pending=-1
 const playbackKey='liushang.listen.playback'
 const modeHints=['循环播放这一版演绎。','保留主题和配器，每遍重新演绎。','依次切换主题，最后一首之后回到第一首。']
 const readMode=value=>['0','1','2'].includes(value)?Number(value):1
 let playback=1
 try{playback=readMode(window.localStorage.getItem(playbackKey))}catch{}
 function paintMode(){
  $('way').value=String(playback)
  set($('wayHint'),modeHints[playback])
  const ambient=current.state[12]
  set($('expressSummary'),r.modes[playback]+' · '+current.bpm+' BPM'+(ambient?' · '+r.amb[ambient]:''))
 }
 function applyMode(mode){
  if(song){
   const steps=(mode-song.device.status(45)+r.modes.length)%r.modes.length
   for(let i=0;i<steps;i++)tap(song,9)
  }
  playback=mode
  paintMode()
 }
 const seedName=n=>n.toString(36).toUpperCase().padStart(7,'0')
 const option=(val,text)=>'<option value="'+val+'">'+text+'</option>'
 const btn=(root,label,cls,callback)=>{
  const el=document.createElement('button');el.type='button';el.className=cls;el.textContent=label;root.append(el)
  if(callback)el.onclick=()=>guard(callback)
  return el
 }
 function set(el,text){if(el.textContent!==siteText(String(text)))el.textContent=text}
 function read(type,k){
  try{const a=JSON.parse(window[type].getItem(k)||'[]');return Array.isArray(a)?a.filter(t=>typeof t==='string'&&decodeToken(t).take):[]}catch{return []}
 }
 function save(type,k,val){
  try{window[type].setItem(k,JSON.stringify(val))}catch{if(k===savedKey)warn('浏览器未允许本地存储。请复制链接保存这一版。')}
 }
 let recent=read('sessionStorage',historyKey).slice(0,10),shelf=read('localStorage',savedKey).slice(0,50)
 function remember(t){
  if(recent[0]===t)return
  recent.unshift(t);recent.length=Math.min(recent.length,10)
  save('sessionStorage',historyKey,recent)
 }
 const tap=(s,k,kind=1)=>{s.input([kind,k,1]);s.input([kind,k,0])}
 function turn(s,i,n){
  while(n){const step=Math.max(-64,Math.min(64,n));s.input([0,i,step]);n-=step}
 }
 function change(action){
  const player=ensureSong()
  action(player)
  current=snapshotTake(player.device)
  paintTake()
 }
 function moved(index,kind,dest){
  const prev=current.state[(kind===1?24:15)+index]
  const step=dest===0?-64:dest===(kind===1?127:100)?64:Math.round((dest-prev)/2)
  if(!step&&dest!==prev){paint();return}
  change(s=>{if(kind)tap(s,4);turn(s,index+3,step);if(kind)tap(s,5)})
 }
 function regen(){
  const player=ensureSong()
  tap(player,11)
  loadTake(snapshotTake(player.device),true)
 }
 function loaded(scan){
  if(scan)scanned=current.hash
  bar=chapter=pending=-1;reply=''
  observe(current.state)
 }
 function seek(i){
  const s=ensureSong()
  if(channel!=='ls'&&(s.device.status(0)&1024))tap(s,10)
  tap(s,r.black[i],2)
  if(channel==='ls'){
   pending=pending===i?-1:i

  }else{
   pending=-1
   updateTime(r.cuts[i]/r.cuts.at(-1)*100)
   observe(Array.from({length:29},(_,j)=>s.device.status(j)));drawInk()
  }
  markChapter()
 }
 const stages=r.stages.map((name,i)=>{
  const el=btn($('chapters'),name,'stage',()=>seek(i))
  el.style.setProperty('--span',String(r.cuts[i+1]-r.cuts[i]))
  el.title=name+' · 第 '+(r.cuts[i]+1)+'–'+r.cuts[i+1]+' 句'
  el.setAttribute('aria-label','转到'+name+'，第 '+(r.cuts[i]+1)+' 句开始')
  return el
 })
 function markChapter(){
  const hint=$('stageHint')
  set(hint,pending>=0?'下一句转入「'+r.stages[pending]+'」· 再点取消':channel==='ls'?'点段名，下一句切换':'点段名跳转')
  hint.classList.toggle('waiting',pending>=0)
  stages.forEach((el,i)=>{
   el.setAttribute('aria-current',chapter===i?'step':'false')
   el.classList.toggle('waiting',pending===i)
   el.classList.toggle('done',i<chapter)
   if(pending===i)el.setAttribute('aria-description','已预选，再按取消')
   else el.removeAttribute('aria-description')
  })
 }
 let lastStep=-1
 function observe(s){
  const end=!!s[13],position=end?r.cuts.at(-1):s[3]+s[8]/Math.max(1,s[19])
  if(bar!==s[3]||end||s[8]<lastStep){
   bar=s[3];chapter=r.stages.reduce((j,_,i)=>bar>=r.cuts[i]?i:j,0)
   if(pending===chapter||end)pending=-1
   markChapter()
   set($('phrase'),end?'曲终':'第 '+(bar+1)+' 句 / '+r.cuts.at(-1)+' 句')
  }
  lastStep=s[8]
  stages.forEach((el,i)=>{
   const amount=Math.min(1,Math.max(0,(position-r.cuts[i])/(r.cuts[i+1]-r.cuts[i])))
   const width=(100*amount).toFixed(2)+'%'
   if(el.dataset.played!==width){el.dataset.played=width;el.style.setProperty('--played',width)}
  })
  const tip=s[10]?'流觞应答中':s[22]?'正在跟弹':current.state[43]?'弹两三个音，停一拍听应答':'跟着乐声自由弹奏'
  if(tip!==reply){reply=tip;set($('replyInfo'),tip)}
  keys.forEach((b,i)=>b.classList.toggle('sounding',!!(s[1]&(1<<r.white[i]))&&!!(s[22]||s[10])))
 }
 $('weave').innerHTML=r.styles.map((v,i)=>option(i,v)).join('')
 $('ambience').innerHTML=r.amb.map((v,i)=>option(i,v)).join('')
 $('weave').onchange=()=>guard(()=>change(s=>turn(s,1,+$('weave').value-current.pal)))
 const cycle=(el,key,idx)=>{$(el).onchange=()=>guard(()=>{
  const steps=(+$(el).value-current.state[idx]+4)%4
  change(s=>{for(let i=0;i<steps;i++)tap(s,key)})
 })}
 cycle('partCount',2,7);cycle('ambience',0,12)
 $('tempo').onchange=()=>guard(()=>{
  const bpm=Math.min(160,Math.max(40,Math.round(+$('tempo').value||current.bpm)))
  change(s=>turn(s,0,bpm-current.bpm))
 })
 $('answer').onchange=()=>guard(()=>change(s=>tap(s,1)))
 $('way').onchange=()=>guard(()=>{
  applyMode(readMode(String($('way').value)))
  try{window.localStorage.setItem(playbackKey,String(playback))}catch{warn('当前浏览器不允许保存，播放方式仅在本页生效。')}
 })
 window.addEventListener('storage',e=>{
  if(e.key===playbackKey||e.key===null)applyMode(readMode(e.newValue))
 })
 $('masterGain').oninput=()=>{if(song)song.input([3,0,+$('masterGain').value])}
 $('resetTake').onclick=()=>guard(()=>loadTake(makeTake(current.id,null,current.seed),channel==='ls'))
 $('previous').onclick=()=>guard(()=>{
  if(!recent.length)return
  const next=makeTake(0,recent[0]);recent.shift();save('sessionStorage',historyKey,recent)
  loadTake(next,true,false,false)
 })
 $('original').onclick=()=>guard(()=>loadTake(makeTake(0,scanned),true,true))
 $('browseThemes').onclick=()=>{
  const el=$('pieces');el.hidden=!el.hidden
  $('browseThemes').setAttribute('aria-expanded',String(!el.hidden))
 }
 function range(input,output,index,kind){
  input.oninput=()=>set(output,input.value+(kind?'':'%'))
  input.onchange=()=>guard(()=>moved(index,kind,+input.value))
 }
 for(let i=0;i<4;i++){
  const row=document.createElement('div'),name='第'+['一','二','三','四'][i]+'声部'
  row.className='voiceRow'
  row.innerHTML='<span aria-hidden="true">0'+(i+1)+'</span><select aria-label="'+name+'乐器"></select><input type="range" min="0" max="127" aria-label="'+name+'音量"><output></output><button type="button" aria-label="'+name+'静音" aria-pressed="false">静音</button>'
  $('parts').append(row)
  const [num,voice,vol,value,mute]=row.children
  rows.push({row,voice,vol,value,mute})
  voice.onchange=()=>guard(()=>{
   const group=r.options[current.pal][i],diff=group.indexOf(+voice.value)-group.indexOf(current.state[29+i])
   change(s=>{tap(s,4);tap(s,4);turn(s,3+i,diff);tap(s,5)})
  })
  mute.onclick=()=>guard(()=>change(s=>tap(s,r.black[5+i],2)))
  range(vol,value,i,1)
  const label=document.createElement('label');label.className='knobRow'
  label.innerHTML='<span>'+r.knobs[i]+'</span><input aria-label="'+r.knobs[i]+'" min="0" max="100" type="range"><output></output>'
  $('sliders').append(label)
  const [,slider,amount]=label.children
  knobs.push({slider,amount});range(slider,amount,i,0)
  slider.ondblclick=()=>guard(()=>moved(i,0,makeTake(current.id,null,current.seed).state[15+i]))
 }
 function paint(){
  const s=current.state
  $('weave').value=current.pal;$('partCount').value=s[7];$('tempo').value=current.bpm
  $('ambience').value=s[12];$('answer').checked=!!s[43]
  set($('keyVoice'),r.instruments[s[29]]+' · 第一声部')
  set($('versionNo'),'演绎编号  '+seedName(current.seed))
  paintMode()
  $('previous').disabled=!recent.length
  $('original').hidden=!scanned||scanned===current.hash
  rows.forEach(({row,voice,vol,value,mute},i)=>{
   const patch=s[29+i],list=r.options[current.pal][i],muted=!!(s[14]>>i&1)
   const choices=list
   row.hidden=i>=s[7]
   const key=choices.join(',')
   if(voice.dataset.list!==key){
    voice.innerHTML=choices.map(v=>option(v,r.instruments[v])).join('');voice.dataset.list=key
   }
   voice.value=patch;vol.value=s[24+i];set(value,vol.value)
   mute.setAttribute('aria-pressed',String(muted));set(mute,muted?'已静音':'静音')
   row.classList.toggle('muted',muted)
  })
  knobs.forEach(({slider,amount},i)=>{slider.value=s[15+i];set(amount,slider.value+'%')})
  if(bar<0||channel!=='ls')observe(song?Array.from({length:29},(_,i)=>song.device.status(i)):s)
  const saved=shelf.includes(current.hash);set($('favorite'),saved?'已收藏':'收藏')
  $('favorite').setAttribute('aria-pressed',String(saved))
 }
 function press(el,kind,key,id){
  if(held.has(id))return
  if(channel!=='ls')playTake()
  const already=[...held.values()].some(v=>v.el===el)
  held.set(id,{el,kind,key});el.classList.add('held')
  if(!already)song.input([kind,key,1])
 }
 function lift(id){
  const entry=held.get(id);if(!entry)return
  const {el,kind,key}=entry;held.delete(id)
  if([...held.values()].some(v=>v.el===el))return
  el.classList.remove('held');if(song)song.input([kind,key,0])
 }
 function release(){for(const id of Array.from(held.keys()))lift(id)}
 function bind(el,kind,key){
  el.onpointerdown=ev=>{
   if(ev.button!==0)return
   ev.preventDefault();el.setPointerCapture(ev.pointerId);guard(()=>press(el,kind,key,ev.pointerId))
  }
  el.onpointerup=el.onpointercancel=el.onlostpointercapture=ev=>lift(ev.pointerId)
  el.onclick=ev=>{if(ev.detail===0)guard(()=>{press(el,kind,key,el);setTimeout(()=>lift(el),260)})}
 }
 r.white.forEach((v,i)=>{
  const b=btn($('followKeys'),keyboard[i]?.toUpperCase()||'·','tone')
  b.setAttribute('aria-label','跟弹第 '+(i+1)+' 键');keys.push(b);bind(b,2,v)
 })
 window.addEventListener('keydown',e=>{
  if($('listen').hidden||$('share').open||$('chooseDialog').open||e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.target.matches('input,select,textarea,[contenteditable=true]'))return
  const k=e.key.toLowerCase(),i=keyboard.indexOf(k)
  if(k===' '&&!e.target.matches('button:focus-visible,summary,a')){e.preventDefault();guard(playTake);return}
  if(i<0)return
  e.preventDefault()
  guard(()=>press(keys[i],2,r.white[i],e.code))
 })
 window.addEventListener('keyup',e=>lift(e.code));window.addEventListener('blur',release)
 function list(){
  $('takeList').replaceChildren();set($('shelfCount'),shelf.length+' / 50')
  for(const token of shelf){
   const t=makeTake(0,token),row=document.createElement('div');row.className='row spread'
   btn(row,titles[t.id]+' · '+seedName(t.seed),'more',()=>loadTake(makeTake(0,token)))
   btn(row,'移除','more',()=>toggle(token))
   $('takeList').append(row)
  }
 }
 function toggle(t){
  if(shelf.includes(t))shelf=shelf.filter(x=>x!==t)
  else if(shelf.length<50)shelf.unshift(t)
  else return warn('已存满 50 版，请先移除一版。')
  save('localStorage',savedKey,shelf);list();paint()
 }
 $('favorite').onclick=()=>guard(()=>toggle(current.hash))
 $('takeToPanel').onclick=()=>guard(openInRiver)
 $('shareCopy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('shareURL').value);$('shareCopy').textContent='已复制';$('shareHint').hidden=true}
  catch{$('shareURL').focus();$('shareURL').select();$('shareCopy').textContent='请手动复制'}
 }
 $('share').addEventListener('close',()=>set($('shareCopy'),'复制'))
 $('downloadTake').onclick=()=>guard(()=>exportTake(current))
 list()
 return {paint,tap,observe,loaded,remember,regen,release,markChapter,mode:()=>playback}
}
