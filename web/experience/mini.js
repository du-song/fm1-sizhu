// A shared URL has one compact view. The full page reuses its live session.
function openMini(destination,payload){
 const score=destination==='studio'
 const state=compact={score,seconds:0,amp:0,ratio:0,started:false,pending:false}
 const cover=$('miniCover'),button=$('miniPlay'),status=$('miniStatus')
 const canvas=$('miniRibbon'),ctx=canvas.getContext('2d')
 const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
 $('mini').classList.toggle('riverMini',!score)
 cover.classList.toggle('scoreCover',score)
 $('miniTitle').translate=!score
 $('miniKind').textContent=score?'乐谱试听':'流觞即兴'
 $('miniMore').href='#'+destination
 $('miniTarget').textContent=score?'进入编曲':'打开完整播放器'
 $('miniControls').hidden=status.hidden=true
 button.onclick=null
 function caption(name,meta){
  $('miniTitle').textContent=name
  $('miniTitle').classList.toggle('long',Array.from(name).length>10)
  $('miniMeta').textContent=meta
 }
 if(score){
  try{
   editorView??=mountStudio($('editorRoot'),openDraft)
   const card=editorView.preview(payload)
   caption(card.title,card.meta)
   state.seed=Array.from(card.title).reduce((x,c)=>(x*31+c.codePointAt(0))>>>0,31)
  }catch(e){
   caption('乐谱无法打开','')
   status.textContent='请检查链接是否完整，或在编曲页导入乐谱文件。'
   status.hidden=false
   return
  }
 }
 if(!score){
  ensureSong().frame()
  $('miniReplay').onclick=()=>guard(()=>{
   if(state!==compact)return
   loadTake(current,false,true,false);playTake();paint()
  })
  $('miniShare').onclick=()=>sharePanel()
 }
 $('miniControls').hidden=false
 function paint(){
  if(state!==compact)return
  let active,levelNow
  if(score){
   const p=editorView.position()
   active=!!p.active&&!p.paused
   levelNow=p.power||0
   if(p.active){
    state.started=true
    state.seconds=p.seconds||0
    state.ratio=p.duration?Math.min(1,state.seconds/p.duration):0
    state.total=p.duration
    status.hidden=true
   }else if(p.error){
    status.textContent=p.error;status.hidden=false
   }else if(state.started){
    state.seconds=state.total||state.seconds
    state.ratio=1
   }
  }else{
   active=channel==='ls'
   if(state.take!==current.hash){
    state.take=current.hash
    const s=current.state
    $('miniBand').textContent=s.slice(29,29+s[7]).map((id,i)=>riverUI.instruments[id]+(s[14]>>i&1?'（静音）':'')).join(' · ')
    caption(titles[current.id],riverUI.styles[current.pal]+' · '+current.bpm+' BPM')
   }
   state.seed=current.seed;state.seconds=elapsed;state.ratio=progress;levelNow=level
  }
  state.amp+=(levelNow-state.amp)*.17
  paintRibbon(canvas,ctx,state.seconds,state.seed,state.amp,state.ratio)
  const stamp=time(state.seconds)
  if(stamp!==state.stamp){state.stamp=stamp;$('miniClock').textContent=stamp}
  const percent=Math.round(state.ratio*100)
  if(state.percent!==percent){state.percent=percent;$('miniFlow').setAttribute('aria-valuenow',String(percent))}
  const action=active?'暂停':state.ratio>=1?'重播':state.seconds?'继续播放':'播放'
  if(action!==state.action){
   state.action=action;button.innerHTML=icon(active?'pause':state.ratio>=1?'redo':'play')
   if(!score)button.append(active?'暂停':state.seconds?'继续':'播放')
   button.setAttribute('aria-label',action);button.setAttribute('aria-pressed',String(active))
  }
  if(active&&!state.pending){
   state.pending=true
   requestAnimationFrame(()=>{state.pending=false;paint()})
  }
 }
 button.onclick=()=>guard(()=>{
  if(state!==compact)return
  if(score)editorView.toggle()
  else playTake()
  paint()
 })
 paint()
}

// Keep the current section beside the waveform. The full player has the timeline.
function miniScene(lcd,s){
 frameTo($('miniScene'),lcd)
 const i=riverUI.stages.findLastIndex((_,i)=>s[3]>=riverUI.cuts[i])
 if(compact.stage!==i){
  compact.stage=i
  $('miniStage').textContent=riverUI.stages[i]
 }
}
