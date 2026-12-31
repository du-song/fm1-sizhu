// SPDX-License-Identifier: AGPL-3.0-only
// The offline player and the live player open the same firmware slot.
function makeEncoderSource(){return atob('@@encoder@@')}
async function renderSong(module,take,encode,progress){
 const stream=synth(module,0,()=>{},0,null,take),e=stream.device
 e.render_once()
 stream.input([1,10,1]);stream.input([1,10,0])
 let frames=0,tail=-1,percent=-1
 const chunks=[],left=new Int16Array(1152),right=new Int16Array(1152)
 const head=new ArrayBuffer(44)
 if(!encode)chunks.push(head)
 while(tail!==0){
  if(frames>44100*1200)throw Error('曲目时长超出限制。')
  let n=0
  for(let block=0;block<9&&tail!==0;block++){
   const pcm=new Int32Array(e.memory.buffer,e.process_audio(),256)
   for(let j=0;j<128&&tail!==0;j++,n++){
    const gain=.66*(tail>0?Math.min(1,tail/16384):1)
    left[n]=Math.min(32767,Math.max(-32768,pcm[2*j]*gain))
    right[n]=Math.min(32767,Math.max(-32768,pcm[2*j+1]*gain))
    if(tail>0)tail--
   }
   if(tail===-1&&e.status(13))tail=88200
  }
  frames+=n
  if(encode)chunks.push(encode.encodeBuffer(left.subarray(0,n),right.subarray(0,n)))
  else{
   const out=new Int16Array(n*2)
   for(let j=0;j<n;j++){out[2*j]=left[j];out[2*j+1]=right[j]}
   chunks.push(out)
  }
  const p=Math.floor(99*(e.status(3)+e.status(8)/Math.max(1,e.status(19)))/30)
  if(p!==percent){percent=p;await progress(p)}
 }
 if(encode)chunks.push(encode.flush())
 else{
  const d=new DataView(head),put=(i,v)=>d.setUint32(i,v,true)
  for(const [i,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])for(let j=0;j<s.length;j++)d.setUint8(i+j,s.charCodeAt(j))
  put(4,36+frames*4);put(16,16);put(20,131073);put(24,44100);put(28,176400);put(32,1048580);put(40,frames*4)
 }
 return new Blob(chunks,{type:encode?'audio/mpeg':'audio/wav'})
}
async function runExport(ev){
 try{
  const {code,take}=ev.data
  const result=await renderSong(new WebAssembly.Module(code),take,new lamejs.Mp3Encoder(2,44100,192),p=>postMessage(p))
  postMessage(result)
 }catch{postMessage(null)}
}
async function exportTake(t){
 const el=$('downloadTake'),label=el.innerHTML
 if(el.disabled)return
 el.disabled=true;el.textContent='正在导出…'
 const progress=n=>{el.textContent='导出 '+n+'%'}
 let worker,workerURL,output
 try{
  try{
   const source=[makeEncoderSource(),synth.toString(),renderSong.toString(),runExport.toString(),'onmessage=runExport'].join('\n')
   workerURL=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
   worker=new Worker(workerURL)
   output=await new Promise((resolve,reject)=>{
    worker.onmessage=({data})=>typeof data==='number'?progress(data):data?resolve(data):reject()
    worker.onerror=reject
    worker.postMessage({code:bytes(ls64),take:t.take})
   })
  }catch{
   warn('此浏览器改用 WAV 导出。')
   output=await renderSong(LS,t.take,null,async n=>{progress(n);await new Promise(r=>setTimeout(r,1))})
  }finally{
   worker?.terminate();if(workerURL)URL.revokeObjectURL(workerURL)
  }
  const link=document.createElement('a')
  link.href=URL.createObjectURL(output)
  link.download=titles[t.id]+'-'+t.seed.toString(36).toUpperCase().padStart(7,'0')+(output.type==='audio/mpeg'?'.mp3':'.wav')
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
 }catch{warn('导出失败，请稍后再试。')}
 finally{el.disabled=false;el.innerHTML=label}
}
