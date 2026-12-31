// SPDX-License-Identifier: AGPL-3.0-only
// Run render-score.cjs --bake with Playwright, Chrome, sharp and pngjs.
// Store the approved artwork and whole typeset instrument labels, not OS fonts.
const fs=require('fs'),path=require('path'),sharp=require('sharp'),{PNG}=require('pngjs')
async function bakeCard(page,voices){
 const labels=await page.evaluate(async voices=>{
  document.querySelector('main svg').style.visibility='hidden'
  document.querySelector('p').style.height='51px'
  document.querySelector('small').style.height='36px'
  if(document.querySelector('footer').getBoundingClientRect().top<520)throw Error('Score footer overlaps tracks')
  await Promise.all([document.fonts.ready,document.querySelector('img').decode()])
  const canvas=document.createElement('canvas')
  canvas.width=600;canvas.height=64
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  function text(value,english){
   ctx.clearRect(0,0,600,64)
   ctx.font=english?'italic 27px Georgia':'600 38px "Songti SC"'
   ctx.letterSpacing=english?'.405px':'1.52px'
   const w=Math.ceil(ctx.measureText(value).width),h=english?40:54
   if(w>590)throw Error('Label too wide: '+value)
   ctx.fillText(value,4,english?29:40)
   const data=ctx.getImageData(0,0,w+8,h).data
   const alpha=[]
   for(let j=3;j<data.length;j+=4)alpha.push(data[j])
   return {w:w+8,h,advance:w,mask:btoa(String.fromCharCode(...alpha))}
  }
  return Object.fromEntries([['dot',{en:' · ',zh:' · '}],...voices].map(([id,{zh,en}])=>
   [id,{zh,en,cn:text(zh,false),latin:text(en,true)}]))
 },voices)
 const image=await page.screenshot({type:'png'})
 const packed=await sharp(image).png({palette:true,colours:256,dither:0,effort:8}).toBuffer()
 const {data,width,height}=PNG.sync.read(packed)
 if(width!==1200||height!==630)throw Error('Card dimensions')
 const pixels=Buffer.alloc((width+1)*height),palette=Buffer.alloc(768),index=new Map()
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const pos=4*(y*width+x),rgb=data.readUIntBE(pos,3)
  if(!index.has(rgb)){
   palette.writeUIntBE(rgb,3*index.size,3)
   index.set(rgb,index.size)
  }
  pixels[y*(width+1)+1+x]=index.get(rgb)
 }
 if(index.size>256)throw Error('Indexed artwork required')
 // libvips rounds palette depths to powers of two. Merge the nearest colors
 // until there is room for all three type ramps and the track indicators.
 const lookup=Uint8Array.from({length:256},(_,i)=>i)
 const rgb=i=>Array.from(palette.subarray(i*3,i*3+3))
 for(let n=index.size;n>192;n--){
  let best=Infinity,a,b
  for(let i=0;i<n;i++)for(let j=0;j<i;j++){
   let d=0
   for(let k=0;k<3;k++)d+=(palette[3*i+k]-palette[3*j+k])**2
   if(d<best){best=d;a=i;b=j}
  }
  const last=rgb(n-1)
  for(let i=0;i<lookup.length;i++){
   if(lookup[i]===a)lookup[i]=b
   else if(lookup[i]===n-1)lookup[i]=a
  }
  palette.set(last,3*a)
 }
 for(let i=0;i<pixels.length;i++)if(i%(width+1))pixels[i]=lookup[pixels[i]]
 // Three 20-step ink ramps over the pale region and four opaque track colors.
 const paper=[232,241,233]
 ;[[13,65,53],[49,94,80],[71,104,92]].forEach((ink,k)=>{
  for(let i=0;i<20;i++)for(let j=0;j<3;j++)
   palette[(192+k*20+i)*3+j]=Math.round(paper[j]+(ink[j]-paper[j])*(i+1)/20)
 })
 Buffer.from('136351548377bd694892ac95','hex').copy(palette,252*3)
 const chunks=[palette,pixels]
 let offset=palette.length+pixels.length
 for(const pair of Object.values(labels))for(const item of [pair.cn,pair.latin]){
  const bytes=Buffer.from(item.mask,'base64')
  delete item.mask
  item.start=offset
  chunks.push(bytes);offset+=bytes.length
 }
 fs.writeFileSync(path.join(__dirname,'score-template.bin'),Buffer.concat(chunks))
 fs.writeFileSync(path.join(__dirname,'score-labels.json'),JSON.stringify(labels,null,1)+'\n')
}
module.exports={bakeCard}
