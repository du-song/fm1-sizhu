// SPDX-License-Identifier: GPL-3.0-only
// Listen in parallel with the speakers. Studio's 24 Hz playhead messages
// drive the display, including the sequencer’s note-ons for that frame.
function createVisualizer(){
  const toggle=$('visualToggle'),stage=$('visualStage'),modes=$('visualModes'),canvas=$('visualCanvas');
  const display=createScene(canvas,'hills');
  let visible=false;
  function resize(){
    if(!stage.hidden)display.resize(canvas.clientWidth,canvas.clientHeight,Math.min(devicePixelRatio,2));
  }
  function frame(gain,notes){
    if(!stage.hidden&&visible&&!document.hidden)display.frame(gain,notes);
  }
  function reset(){
    display.disconnect();
    if(!stage.hidden)display.draw();
  }
  function visibility(){
    if(!visible||document.hidden)display.disconnect();
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;visibility();}).observe(canvas);
  document.addEventListener('visibilitychange',visibility);
  toggle.onclick=()=>{
    stage.hidden=!stage.hidden;
    toggle.setAttribute('aria-expanded',!stage.hidden);
    if(stage.hidden)display.disconnect();else resize();
  };
  modes.onclick=e=>{
    if(!e.target.dataset.scene)return;
    const scene=e.target.dataset.scene;
    for(const b of modes.children)b.setAttribute('aria-pressed',b.dataset.scene===scene);
    display.select(scene);
  };
  return {frame,reset};
}

// The movie has its own fixed-size canvas, independent of page layout and scroll.
function createScene(canvas,scene,respectMotion=true){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const reduceMotion=()=>respectMotion&&reduced.matches;
  let ctx,w,h,paint,source,analyser,last=0;
  const bins=new Float32Array(2048),samples=new Float32Array(2*bins.length);
  const wave=samples.subarray(samples.length-2048);
  const lowHz=55,highHz=16000,minDb=-90,maxDb=-21;
  const bands=new Float32Array(72),peaks=new Float32Array(bands.length);
  const attacks=[];
  const rest={beat:0,bass:0,mid:0,air:0,pitch:.5,travel:0};
  const motion={...rest};
  let start=0,level=0,rms=0,range=0,dominant=0,time=0,flow=0;
  function disconnect(){
    if(source)source.disconnect(analyser);
    source=analyser=null;
    samples.fill(0);bands.fill(0);peaks.fill(0);
    last=start=level=rms=range=dominant=time=flow=0;
    Object.assign(motion,rest);
    attacks.length=head=0;
    history.fill(0);film?.clearRect(0,0,columns,rows);
  }
  function measure(gain,notes){
    if(gain!==source){
      disconnect();
      analyser=gain.context.createAnalyser();
      analyser.fftSize=bins.length*2;
      analyser.smoothingTimeConstant=.6;
      gain.connect(analyser);
      source=gain;
    }
    analyser.getFloatTimeDomainData(samples);
    analyser.getFloatFrequencyData(bins);
    let sum=0,peak=0;
    for(const value of wave){
      sum+=value*value;
      peak=Math.max(peak,Math.abs(value));
    }
    rms=Math.sqrt(sum/wave.length);
    // Use the audio clock for motion, attack effects and meter decay. Integrate
    // the envelope so a stronger passage can speed up a stroke without a jump.
    const now=gain.context.currentTime,dt=Math.min(.25,now-time);
    const loudness=1-Math.exp(-rms*57);
    time=now;
    flow+=dt*loudness;
    while(attacks.length&&time-attacks[0].time>2.4)attacks.shift();
    range=Math.max(peak,range*Math.exp(-3.6*dt),.012);
    // Trigger near the main upswing, then follow it back to zero. Small
    // overtones crossing zero first shouldn't move a sustained note around.
    start=0;
    while(start<800&&wave[start]>0)start++;
    while(start<800&&wave[start]<peak*.55)start++;
    while(start>0&&wave[start]>0)start--;
    const resolution=gain.context.sampleRate/analyser.fftSize;
    const edge=i=>lowHz*(highHz/lowHz)**(i/bands.length)/resolution;
    let strongest=-1,best=minDb,flux=0;
    for(let i=0;i<bands.length;i++){
      const left=edge(i),right=edge(i+1);
      // A narrow bass band can fall between FFT bins. Use the bin nearest
      // its center instead of always stepping up to the next higher note.
      const lo=Math.ceil(left)<right?Math.ceil(left):Math.round((left+right)/2);
      const hi=Math.max(lo+1,Math.ceil(right));
      let value=minDb;
      for(let j=lo;j<hi;j++){
        value=Math.max(value,bins[j]);
        if(bins[j]>best){best=bins[j];strongest=j;}
      }
      const previous=bands[i];
      bands[i]=Math.min(1,(value-minDb)/(maxDb-minDb));
      flux+=Math.max(0,bands[i]-previous);
      peaks[i]=Math.max(bands[i],peaks[i]-.49*dt);
    }
    // Fit a parabola to the strongest bin and its neighbors in dB. A bin is
    // almost 11 Hz wide, enough to mislabel low notes without interpolation.
    dominant=0;
    if(strongest>=0){
      const a=bins[strongest-1],b=bins[strongest+1];
      const offset=.5*(a-b)/(a+b-2*best);
      dominant=(strongest+(Math.abs(offset)<=.5?offset:0))*resolution;
    }
    if(!reduceMotion())expose(resolution);
    // Real note-ons catch soft ornaments and simultaneous voices that a
    // single peak detector loses. Keep an audio fallback for unpitched
    // attacks, including effects and user samples without a new note.
    const lastAttack=attacks.at(-1)?.time??-1;
    const onset=(loudness>level*1.24+.055||flux>2.75)&&time-lastAttack>.19;
    const clamp=x=>Math.max(0,Math.min(1,x));
    const pitch=clamp((69+12*Math.log2((dominant||220)/440)-36)/54);
    if(!reduceMotion()){
      if(notes?.length){
        for(const note of notes){
          attacks.push({time,pitch:clamp((note.pitch-36)/54),power:note.velocity/127,track:note.track});
        }
      }else if(loudness>.035&&onset){
        attacks.push({time,pitch,power:loudness,track:0});
      }
      if(attacks.length>24)attacks.splice(0,attacks.length-24);
    }
    // Separate a short impulse from the pressure of a held chord. Integrate
    // the impulse so a boat, pen or fish can accelerate without jumping.
    let impulse=0;
    for(const hit of attacks){
      const age=time-hit.time;
      impulse+=hit.power*5.6*(1-Math.exp(-age*29))*Math.exp(-age*7.3);
    }
    motion.beat=1-Math.exp(-impulse);
    motion.pitch+=(pitch-motion.pitch)*(1-Math.exp(-dt*7));
    motion.travel+=dt*(loudness*.81+motion.beat*1.57);
    function register(lo,hi,prev){
      let peak=0;
      for(let i=lo;i<hi;i++)peak=Math.max(peak,bands[i]);
      return prev+(clamp((peak-.12)*1.55)-prev)*(1-Math.exp(-dt*(peak>prev?14:5)));
    }
    motion.bass=register(0,19,motion.bass);
    motion.mid=register(19,39,motion.mid);
    motion.air=register(39,72,motion.air);
    level=Math.max(level*Math.exp(-2.7*dt),loudness);
  }
  // The site wordmark is already outlined in the masthead. Keep the brush
  // and the small capitals sharp even in the first recorded frame, without
  // waiting for the page fonts or depending on a system CJK font.
  const brush=new Path2D(),letters=new Path2D();
  document.querySelectorAll('.logo svg path').forEach((path,i)=>{
    const matrix=new DOMMatrix();
    for(const op of path.transform.baseVal)matrix.multiplySelf(op.matrix);
    (i<2?brush:letters).addPath(new Path2D(path.getAttribute('d')),matrix);
  });
  function signature(){
    const [opacity,edge,ink,caption]=
      scene==='bamboo'?[.86,'#def1ef45','#031714','#031714']:
      scene==='sail'?[.69,'#deeee996','#092c34','#09262e']:
      scene==='cursive'?[.43,'#f9efd7c4','#1f1d19','#1f1d19']:
      scene==='koi'||scene==='plum'?[.47,'#f9efd7c4','#8e2516','#672516']:
      [.49,'#041c1ccd','#fff2cf','#ffda92'];
    const scale=Math.max(.26,Math.min(.46,h/850,w/1350));
    ctx.save();
    ctx.globalAlpha=opacity;
    ctx.translate(Math.max(10,w*.032),Math.max(8,h*.038));
    ctx.scale(scale,scale);
    ctx.lineJoin='round';ctx.lineWidth=2.4;
    ctx.strokeStyle=edge;
    ctx.fillStyle=ink;
    ctx.stroke(brush);ctx.fill(brush);
    ctx.translate(77,101);ctx.scale(1.34,1.49);ctx.translate(-77,-96);
    ctx.lineWidth=1.7;ctx.stroke(letters);
    ctx.fillStyle=caption;ctx.fill(letters);
    ctx.restore();
  }
  function stroke(path,color,width=1){
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke(path);
  }
  function mark(x,y,end,height,color){
    ctx.fillStyle=color;ctx.fillRect(x,y,end-x,height);
  }
  function dial(readout){
    const margin=Math.max(19,w*.046);
    ctx.fillStyle='#061614';ctx.fillRect(0,0,w,h);
    ctx.font=(w<420?10:11)+'px ui-monospace,monospace';
    ctx.textBaseline='middle';ctx.textAlign='right';
    ctx.fillStyle='#f4e7c4';ctx.fillText(readout,w-margin,h*.08);
    ctx.textAlign='center';
    return margin;
  }

  // The unshifted edge is the live 25 ms measurement. Behind it, fractions
  // of a cycle fold around that edge. Plotting the delayed sample on the
  // horizontal axis as well gives every partial a different loop.
  function scope(){
    const margin=dial((rms?Math.round(20*Math.log10(rms)):'−∞')+' dBFS  RMS');
    const mid=h*.493,span=w-2*margin,rate=source?.context.sampleRate||44100;
    const count=Math.min(wave.length-1-start,Math.round(rate*.025));
    const delay=Math.min(251,Math.round(rate/(2*(dominant||440))));
    const origin=samples.length-wave.length+start;
    const gain=1/(range||1);
    mark(margin,mid,w-margin,.7,'#a7c5b345');
    for(let i=0;i<=50;i++){
      const x=margin+span*i/50;
      mark(x,h*.851,x+1,i%10?2:5,'#90b9af99');
      if(i%10===0){
        ctx.fillStyle='#bbc6b6';ctx.fillText(i/2+' ms',x,h*.917);
        mark(x,mid-3,x+1,6,'#b2d6c889');
      }
    }
    const front=new Path2D();
    for(let i=0;i<=count;i++)front.lineTo(margin+span*i/count,mid-wave[start+i]*gain*h*.314);
    if(rms>0&&!reduceMotion()){
      ctx.save();ctx.beginPath();ctx.rect(margin,h*.146,span,h*.69);ctx.clip();
      ctx.globalCompositeOperation='lighter';
      const phase=motion.travel*2.3+time*.61;
      const width=h*(.079+.051*motion.beat);
      // Precompute each section of the silk. Curvature varies with the
      // balance of upper harmonics; bass moves the whole fold.
      for(let i=0;i<=count;i+=3){
        const u=i/count;
        const a=phase+u*(7.3+motion.air*4);
        const angle=a+Math.sin(2*a+motion.pitch*3.14)*.58;
        foldX[i]=width*Math.sin(angle)*Math.sin(Math.PI*u);
        foldY[i]=width*Math.cos(angle)*(.43+motion.bass)*.88;
      }
      const strands=28;
      for(let j=strands;j>0;j--){
        const v=j/strands,offset=Math.round(delay*v),thread=new Path2D();
        for(let i=0;i<=count;i+=3){
          const amp=samples[origin+i-offset]*gain;
          const x=margin+span*i/count+v*foldX[i]*(.72+amp*.53);
          const y=mid-amp*h*(.314-.158*v)+foldY[i]*v;
          thread.lineTo(x,y);
        }
        const edge=j===strands||j===1;
        ctx.globalAlpha=edge?.79:.135+.2*(1-v)**2;
        stroke(thread,v<.2?'#f67d33':v<.57?'#f6cd81':v<.82?'#6eb590':'#4cc6ba',edge?1.1:.72);
      }
      ctx.restore();
      stroke(front,'#ff90393b',4);
    }
    stroke(front,'#ffebad',1.55);
  }
  const foldX=new Float32Array(wave.length),foldY=new Float32Array(wave.length);

  // Sample the spectrum once into a circular history shared by the scrolling
  // spectrogram and the raised contours. Trade time for depth along the
  // same frequency axis, with the newest row at the near edge.
  const columns=256,rows=132;
  const history=new Uint8Array(columns*rows);
  let film,emulsion,head=0;
  const tones=[[6,22,20],[12,49,48],[39,98,91],[139,167,140],[242,207,136],[236,94,43],[255,241,190]];
  function expose(resolution){
    if(!film){
      const strip=document.createElement('canvas');
      strip.width=columns;strip.height=rows;
      film=strip.getContext('2d');
      emulsion=film.createImageData(columns,1);
    }
    const p=emulsion.data;
    for(let i=0;i<columns;i++){
      const lo=lowHz*(highHz/lowHz)**(i/columns)/resolution;
      const hi=lowHz*(highHz/lowHz)**((i+1)/columns)/resolution;
      const j=Math.floor(lo);
      let db=Math.max(minDb,bins[j])*(1-lo+j)+Math.max(minDb,bins[j+1])*(lo-j);
      for(let k=j+1;k<hi;k++)db=Math.max(db,bins[k]);
      const v=Math.max(0,Math.min(5.999,(db+90)/10.3)),n=Math.floor(v);
      history[head*columns+i]=Math.round(v*42);
      for(let k=0;k<3;k++)p[4*i+k]=tones[n][k]+(tones[n+1][k]-tones[n][k])*(v-n);
      p[i*4+3]=255;
    }
    film.putImageData(emulsion,0,head);
    head=(head+1)%rows;
  }

  function spectrum(){
    const note=dominant?pitchName(Math.round(69+12*Math.log2(dominant/440))):'';
    const margin=dial(note+'   '+(Math.round(dominant)||'—')+' Hz  PEAK');
    const span=w-2*margin,base=h*.85;
    const position=hz=>Math.log(hz/lowHz)/Math.log(highHz/lowHz);
    const ticks=w<480?[55,220,1000,4000,16000]:[55,110,220,440,1000,2000,4000,8000,16000];
    const still=reduceMotion();
    if(film&&!still){
      const top=h*.152,step=(base-top)/rows;
      ctx.globalAlpha=.61;
      ctx.drawImage(film.canvas,0,head,columns,rows-head,margin,top,span,step*(rows-head));
      if(head)ctx.drawImage(film.canvas,0,0,columns,head,margin,base-step*head,span,step*head);
      ctx.globalAlpha=1;
    }
    for(const hz of ticks){
      const x=margin+span*position(hz);
      mark(x,base+3,x+1,4,'#bbc6b6');
      mark(x,h*.152,x+.56,h*.7,'#bed5bd28');
      ctx.fillStyle='#bbc6b6';ctx.fillText(hz<1000?hz:hz/1000+'k',x,h*.935);
    }
    if(film&&!still){
      // Each ridge occludes the rows behind it. Broad valleys vanish into
      // the paper while even a soft overtone leaves a fine illuminated crest.
      for(let row=84;row>=2;row-=2){
        const age=row/84,at=(head+rows-1-row)%rows*columns;
        const floor=base-h*.415*age,depth=1-.12*age;
        const left=margin+span*(1-depth)*.5;
        const ridge=new Path2D();
        let peak=0;
        for(let i=0;i<columns;i++){
          const v=history[at+i]/255;
          peak=Math.max(peak,v);
          ridge.lineTo(left+span*depth*(i+.5)/columns,floor-h*(.425-age*.235)*v);
        }
        if(peak<.008)continue;
        ctx.globalAlpha=1;
        const land=new Path2D(ridge);
        land.lineTo(left+span*depth,base);land.lineTo(left,base);
        ctx.fillStyle='#061614ed';ctx.fill(land);
        ctx.globalAlpha=(.8-.65*age)*(.45+peak*.69);
        stroke(ridge,row<10?'#e2c383':row<37?'#a2d0a7':'#5dbeb2',.84);
      }
      ctx.globalAlpha=1;
    }
    const x=i=>margin+span*(i+.5)/bands.length,amplitude=h*(still?.64:.49);
    const y=i=>base-bands[i]*amplitude;
    const trace=new Path2D();
    trace.moveTo(margin,y(0));
    for(let i=0;i<bands.length-1;i++){
      trace.quadraticCurveTo(x(i),y(i),x(i+.5),(y(i)+y(i+1))/2);
    }
    trace.lineTo(w-margin,y(bands.length-1));
    const shadow=new Path2D(trace);
    shadow.lineTo(w-margin,base);shadow.lineTo(margin,base);
    ctx.fillStyle='#091311ed';ctx.fill(shadow);
    stroke(trace,'#ec56283a',5.1);
    stroke(trace,'#ff793d',1.73);
    for(let i=0;i<peaks.length;i++){
      if(peaks[i]<.05)continue;
      mark(x(i)-1.5,base-amplitude*peaks[i]-4,x(i)+1.5,1.6,'#ffdc92');
    }
  }
  function draw(){
    if(!w||!h||!ctx)return;
    if(studioScrolls[scene]?.ready&&!studioScrolls[scene].images)return;
    const still=reduceMotion();
    ctx.save();
    if(scene==='wave')scope();
    else if(scene==='bands')spectrum();
    else {
      paint??=createStudioPaintings(ctx,w,h);
      paint(scene,still?0:time,still?0:flow,level,bands,still?[]:attacks,still?rest:motion);
    }
    ctx.restore();
    signature();
  }
  function prepare(){
    const name=scene;
    const scroll=loadStudioScroll(scene);
    if(scroll&&!studioScrolls[scene].images){
      scroll.then(()=>{if(scene===name)draw();});
      return;
    }
    draw();
  }
  function resize(width,height,scale){
    w=width;h=height;
    if(!w||!h)return;
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    ctx=canvas.getContext('2d');
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.lineJoin='round';
    paint=null;
    prepare();
  }
  function frame(gain,notes){
    const now=performance.now();
    if(now-last<(reduceMotion()?250:notes?.length?0:25))return;
    measure(gain,notes);last=now;draw();
  }
  return {frame,disconnect,draw,resize,select(name){scene=name;prepare();}};
}
