// SPDX-License-Identifier: AGPL-3.0-only
// FM-1 hardware labels and panel interaction adapted from the two firmware simulators.
function makeJade(){
 const dials=[],keys=[],buttons=[]
 const white=[0,2,4,6,7,9,11,12,14,16,18,19,21,23,24,26],black=[1,3,5,8,10,13,15,17,20,22,25],typing='asdfghjkl;'
 const labels=['FX','SCL','ENV','LFO','EDIT','GLO','HOME','SAVE','ARP','SEQ','PLAY','REC','OCT −','OCT +']
 const szActions=['效果','音阶','包络','调制','编辑','全局','主页','存取','琶音','音序','播放','录音','降八度','升八度']
 const szHelp=['混响、延迟与空间效果','选择调式与音阶','控制起音、衰减、延音与释音','设置低频振荡器和调制','按住 EDIT 转 K2 切换乐器','调节全局参数和时钟','回到演奏页，调整乐器技法','打开工程存取，更改仅保留在本页','设置琶音器','编辑步进音序','播放或停止已录入的乐句，空工程可先轻按 REC 录音','录入琴键演奏','降低一个八度','升高一个八度']
 const modes=['演奏','包络','调制','效果','音阶','编辑','全局','存取','琶音','音序','声部']
 const text=new TextDecoder(),storage='liushang.fm1.',panelEl=$('jade'),lcd=$('jadeScreen')
 let active=false,ls=false,sz,river,requested=0,focus=null,szKeys=0,szButtons=0,szMaster=72,lsMaster=66,lastFrame=0,latest,queued=null,store='',message=''
 const read=(k)=>{try{return JSON.parse(localStorage.getItem(storage+k))}catch{return null}}
 function write(k,x){try{localStorage.setItem(storage+k,JSON.stringify(x))}catch{if(k==='book.v1')warn('当前浏览器未允许存储，收藏仅本次有效。')}}
 function set(el,val){if(el.textContent!==siteText(String(val)))el.textContent=val}
 function tip(el,val){if(el.getAttribute('aria-label')!==siteText(String(val))){el.setAttribute('aria-label',val);el.title=val}}
 function hint(){
  const h=focus?.getAttribute('aria-label')
  set($('jadeHelp'),h||message)
 }
 function newButton(root,cls,html){
  const el=document.createElement('button');el.className=cls;el.type='button';el.innerHTML=html;$(root).append(el)
  const take=()=>{focus=el;hint()},drop=()=>{if(focus===el){focus=null;hint()}}
  el.onpointerenter=el.onfocus=take;el.onpointerleave=el.onblur=drop
  return el
 }
 function display(pix,swap){
  frameTo(lcd,pix,swap)
  if($('jadeZoom').open)$('bigJade').getContext('2d').drawImage(lcd,0,0)
 }
 function lights(b,k){
  buttons.forEach((el,i)=>el.classList.toggle('lit',!!(b>>i&1)))
  keys.forEach((el,i)=>el.classList.toggle('lit',!!(k>>i&1)))
 }
 function markDial(i,cap,help,value){
  const d=dials[i];set(d.caption,cap);tip(d,d.key+' · '+help)
  if(value!=null)d.angle=Math.min(1,Math.max(0,value))*260-130
  d.style.setProperty('--rot',d.angle+'deg')
 }
 function labelButton(i,cap,help){
  if(siteLocale==='en')cap=({播放方式:'Mode',声部:'Parts',扫码:'QR',分享:'QR',重新演绎:'New',编曲:'Shape',配器:'Mix',环境:'Amb',录音:'Rec',全画:'Art',应答:'Reply',存取:'Save',音阶:'Scale'})[cap]||cap
  const el=buttons[i];set(el.caption,cap);tip(el,labels[i]+' · '+help)
 }
 function drawSi(){
  const track=sz.panel_track(),id=sz.sim_instrument(track),model=models.find(x=>x.id===id),home=sz.panel_home(),page=sz.panel_page(),bpm=sz.sim_tempo(0)
  const showing=demo&&!demo.practice
  display(new Uint16Array(sz.memory.buffer,sz.sim_screen(),57600),true)
  const b=sz.web_lit_buttons()
  lights(b|((b>>14&1)<<10),sz.web_lit_keys()|szKeys)
  if(!demo&&model&&+$('voice').value!==id)$('voice').value=id
  markDial(0,'速度','速度 '+bpm+' BPM',(bpm-40)/200)
  markDial(1,'声部','当前声部 T'+(track+1),track/3)
  markDial(2,'音色','浏览音色与预设',model?model.slot/53:null)
  markDial(7,'音量','总音量 '+szMaster+'%',szMaster/100)
  if(!showing)for(let i=0;i<4;i++){
   const name=home&&model?model.knobs[i]:null
   const val=sz.sim_param(track,i+4)
   markDial(i+3,name||'参数 '+(i+1),name?name+' · '+val:'调节屏幕上的第 '+(i+1)+' 个参数',name?val/127:null)
  }
  szActions.forEach((cap,i)=>labelButton(i,i===10&&sz.panel_play()?'停止':cap,szHelp[i]))
  set($('jadeState'),'T'+(track+1)+' · '+(model?.zh||'其他音色')+' · '+bpm+' BPM')
  message=home?'按住琴键，同时转动 K1–K4 改变技法。':(modes[page]||'设置')+'页 · 旋钮对应屏幕上的四个参数，按 HOME 返回。'
  if(demo)paintDemo()
  hint()
 }
 function drawLiu(data){
  latest=data
  const s=data.state,eng=!!(s[20]&512),playing=!!(s[0]&1024),r=riverLabels
  if(data.saved){memoryBook=data.saved;write('book.v1',memoryBook)}
  const id=s[20]+'.'+s[4]
  if(store!==id){store=id;write('start.v1',[s[20],s[4]>>>0])}
  if(!active||!ls)return
  display(data.lcd,false)
  set($('jadeIntro'),playing?'按 PLAY 或空格暂停。弹两个音，听流觞应答。':'按 PLAY 或空格播放。弹两个音，听流觞应答。')
  lights(s[0],s[1]);panelEl.classList.toggle('english',eng)
  if(queued===s[2]||!playing)queued=null
  if(+$('jadeTune').value!==(queued??s[2]))$('jadeTune').value=queued??s[2]
  $('jadeTune').disabled=s[9]===2
  $('jadeShare').hidden=!data.url
  if(data.url)$('jadeShare').href='#'+data.url.split('#')[1]
  lcd.classList.toggle('code',!!data.url)
  for(let i=0;i<8;i++){
   let [cap,help]=eng?r.turnsEn[i]:r.turns[i].slice(1)
   let angle=[(s[5]-40)/120,s[6]/2,(queued??s[2])/13,s[15]/100,s[16]/100,s[17]/100,s[18]/100,lsMaster/100][i]
   if(i>=3&&i<=6&&data.names){
    cap=text.decode(data.names[i-3]);help=(s[28]?'换乐器':'音量')+' · '+cap;angle=s[28]?null:s[i+21]/127
   }
   markDial(i,cap,help,angle)
  }
  for(let i=0;i<14;i++){
   let [cap,help]=eng?r.actionsEn[i]:r.actions[i].slice(1)
   if(i===10&&playing)cap=eng?'Pause':'暂停'
   if(i===6&&(s[9]===4||data.full))cap=eng?'Guide':'速查'
   if(i>11)cap=s[9]===2?(i===12?'上一位':'下一位'):(eng?(i===12?'Down':'Up'):szActions[i])
   labelButton(i,cap,help)
  }
  black.forEach((n,i)=>{const cap=(eng?r.blacksEn:r.blacks)[i];set(keys[n].caption,cap);tip(keys[n],i<5?'下一句进入'+cap:i<9?'切换声部 '+(i-4):i===9?'恢复合奏':'按住拂弦 · B')})
  set($('jadeState'),titles[s[2]]+' · '+['弦歌','长吟','击节'][s[6]]+' · '+s[5]+' BPM')
  message=({1:'转 K1–K4 调音量，再按 EDIT 换乐器。',2:'OCT 选位，短按 SAVE 存入，长按读取。',3:'转 K1–K4 换乐器，按 GLO 返回。',4:'按 HOME 查看速查，长按切换语言。',5:'按 HOME 回到全画。',6:'扫描二维码，或打开播放页。再按 ARP 返回。'})[s[9]]||
   (queued!==null?'下一句切换到《'+titles[queued]+'》。':s[21]?'正在开机，触碰任一按键即可接手。':playing?'第 '+Math.min(30,s[3]+1)+' 句，共 30 句。弹两三个音，停一拍听回应。':'按 PLAY 或空格开始。')
  hint()
 }
 let memoryBook=read('book.v1'),incoming=null
 function boot(restart=false){
  if(ls){
   if(!river){
    const saved=restart?null:read('start.v1'),valid=Array.isArray(saved)&&saved.length===2&&saved.every(x=>Number.isInteger(x)&&x===(x>>>0))&&(saved[0]&0xfffffd00)===0x4c530100&&(saved[0]>>6&3)<3&&(saved[0]&15)<14&&(saved[0]>>4&3)<3
    river=synth(LS,valid?saved[1]:random(),drawLiu,valid?saved[0]:(siteLocale==='en'?0x4c530340:0),memoryBook)
    if(restart)river.input([4,0,1])
   }
   river.frame()
  }else{
   if(!sz){
    sz=instantiateFM1({module:SZ,project:new Uint8Array(3840),samples:[],seed:crypto.getRandomValues(new Uint8Array(64))})
    if(restart){
     sz.web_nor_erase()
     sz.web_master(Math.round(szMaster*10.23))
     sz.web_boot_tone(1)
     sz.web_boot()
    }else{
     if(sz.sim_demo(0,0,0,0)!==44100)throw Error('无法启动丝竹模拟器。')
     sz.web_master(Math.round(szMaster*10.23))
    }
   }
   if(requested){changeModel(requested);requested=0}
   drawSi()
  }
 }
 function listen(){
  if(channel==='jade'){if(ac?.state==='suspended')ac.resume();return}
  sound('jade',(l,r)=>{
   if(!active)return
   if(ls)river.block([l,r])
   else if(demo&&!demo.practice)renderDemo(l,r)
   else{output(sz,l,r);if(performance.now()-lastFrame>72){lastFrame=performance.now();drawSi()}}
  })
 }
 function changeModel(id){
  const item=models.find(m=>m.id===+id)
  if(item){sz.panel_load(item.slot);for(let i=0;i<4;i++)sz.web_render(1024);drawSi()}
 }
 function input(kind,n,x){
  if(!active)return
  if(ls)river.input([kind,n,x])
  else if(kind===0)sz.web_enc(n,x)
  else if(kind===1){szButtons=x?szButtons|1<<n:szButtons&~(1<<n);sz.web_buttons(szButtons)}
  else if(kind===2){szKeys=x?szKeys|1<<n:szKeys&~(1<<n);sz.web_keys(szKeys)}
  else if(kind===3)sz.web_master(Math.round(x*10.23))
 }
 function adjust(i,n){
  if(!active||!n)return
  if(demo&&i!==7&&!takeOver())return
  listen()
  n=Math.max(-20,Math.min(20,n))
  if(i===7){
   const v=Math.max(0,Math.min(100,(ls?lsMaster:szMaster)+n*2))
   if(ls)lsMaster=v;else szMaster=v
   input(3,0,v)
  }else{
   if(i===2&&ls&&latest.state[9]!==2)queued=((queued??latest.state[2])+n+140)%14
   dials[i].angle+=n*8;input(0,i,n)
  }
 }
 const down=new Map()
 function touch(el,key,on){
  if(!active||!el)return
  if(on){
   if(down.has(key))return
   if(demo&&!takeOver())return
   listen();down.set(key,el)
   if(el.count++===0){el.classList.add('down');input(el.kind,el.idx,1)}
  }else if(down.delete(key)&&--el.count===0){el.classList.remove('down');input(el.kind,el.idx,0)}
 }
 function pulse(el,ms=130){
  const key=Symbol();touch(el,key,true)
  setTimeout(()=>{if(down.has(key))touch(el,key,false)},ms)
 }
 function bind(el,kind,idx){
  Object.assign(el,{kind,idx,count:0})
  el.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();el.setPointerCapture(e.pointerId);guard(()=>touch(el,e.pointerId,true))}
  el.onlostpointercapture=el.onpointerup=el.onpointercancel=e=>touch(el,e.pointerId,false)
  el.onclick=e=>{if(!e.detail)guard(()=>pulse(el))}
 }
 for(let i=0;i<8;i++){
  const name=riverLabels.turns[i][0]
  const el=newButton(i<3||i===7?'jadeLeft':'jadeRight','jdial','<strong>'+name+'</strong><span class="jring"><i></i></span><small></small>')
  el.key=name;el.caption=el.querySelector('small');el.angle=0;dials.push(el)
  if(i===0)el.style.order='2';if(i===1)el.style.order='4';if(i===2)el.style.order='3'
  let y,moved
  el.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();el.setPointerCapture(e.pointerId);y=e.clientY;moved=false}
  el.onpointermove=e=>{
   if(!el.hasPointerCapture(e.pointerId))return
   const step=i===1||i===2||ls&&i>2&&i<7&&latest?.state[28]?16:4,n=Math.trunc((y-e.clientY)/step)
   if(n){moved=true;y-=step*n;guard(()=>adjust(i,n))}
  }
  el.onpointerup=e=>{if(!moved&&el.hasPointerCapture(e.pointerId)){const box=el.getBoundingClientRect();guard(()=>adjust(i,e.clientX<box.left+box.width/2?-1:1))}}
  el.onclick=e=>{if(!e.detail)guard(()=>adjust(i,1))}
  el.addEventListener('wheel',e=>{if(!e.deltaY||e.ctrlKey)return;e.preventDefault();guard(()=>adjust(i,-Math.sign(e.deltaY)))},{passive:false})
  el.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();e.stopPropagation();guard(()=>adjust(i,['ArrowUp','ArrowRight'].includes(e.key)?1:-1))}}
 }
 labels.forEach((name,i)=>{
  const el=newButton(i>11?'jadeOct':'jadeButtons','jaction','<strong>'+name+'</strong><small></small>')
  if(i===11)el.classList.add('record');el.caption=el.querySelector('small');bind(el,1,i);buttons.push(el)
 })
 for(let i=0;i<27;i++){
  const j=white.indexOf(i),dark=j<0
  const el=newButton('jadeKeys','jkey'+(dark?' dark':''),'<span></span>')
  el.caption=el.querySelector('span')
  el.style.gridColumn=(dark?white.findIndex(k=>k>i)*2:2*j+1)+' / span 2'
  el.style.gridRow=dark?1:2
  keys.push(el);bind(el,2,i)
 }
 const notes=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']
 // A rehearsal has its own firmware instance. Only the display and controls
 // are shared with the user's instrument. The old project stays in memory.
 let demo=null,scenes,sceneIndex=0
 const seek=$('demoSeek'),playDemo=$('demoPlay'),zoneBox=$('demoZones')
 const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
 function showDemoTools(open){
  panelEl.classList.toggle('inDemo',open)
  $('freeHelp').hidden=open
  $('demoHelp').hidden=$('demoPick').hidden=$('demoBar').hidden=$('exitDemo').hidden=!open
  $('jadeTips').hidden=$('restartJade').hidden=open
  $('szPick').hidden=$('showDemo').hidden=open||ls
  $('showDemo').setAttribute('aria-expanded',String(open))
 }
 function clearMarks(){
  for(const el of [...buttons,...keys,...dials])el.classList.remove('guided')
  for(const z of zoneBox.children)z.classList.remove('sounding')
 }
 function openDemo(play){
  if(!active||ls||demo)return
  release()
  if(channel==='jade')disconnect()
  sz.web_keys(0);sz.web_buttons(0)
  scenes??=jadeScenes()
  $('demoScene').innerHTML=scenes.map((s,i)=>'<option value="'+i+'">'+s.title+' · '+(s.zones.length>1?'四声部':s.inst.split(' · ')[0])+'</option>').join('')
  demo={original:sz,master:szMaster,angles:dials.map(d=>d.angle)}
  showDemoTools(true)
  try{loadScene(sceneIndex,play)}catch(error){closeDemo();throw error}
 }
 function closeDemo(){
  if(!demo)return
  release()
  if(channel==='jade')disconnect()
  clearTimeout(demo.timer)
  sz=demo.original;szMaster=demo.master
  dials.forEach((d,i)=>d.angle=demo.angles[i])
  demo=null;szKeys=szButtons=lastFrame=0;focus=null
  clearMarks();zoneBox.hidden=true;zoneBox.innerHTML=''
  showDemoTools(false);drawSi()
 }
 function loadScene(index,play){
  release()
  clearTimeout(demo.timer)
  if(channel==='jade')disconnect()
  clearMarks()
  const scene=scenes[index],seed=crypto.getRandomValues(new Uint8Array(64))
  const voice=jadeVoice(SZ,scene,seed)
  sz=voice.ex;sz.web_master(Math.round(szMaster*10.23))
  szKeys=szButtons=0;focus=null
  sceneIndex=index
  Object.assign(demo,{scene,voice,play,practice:false,target:null,seed})
  $('demoScene').value=String(index)
  seek.max=String(scene.dur)
  zoneBox.hidden=scene.zones.length<2
  zoneBox.innerHTML=zoneBox.hidden?'':scene.zones.map(z=>'<span style="flex:'+white.filter(k=>k>=z.a&&k<=z.b).length+'">'+z.n+'</span>').join('')
  drawSi()
  if(play)listen()
 }
 function demoProgress(time){
  const s=demo.scene,done=time>=s.dur
  const label=demo.play?'暂停示范':done?'重播示范':time?'继续示范':'播放示范'
  if(playDemo.title!==siteText(label)){
   tip(playDemo,label)
   playDemo.innerHTML=icon(demo.play?'pause':done?'redo':'play')
  }
  const stamp=clock(time)+' / '+clock(s.dur)
  set($('demoClock'),stamp)
  seek.value=String(time)
  seek.style.setProperty('--played',(time/s.dur*100)+'%')
  seek.setAttribute('aria-valuetext',stamp)
  const cue=s.caps.findLast(c=>c.t<=time)
  const finished=done&&!demo.practice
  set($('demoAction'),finished?'示范结束':cue?cue.h:s.title)
  set($('demoNote'),finished?'弹几个音试一试，或选择另一段示范。':cue?cue.x:s.note)
 }
 function paintDemo(){
  const {scene:s,voice:v,practice,play}=demo
  const t=v.frame/44100
  demoProgress(t)
  const mask=practice?szKeys:v.keys
  for(let i=0;i<zoneBox.children.length;i++){
   const z=s.zones[i]
   zoneBox.children[i].classList.toggle('sounding',!!(mask>>z.a&((1<<(z.b-z.a+1))-1)))
  }
  if(practice){
   set($('jadeState'),'自由试奏 · '+$('jadeState').textContent)
   message='继续示范时回到刚才的位置。退出示范可恢复原工程。'
   return
  }
  set($('jadeState'),s.title+' · '+s.inst)
  message=play?'按键或转动技法旋钮，随时接手试奏。':'按下琴键试一试。退出示范可恢复原工程。'
  keys.forEach((k,i)=>k.classList.toggle('guided',!!(mask>>i&1)))
  for(const i of [0,6])buttons[i].classList.toggle('guided',s.taps.some(a=>a.b===labels[i]&&t>=a.t&&t<a.t+a.d+.15))
  const change=s.relabel.findLast(c=>c.t<=t)
  const knobs=change?.knobs||s.knobs
  for(let i=0;i<4;i++){
   const k=knobs[i],last=s.turns.findLast(u=>u.k===i+1&&u.t<=t&&u.t>=(change?.t??0))
   const value=last?Math.round(last.a+(last.b-last.a)*Math.min(1,(t-last.t)/last.d)):k.v??0
   const moving=s.turns.some(u=>u.k===i+1&&t>=u.t-.12&&t<=u.t+u.d+.17)
   dials[i+3].classList.toggle('guided',moving)
   markDial(i+3,k.n,k.n+(k.s?' · '+k.s:'')+' · '+value,value/127)
  }
 }
 function renderDemo(l,r){
  const {voice:v,play,target}=demo
  if(!play||target!==null)return
  const n=Math.min(l.length,v.end-v.frame)
  v.render(n,l,r)
  for(let i=0;i<n;i++){l[i]*=.7;r[i]*=.7}
  if(v.frame===v.end){demo.play=false;disconnect()}
  drawSi()
 }
 function takeOver(){
  if(demo.target!==null)return false
  if(!demo.practice){
   demo.play=false;demo.practice=true;clearMarks()
   sz.web_keys(0);sz.web_buttons(0);drawSi()
  }
  return true
 }
 // Seek by running the same events silently, in short chunks. Resuming after
 // hands-on practice also rebuilds the original scene, discarding practice edits.
 function seekDemo(seconds,play){
  const d=demo
  release()
  clearTimeout(d.timer)
  if(channel==='jade')disconnect()
  const goal=Math.max(0,Math.min(d.voice.end,Math.round(seconds*44100)))
  if(d.practice||goal<d.voice.frame){
   d.voice=jadeVoice(SZ,d.scene,d.seed);sz=d.voice.ex
   sz.web_master(Math.round(szMaster*10.23))
  }
  d.target=goal;d.practice=false;d.play=play&&goal<d.voice.end
  szKeys=szButtons=0
  if(d.play)listen()
  demoProgress(goal/44100)
  function advance(){
   if(demo!==d||d.target!==goal)return
   const until=performance.now()+7
   while(d.voice.frame<goal&&performance.now()<until)d.voice.render(Math.min(22050,goal-d.voice.frame))
   if(d.voice.frame<goal){
    d.timer=setTimeout(advance,0)
   }else{
    d.target=null;drawSi()
   }
  }
  advance()
 }
 function toggleDemo(){
  if(!demo)return
  const d=demo,f=d.target??d.voice.frame
  if(d.play){
   d.play=false;disconnect();demoProgress(f/44100)
   if(d.target===null)drawSi()
  }else seekDemo(f===d.voice.end?0:f/44100,true)
 }
 $('showDemo').onclick=()=>guard(()=>{
  openDemo(true)
  fitDemo()
 })
 function fitDemo(){
  const offset=Math.min($('demoBar').getBoundingClientRect().top-6,panelEl.getBoundingClientRect().bottom+16-innerHeight)
  if(offset>0)window.scrollBy(0,offset)
 }
 $('exitDemo').onclick=()=>guard(()=>{
  closeDemo()
  if(location.hash==='#sim-demo')location.replace('#sim')
  $('showDemo').focus({preventScroll:true})
 })
 $('demoScene').onchange=()=>guard(()=>loadScene(+$('demoScene').value,demo.play))
 playDemo.onclick=()=>guard(()=>{toggleDemo();if(demo.play)fitDemo()})
 $('demoReplay').onclick=()=>guard(()=>seekDemo(0,true))
 seek.oninput=()=>guard(()=>seekDemo(+seek.value,demo.play))
 function enter(isRiver,showLesson=false){
  active=true;ls=isRiver;focus=null
  buttons[10].classList.toggle("play",ls)
  $('szPick').hidden=$('shortSZ').hidden=ls
  $('showDemo').hidden=ls
  $('lsPick').hidden=$('shortLS').hidden=!ls
  $('jadeShare').hidden=true;panelEl.classList.remove('english');lcd.classList.remove('code')
  const name=ls?'流觞':'丝竹';panelEl.setAttribute('aria-label',name+' FM-1 模拟器')
  lcd.setAttribute('aria-label',name+'屏幕')
  if(!ls)$('jadeIntro').textContent='点琴键或按 A S D F 弹奏，转 PRESETS 换音色。'
  keys.forEach((el,i)=>{
   const w=white.indexOf(i),midi=53+i,n=notes[midi%12]+(Math.floor(midi/12)-1)
   const hot=w<0?'':(typing[w]||'').toUpperCase()
   set(el.caption,w<0?n:hot||'·')
   tip(el,ls?'白键 '+(w+1)+' · 跟弹':n+(hot?' · '+hot:''))
  })
  const fromListening=ls&&incoming
  incoming=null
  if(fromListening){
   river=fromListening.source;lsMaster=fromListening.master
   latest=null;queued=null;store=''
   river.attachPanel(drawLiu,memoryBook)
   river.input([3,0,lsMaster])
  }
  boot()
  if(fromListening?.playing)listen()
  if(showLesson&&!ls)openDemo(false)
 }
 function release(){
  for(const [key,el] of down)touch(el,key,false)
 }
 function leave(){
  if(!active)return
  if(demo)closeDemo()
  release()
  if(ls){
   if(latest?.state[0]&1024) {river.input([1,10,1]);river.input([1,10,0])}
   river.frame()
  }else{
   sz.web_keys(0);sz.web_buttons(0);sz.sim_transport(0);sz.web_render(1024)
  }
  active=false;focus=null;queued=null
  if(channel==='jade')disconnect()
 }
 $('jadeTune').innerHTML=titles.map((t,i)=>'<option value="'+i+'">'+t+'</option>').join('')
 $('jadeTune').onchange=()=>guard(()=>{const n=+$('jadeTune').value-(queued??latest.state[2]);adjust(2,n)})
 $('voice').onchange=()=>guard(()=>{changeModel(+$('voice').value);pulse(keys[7],390)})
 $('restartJade').onclick=()=>guard(()=>{
  if(!active)return
  if(demo)closeDemo()
  release()
  if(channel==='jade')disconnect()
  focus=null;queued=null;lastFrame=0
  if(ls){
   river.frame()
   river=null;latest=null;store='';lsMaster=66
  }else{
   sz=null;requested=szKeys=szButtons=0;szMaster=72
  }
  for(const d of dials)d.angle=0
  $('jadeShare').hidden=true
  boot(true)
  listen()
 })
 $('enlarge').onclick=()=>{$('bigJade').getContext('2d').drawImage(lcd,0,0);$('jadeZoom').showModal()}
 $('zoomBack').onclick=()=>$('jadeZoom').close()
 window.addEventListener('keydown',e=>{
  if(!active||e.altKey||e.metaKey||e.ctrlKey||e.repeat||$('jadeZoom').open||e.target.matches('input,select,textarea'))return
  if(demo&&e.key===' '&&!e.target.matches('button:focus-visible,summary,a')){
   e.preventDefault();guard(toggleDemo);return
  }
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   e.preventDefault();const v=e.key==='ArrowLeft'?-1:1
   guard(()=>{if(ls&&latest.state[9]===2)pulse(buttons[v<0?12:13]);else adjust(2,v)});return
  }
  const k=e.key.toLowerCase(),i=typing.indexOf(k)
  const el=i>=0?keys[white[i]]:k==='b'&&ls?keys[25]:buttons[({v:7,q:8,r:11,' ':10,z:4,m:5,escape:6,shift:3})[k]]
  if(!el||(k===' '&&e.target.matches('button:focus-visible,summary,a')))return
  e.preventDefault();guard(()=>touch(el,e.code,true))
 })
 window.addEventListener('keyup',e=>{if(down.has(e.code))touch(down.get(e.code),e.code,false)})
 window.addEventListener('blur',release)
 return {enter,leave,choose(id){requested=id},
 relabel(){
  if(active){if(ls&&latest)drawLiu(latest);else if(!ls&&sz)drawSi()}
  if(!scenes)return
  scenes=jadeScenes()
  if(!demo)return
  demo.scene=scenes[sceneIndex]
  for(const [i,opt] of Array.from($('demoScene').options).entries()){
   const s=scenes[i]
   opt.textContent=s.title+' · '+(s.zones.length>1?'四声部':s.inst.split(' · ')[0])
  }
  for(const [i,label] of Array.from(zoneBox.children).entries())label.textContent=demo.scene.zones[i].n
  demoProgress(demo.voice.frame/44100)
 },
 language(){return (latest?.state[20]??read('start.v1')?.[0]??0)&512},
 receive(source,master,playing){incoming={source,master,playing}},
 project(project,samples){
  const draft=instantiateFM1({module:SZ,project,samples,seed:crypto.getRandomValues(new Uint8Array(64))})
  if(draft.sim_init()!==44100)throw Error('无法在模拟器中打开这份草稿。')
  draft.sim_transport(0);draft.web_master(Math.round(szMaster*10.23));draft.web_render(1024)
  sz=draft;requested=szKeys=szButtons=0
 }}
}
