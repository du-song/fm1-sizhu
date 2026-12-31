// SPDX-License-Identifier: AGPL-3.0-only
// Injected at build time. No client input is interpolated into the metadata.
const themes=/*@@themes@@*/{}
export default {
 async fetch(request,env){
  const url=new URL(request.url),id=url.searchParams.get('t')
  const match=/^\/(?:(en|zh-hant|zh-hans)\/)?l$/.exec(url.pathname)
  if(!match||!['GET','HEAD'].includes(request.method)||!/^\d{2}$/.test(id)||!themes[id])
   return env.ASSETS.fetch(request)
  const theme=themes[id],lang=match[1]
  const title=lang==='en'?theme.en+' · LiuShang':lang==='zh-hant'?theme.tw+' · 流觴即興':theme.cn+' · 流觞即兴'
  // Fetch the same static shell for every performance. Cache the versioned
  // JPEG independently of the take, the UI language and tracking parameters.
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
   'og:url':'https://sizhu.org'+url.pathname+'?t='+id,
   'og:title':title,'twitter:title':title,
   'og:image':theme.image,'og:image:secure_url':theme.image,'twitter:image':theme.image,
   'og:image:alt':title+' · Generated with LiuShang','twitter:image:alt':title+' · Generated with LiuShang'
  }
  return new HTMLRewriter()
   .on('title',{element(el){el.setInnerContent(title)}})
   .on('meta',{element(el){
    const key=el.getAttribute('property')||el.getAttribute('name')
    if(Object.hasOwn(fields,key))el.setAttribute('content',fields[key])
   }})
   .on('link',{element(el){
    if(el.getAttribute('rel')!=='canonical'&&!el.hasAttribute('hreflang'))return
    el.setAttribute('href',el.getAttribute('href')+'?t='+id)
   }}).transform(response)
 }
}
