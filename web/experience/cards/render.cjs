// SPDX-License-Identifier: AGPL-3.0-only
// Optional. Render the three static social previews with Playwright and Chrome.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path')
const data=(name,type='image/webp')=>'data:'+type+';base64,'+fs.readFileSync(path.resolve(__dirname,name)).toString('base64')
const brush=data('../../../src/assets/fonts/MaShanZheng-Regular.ttf','font/ttf')
const latin=data('../../../src/assets/fonts/InterTight[wght].ttf','font/ttf')
const favicon=data('../../media/favicon.svg','image/svg+xml')
const items=[
 ['home','丝竹','SiZhu','中国传统乐器 · 声音合成引擎','Chinese instruments & sound synthesis','1985.366','#f6f2e7'],
 ['score','丝竹乐谱','','','SiZhu Score Editor','2023.161','#e8f1e9'],
 ['listen','流觞即兴','','','Generated with LiuShang','1968.213','#f7ecd8']
]
function decoration(key){
 let svg=''
 if(key==='score'){
 for(let i=0;i<4;i++){
 const rows=[[1,3,2,1,4,2,3,5],[3,5,1,6,3,1,1,2],[7,1,4,2,5,1,2],[1,1,1,1,1,3,1,1,2,1,2,1,1]][i]
 let x=0
 for(const width of rows){svg+='<rect x="'+x+'" y="'+(14+i*17)+'" width="'+(width*16-5)+'" height="11" rx="3" fill="'+['#136351','#47806f','#bd6948','#92ac95'][i]+'"/>';x+=16*width}}
 }else for(let i=0;i<18;i++){
 let p=''
 for(let x=0;x<=430;x+=2){
 const t=x/430,y=45+Math.sin(Math.PI*t)**1.5*(27*Math.sin(16*t-i*.11)+12*Math.sin(27*t+i*.12))
 p+=(x?'L':'M')+x+','+y.toFixed(1)
 }
 svg+='<path d="'+p+'" stroke="'+(i<13?'#126957':'#b26839')+'" opacity=".72" fill="none"/>'
 }
 return '<svg width="440" height="90">'+svg+'</svg>'
}
// Keep the same scroll and paper behind both the generic card and shared scores.
function scoreBackground(){
 const [,,,,,picture,paper]=items.find(([key])=>key==='score')
 return {paper,art:data('../../media/scrolls/'+picture+'.webp')}
}
module.exports={brush,latin,favicon,decoration,scoreBackground}
if(require.main===module)(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-sync','--disable-background-networking','--mute-audio']})
 try{
 const page=await browser.newPage({viewport:{width:1200,height:630},offline:true})
 for (const [key,title,name,zh,en,picture,paper] of items){
 if(process.argv[2]&&key!==process.argv[2])continue
 const heading=key==='home'?
   `<h1>${title}<span>${name}</span></h1><h2>${zh}</h2><p>${en}</p>`:
   `<h1>${title}</h1><p>${en}</p>`
 const art=data('../../media/scrolls/'+picture+'.webp')
 await page.setContent(`<meta charset="utf-8"><style>
 @font-face{font-family:Brush;src:url(${brush})}
 @font-face{font-family:Tight;src:url(${latin});font-weight:100 900}*{box-sizing:border-box}
 body{background:${paper};color:#0d4135;margin:0;font-family:"Songti SC","Noto Serif CJK SC",serif}
 .picture{position:absolute;inset:0 0 0 325px;background:url(${art}) center / cover;mask-image:linear-gradient(90deg,transparent,#000 62%);mix-blend-mode:multiply;opacity:.94}
 main{position:absolute;left:84px;top:54px}h1{font:160px/1.1 Brush;letter-spacing:-.035em;margin:40px 0 18px -8px}h1 span{font:italic 68px Georgia;margin-left:29px;letter-spacing:-.025em}
 .score h1,.listen h1{font-size:137px;letter-spacing:-.015em;line-height:1.15;margin:71px 0 21px -8px}
 .score p,.listen p{font:italic 46px/1.2 Georgia;color:#103f35;letter-spacing:-.015em;margin:0 0 65px}
 .listen main{left:90px;top:75px}
 .listen h1{font-size:130px;margin-top:60px}
 .listen p{font-size:43px;margin-bottom:54px}
 .score .picture,.listen .picture{mask-image:linear-gradient(90deg,transparent 6%,#0003 34%,#000 68%)}
 aside{display:flex;align-items:center;gap:16px;font:500 32px Tight;letter-spacing:.025em}
 aside img{height:58px;width:58px}
 h2{font-size:39px;margin:0 0 12px;letter-spacing:.045em;font-weight:600}p{font:500 31px Tight;color:#48655b;margin:0 0 47px}
 </style><body class="${key}"><div class="picture"></div><main><aside><img alt="" src="${favicon}">sizhu.org</aside>${heading}${decoration(key)}</main>`)
 await page.evaluate(async()=>{
   await document.fonts.ready
   if(!document.fonts.check("160px Brush")||!document.fonts.check("500 32px Tight"))throw Error('Brand fonts unavailable')
   await document.querySelector('aside img').decode()
 })
 await page.screenshot({type:'jpeg',quality:94,path:path.join(__dirname,key+'.jpg')})
 }
 }finally{await browser.close()}
})()
