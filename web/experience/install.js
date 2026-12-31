function installPanel(ls){
 const packs=installData[ls?'ls':'sz'],label=ls?'流觞':'丝竹'
 $('installTitle').textContent='安装'+label+'固件'
 $('devWarning').hidden=!ls
 $('versions').innerHTML=packs.map((p,i)=>'<option value="'+i+'">'+label+' '+p.tag.toUpperCase()+(ls?' · 开发版':i?'':' · 最新发布')+'</option>').join('')
 $('versions').value='0'
 const launch=$('launchTool')
 if(ls)launch.download='Liushang-Install.html'
 else launch.removeAttribute?.('download')
 launch.href=ls?installData.tool:installerURL()
 launch.innerHTML=ls?icon('get')+'下载安装工具':'打开安装工具 '+icon('external')
 function version(){
  const p=packs[+$('versions').value]
  $('downloadFirmware').href=p.url
  $('packageName').textContent=p.filename+' · '+Math.round(p.size/1024)+' KiB'
  $('checksum').textContent=p.sha
  $('releaseLink').href=p.notes
  if(ls)$('releaseLink').removeAttribute?.('target')
  $('releaseLink').innerHTML=ls?'查看安装说明':'查看版本说明 '+icon('external')
  $('toolHow').textContent=ls?'下载后用 Chrome 或 Edge 打开 HTML 文件，选择流觞 '+p.tag.toUpperCase()+'。已安装同版本时可选「重新安装」。':'在安装工具中选择 '+p.tag.toUpperCase()+'，或选取已下载的对应固件文件。'
  $('fileMessage').hidden=true
  $('firmwareFile').value=''
 }
 $('versions').onchange=version
 version()
 $('chooseFirmware').onclick=()=>$('firmwareFile').click()
 $('firmwareFile').onchange=async event=>{
  const file=event.target.files[0],item=packs[+$('versions').value]
  if(!file)return
  const msg=$('fileMessage')
  let result='文件与所选版本不一致，请检查固件名称和版本。',ok=false
  try{
   if(file.size===item.size){
    const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
    ok=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')===item.sha
    if(ok)result='文件与'+label+' '+item.tag.toUpperCase()+' 的校验值一致。'
   }
  }catch{result='当前浏览器无法校验文件，请在安装工具里核对版本。'}
  if($('versions').onchange!==version||packs[+$('versions').value]!==item||event.target.files[0]!==file)return
  msg.textContent=result;msg.hidden=false;msg.classList.toggle('red',!ok)
 }
}
