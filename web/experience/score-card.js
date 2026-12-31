// SPDX-License-Identifier: AGPL-3.0-only
// Share images are derived exclusively from these two public query fields.
const cards=/*@@cards@@*/{}
function scoreCard(url){
 const p=url.searchParams
 if(p.getAll('t').length!==1||p.getAll('i').length!==1)return null
 const title=p.get('t').normalize('NFC').trim(),ids=p.get('i').split(',')
 if(!title||Array.from(title).length>48||/[\p{C}\p{Zl}\p{Zp}<>\uFFFD]/u.test(title))return null
 if(ids.length>4||ids.some(i=>!/^[1-9]\d{0,2}$/.test(i)||!Object.hasOwn(cards.labels,i)))return null
 for(const c of title){
  const code=c.codePointAt(0)
  if(!cards.coverage.some(([a,b])=>a<=code&&code<=b))return null
 }
 const parts=[...new Set(ids)],query='?t='+encodeURIComponent(title)+'&i='+parts.join(',')
 return {title,parts,query,path:'/og/s/'+cards.version+'.png'+query}
}

// PNG with a fixed indexed palette. Store DEFLATE blocks without searching
// for matches. This caps work and output size regardless of the title.
const crcTable=Uint32Array.from({length:256},(_,i)=>{
 for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0)
 return i
})
function png(palette,pixels){
 const packed=new Uint8Array(6+pixels.length+5*Math.ceil(pixels.length/65535))
 packed.set([0x78,1])
 let at=2,a=1,b=0
 for(let i=0;i<pixels.length;i+=65535){
  const n=Math.min(65535,pixels.length-i)
  packed.set([+(i+n===pixels.length),n,n>>8,~n,~n>>8],at);at+=5
  packed.set(pixels.subarray(i,i+n),at);at+=n
  for(let j=i;j<i+n;j++){a+=pixels[j];b+=a}
  a%=65521;b%=65521
 }
 new DataView(packed.buffer).setUint32(at,(b<<16)|a)
 const out=new Uint8Array(8+4*12+13+palette.length+packed.length),view=new DataView(out.buffer)
 out.set([137,80,78,71,13,10,26,10])
 at=8
 function chunk(name,bytes){
  view.setUint32(at,bytes.length);at+=4
  const from=at
  for(let k=0;k<4;k++)out[at++]=name.charCodeAt(k)
  out.set(bytes,at);at+=bytes.length
  let crc=0xffffffff
  for(let i=from;i<at;i++)crc=(crc>>>8)^crcTable[(crc^out[i])&255]
  view.setUint32(at,~crc);at+=4
 }
 chunk('IHDR',Uint8Array.of(0,0,4,176,0,0,2,118,8,3,0,0,0))
 chunk('PLTE',palette)
 chunk('IDAT',packed)
 chunk('IEND',new Uint8Array())
 return out
}

async function drawScore(env,url,card){
 const files=new Map()
 function load(path){
  if(!files.has(path))files.set(path,env.ASSETS.fetch(new URL(path,url).href).then(res=>{
   if(!res.ok)throw Error('Score card asset missing')
   return res.arrayBuffer()
  }))
  return files.get(path)
 }
 // Only unpack glyphs needed by the visible title. The server never loads
 // the full font or uses the title as a file name.
 async function glyph(char){
  const code=char.codePointAt(0),batch=cards.font.findLast(([start])=>start<=code)
  if(!batch)return null
  const buffer=await load(batch[1]),v=new DataView(buffer)
  for(let pos=0;pos<v.getUint32(4,true)-8;pos+=8){
   if(v.getUint32(pos,true)!==code)continue
   const base=v.getUint32(pos+4,true),end=v.getUint32(pos+12,true)
   const mask=new Uint8Array(buffer,base+10,end-base-10)
   return {w:v.getUint16(base,true),h:v.getUint16(base+2,true),
    x:v.getInt16(base+4,true),y:v.getInt16(base+6,true),advance:v.getInt16(base+8,true),mask}
  }
  return null
 }
 const plate=load(cards.plate)
 // A long CJK title cannot fit even at the minimum size. Trim its
 // invisible tail before fetching glyphs to bound the number of asset reads.
 const chars=[]
 let fullWidth=0
 for(const c of card.title){
  if(/\p{Unified_Ideograph}/u.test(c)&&++fullWidth>20){chars.push('…');break}
  chars.push(c)
 }
 const unique=[...new Set([...chars,'…'])]
 const letters=new Map((await Promise.all(unique.map(glyph))).map((g,i)=>[unique[i],g]))
 const template=new Uint8Array(await plate)
 let line=chars.map(c=>letters.get(c))
 if(line.some(g=>!g))return null
 const pixels=template.subarray(768,768+630*1201)
 const width=()=>line.reduce((sum,g)=>sum+g.advance-2.85,0)
 // Fit the preview while keeping the complete title in the HTML metadata.
 if(width()>564*114/30){
  if(line.at(-1)!==letters.get('…'))line.push(letters.get('…'))
  while(width()>564*114/30)line.splice(-2,1)
 }
 const scale=Math.min(1,564/width())
 await Promise.all([...new Set(line)].map(async g=>{
  const stream=new Response(g.mask).body.pipeThrough(new DecompressionStream('deflate'))
  g.ink=new Uint8Array(await new Response(stream).arrayBuffer())
 }))
 function stamp(mask,w,h,left,top,s,ramp){
  const W=Math.round(w*s),H=Math.round(h*s),x0=Math.round(left),y0=Math.round(top)
  // Bilinear sampling keeps narrow strokes readable after fitting long titles.
  for(let y=0;y<H;y++){
   const fy=Math.max(0,(y+.5)/s-.5),py=Math.min(h-1,fy|0),mix=fy-py
   const row=py*w,next=Math.min(h-1,py+1)*w,dest=(y0+y)*1201+1+x0
   for(let x=0;x<W;x++){
    const fx=Math.max(0,(x+.5)/s-.5),px=Math.min(w-1,fx|0),right=Math.min(w-1,px+1),f=fx-px
    const lo=mask[row+px]*(1-f)+mask[row+right]*f
    const hi=mask[next+px]*(1-f)+mask[next+right]*f
    const shade=Math.round((lo+(hi-lo)*mix)*20/255)
    if(shade)pixels[dest+x]=ramp+shade-1
   }
  }
 }
 let x=83
 for(const g of line){
  stamp(g.ink,g.w,g.h,x+g.x*scale,240+(38+g.y)*scale,scale,192)
  x+=(g.advance-2.85)*scale
 }
 function labels(key,baseline,y,ramp){
  const words=card.parts.flatMap((id,i)=>i?[cards.labels.dot[key],cards.labels[id][key]]:[cards.labels[id][key]])
  const s=Math.min(1,556/words.reduce((a,b)=>a+b.advance,0))
  let cursor=90
  for(const word of words){
   stamp(template.subarray(word.start,word.start+word.w*word.h),word.w,word.h,cursor-4*s,y-baseline*s,s,ramp)
   cursor+=word.advance*s
  }
 }
 labels('cn',40,360,212);labels('latin',29,399,232)
 const rows=[[1,3,2,1,4,2,3,5,1,2],[3,4,1,6,3,1,1,2,3],[6,1,4,2,5,1,2,1,2],[1,1,1,1,1,3,1,1,2,1,2,1,1,3,4]]
 card.parts.forEach((id,i)=>{
  let left=90
  const top=465-10*card.parts.length+i*20
  for(const size of rows[i]){
   for(let j=0;j<13;j++){
    const pad=j===0||j===12?2:j===1||j===11?1:0,off=(top+j)*1201+1+left
    pixels.fill(252+i,off+pad,off+18*size-5-pad)
   }
   left+=18*size
  }
 })
 return png(template.subarray(0,768),pixels)
}

async function scoreImage(request,env,ctx,url,card){
 const fallback=()=>env.ASSETS.fetch(new URL('/media/share-score.jpg',url).href)
 if(!card)return fallback()
 const key=new Request(new URL(card.path,url))
 try{
  const cache=caches.default
  let result=await cache.match(key)
  if(!result){
   const data=await drawScore(env,url,card)
   if(!data)return fallback()
   result=new Response(data,{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=604800, immutable','X-Content-Type-Options':'nosniff'}})
   ctx.waitUntil(cache.put(key,result.clone()))
  }
  return request.method==='HEAD'?new Response(null,result):result
 }catch(e){
  console.error('Score preview unavailable',e.message)
  return fallback()
 }
}
