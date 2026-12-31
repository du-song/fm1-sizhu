// SPDX-License-Identifier: AGPL-3.0-only
// Injected at build time. Static LiuShang theme metadata and validated SiZhu score metadata.
const themes=/*@@themes@@*/{}
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url)
  if(!['GET','HEAD'].includes(request.method))return env.ASSETS.fetch(request)
  if(/^\/og\/s\/[a-f0-9]{12}\.png$/.test(url.pathname))
   return scoreImage(request,env,ctx,url,scoreCard(url))
  const match=/^\/(?:(en|zh-hant|zh-hans)\/)?([ls])$/.exec(url.pathname)
  if(!match)return env.ASSETS.fetch(request)
  const lang=match[1],score=match[2]==='s',id=url.searchParams.get('t')
  const card=score&&scoreCard(url)
  if(score?!card:(!/^\d{2}$/.test(id)||!themes[id]))return env.ASSETS.fetch(request)
  const theme=themes[id]
  const title=score?card.title+' · '+(lang==='en'?'SiZhu Score Editor':lang==='zh-hant'?'絲竹樂譜':'丝竹乐谱')
   :lang==='en'?theme.en+' · LiuShang':lang==='zh-hant'?theme.tw+' · 流觴即興':theme.cn+' · 流觞即兴'
  const query=score?card.query:'?t='+id
  const image=score?'https://sizhu.org'+card.path:theme.image
  const alt=score?title+' · '+card.parts.map(i=>cards.labels[i][lang==='en'?'en':'zh']).join(' · '):title+' · Generated with LiuShang'
  // Keep the shell independent of tracking parameters and performance data.
  url.search=''
  const clean=new Request(url,request)
  for(const name of ['if-none-match','if-modified-since','range'])clean.headers.delete(name)
  const asset=await env.ASSETS.fetch(clean)
  if(asset.status!==200||!asset.headers.get('content-type')?.includes('text/html'))return asset
  const response=new Response(asset.body,asset)
  for(const name of ['etag','last-modified','content-length'])response.headers.delete(name)
  response.headers.set('Cache-Control','no-cache')
  if(request.method==='HEAD')return response
  const fields={
   'og:url':'https://sizhu.org'+url.pathname+query,
   'og:title':title,'twitter:title':title,
   'og:image':image,'og:image:secure_url':image,'twitter:image':image,
   'og:image:type':score?'image/png':'image/jpeg',
   'og:image:alt':alt,'twitter:image:alt':alt
  }
  const attr=value=>value.replaceAll('&','&amp;').replaceAll('"','&quot;')
  return new HTMLRewriter()
   .on('title',{element(el){el.setInnerContent(title)}})
   .on('meta',{element(el){
    const key=el.getAttribute('property')||el.getAttribute('name')
    if(Object.hasOwn(fields,key))el.setAttribute('content',attr(fields[key]))
   }})
   .on('link',{element(el){
    if(el.getAttribute('rel')!=='canonical'&&!el.hasAttribute('hreflang'))return
    el.setAttribute('href',attr(el.getAttribute('href')+query))
   }}).transform(response)
 }
}
