// SPDX-License-Identifier: AGPL-3.0-only
// Keep the audio session, unsaved score and link fragment alive across languages.
let siteLocale=addressLanguage()||(/^\/en(?:\/|$)/.test(location.pathname)?'en':savedLanguage())
const installerURL=()=>languagePaths[siteLocale]+'/firmware/'
const originalText=new WeakMap(),originalFields=new WeakMap()
const siteTerms=new RegExp(Object.keys(siteEnglish).filter(k=>/^[㐀-鿿]{2,}$/.test(k)).sort((a,b)=>b.length-a.length).join('|'),'g')
function siteText(text){
 if(siteLocale==='zh-Hans')return text
 if(siteLocale==='zh-Hant')return text.replace(/[㐀-鿿]+/g,k=>siteTraditional[k]??k)
 const k=text.trim()
 if(!/[㐀-鿿。]/.test(k))return text
 let result=siteEnglish[k]
 if(result===undefined){
  result=k.replace(/第 (\d+) 句 \/ (\d+) 句/g,'Phrase $1 / $2').replace(/^第 (\d+) 句，共 (\d+) 句。弹两三个音，停一拍听回应。$/,'Phrase $1 of $2. Play a few notes, then pause for the reply.')
   .replace(/^第\s*(\d+)–(\d+)\s*份，共\s*(\d+)\s*份$/,'$1–$2 of $3')
   .replace(/第\s*(\d+)\s*句/g,'Phrase $1').replace(/第([一二三四])声部/g,(_,c)=>'Part '+('一二三四'.indexOf(c)+1))
   .replace(/^(一|二|三|四)声部$/g,(_,c)=>'Part '+('一二三四'.indexOf(c)+1))
   .replace(/下一句转入「(.+?)」/,'Next phrase → $1').replace(/下一句切换到《(.+?)》/,'Next phrase → $1')
   .replace(/^在安装工具中选择 (.+)，或选取已下载的对应固件文件。$/,'Choose $1 in the installer or open the matching firmware file.')
   .replace(/^下载后用 Chrome 或 Edge 打开 HTML 文件，选择流觞 (.+)。已安装同版本时可选「重新安装」。$/,'Open the downloaded HTML file in Chrome or Edge and select LiuShang $1. To install the same version again, choose Reinstall.')
   .replace(/^文件与(.+?) 的校验值一致。$/,'File verified for $1.')
   .replace(/^安装(.+?)固件$/,'Install $1 firmware').replace(/(\d+) 种音色/g,'$1 sounds').replace(/(\d+) 种/g,'$1 sounds')
   .replace(/(\d+) 步/g,'$1 steps').replace(/^跟弹第 (\d+) 键$/,'Play key $1')
   .replace(/调节屏幕上的第\s*(\d+)\s*个参数/g,'Adjust parameter $1')
   .replace(/[㐀-鿿]+/g,run=>siteEnglish[run]??run.replace(siteTerms,x=>siteEnglish[x]))
   .replace(/。/g,'.').replace(/[，、]/g,', ').replace(/（/g,' (').replace(/）/g,')')
 }
 return text.replace(k,()=>result)
}
function localNode(node){
 const current=node.data
 const previous=originalText.get(node)
 if(!previous&&!/[㐀-鿿。]/.test(current))return
 if(node.parentElement?.closest('svg,script,style,textarea,code,pre,.locale,[translate=no]'))return
 const original=previous?.shown===current?previous.original:current
 let shown=siteText(original)
 if(siteLocale==='en'&&node.parentElement?.matches('p,li')){
  if(node.previousSibling&&/^[a-zA-Z0-9]/.test(shown))shown=' '+shown
  if(node.nextSibling&&/[a-zA-Z0-9.]$/.test(shown))shown+=' '
 }
 originalText.set(node,{original,shown})
 if(shown!==current)node.data=shown
}
const siteAttrs=['aria-label','aria-valuetext','title','placeholder','alt']
function localFields(el){
 if(el.closest('.locale,svg,[translate=no]'))return
 for(const a of siteAttrs){
  if(!el.hasAttribute(a))continue
  const current=el.getAttribute(a)
  const state=originalFields.get(el)||{}
  const original=state[a]?.shown===current?state[a].original:current
  const shown=siteText(original)
  state[a]={original,shown}
  originalFields.set(el,state)
  if(shown!==current)el.setAttribute(a,shown)
 }
}
function translateTree(root){
 if(root.nodeType===3)return localNode(root)
 if(!root.querySelectorAll)return
 if(root.nodeType===1)localFields(root)
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
 while(walk.nextNode())localNode(walk.currentNode)
 root.querySelectorAll('[aria-label],[aria-valuetext],[title],[placeholder],[alt]').forEach(localFields)
}
const translationObserver=new MutationObserver(records=>{
 for(const r of records){
  if(r.type==='attributes')localFields(r.target)
  else if(r.type==='characterData')localNode(r.target)
  else for(const node of r.addedNodes)if(node.isConnected)translateTree(node)
 }
})
function watchTranslations(tree){
 translateTree(tree)
 translationObserver.observe(tree,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:siteAttrs})
}
function startLocales(){
 const books=$('books'),originalBooks=books.innerHTML,originalPrompt=$('aiPrompt').value
 const prompt='Transcribe the attached numbered or staff notation into a playable SiZhu score. Follow the format and instrument IDs at https://sizhu.org/llms.txt and preserve the key, meter, tempo and parts. Please ask me about anything unclear. Use up to four tracks and 64 steps per track. Split longer scores at phrase boundaries, check the duration of each part, then give me a clickable link starting with https://sizhu.org/s# for each section in order.'
 function apply(first){
  document.documentElement.lang=siteLocale
  const entry=/\/s(?:\.html)?$/.test(location.pathname)?1:/\/(?:l|Liushang)(?:\.html)?$/.test(location.pathname)?2:0
  document.title=({en:['SiZhu & LiuShang · Chinese instruments','SiZhu · Listen to a score & compose','LiuShang · Improvised Ensemble'],'zh-Hant':['絲竹與流觴 · SiZhu & LiuShang','絲竹 · 樂譜試聽與編曲','流觴 · 即興合奏'],'zh-Hans':['丝竹与流觞 · SiZhu & LiuShang','丝竹 · 乐谱试听与编曲','流觞 · 即兴合奏']})[siteLocale][entry]
  all('.locale select').forEach(el=>el.value=siteLocale)
  all('a[data-installer],#launchTool:not([download])').forEach(el=>el.href=installerURL())
  for(const a of all('a[data-wiki]')){
   a.href=siteLocale==='en'&&a.dataset.english!=='Mi_Youren'?'https://en.wikipedia.org/wiki/'+a.dataset.english:'https://zh.wikipedia.org/wiki/'+a.dataset.wiki
  }
  $('aiPrompt').value=siteLocale==='en'?prompt:siteText(originalPrompt)
  const opened=all('#books details[open]').map(el=>el.id)
  if(!first||siteLocale==='en')books.innerHTML=siteLocale==='en'?englishBooks:originalBooks
  for(const id of opened)if($(id))$(id).open=true
  watchTranslations(document.body)
  if(!first){
   if(!$('guide').hidden)manual(firmwareSuffix==='-l')
   editorView?.language()
   jadeSim.relabel()
   if(lessonView){
    lessonView.stop()
    $('lessonRoot').replaceWith($('lessonRoot').cloneNode(false))
    lessonView=null
    if(!$('sound').hidden){
     lessonView=mountLesson($('lessonRoot'),gotoLesson)
     lessonView.open(location.hash.split('#sound-')[1])
    }
   }
   links()
  }
 }
 for(const select of all('.locale select'))select.onchange=()=>{
  if(!languages.includes(select.value))return
  siteLocale=select.value
  try{localStorage.setItem(languageKey,siteLocale)}catch{}
  if(/^\/(?:zh-hans|zh-hant|en)(\/|$)/.test(location.pathname)){
   const path=location.pathname.replace(/^\/(?:zh-hans|zh-hant|en)/,'/'+siteLocale.toLowerCase())
   history.replaceState(history.state,'',path+location.search+location.hash)
  }
  apply(false)
 }
 apply(true)
}
