// SPDX-License-Identifier: GPL-3.0-only
// One full-keyboard zone per upload. Keep this layout and the low-first IMA
// stream compatible with src/tools/sampleio.py and firmware/src/wav_store.c.
const Samples=(()=>{
  const rate=22050,limit=7*rate,offset=512;
  const steps=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,
    97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,
    724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,
    4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,
    18500,20350,22385,24623,27086,29794,32767];
  const adjust=[-1,-1,-1,-1,2,4,6,8];
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
  const sampleNumber=k=>String(k+1);
  const label=s=>s.name||local('Untitled','未命名','未命名');
  function encode(pcm,name,root){
    requireOK(pcm.length && pcm.length<=limit && /^[ -~]{1,8}$/.test(name) && name.trim() &&
      Number.isInteger(root) && root>=0 && root<128,local('Check the clip, name and root note.','请检查片段、名称和根音。','請檢查片段、名稱和根音。'));
    const data=new Uint8Array(Math.ceil(pcm.length/2)),preview=new Float32Array(pcm.length);
    let predictor=0,index=0;
    for(let i=0;i<pcm.length;i++){
      const step=steps[index],delta=clamp(Math.round(pcm[i]*32768),-32768,32767)-predictor;
      let code=delta<0?8:0,diff=Math.abs(delta),change=step>>3;
      for(let bit=4,value=step;bit;bit>>=1,value>>=1){
        if(diff>=value){code|=bit;change+=value;diff-=value;}
      }
      predictor=clamp(predictor+(code&8?-change:change),-32768,32767);
      index=clamp(index+adjust[code&7],0,88);
      data[i>>1]|=code<<((i&1)*4);
      preview[i]=predictor/32768;
    }
    const header=new Uint8Array(480),v=new DataView(header.buffer);
    header.set([70,83,77,80,1,0,1,0]); // FSMP v1, one zone
    header.set(new TextEncoder().encode(name),8);
    v.setUint32(16,data.length,true);
    v.setUint32(20,bkCrc(data),true);
    v.setUint32(36,pcm.length,true);
    v.setUint32(44,pcm.length-1,true);
    v.setUint32(48,32768,true); // 22.05 kHz in Q16 relative to 44.1 kHz
    v.setInt16(52,root*16,true);
    header[58]=127;
    return {header,data,preview};
  }
  // Project JSON keeps zone metadata editable. Only the IMA audio is base64.
  // Offsets are relative to the start of the audio, as in smp_user_hdr_t.
  const zoneFields=[
    ['offset',0,'Uint32'],['frames',4,'Uint32'],['loopStart',8,'Uint32'],['loopEnd',12,'Uint32'],
    ['rateQ16',16,'Uint32'],['root16',20,'Int16'],['predictor',22,'Int16'],['index',24,'Uint8'],
    ['low',25,'Uint8'],['high',26,'Uint8'],['loop',27,'Uint8']
  ];
  const check=ok=>requireOK(ok,local('Invalid sample data or zone.','采样数据或音区无效。','取樣資料或音域無效。'));
  function unpack(slot,bytes){
    check(Number.isInteger(slot)&&slot>=1&&slot<=3&&bytes.length>offset&&bytes.length<=0x14000);
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length),data=bytes.subarray(offset);
    check(v.getUint32(0,true)===0x504d5346&&v.getUint16(4,true)===1&&bytes[6]>=1&&bytes[6]<=16&&
      v.getUint32(16,true)===data.length&&v.getUint32(20,true)===bkCrc(data));
    const zones=Array.from({length:bytes[6]},(_,i)=>{
      const z=Object.fromEntries(zoneFields.map(([key,pos,type])=>[key,v['get'+type](32+28*i+pos,true)]));
      check(z.offset+Math.ceil(z.frames/2)<=data.length&&z.loopStart<=z.loopEnd&&z.loopEnd<z.frames&&
        z.rateQ16>0&&z.rateQ16<=4*65536&&z.index<=88&&z.low<=z.high&&z.high<=127&&z.loop<=1);
      return z;
    });
    const name=bytesText(bytes.slice(8,16));
    check(/^[ -~]{0,8}$/.test(name));
    return {slot,name,zones,bytes};
  }
  function toJSON({slot,name,zones,bytes}){
    const data=bytes.subarray(offset);
    // Encode in multiples of three so only the last chunk needs padding.
    let ima='';
    for(let i=0;i<data.length;i+=24576)ima+=to64(data.subarray(i,i+24576));
    return {slot,name,zones,crc32:bkCrc(data),ima};
  }
  function fromJSON(list){
    check(Array.isArray(list)&&list.length<=3&&new Set(list.map(s=>s?.slot)).size===list.length);
    return list.map(s=>{
      check(s&&typeof s.name==='string'&&/^[ -~]{0,8}$/.test(s.name)&&Array.isArray(s.zones)&&
        s.zones.length>=1&&s.zones.length<=16&&typeof s.ima==='string'&&s.ima.length<=108544);
      let data;
      try{data=from64(s.ima);}catch{check(false);}
      check(s.crc32===bkCrc(data));
      const bytes=new Uint8Array(offset+data.length),v=new DataView(bytes.buffer);
      bytes.set([70,83,77,80,1,0,s.zones.length,0]);
      bytes.set(new TextEncoder().encode(s.name),8);
      v.setUint32(16,data.length,true);v.setUint32(20,s.crc32,true);
      s.zones.forEach((zone,i)=>zoneFields.forEach(([key,pos,type])=>{
        const value=zone?.[key],at=32+28*i+pos;
        check(Number.isInteger(value));
        v['set'+type](at,value,true);
        check(v['get'+type](at,true)===value);
      }));
      bytes.set(data,offset);
      return unpack(s.slot,bytes);
    });
  }
  async function attach(slot){
    const clip=await edit(slot-1,null);
    if(!clip)return;
    const bytes=new Uint8Array(offset+clip.data.length);
    bytes.set(clip.header);bytes.set(clip.data,offset);
    return unpack(slot,bytes);
  }
  function referenced(b){
    const slots=new Set();
    const source=(t,value)=>{
      const options=catalogData.panel.engines[Project.engine(b,t)]?.controls[0]?.options;
      const name=options?.find(([v])=>v===value)?.[1];
      if(/^USR[1-3]$/.test(name))slots.add(Number(name[3]));
    };
    for(let t=0;t<4;t++)source(t,b[Project.base(t)+106]-64);
    for(const e of Project.events(b))if(e.param===106)source(e.track,e.value);
    return slots;
  }
  async function read(d,slot){
    const o=d?.samples?.[slot-1];
    check(o?.size&&o.id===31+slot);
    const bytes=await getObject(d,o,p=>notice('USR'+slot,false,p));
    requireOK(device===d,'Device changed. Reconnect first.');
    notice();
    return unpack(slot,bytes);
  }
  function describe(o,header){
    if(!o.size)return o;
    const v=new DataView(header.buffer,header.byteOffset,header.length);
    const zones=header[6],name=bytesText(header.slice(8,16));
    const seconds=zones===1?v.getUint32(36,true)*65536/(44100*v.getUint32(48,true)):null;
    return {...o,name,zones,seconds};
  }
  async function list(d,manifest){
    // Read only the first zone for the sidebar. A full backup and verification
    // always read every byte, including any other zones.
    const slots=[];
    for(const o of manifest.filter(o=>o.id>=32)){
      slots.push(describe(o,o.size?await readObjectChunk(d,o.id,0,60):null));
    }
    return slots;
  }
  function paint(d,busy){
    $('sampleSlots').innerHTML=Array.from({length:3},(_,k)=>{
      const s=d?.samples?.[k];
      const text=s?.size?label(s):tr(s?'Empty':!d?'Offline':d.format?'Refresh to read':'Unavailable');
      const detail=!s?.size?'':s.zones===1?s.seconds.toFixed(2)+' s':s.zones+local(' zones',' 个音区',' 個音區');
      const title=local('Upload sample to slot ','上传采样到槽位 ','上傳取樣到槽位 ')+sampleNumber(k);
      return '<div class="slot"><b class="letter">'+sampleNumber(k)+'</b><span class="'+(s?.size?'':'muted')+'">'+esc(text)+'</span>'+
        '<small>'+detail+'</small><button class="iconBtn" data-upload-slot="'+k+'" title="'+title+'" aria-label="'+title+'" '+
        (busy||!s?'disabled':'')+'>'+icon('upload')+'</button></div>';
    }).join('');
  }
  function checkCurrent(d,k,before,objects){
    const now=objects.find(o=>o.id===before.id);
    if(!now||before.size!==now.size||before.crc!==now.crc){
      d.samples[k]=null;
      throw Error('Device contents changed. Refresh the slots.');
    }
  }
  async function send(d,k,before,{header,data}){
    const check=()=>requireOK(d===device && d.format,'Device changed. Reconnect first.');
    check();
    checkCurrent(d,k,before,await listObjects(d));
    const write=async(cmd,addr,bytes)=>{
      check();
      const reply=await d.request(cmd,[k,...addr,...bkPack(bytes)]);
      requireOK(equal(reply,[k,...addr,0]),local('Sample write failed.','采样写入失败。','取樣寫入失敗。'));
    };
    const progress=p=>notice(()=>local('Uploading to slot ','正在上传到槽位 ','正在上傳到槽位 ')+sampleNumber(k)+
      local(' · Keep USB connected.',' · 请保持 USB 连接。',' · 請保持 USB 連線。'),false,p);
    check();
    // BEGIN erases the old header. No retries or writes to another slot on error.
    d.samples[k]=null;
    try{
      progress(0);
      await write(11,[],[]);
      for(let i=0;i<data.length;i+=256){
        const pos=offset+i,chunk=data.subarray(i,i+256);
        await write(12,[pos&127,pos>>7&127,pos>>14],chunk);
        progress((i+chunk.length)/data.length);
      }
      await write(13,[],header);
      check();
      const after=(await listObjects(d)).find(o=>o.id===before.id);
      requireOK(after.size===offset+data.length,'Unexpected sample size.');
      const bytes=await getObject(d,after,p=>notice(()=>local('Verifying slot ','正在校验槽位 ','正在驗證槽位 ')+sampleNumber(k),false,p));
      check();
      requireOK(equal(bytes.subarray(0,header.length),header) && equal(bytes.subarray(offset),data),'Sample readback differs.');
      d.samples[k]=describe(after,bytes);
    }catch(e){
      throw Error(local('Slot ','槽位 ','槽位 ')+sampleNumber(k)+local(' could not be verified. Reconnect and refresh before using the slot. ',
        ' 未能通过校验。请重新连接并刷新槽位。',' 未通過驗證。請重新連線並重新整理槽位。')+tr(e.message));
    }
  }
  async function open(d,k,attachment){
    const before=d?.samples?.[k];
    requireOK(d?.format && before?.id===32+k,'Device changed. Reconnect first.');
    player.pause();
    if(attachment){
      check(attachment.slot===k+1);
      if(!await ask(local('Upload to ','上传到 ','上傳到 ')+'USR'+(k+1)+'?',
        '<p>'+esc(attachment.name)+local(' · This writes to the FM-1 sample slot. Stop playback first.',
        ' · 将写入真机采样槽位，请先停止播放。',' · 將寫入實機取樣槽位，請先停止播放。')+'</p>',
        before.size?local('Back up & review','备份并检查','備份並檢查'):local('Upload','上传','上傳')))return;
    }
    const clip=attachment?{header:attachment.bytes.slice(0,480),data:attachment.bytes.slice(offset)}:await edit(k,before);
    if(!clip)return;
    requireOK(d===device,'Device changed. Reconnect first.');
    if(before.size){
      const archive=await backup(d);
      checkCurrent(d,k,before,archive.objects);
      if(!await ask(local('Replace slot ','替换槽位 ','取代槽位 ')+sampleNumber(k)+' · '+label(before)+'?',
        '<p>'+local('Check that the backup downloaded. Replacing this slot changes every project that uses it. An interrupted upload can leave the slot empty.',
        '请确认备份已下载。替换将影响所有使用该槽位的项目。传输中断可能导致槽位清空。',
        '請確認已下載備份。取代後會影響所有使用此槽位的專案。傳輸中斷可能使槽位清空。')+'</p>',
        local('Replace with ','替换为 ','取代為 ')+bytesText(clip.header.slice(8,16)))){
        notice(()=>local('Upload canceled. The sample is unchanged.','已取消上传，采样未更改。','已取消上傳，取樣未變更。'));
        return;
      }
    }
    await send(d,k,before,clip);
    notice(()=>local('Slot ','槽位 ','槽位 ')+sampleNumber(k)+local(' verified. Select it on the FM-1 in SAMPLE, SLICE or GRAIN.',
      ' 已校验。请在 FM-1 的 SAMPLE、SLICE 或 GRAIN 中选择该槽位。',
      ' 已驗證。請在 FM-1 的 SAMPLE、SLICE 或 GRAIN 中選擇此槽位。'));
  }

  function editorHTML(before){
    return '<div id="sampleEditor">'+
      '<button id="sampleDrop" type="button">'+icon('upload')+'<span>'+local('Choose or drop a WAV or M4A','选择或拖入 WAV 或 M4A','選擇或拖入 WAV 或 M4A')+'</span></button>'+
      '<input id="sampleFile" type="file" accept=".wav,.m4a,audio/wav,audio/mp4" hidden>'+
      '<div id="sampleStatus" role="status"></div><div id="sampleControls" hidden>'+
      '<canvas id="sampleWave" width="900" height="160" aria-hidden="true"></canvas>'+
      '<small>'+local('Drag the edges to trim or the selection to move it.','拖动两端裁剪，拖动选区移动片段。','拖曳兩端裁切，拖曳選取範圍移動片段。')+'</small>'+
      '<div class="samplePair"><label>'+local('Start (s)','起点（秒）','起點（秒）')+
      '<input id="sampleStart" type="number" min="0" step="0.01"></label>'+
      '<label>'+local('End (s)','终点（秒）','終點（秒）')+
      '<input id="sampleEnd" type="number" min="0" step="0.01"></label></div>'+
      '<div class="samplePair"><label>'+local('Name · 8 ASCII characters','名称 · 8 个 ASCII 字符','名稱 · 8 個 ASCII 字元')+
      '<input id="sampleName" maxlength="8" autocomplete="off" spellcheck="false"></label>'+
      '<label>'+local('Root note','根音','根音')+'<select id="sampleRoot">'+
      Array.from({length:128},(_,i)=>'<option value="'+i+'">'+pitchName(i)+'</option>').join('')+'</select></label></div>'+
      '<div class="samplePair"><button id="samplePreview"></button><div><output id="sampleLength"></output>'+
      '<progress id="sampleMeter" max="7" aria-label="'+local('Slot usage','槽位用量','槽位用量')+'"></progress></div></div></div>'+
      '<p>'+(before?local('Mono · 22.05 kHz · Stop playback on the FM-1 first.','单声道 · 22.05 kHz · 请先停止 FM-1 播放。','單聲道 · 22.05 kHz · 請先停止 FM-1 播放。'):local('Mono · 22.05 kHz · Saved with this draft only.','单声道 · 22.05 kHz · 只保存到草稿。','單聲道 · 22.05 kHz · 只儲存到草稿。'))+'</p>'+
      (before?.size?'<p class="warning">'+local('A backup will download before you confirm replacement of ','确认替换前会先下载备份。当前采样为 ','確認取代前會先下載備份。目前取樣為 ')+esc(label(before))+'</p>':'')+'</div>';
  }
  async function edit(k,before){
    let pcm,start,end,peaks,source,context,revision=0;
    const previewLabel=local('Preview','试听','試聽');
    const selection=()=>encode(pcm.subarray(start,end),$('sampleName').value.trim().toUpperCase(),Number($('sampleRoot').value));
    function stop(){
      if(source){source.onended=null;source.stop();source=null;}
      $('samplePreview').textContent=previewLabel;
    }
    function draw(){
      const canvas=$('sampleWave'),{width:w,height:h}=canvas,c=canvas.getContext('2d');
      const left=start*w/pcm.length,right=end*w/pcm.length;
      c.clearRect(0,0,w,h);
      c.fillStyle='#cce5d7';c.fillRect(left,0,right-left,h);
      for(let i=0;i<w;i++){
        c.fillStyle=i>=left&&i<right?'#16594c':'#81988e';
        const a=Math.max(1,peaks[i]*h/2);
        c.fillRect(i,h/2-a,1,2*a);
      }
      c.fillStyle='#ad432a';
      for(const x of [left,right])c.fillRect(clamp(x-2,0,w-4),0,4,h);
    }
    function validate(){
      const valid=/^[ -~]{1,8}$/.test($('sampleName').value.trim());
      $('sampleName').setAttribute('aria-invalid',String(!valid));
      $('accept').disabled=!pcm||!valid||!$('sampleStart').value||!$('sampleEnd').value;
    }
    function update(except){
      stop();
      const seconds=(end-start)/rate;
      if(except!=='sampleStart')$('sampleStart').value=(start/rate).toFixed(3);
      if(except!=='sampleEnd')$('sampleEnd').value=(end/rate).toFixed(3);
      $('sampleMeter').value=seconds;
      $('sampleLength').textContent=seconds.toFixed(3)+' / 7 s';
      draw();validate();
    }
    async function load(file){
      if(!file)return;
      const id=++revision,status=$('sampleStatus');
      stop();pcm=null;$('accept').disabled=true;$('sampleControls').hidden=true;
      status.textContent=local('Decoding audio…','正在解码音频…','正在解碼音訊…');
      try{
        const decoder=new OfflineAudioContext(1,1,rate);
        const audio=await decoder.decodeAudioData(await file.arrayBuffer());
        if(id!==revision)return;
        const mono=new Float32Array(audio.length);
        for(let ch=0;ch<audio.numberOfChannels;ch++){
          const channel=audio.getChannelData(ch);
          for(let i=0;i<mono.length;i++)mono[i]+=channel[i]/audio.numberOfChannels;
        }
        if(!mono.length)throw Error();
        pcm=mono;start=0;end=Math.min(limit,pcm.length);
        peaks=new Float32Array($('sampleWave').width);
        for(let i=0;i<pcm.length;i++){
          const col=Math.floor(i*peaks.length/pcm.length);
          peaks[col]=Math.max(peaks[col],Math.abs(pcm[i]));
        }
        const stem=file.name.replace(/\.[^.]+$/,'');
        $('sampleName').value=stem.toUpperCase().replace(/[^ -~]/g,'').trim().slice(0,8)||sampleNumber(k);
        const match=stem.match(/(?:^|[^a-z0-9])([a-g])([#♯b♭]?)(-?\d)(?!\d)/i);
        const accidental=match?.[2]?(/[b♭]/i.test(match[2])?-1:1):0;
        const root=match?(Number(match[3])+1)*12+'C D EF G A B'.indexOf(match[1].toUpperCase())+accidental:60;
        $('sampleRoot').value=clamp(root,0,127);
        status.textContent=file.name+' · '+audio.duration.toFixed(3)+' s';
        $('sampleControls').hidden=false;update();
      }catch{
        if(id!==revision)return;
        pcm=null;$('accept').disabled=true;$('sampleControls').hidden=true;
        status.textContent=local('Cannot decode this file. Try a PCM WAV.','无法解码此文件，请尝试 PCM WAV。','無法解碼此檔案，請試用 PCM WAV。');
      }
    }
    function setup(){
      const file=$('sampleFile'),drop=$('sampleDrop'),canvas=$('sampleWave');
      $('accept').disabled=true;
      drop.onclick=()=>file.click();
      file.onchange=()=>{load(file.files[0]);file.value='';};
      drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};
      drop.ondragleave=()=>drop.classList.remove('over');
      drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');load(e.dataTransfer.files[0]);};
      $('sampleName').oninput=validate;
      // Drag either edge to trim or the selection to move the whole window.
      const frame=e=>Math.round(e.offsetX/canvas.clientWidth*pcm.length);
      let drag;
      canvas.onpointerdown=e=>{
        const x=frame(e),near=Math.min((end-start)/3,pcm.length*9/canvas.clientWidth);
        const edge=Math.abs(x-start)<near?'start':Math.abs(x-end)<near?'end':'move';
        drag={edge,offset:x>=start&&x<end?x-start:0,span:end-start};
        canvas.setPointerCapture(e.pointerId);
        canvas.onpointermove(e);
      };
      canvas.onpointermove=e=>{
        if(!drag||!pcm)return;
        const x=frame(e);
        if(drag.edge==='start')start=clamp(x,Math.max(0,end-limit),end-1);
        else if(drag.edge==='end')end=clamp(x,start+1,Math.min(pcm.length,start+limit));
        else{start=clamp(x-drag.offset,0,pcm.length-drag.span);end=start+drag.span;}
        update();
      };
      canvas.onlostpointercapture=()=>drag=null;
      for(const id of ['sampleStart','sampleEnd']){
        const input=$(id);
        let original;
        input.onfocus=()=>original={start,end};
        input.oninput=()=>{
          const value=input.valueAsNumber;
          if(!Number.isFinite(value)){stop();validate();return;}
          const x=Math.round(value*rate);
          if(id==='sampleStart'){
            const span=original.end-original.start;
            start=clamp(x,0,pcm.length-1);
            end=original.end;
            if(start>=end || end-start>limit)end=Math.min(pcm.length,start+span);
          }else end=clamp(x,start+1,Math.min(pcm.length,start+limit));
          update(id);
        };
        input.onblur=()=>{if(pcm)update();};
      }
      $('samplePreview').onclick=()=>{
        if(source)return stop();
        context??=new AudioContext();
        context.resume();
        const {preview}=encode(pcm.subarray(start,end),'PREVIEW',60);
        const b=context.createBuffer(1,preview.length,rate);
        b.copyToChannel(preview,0);
        source=context.createBufferSource();source.buffer=b;source.connect(context.destination);
        source.onended=()=>{source=null;$('samplePreview').textContent=previewLabel;};
        source.start();$('samplePreview').textContent=tr('Stop');
      };
    }
    try{
      const accepted=await ask((before?local('Upload sample','上传采样','上傳取樣'):local('Draft sample','草稿采样','草稿取樣'))+' · '+sampleNumber(k),editorHTML(before),
        !before?local('Attach to draft','添加到草稿','加入草稿'):before.size?local('Back up & review','备份并检查','備份並檢查'):local('Upload to slot ','上传到槽位 ','上傳到槽位 ')+sampleNumber(k),setup);
      return accepted?selection():null;
    }finally{
      revision++;stop();context?.close();$('body').replaceChildren();
    }
  }
  return {list,paint,open,attach,read,referenced,toJSON,fromJSON};
})();
