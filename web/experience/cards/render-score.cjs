// SPDX-License-Identifier: AGPL-3.0-only
// Local 1200x630 preview. Only the URL query is visible to the card renderer.
// LXGW_WENKAI_TC=/path/to/LXGWWenKaiTC-Medium.ttf node render-score.cjs 'https://sizhu.org/s?t=流水&i=2,33,97' path/to/preview.jpg
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path')
const {brush,latin,favicon,scoreBackground}=require('./render.cjs')
const registry=fs.readFileSync(path.join(__dirname,'../../build/pages/doc/INSTRUMENT-IDS.md'),'utf8')
const voices=new Map()
for(const line of registry.split('\n')){
 const [,id,en,zh]=line.split('|').map(k=>k.trim())
 if(/^\d+$/.test(id)&&line.split('|').length===10)voices.set(id,{zh,en})
}
if(voices.size!==54)throw Error('Rebuild the instrument index first')
const bake=process.argv[2]==='--bake'
const params=new URL(bake?'https://sizhu.org/s?t=Preview&i=2':process.argv[2]).searchParams
// Arbitrary score titles need the full typeface, not the fixed UI title subset.
const typeface=process.env.LXGW_WENKAI_TC||path.join(__dirname,'LXGWWenKaiTC-Medium.ttf')
const titleFont='data:font/ttf;base64,'+fs.readFileSync(typeface).toString('base64')
const title=(params.get('t')||'').normalize('NFC').trim()
const ids=[...new Set((params.get('i')||'').split(','))]
if(!title||Array.from(title).length>48||/[\u0000-\u001f\u007f]/.test(title)||ids.length>4||ids.some(k=>!voices.has(k)))throw Error('Use the default SiZhu card')
const instruments=ids.map(k=>voices.get(k))
const {paper,art}=scoreBackground()
const enNames=instruments.map(i=>i.en).join(' · ')
const zhNames=instruments.map(i=>i.zh).join(' · ')
// Abstract track ornament. Its rows reflect the instrumentation, never the score.
function tracks(){
 const rows=[[1,3,2,1,4,2,3,5,1,2],[3,4,1,6,3,1,1,2,3],[6,1,4,2,5,1,2,1,2],[1,1,1,1,1,3,1,1,2,1,2,1,1,3,4]]
 return instruments.map((_,i)=>{
  let x=0
  return rows[i].map(n=>{
   const block='<rect x="'+x+'" y="'+(45-ids.length*10+i*20)+'" width="'+(18*n-5)+'" height="13" rx="3" fill="'+['#136351','#548377','#bd6948','#92ac95'][i]+'"/>'
   x+=n*18
   return block
  }).join('')
 }).join('')
}
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--disable-sync','--disable-background-networking','--mute-audio']})
 try{
  const page=await browser.newPage({viewport:{width:1200,height:630},offline:true})
  await page.setContent(`<html lang="zh-Hans"><meta charset="utf-8"><style>
  @font-face{font-family:Brush;src:url(${brush})}
  @font-face{font-family:WenKaiTC;src:url(${titleFont})}
  @font-face{font-family:Tight;src:url(${latin});font-weight:100 900}
  body{margin:0;background:${paper};color:#0d4135}
  main{position:absolute;left:90px;top:75px;width:564px}
  aside{display:flex;align-items:center;gap:16px;font:500 32px Tight;letter-spacing:.025em}
  aside img{width:58px;height:58px}
  h1{display:flex;align-items:center;height:148px;font:114px/1.1 WenKaiTC,"Songti TC",serif;letter-spacing:-.025em;margin:33px 0 7px -7px}
  h1 span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  p{font:600 38px/51px "Songti SC","Noto Serif CJK SC",serif;letter-spacing:.04em;margin:0;white-space:nowrap;color:#315e50}
  small{display:block;font:italic 27px/36px Georgia,serif;letter-spacing:.015em;margin:0 0 12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#47685c}
  footer{font:500 24px Tight;letter-spacing:.015em;margin-top:15px}
  footer b{font:35px Brush;margin-right:20px}
  .art{position:absolute;inset:0 0 0 325px;background:url(${art}) center / cover;mask-image:linear-gradient(90deg,transparent 6%,#0003 34%,#000 68%);mix-blend-mode:multiply;opacity:.94}
  </style><div class="art"></div><main><aside><img src="${favicon}">sizhu.org</aside>
  <h1><span></span></h1><p></p><small lang="en"></small><svg width="440" height="90">${tracks()}</svg>
  <footer><b>丝竹乐谱</b>Composed with SiZhu</footer></main>`)
  if(bake){
   const {bakeCard}=require('./score-template.cjs')
   return await bakeCard(page,[...voices])
  }
  await page.evaluate(async({title,primary,secondary})=>{
   const name=document.querySelector('h1 span'),band=document.querySelector('p'),detail=document.querySelector('small')
   name.textContent=title
   band.textContent=primary
   detail.textContent=secondary
   await document.fonts.load('114px WenKaiTC',title)
   await Promise.all([document.fonts.ready,document.querySelector('img').decode()])
   for(const node of [name,band,detail]){
    for(let size=parseFloat(getComputedStyle(node).fontSize);node.scrollWidth>node.clientWidth&&size>(node===detail?18:24);)
     node.style.fontSize=--size+'px'
   }
   if(band.scrollWidth>band.clientWidth)throw Error('Instrument list overflow')
  },{title,primary:zhNames,secondary:enNames})
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const {root}=await cdp.send('DOM.getDocument')
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'h1 span'})
  const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId})
  console.log(title,fonts.map(f=>f.familyName+' '+f.glyphCount))
  await page.screenshot({type:'jpeg',quality:95,path:process.argv[3]})
 }finally{await browser.close()}
})()
