// SPDX-License-Identifier: AGPL-3.0-only
// Keep the editor's project, media, sample and history code inside its own DOM.
// This editor edits a copy and connects only to the website's virtual FM-1.
const device=null,live={active:false,models,accepts:()=>true}
const player=new Audio(),dialog=$('dialog'),library=songs.slice()
const groups=['All',...new Set(songs.map(s=>s.group))],limit=12
let group='All',busy=false,offset=0
const editorLabels=Array.from(root.querySelectorAll('[data-zh]'),e=>[e,e.innerHTML])
function updateEditorLabels(){
 for(const [el,en] of editorLabels)el.innerHTML=local(en,el.dataset.zh,el.dataset.zhHant)
 for(const el of root.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
}
updateEditorLabels()
for(const el of root.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
$('visualToggle').title='可视化'
$('filter').placeholder='按曲名、乐器或技法搜索'
$('filter').setAttribute('aria-label',$('filter').placeholder)
$('import').title='导入丝竹工程、JSON 乐谱或 MIDI 文件'
$('toPanel').title='把当前草稿载入丝竹模拟器，不连接真机'
$('draftDownload').title='下载 MIDI、音频或视频'
$('pitchDown').setAttribute('aria-label','降低半音')
$('pitchUp').setAttribute('aria-label','升高半音')
const studio=createStudio()
function draw(){
  const q=$('filter').value.toLowerCase().trim()
  const available=library.length>songs.length?[...groups,'Imported']:groups
  const items=library.filter(s=>matches(q,s.trackIds?.[0],[s.title,s.en,s.inst,s.zhInst,s.bpm,s.code,s.techniques,s.techniques?.map(englishTechnique)]))
  const list=g=>g==='All'?items:items.filter(s=>s.group===g)
  $('groups').innerHTML=available.map(g=>'<button aria-pressed="'+(group===g)+'" data-group="'+esc(g)+'">'+tr(g)+' <small>'+list(g).length+'</small></button>').join('')
  const rows=list(group)
  if(offset>=rows.length||offset<0)offset=0
  const stop=Math.min(offset+limit,rows.length)
  $('songs').innerHTML=rows.slice(offset,stop).map(s=>{
    const title=esc(s.bytes?s.en:local(s.en||s.title,s.title))
    const ref=s.ref?'<a href="'+esc(s.ref)+'" target="_blank" rel="noreferrer noopener">参考乐谱 ↗</a>':''
    return '<article data-index="'+s.id+'"><div><b>'+title+'</b><small>'+esc(local(s.inst,s.zhInst||s.inst))+' · '+s.bpm+' BPM'+(s.steps?' · '+s.steps+' 步':'')+'</small></div><div class="gesture">'+esc(s.techniques?.map(t=>local(englishTechnique(t),t)).join(' · ')||'')+'</div>'+ref+
       '<button data-action="edit" aria-label="编辑 '+title+'">编辑</button><button data-action="hear" aria-label="试听 '+title+'">'+icon('play')+'试听</button><button data-action="save" aria-label="保存 '+title+' 的工程" title="保存工程 JSON">'+icon('download')+'</button></article>'
  }).join('')||'<p class="empty">没有匹配的原稿，试试其他曲名或乐器。</p>'
  if(rows.length>limit)$('songs').insertAdjacentHTML('beforeend','<div class="turnPage"><span>第 '+(offset+1)+'–'+stop+' 份，共 '+rows.length+' 份</span><button data-page="-1" '+(!offset?'disabled':'')+'>上一页</button><button data-page="1" '+(stop===rows.length?'disabled':'')+'>下一页</button></div>')
}
function resetList(){offset=0;draw()}
$('filter').oninput=resetList
$('groups').onclick=e=>{
  const button=e.target.closest('[data-group]')
  if(button){group=button.dataset.group;resetList()}
}
$('songs').onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.page){
    offset+=Number(b.dataset.page)*limit;draw()
    $('groups').scrollIntoView({block:'start'})
    return
  }
  const entry=library[Number(b.closest('article').dataset.index)]
  if(b.dataset.action==='save')return downloadSong(entry)
  studio.select(entry,true)
  if(b.dataset.action==='hear')$('draftPlay').click()
}
async function task(fn){
  if(busy)return
  busy=true;studio.stop();$('studio').inert=true
  try{offset=0;await fn()}catch(error){notice(errorText(error),true)}
  finally{busy=false;$('studio').inert=false}
}
function leave(){
  studio.stop()
  player.pause()
  for(const d of root.querySelectorAll('dialog[open]'))d.close()
}
// The compact player and the editor share one draft and one audio session.
const normalPlay=$('draftPlay').onclick
function resumeDraft(session){
  session.paused=false
  $('draftPlay').innerHTML=icon('stop')+'停止'
  session.audio.resume().catch(()=>{if(studio.session===session)studio.stop()})
}
$('draftPlay').onclick=()=>{
  if(studio.session?.paused)resumeDraft(studio.session)
  else normalPlay()
}
studio.render();draw()
watchTranslations(root)
return {
  leave,
  language(){
    setLanguage(siteLocale)
    updateEditorLabels()
    studio.render()
    draw()
    translateTree(root)
  },
  preview(text){
    offset=0
    const file=Score.fromLink(text),score=[].concat(file)[0]
    const title=new URLSearchParams(location.search).get('t')?.normalize('NFC').trim()
    if(score&&typeof score==='object'&&!score.title&&title&&Array.from(title).length<=48&&!/[\u0000-\u001f\u007f]/.test(title)){
      score.title=title
    }
    // The public instrument list is descriptive. Only the score drives playback.
    const song=openScore(file,true)
    const voices=score.tracks.map((t,i)=>models.find(m=>m.id===song.trackIds[i])?.zh||t.engine||'合成器')
    const name=score.title||score.name||'无题'
    return {title:String(name),meta:[...new Set(voices)].join(' · ')+' · '+song.bpm+' BPM'}
  },
  toggle(){
    const session=studio.session
    if(!session||session.paused){$('draftPlay').click();return}
    session.paused=true
    $('draftPlay').innerHTML=icon('play')+'继续'
    session.audio.suspend().catch(()=>{if(studio.session===session)studio.stop()})
  },
  position(){
    const session=studio.session
    if(!session)return {error:$('draftHint').textContent.startsWith('无法试听')?'无法试听，请在编曲页检查乐谱。':''}
    const {audio,gain,paused,duration}=session
    if(!audio||!gain)return {active:true,paused}
    if(!session.meter){
      session.meter=audio.createAnalyser()
      session.meter.fftSize=512
      session.samples=new Float32Array(session.meter.fftSize)
      gain.connect(session.meter)
      session.at=audio.currentTime
    }
    session.meter.getFloatTimeDomainData(session.samples)
    let power=0
    for(const v of session.samples)power+=v*v
    const seconds=audio.currentTime-session.at
    return {active:true,paused,seconds,duration,power:Math.min(1,Math.sqrt(power/session.samples.length)*8)}
  },
  open(text){
    if(text!==null){offset=0;openScore(text)}
  }
}
