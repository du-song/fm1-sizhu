// SPDX-License-Identifier: GPL-3.0-only
// MIDI uses a private simulator in a worker. Keep this function
// self-contained, like the AudioWorklet in sim/player.js.
function midiWorker(instantiateFM1){
  // SMF type 1, one tempo track and one part per Studio track.
  function midiWriter(bpm,rate,frames,parts){
    const ppq=480,tempo=Math.round(60000000/bpm);
    const tick=frame=>Math.round(frame*ppq*bpm/(60*rate)),end=tick(frames);
    const vlq=value=>{
      const bytes=[value&127];
      while(value>>=7)bytes.unshift(128|(value&127));
      return bytes;
    };
    const chunk=data=>new Blob([new Uint8Array([77,84,114,107,data.length>>>24,data.length>>>16,data.length>>>8,data.length]),new Uint8Array(data)]);
    const tracks=parts.map(({name,drum},i)=>{
      const label=new TextEncoder().encode(name);
      const data=[0,255,3,...vlq(label.length),...label],held=new Set(),channel=drum?9:i;
      let last=0;
      function event(at,n,v){
        data.push(...vlq(at-last),(v?144:128)|channel,n,v);
        last=at;
      }
      function note(at,n,v){
        if(held.delete(n))event(at,n,0);
        if(v){event(at,n,v);held.add(n);}
      }
      return {note,finish(){
        for(const n of held)note(end,n,0);
        data.push(...vlq(end-last),255,47,0);
        return chunk(data);
      }};
    });
    return {
      note(frame,t,n,v){
        if(frame<frames)tracks[t].note(Math.min(end-1,tick(frame)),n,v);
      },
      finish(){
        const header=new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,5,ppq>>8,ppq]);
        const clock=chunk([0,255,81,3,tempo>>16,tempo>>8,tempo,...vlq(end),255,47,0]);
        return new Blob([header,clock,...tracks.map(t=>t.finish())],{type:'audio/midi'});
      }
    };
  }
  self.onmessage=({data})=>{
    const ex=instantiateFM1(data),rate=ex.sim_studio(data.page);
    if(rate!==44100)throw Error('Invalid project');
    const frames=ex.sim_frames(),mem=ex.memory.buffer;
    const events=new DataView(mem,ex.sim_midi());
    const out=midiWriter(ex.sim_tempo(0),rate,frames,data.parts);
    for(let at=0;at<frames;at+=128){
      ex.sim_studio_render(Math.min(128,frames-at),0);
      const count=ex.sim_midi_count();
      if(count<0)throw Error('MIDI event overflow');
      for(let i=0;i<count*8;i+=8)
        out.note(events.getUint32(i,true),events.getUint8(i+4),events.getUint8(i+5),events.getUint8(i+6));
      if(at%65536===0)self.postMessage(at/frames);
    }
    self.postMessage(out.finish());
  };
}
async function renderMidi(project,page,progress,signal){
  const module=await simulatorModule();
  signal.throwIfAborted();
  const parts=[0,1,2,3].map(t=>{
    const id=Project.engine(project,t),model=models.find(m=>m.id===Project.instrument(project,t));
    return {name:model?.en||catalogData.panel.engines[id]?.name||'T'+(t+1),drum:id===10};
  });
  const code='('+midiWorker.toString()+')('+instantiateFM1.toString()+')';
  const worker=new Worker('data:text/javascript;charset=utf-8,'+encodeURIComponent(code));
  try{
    return await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      worker.onerror=e=>reject(Error(e.message));
      worker.onmessage=({data})=>typeof data==='number'?progress(data):resolve(data);
      worker.postMessage({module,project,page,parts,samples:Project.samples(project),seed:crypto.getRandomValues(new Uint8Array(64))});
    });
  }finally{worker.terminate();}
}

function recordingType(video){
  if(!window.MediaRecorder?.isTypeSupported||!window.AudioContext)return;
  if(video&&!HTMLCanvasElement.prototype.captureStream)return;
  const types=video?
    ['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm','video/mp4']:
    ['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus'];
  const mimeType=types.find(type=>MediaRecorder.isTypeSupported(type));
  if(mimeType)return {mimeType,ext:mimeType.startsWith('audio/mp4')?'m4a':mimeType.split(/[;/]/)[1]};
}
// Capture one real-time pass without recording the screen or microphone.
async function recordMedia(project,page,mimeType,scene,progress,signal){
  const canvas=$('mediaCanvas'),display=scene&&createScene(canvas,scene,false);
  if(display){
    await loadStudioScroll(scene);
    signal.throwIfAborted();
    if(studioScrolls[scene]&&!studioScrolls[scene].images)throw Error('painting');
    display.resize(640,360,2);
  }
  const sim={},chunks=[],stream=display?canvas.captureStream(24):new MediaStream();
  let recorder,started,timer;
  try{
    return await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden)reject(Error('hidden'));
      },{signal});
      startEngine(sim,()=>project,{page,loop:false},.8,({duration,ended,notes})=>{
        if(ended){
          timer=setTimeout(()=>recorder.stop(),100);
          return;
        }
        display?.frame(sim.gain,notes);
        progress(Math.min(.99,(sim.audio.currentTime-started)/duration));
      },reject,({audio,gain})=>{
        const output=audio.createMediaStreamDestination();
        gain.connect(output);
        stream.addTrack(output.stream.getAudioTracks()[0]);
        recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4000000,audioBitsPerSecond:192000});
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        recorder.onerror=e=>reject(e.error);
        recorder.onstop=()=>chunks.length?resolve(new Blob(chunks,{type:mimeType})):reject(Error('Empty recording'));
        started=audio.currentTime;
        recorder.start(1000);
        display?.draw();
      });
    });
  }finally{
    clearTimeout(timer);
    if(recorder?.state==='recording')recorder.stop();
    for(const track of stream.getTracks())track.stop();
    display?.disconnect();closeEngine(sim);
  }
}

function openMediaDownload(project,page,stop){
  const box=$('mediaDialog'),formats=$('mediaFormats'),status=$('mediaStatus'),meter=$('mediaMeter');
  const types={audio:recordingType(false),video:recordingType(true)},scene=$('mediaScene');
  const name=projectName(project).replace(/[\\/:*?"<>|]/g,'-');
  const range=page<0?local('Full draft','完整草稿','完整草稿'):
    local('Current page','当前页','目前頁面')+' · '+(page+1)+'–'+Math.min(page+8,project[Project.base(0)+29]-64);
  $('mediaSummary').textContent=name+' · '+range+' · '+local('One pass','播放一遍','播放一次');
  scene.replaceChildren(...Array.from($('visualModes').children,b=>new Option(b.textContent,b.dataset.scene,false,b.getAttribute('aria-pressed')==='true')));
  for(const [format,type] of Object.entries(types)){
    $(format+'Format').textContent=type?.ext.toUpperCase()||'—';
    formats.querySelector('[data-format="'+format+'"]').disabled=!type;
  }
  $('audioHint').textContent=types.audio?local('Stereo · Records in real time with samples and effects','立体声 · 实时录制，含采样和效果','立體聲 · 即時錄製，含取樣和效果'):
    local('Audio recording is unavailable in this browser.','此浏览器不支持音频录制。','此瀏覽器不支援音訊錄製。');
  $('videoHint').textContent=types.video?local('720p · Records in real time with sound','720p · 实时录制，含声音','720p · 即時錄製，含聲音'):
    local('Video recording is unavailable in this browser.','此浏览器不支持视频录制。','此瀏覽器不支援影片錄製。');
  $('mediaVisual').hidden=!types.video;
  let job;
  function reset(){
    status.textContent='';meter.value=0;formats.hidden=false;$('mediaProgress').hidden=true;
  }
  reset();
  $('mediaCancel').onclick=()=>box.close();
  box.onclose=()=>job?.abort();
  formats.onclick=async e=>{
    const format=e.target.closest('button')?.dataset.format;
    if(!format||job)return;
    const type=types[format],video=format==='video',controller=job=new AbortController();
    formats.hidden=true;$('mediaProgress').hidden=false;$('mediaCanvas').hidden=!video;
    $('mediaCancel').focus();
    const progress=value=>{
      meter.value=value;
      status.textContent=(type?local('Recording · Keep this tab visible','录制中，请保持页面可见','錄製中，請保持頁面可見'):
        local('Rendering','正在生成','正在產生'))+' · '+Math.floor(100*value)+'%';
    };
    progress(0);
    try{
      if(type){stop();player.pause();}
      const blob=await (type?recordMedia(project,page,type.mimeType,video?scene.value:null,progress,controller.signal):
        renderMidi(project,page,progress,controller.signal));
      if(!box.open||controller.signal.aborted)return;
      saveBlob('SiZhu-'+name+(page<0?'':'-'+(page+1))+'.'+(type?.ext||'mid'),blob);
      box.close();
    }catch(err){
      if(controller.signal.aborted)return;
      reset();
      status.textContent=err?.message==='painting'?
        local('Could not load the artwork. Retry or select another scene.','画作加载失败，请重试或选择其他画面。','畫作載入失敗，請重試或選擇其他畫面。'):
        err?.message==='hidden'?
        local('Recording stopped. Keep this tab visible and try again.','录制已停止。请保持页面可见后重试。','錄製已停止。請保持頁面可見後重試。'):
        local('Export failed. Try again in another browser.','导出失败，请换一个浏览器重试。','匯出失敗，請換一個瀏覽器再試。');
    }finally{controller.abort();job=null;}
  };
  box.showModal();
}
