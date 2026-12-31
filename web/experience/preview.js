// SPDX-License-Identifier: AGPL-3.0-only
const $=id=>document.getElementById(id),all=s=>Array.from(document.querySelectorAll(s))
const icon=n=>'<svg class="ico" aria-hidden="true"><use href="#'+n+'"/></svg>'
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const random=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const SZ=new WebAssembly.Module(bytes(sz64)),LS=new WebAssembly.Module(bytes(ls64))
const {models,Score,techniqueIds,panel}=lib

function makeTake(id,token,seed=random()){
 const e=new WebAssembly.Instance(LS,{wasi_snapshot_preview1:{random_get:()=>0}}).exports
 e._initialize();e.boot(seed,0x4c530140|id|(palettes[id]<<4))
 if(token){
  const decoded=decodeToken(token)
  if(decoded.error)throw Error(decoded.error[0])
  new Uint8Array(e.memory.buffer,e.slot_data(),22).set(decoded.take)
  if(!e.open_take())throw Error('这版演绎的参数无效，请重新扫码。')
 }
 return snapshotTake(e,token)
}
function snapshotTake(e,token){
 const state=Array.from({length:45},(_,i)=>e.status(i))
 e.input(1,8,1);e.input(1,8,0)
 const pixels=new Uint16Array(e.memory.buffer,e.display(),57600).slice()
 const ptr=e.share_url(),mem=new Uint8Array(e.memory.buffer)
 if(!ptr)throw Error('无法生成二维码。')
 const url=new TextDecoder().decode(mem.subarray(ptr,mem.indexOf(0,ptr)))
 if(!url.startsWith('https://sizhu.org/l?t='+String(state[2]).padStart(2,'0')+'#'))throw Error('请检查分享地址。')
 const hash=url.split('#')[1],{take}=decodeToken(hash)
 if(!take||token&&hash!==token)throw Error('演绎链接无法还原。')
 e.input(1,8,1);e.input(1,8,0)
 return {id:state[2],seed:state[4]>>>0,pal:state[6],bpm:state[5],url,hash,pixels,take,state}
}
function frameTo(canvas,buf,swap=false){
 const ctx=canvas.getContext('2d'),image=ctx.createImageData(240,240)
 for(let j=0;j<buf.length;j++){
  const x=buf[j],p=swap?((x>>8)|(x<<8))&65535:x
  image.data[j*4]=(p>>11)*255/31; image.data[j*4+1]=((p>>5)&63)*255/63
  image.data[j*4+2]=(p&31)*255/31;image.data[j*4+3]=255
 }
 ctx.putImageData(image,0,0)
}
let noticeTimer
function warn(msg){$('notice').textContent=msg;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').textContent='',4300)}
function guard(fn){try{return fn()}catch(e){console.error(e);warn(e.message||'请重试')}}
const choice=(name,en,s,action,desc)=>`<article class="choice">
<h2>${name} <span>${en}</span></h2><p>${desc}</p>
<div class="row fwActions">
<a class="btn" href="#sim${s}">${icon('keys')}${action}</a>
<a class="more" href="#install${s}" aria-label="安装（${name}）">${icon('get')}安装</a>
<a class="more" href="#guide${s}" aria-label="${name}使用手册">${icon('book')}使用手册</a>
</div></article>`
$('choices').innerHTML=choice('丝竹','SiZhu','','试奏','自己弹奏，编排四轨乐句。<br>用四个旋钮控制每件乐器的技法。')+choice('流觞','LiuShang','-l','唱和','选一个主题，让乐器即兴合奏。<br>弹一句听它应答，扫码分享这一版。')
const groups=[['弹拨与击弦','弹拨 击弦','@@strings@@'],['拉弦','拉弦','@@bowed@@'],['吹奏与人声','吹奏 人声','@@winds@@'],['打击','打击 组合','@@percussion@@']]
all('.families').forEach(box=>box.innerHTML=groups.map(([name,f,data],i)=>'<a class="family" href="#engine-'+i+'"><img alt="" src="data:image/svg+xml;base64,'+data+'"><div class="row spread"><b>'+name+'</b><span>'+models.filter(m=>f.split(' ').includes(m.family)).length+' 种 ↗</span></div></a>').join(''))
function voices(index){
 const family=groups[index]?.[1].split(' ')
 all('#engine .family').forEach((a,i)=>{a.classList.toggle('on',i===index);a.href=i===index?'#engine':'#engine-'+i})
 $('voices').innerHTML=models.filter(m=>!family||family.includes(m.family)).map(m=>'<button class="voiceBtn" data-voice="'+m.id+'">'+m.zh+icon('keys')+'<small>'+m.knobs.join(' · ')+'</small></button>').join('')
 all('[data-voice]').forEach(b=>b.onclick=()=>{jadeSim.choose(+b.dataset.voice);location.hash='sim'})
}
all('[data-i]').forEach(i=>i.outerHTML=icon(i.dataset.i))
function links(){
 for(const a of all('a[href^="https:"]')){
  if(a.origin===location.origin&&a.pathname===location.pathname)continue
  a.target='_blank';a.rel='noopener noreferrer'
 }
}
function manual(ls){
 const tag=ls?'liu':'zhu'
 $('printRef').onclick=()=>window.print()
 $('book-zhu').hidden=ls;$('book-liu').hidden=!ls
 const book=$('book-'+tag)
 if(book.bound)return
 book.bound=true
 const input=book.querySelector('input'),expand=book.querySelector('[data-expand]'),articles=Array.from(book.querySelectorAll('.article'))
 function indicate(){
  const list=articles.filter(d=>!d.hidden)
  expand.hidden=!list.length
  expand.textContent=list.length&&list.every(d=>d.open)?'全部收起':'全部展开'
  book.querySelector('.notFound').hidden=!!list.length
 }
 const index=articles.map(d=>d.textContent.toLowerCase().replace(/\s+/g,''))
 function filter(){
  const term=input.value.toLowerCase().replace(/\s+/g,'')
  articles.forEach((item,i)=>{item.hidden=!!term&&!index[i].includes(term);item.open=!!term&&!item.hidden})
  indicate()
 }
 input.oninput=filter
 expand.onclick=()=>{
  const state=articles.some(d=>!d.hidden&&!d.open)
  articles.forEach(d=>{if(!d.hidden)d.open=state});indicate()
 }
 articles.forEach(d=>d.ontoggle=indicate)
 book.querySelectorAll('[data-read],[data-section]').forEach(b=>b.onclick=e=>{
  e.preventDefault()
  const target=b.dataset.read?$(b.dataset.read):Array.from(book.querySelectorAll('[data-heading]')).find(h=>h.dataset.heading===b.dataset.section)
  if(!target)return
  if(input.value){input.value='';filter()}
  const section=target.closest('details')
  section.open=true;indicate()
  target.scrollIntoView({block:'start',behavior:still.matches?'auto':'smooth'})
 })
 book.querySelectorAll('[data-play-model]').forEach(b=>b.onclick=()=>{jadeSim.choose(+b.dataset.playModel);location.hash='sim'})
}
let ac,proc,channel='',task
function disconnect(){
 if(proc){proc.disconnect();proc.onaudioprocess=null;proc=null}
 channel='';task=null
}
function sound(label,render){
 if(!ac)ac=new AudioContext({sampleRate:44100,latencyHint:'interactive'})
 if(ac.sampleRate!==44100)throw Error('请使用支持 44.1 kHz 音频的浏览器。')
 ac.resume().catch(()=>warn('请再点一次以启动音频。'))
 disconnect()
 const n=ac.createScriptProcessor(1024,0,2)
 proc=n;channel=label;task=render
 n.onaudioprocess=ev=>{if(proc===n)render(ev.outputBuffer.getChannelData(0),ev.outputBuffer.getChannelData(1))}
 n.connect(ac.destination)
}
const listener=/(?:\/l\/?|\/(?:l|Liushang)\.html)$/i.test(location.pathname)
const sheet=/\/s(?:\/|\.html)?$/i.test(location.pathname)
// Choose once on a fresh home load, never during in-page playback handoffs.
const initialHome=(!listener&&!sheet&&!location.hash)||/^#(home|about|ai)$/.test(location.hash)
let current=makeTake(initialHome?random()%titles.length:0),song=null,elapsed=0
let progress=0,level=0,amp=0,request=0
const ink=$('ripple'),pen=ink.getContext('2d'),still=matchMedia('(prefers-reduced-motion: reduce)')
function drawInk(){
 amp+=(level-amp)*.17
 paintRibbon(ink,pen,elapsed,current.seed,amp,progress)
}
function paintRibbon(ink,pen,seconds,seed,amp,progress){
 const W=ink.width,H=ink.height,t=still.matches?0:seconds,phase=(seed%937)/330
 pen.clearRect(0,0,W,H)
 function tinta(deep,light){
  if(!progress&&!elapsed)return deep
  if(progress>=1)return deep
  const g=pen.createLinearGradient(0,0,W,0)
  g.addColorStop(Math.max(0,progress-.026),deep)
  g.addColorStop(Math.min(1,progress+.026),light)
  return g
 }
 const pine=tinta('#12604f','#96a99e'),gold=tinta('#b3722f','#c6b79b')
 for(let j=0;j<26;j++){
  const z=j/25
  pen.beginPath()
  for(let i=0;i<=400;i++){
   const x=i/400,s=x*6.283185,a=.45*Math.sin(2*s-.4*z+t*.23)+.34*Math.sin(3*s+z*2.7-.9*t+phase)+.16*Math.sin(5*s-z*2.2+t*.76)+.06*Math.sin(11*s+phase-.5*t+z)
   const b=.72*Math.sin(2*s-1.7*z+.36*t+phase)+.36*Math.cos(4*s+z*4.2-t*.47)
   const y=H*.5+Math.sin(Math.PI*x)*((j<18?a:b)*(91+amp*31)+(z-.5)*39+amp*Math.sin(8*s-1.1*t+z)*11)
   if(!i)pen.moveTo(0,y);else pen.lineTo(x*W,y)
  }
  pen.strokeStyle=j<18?pine:gold;pen.globalAlpha=j<18?.22+j*.023:.53
  pen.lineWidth=j===17||j===25?2:1.15;pen.stroke()
 }
 pen.globalAlpha=1
}
function animate(){
 if(request||channel!=='ls'||($('home').hidden&&$('listen').hidden))return
 request=requestAnimationFrame(()=>{request=0;drawInk();animate()})
}

function updateTime(at){
 $('elapsed').textContent=Math.floor(elapsed/60)+':'+String(Math.floor(elapsed%60)).padStart(2,'0')

 progress=Math.min(1,Math.max(0,at/100));$('wave').setAttribute('aria-valuenow',Math.floor(progress*100))
}
function showTakeLink(){
 $('sharetitle').textContent=titles[current.id]+' · '+current.seed.toString(36).toUpperCase().padStart(7,'0')
 $('openQR').href='#'+current.hash;$('shareURL').value=current.url;frameTo($('code'),current.pixels)
}
function paintTake(){
 $('trackname').textContent=titles[current.id];$('choose').setAttribute('aria-label',titles[current.id]+'，选择流觞曲目');drawInk()
 $('meta').textContent='流觞即兴 · '+riverUI.styles[current.pal]+' · '+current.bpm+' BPM'
 if(!$('share').open)showTakeLink()
 listening.paint()
 all('.piece').forEach(b=>b.classList.toggle('on',+b.dataset.piece===current.id))
}
function playingUI(){
 listening.markChapter()
 const on=channel==='ls';if(on)animate();else drawInk()
 $('start').innerHTML=icon(on?'pause':'play');$('start').setAttribute('aria-label',on?'暂停流觞':'播放流觞');$('start').setAttribute('aria-pressed',String(on))
}
function ensureSong(){
 if(song)return song
 elapsed=0;level=0;updateTime(0)
 let pass=0
 const instance=synth(LS,0,({state:s,lcd})=>{
  if(song!==instance)return
  const next=instance.device.status(46)
  if(pass!==next){pass=next;elapsed=0}
  if(s[2]!==current.id||(s[4]>>>0)!==current.seed){
   listening.remember(current.hash);current=snapshotTake(instance.device);paintTake()
  }
  updateTime((s[3]+s[8]/Math.max(1,s[19]))/riverUI.cuts.at(-1)*100)
  if(compact&&!compact.score)miniScene(lcd,s)
  listening.observe(s)
 },0x4c530100|(listening.mode()<<6)|jadeSim.language(),null,current.take)
 song=instance
 song.input([3,0,+$('masterGain').value])
 return song
}
function playTake(){
 if(channel==='ls'){listening.release();disconnect();playingUI();return}
 const player=ensureSong()
 if(!(player.device.status(0)&1024))listening.tap(player,10)
 sound('ls',(l,r)=>{
  player.block([l,r]);elapsed+=l.length/44100
  let sum=0;for(let i=0;i<l.length;i+=4)sum+=l[i]*l[i]+r[i]*r[i]
  level=Math.min(1,Math.sqrt(sum*2/l.length)*7)
 })
 playingUI()
}
function loadTake(next,play=true,scan=false,remember=true){
 listening.release()
 if(remember&&current.hash!==next.hash)listening.remember(current.hash)
 disconnect();song=null;current=next;elapsed=0;level=amp=0
 listening.loaded(scan)
 updateTime(0);paintTake();playingUI()
 if(!scan&&/^#[A-Za-z0-9_-]{32}$/.test(location.hash))history.replaceState(null,'','#listen')
 if(play)playTake()
}
function selectTake(id,token,play=true){loadTake(makeTake(id,token),play,!!token)}
$('start').onclick=()=>guard(playTake)
$('mix').onclick=()=>guard(()=>selectTake((current.id+1+random()%(titles.length-1))%titles.length))
$('replay').onclick=()=>guard(()=>listening.regen())
$('choose').onclick=()=>$('chooseDialog').showModal()
for(const area of ['pieces','selection'])$(area).innerHTML=titles.map((t,i)=>'<button class="piece" data-piece="'+i+'"><small>'+String(i+1).padStart(2,'0')+'</small>'+t+icon('play')+'</button>').join('')
all('.piece').forEach(b=>b.onclick=()=>guard(()=>{$('chooseDialog').close();$('pieces').hidden=true;$('browseThemes').setAttribute('aria-expanded','false');+b.dataset.piece===current.id?listening.regen():selectTake(+b.dataset.piece)}))
all('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
function sharePanel(problem=''){
 // Hold this take while the code is visible, even when playback advances.
 showTakeLink()
 $('shareHint').hidden=true
 $('shareCopy').textContent='复制'
 const data={title:'《'+titles[current.id]+'》 · 流觞',url:current.url}
 const native=$('shareNative')
 native.hidden=true
 if(!problem&&typeof navigator.share==='function'){
  try{native.hidden=typeof navigator.canShare==='function'&&!navigator.canShare(data)}catch{}
 }
 native.onclick=async()=>{
  if(native.hidden||native.disabled)return
  native.disabled=true
  $('shareHint').hidden=true
  try{await navigator.share(data)}
  catch(error){
   if(error?.name!=='AbortError'&&$('share').open){
    $('shareHint').textContent='暂时无法打开系统分享，请复制链接。'
    $('shareHint').hidden=false
   }
  }finally{native.disabled=false}
 }
 $('sharetop').hidden=$('shareCopyRow').hidden=!!problem
 $('problem').textContent=problem
 $('take').value=''
 if(!$('share').open)$('share').showModal()
}
all('[data-qr]').forEach(b=>b.onclick=()=>sharePanel())
$('takeForm').onsubmit=ev=>{
 ev.preventDefault()
 try{
  const text=$('take').value.trim(),m=text.match(/^(?:https:\/\/sizhu\.org\/l(?:\?t=(?:0\d|1[0-3]))?#|#)?([A-Za-z0-9_-]{32})$/)
  if(!m)throw Error('请粘贴完整的流觞扫码链接或演绎码。')
  const next=makeTake(0,m[1])
  $('share').close()
  if(location.hash!=='#listen')location.hash='listen'
  loadTake(next,true,true)
 }catch(e){$('problem').textContent=e.message}
}
function openInListening(e){
 if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
 e.preventDefault()
 const token=e.currentTarget.href.split('#')[1]
 if($('share').open)$('share').close()
 guard(()=>{
  if(e.currentTarget===$('jadeShare')||current.hash!==token)loadTake(makeTake(0,token),false,true)
  location.hash='listen'
 })
}
$('openQR').onclick=$('jadeShare').onclick=openInListening
const listening=makeListening()
updateTime(0);paintTake()
$('voice').innerHTML=models.map(m=>'<option value="'+m.id+'">'+m.zh+'</option>').join('')
$('voice').value=2
let copiedTimer
$('copyAI').onclick=async()=>{
 const field=$('aiPrompt'),label=$('copyAI').querySelector('span')
 clearTimeout(copiedTimer)
 try{
  await navigator.clipboard.writeText(field.value)
  field.hidden=true
  label.textContent='已复制提示词'
  copiedTimer=setTimeout(()=>label.textContent='复制提示词',2400)
 }catch{
  field.hidden=false;field.focus();field.select()
  field.setSelectionRange(0,field.value.length)
  label.textContent='请手动复制下方提示词'
 }
}
function output(ex,l,r){
 ex.web_render(l.length)
 const mem=ex.memory.buffer
 l.set(new Float32Array(mem,ex.web_out_l(),l.length));r.set(new Float32Array(mem,ex.web_out_r(),l.length))
 for(let i=0;i<l.length;i++){l[i]*=.7;r[i]*=.7}
}
const jadeSim=makeJade()
let firmwareSuffix='',editorView,lessonView,compact
function gotoLesson(id){
 const hash='#sound-'+id
 if(location.hash===hash)lessonView.open(id)
 else location.hash=hash
}
function openDraft(project,samples){
 jadeSim.project(project,samples)
 location.hash='sim'
}
function openInRiver(){
 const source=ensureSong(),playing=channel==='ls'
 listening.release()
 disconnect()
 // Listening pauses by disconnecting the output. Hardware PLAY uses a flag.
 if(!playing&&(source.device.status(0)&1024))listening.tap(source,10)
 jadeSim.receive(source,+$('masterGain').value,playing)
 song=null;elapsed=level=amp=0
 updateTime(0);listening.loaded(false);playingUI()
 location.hash='sim-l'
}

function navigate(){
 const hash=location.hash.slice(1)||(listener?'':sheet?'studio':'home')
 const page=/^(home|about|ai|listen|sim(-l|-demo)?|engine(-[0-3])?|studio|sound(-[a-zA-Z0-9]+)?|install(-l)?|guide(-l)?|source)$/.test(hash)
 const longScore=hash.startsWith('score=')
 const shortScore=sheet&&!page&&!longScore&&!/^[A-Za-z0-9_-]{32}$/.test(hash)
 const score=longScore?hash.slice(6):shortScore?hash:null
 const direct=!page&&score===null&&(listener||/^[A-Za-z0-9_-]{32}$/.test(hash))
 let take,problem
 if(direct)try{
  // The fragment is authoritative. A missing fragment opens the theme on its own.
  const theme=new URLSearchParams(location.search).get('t')
  take=hash?makeTake(0,hash):makeTake(/^\d{2}$/.test(theme)&&+theme<titles.length?+theme:0)
 }catch(e){problem=e.message}
 const landing=shortScore?'studio':listener&&take?'listen':''
 const route=landing?'mini':direct?'listen':score!==null?'studio':hash==='ai'||hash==='about'?'home':page?hash:'home'
 const name=route.split('-')[0],ls=route.endsWith('-l')
 compact=null
 if(['sim','install','guide'].includes(name))firmwareSuffix=ls?'-l':''
 else if(name==='listen')firmwareSuffix='-l'
 else if(name==='studio')firmwareSuffix=''
 if(name!=='home'&&name!=='listen'||channel!=='ls')disconnect()
 jadeSim.leave();listening.release();playingUI()
 if(name!=='studio')editorView?.leave()
 if(name!=='sound')lessonView?.stop()

 all('.view').forEach(s=>s.hidden=s.id!==name)
 all('nav a').forEach(a=>{
  const base=a.hash.split('-')[0]
  if(['#install','#guide','#sim'].includes(base))a.setAttribute('href',base+firmwareSuffix)
  a.classList.toggle('on',base==='#'+name)
  if(base==='#'+name)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
 })
 all('[data-match]').forEach(a=>{
  const selected=a.dataset.match===(route==='sim-demo'?'sim':route)
  a.classList.toggle('on',selected)
  if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
 })
 if(name==='install')installPanel(ls)
 if(['home','listen'].includes(name)){$(name+'player').append($('player'));playingUI()}
 if(name==='engine')voices(Number(route.split('-')[1]))
 if(name==='guide')manual(ls)
 if(name==='sim')jadeSim.enter(ls,route==='sim-demo')
 if(name==='source'){
  const paintings=studioArt()
  all('[data-scroll]').forEach(img=>{if(!img.hasAttribute('src'))img.src=paintings[img.dataset.scroll]})
 }
 if(take)loadTake(take,false,true)
 if(problem){disconnect();playingUI();sharePanel(problem)}
 if(landing)openMini(landing,score)
 links()
 if(name==='sound'){
  lessonView??=mountLesson($('lessonRoot'),gotoLesson)
  if(route.includes('-'))lessonView.open(route.slice(6))
  else {window.scrollTo(0,0);lessonView.open()}
 }else{
  window.scrollTo(0,0)
  if(hash==='about')$('about').scrollIntoView({block:'start'})
  if(hash==='ai')$('ai').scrollIntoView({block:'center'})
  if(name==='studio'){
   editorView??=mountStudio($('editorRoot'),openDraft)
   editorView.open(score)
  }
 }
}
$('homeplayer').append($('player'))
window.addEventListener('load',()=>{
 const h=location.hash
 if(h==='#ai')$('ai').scrollIntoView({block:'center'})
 else if(h==='#about')$('about').scrollIntoView({block:'start'})
 else if(h.startsWith('#sound-'))lessonView?.open(h.slice(7))
 else if(!h.startsWith('#score='))window.scrollTo(0,0)
});window.addEventListener('hashchange',()=>guard(navigate));startLocales();guard(navigate)
