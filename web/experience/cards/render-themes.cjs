// SPDX-License-Identifier: AGPL-3.0-only
// Run after building the website. Render the firmware's own, fixed-seed
// landscapes offline so a crawler never has to wait for audio or JS.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path')
const {brush,latin,favicon,decoration}=require('./render.cjs')
const root=path.resolve(__dirname,'../../build/pages')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--disable-sync','--disable-background-networking','--mute-audio']})
 try{
  const app=await browser.newPage()
  await app.route('**/*',r=>{
   const u=new URL(r.request().url())
   if(u.origin!=='https://sizhu.org')return r.abort()
   return r.fulfill({path:path.join(root,u.pathname==='/l'?'l.html':u.pathname)})
  })
  await app.goto('https://sizhu.org/l')
  const themes=await app.evaluate(()=>titles.map((title,id)=>{
   const canvas=document.createElement('canvas')
   canvas.width=canvas.height=240
   const t=makeTake(id,null,0x534e4f47)
   synth(LS,0,f=>frameTo(canvas,f.lcd),0,null,t.take).frame()
   return {title,en:siteEnglish[title],scene:canvas.toDataURL()}
  }))
  const page=await browser.newPage({viewport:{width:1200,height:630},offline:true})
  for(const [i,{title,en,scene}] of themes.entries()){
   const id=String(i).padStart(2,'0')
   await page.setContent(`<meta charset="utf-8"><style>
    @font-face{font-family:Brush;src:url(${brush})}
    @font-face{font-family:Tight;src:url(${latin});font-weight:100 900}
    body{margin:0;background:linear-gradient(115deg,#fbf8ee,#e3ebe1);color:#0d4135}
    main{position:absolute;top:58px;left:71px}
    aside{display:flex;align-items:center;gap:16px;font:500 32px Tight;letter-spacing:.025em}
    aside img{width:58px;height:58px}
    h1{font:126px/1.12 Brush;letter-spacing:-.025em;margin:67px 0 12px -7px}
    p{font:italic 52px/1.16 Georgia;margin:0 0 33px}
    footer{font:500 24px Tight;letter-spacing:.015em;margin-top:24px}
    footer b{font:35px Brush;margin-right:16px}
    .art{position:absolute;right:45px;top:45px;width:540px;height:540px;image-rendering:pixelated;box-shadow:0 10px 30px #19382d26}
   </style><img class="art" src="${scene}"><main><aside><img src="${favicon}">sizhu.org</aside>
   <h1>${title}</h1><p>${en}</p>${decoration('listen')}
   <footer><b>流觞即兴</b>Liu Shang Improvised Ensemble</footer></main>`)
   const edge=await page.evaluate(async()=>{
    await Promise.all([document.fonts.ready,...Array.from(document.images,i=>i.decode())])
    return document.querySelector('main').getBoundingClientRect().right
   })
   if(edge>600||!en)throw Error('Check layout '+id+' '+edge)
   await page.screenshot({type:'jpeg',quality:93,path:path.join(__dirname,'theme-'+id+'.jpg')})
   console.log(id,title,en)
  }
 }finally{await browser.close()}
})()
