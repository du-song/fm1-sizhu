// SPDX-License-Identifier: GPL-3.0-only
// Listen in parallel with the speakers. Studio's 24 Hz playhead messages
// drive the display, so there is no extra clock or work on the audio thread.
function createVisualizer(){
  const toggle=$('visualToggle'),stage=$('visualStage'),modes=$('visualModes'),canvas=$('visualCanvas');
  const display=createScene(canvas,'hills');
  let visible=false;
  function resize(){
    if(!stage.hidden)display.resize(canvas.clientWidth,canvas.clientHeight,Math.min(devicePixelRatio,2));
  }
  function frame(gain){
    if(!stage.hidden&&visible&&!document.hidden)display.frame(gain);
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
  let ctx,w,h,ink,source,analyser,last=0;
  const wave=new Float32Array(2048),bins=new Uint8Array(2048);
  const bands=new Float32Array(72),peaks=new Float32Array(bands.length);
  let start=0,level=0;
  function disconnect(){
    if(source)source.disconnect(analyser);
    source=analyser=null;
    wave.fill(0);bands.fill(0);peaks.fill(0);
    last=start=level=0;
    ripples.length=0;
  }
  function measure(gain){
    if(gain!==source){
      disconnect();
      analyser=gain.context.createAnalyser();
      analyser.fftSize=bins.length*2;
      analyser.minDecibels=-88;
      analyser.maxDecibels=-18;
      analyser.smoothingTimeConstant=.72;
      gain.connect(analyser);
      source=gain;
    }
    analyser.getFloatTimeDomainData(wave);
    analyser.getByteFrequencyData(bins);
    // Trigger at a rising zero crossing to steady sustained pitches.
    start=0;
    while(start<800&&!(wave[start]<=0&&wave[start+1]>0))start++;
    let sum=0;
    for(const value of wave)sum+=value*value;
    const loudness=Math.min(1,Math.sqrt(sum/wave.length)*6);
    const time=gain.context.currentTime;
    if(scene==='hills'&&!reduceMotion()&&loudness>level*1.18+.045&&
        time-(ripples.at(-1)?.time??-1)>.38){
      ripples.push({time,x:.06+Math.random()*.88,depth:.2+Math.random()*.62,power:loudness});
    }
    level=Math.max(level*.86,loudness);
    // Logarithmic spacing from 55 Hz to 16 kHz.
    const bin=i=>Math.round(55*(16000/55)**(i/bands.length)*analyser.fftSize/gain.context.sampleRate);
    for(let i=0;i<bands.length;i++){
      const lo=bin(i),hi=Math.max(lo+1,bin(i+1));
      let value=0;
      for(let j=lo;j<hi;j++)value=Math.max(value,bins[j]);
      bands[i]=value/255;
      peaks[i]=Math.max(bands[i],peaks[i]-.024);
    }
  }
  function gradient(x,y,colors){
    const g=ctx.createLinearGradient(0,0,x,y);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    return g;
  }
  function disc(x,y,r,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
  }
  function line(x,y,end,width,color){
    ctx.fillStyle=color;ctx.fillRect(x,y,end-x,width);
  }
  function trace(y,amplitude){
    const count=Math.min(1000,Math.ceil(w*1.5));
    ctx.beginPath();
    for(let i=0;i<=count;i++){
      const sample=wave[start+Math.round(i/count*1100)];
      ctx.lineTo(w*i/count,y-amplitude*Math.tanh(sample*10/(1+level*2)));
    }
    ctx.strokeStyle=ink;
    for(const [width,opacity] of [[10,.06],[5,.14],[1.6,1]]){
      ctx.globalAlpha=opacity;ctx.lineWidth=width;ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  function scope(){
    ctx.fillStyle=gradient(0,h,['#071f25','#133a3b','#071f25']);ctx.fillRect(0,0,w,h);
    for(let i=1;i<8;i++)line(0,h*i/8,w,1,i===4?'#d0fff32b':'#d0fff312');
    for(let i=1;i<12;i++)line(w*i/12,0,w*i/12+1,h,'#d0fff312');
    trace(h/2,h*.47);
  }
  function spectrum(){
    const bottom=h-10,width=w/bands.length;
    ctx.fillStyle=gradient(0,h,['#09222b','#103336','#071f25']);ctx.fillRect(0,0,w,h);
    for(let i=1;i<5;i++)line(0,i*bottom/4,w,1,'#d0fff317');
    for(let i=0;i<bands.length;i++){
      const x=i*width+width*.13,right=x+width*.74;
      const size=Math.max(2,bands[i]*(bottom-14));
      line(x,bottom-size,right,size,ink);
      if(peaks[i]>.02)line(x,bottom-peaks[i]*(bottom-14)-4,right,2,'#fff5d5');
    }
  }
  // A lantern-lit pavilion on the near bank, drawn in local coordinates.
  function pavilion(shore){
    const scale=shore/143;
    ctx.save();ctx.translate(w*.16,shore-23*scale);ctx.scale(scale,scale);
    ctx.fillStyle='#06272b';
    ctx.beginPath();ctx.moveTo(-w,23);ctx.lineTo(-w,-6);
    ctx.lineTo(-53,10);ctx.lineTo(-21,5);ctx.lineTo(-12,0);ctx.lineTo(13,0);
    ctx.lineTo(26,9);ctx.lineTo(44,14);ctx.lineTo(59,21);ctx.lineTo(72,23);ctx.fill();
    for(const side of [-1,1]){
      ctx.save();ctx.scale(side,1);
      for(const [x,y,size] of [[18,5,19],[27,11,26],[33,12,16],[43,15,21],[48,18,12]]){
        ctx.beginPath();ctx.moveTo(x,y-size);
        for(let i=1;i<=3;i++){
          const dy=y-size+size*i/3,dx=size*(.09+i*.035);
          ctx.lineTo(x+dx,dy);ctx.lineTo(x-dx,dy);ctx.lineTo(x,dy-size*.54);
        }
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.fillRect(-.6,-42,1.2,15);
    disc(0,-39,1.5,'#ffdc84');
    for(let i=0;i<3;i++){
      const y=-i*10,a=16-i*2.5;
      ctx.fillStyle='#05252b';
      ctx.fillRect(-a*.56,y-9,a*1.12,10);
      ctx.beginPath();ctx.moveTo(0,y-16);
      for(const side of [1,-1]){
        ctx.quadraticCurveTo(side*a*.62,y-8,side*a,y-12);
        ctx.lineTo(side*a*.72,y-7);ctx.lineTo(0,y-7);ctx.lineTo(0,y-16);
      }
      ctx.fill();
      for(let k=-1;k<=1;k++)line(k*a*.34-1,y-6,k*a*.34+1,3.7,'#ffda85');
    }
    ctx.restore();
  }
  // Keep the same sky between frames and resizes. Brighter stars get a
  // small halo and twinkle independently, without a repeating grid.
  const stars=Array.from({length:90},()=>({
    x:Math.random(),y:Math.random(),size:Math.random()**4,
    speed:.55+Math.random()*1.8,phase:Math.random()*Math.PI*2,
    color:['#f8eac8','#bbecff','#e8fff9'][Math.floor(Math.random()*3)]
  }));
  function sky(shore,mx,my,r,time){
    ctx.fillStyle=gradient(0,shore,['#051627','#103d50','#6ea69b']);ctx.fillRect(0,0,w,shore);
    const glow=ctx.createRadialGradient(mx,my,r,mx,my,r*(4.8+level));
    glow.addColorStop(0,'#ffda8999');glow.addColorStop(.42,'#ffdf8d38');glow.addColorStop(1,'#ffdf8d00');
    disc(mx,my,r*6,glow);
    for(let i=0;i<Math.min(stars.length,w*.11);i++){
      const star=stars[i],x=w*star.x,y=shore*.72*star.y;
      if(x<logoWidth*1.45&&y<logoWidth*1.12)continue;
      const light=.66+.34*Math.sin(time*star.speed+star.phase);
      const size=.32+star.size*.88;
      ctx.globalAlpha=light*(1-star.y*.56)*Math.min(1,Math.hypot(mx-x,my-y)/(r*2));
      if(star.size>.8){
        disc(x,y,4*size,'#d2f8ff18');disc(x,y,2.2*size,'#e2ffff34');
        line(x-3.5,y,x+3.5,.6,'#fff7ceaa');
        line(x,y-3.5,x+.6,7,'#fff7ceaa');
      }
      disc(x,y,size,star.color);
    }
    ctx.globalAlpha=1;
    const moon=ctx.createLinearGradient(0,my-r,0,my+r);
    moon.addColorStop(0,'#fffce0');moon.addColorStop(1,'#ffdb98');
    disc(mx,my,r,moon);
  }

  // Mirror the actual skyline, including the moving ridges and lights.
  // Read from a separate canvas so each strip samples the same frame.
  const mirror=document.createElement('canvas'),ripples=[];
  const glints=Array.from({length:390},()=>({
    x:Math.random(),depth:Math.random()**1.5,size:Math.random(),
    phase:Math.random()*Math.PI*2,speed:1.2+Math.random()*2
  }));
  function lake(shore,mx,r,time){
    const depth=h-shore,scale=canvas.height/h;
    const reflect=mirror.getContext('2d');
    if(mirror.width!==canvas.width||mirror.height!==Math.round(shore*scale)){
      mirror.width=canvas.width;mirror.height=Math.round(shore*scale);
    }
    reflect.setTransform(1,0,0,-1,0,mirror.height);
    reflect.drawImage(canvas,0,0);
    ctx.save();ctx.translate(0,shore);
    ctx.fillStyle='#103842';ctx.fillRect(0,0,w,depth);
    // Short ripples in the distance widen and break up towards the viewer.
    const strength=1+level*.85;
    for(let i=0;i<depth;i++){
      const d=i/depth,p=Math.log1p(4*d)*42;
      const swell=Math.sin(p*1.7+time*1.8)+.65*Math.sin(p*3.1-time*1.4);
      const chop=Math.sin(p*8+time*3.6)*Math.cos(p*3.8-time*2);
      const dx=(.5+d*7)*(swell+chop)*strength;
      const y=Math.max(0,i*.99+(.3+5*d)*(chop+.4*swell)*strength);
      const pad=Math.abs(dx);
      ctx.drawImage(mirror,0,y*scale,mirror.width,scale,-pad+dx,i,w+2*pad,1.2);
    }
    ctx.fillStyle=gradient(0,depth,['#0c5b6070','#09314394','#071f25f8']);
    ctx.fillRect(0,0,w,depth);
    // Let the reflected lights spread vertically across the surface.
    ctx.save();ctx.scale(1,2.1);
    for(const [x,y,size,color] of [[mx,depth*.25,r*1.65,'#ffcf6b52'],[w*.16,depth*.18,r*.65,'#ffac4c36']]){
      const glow=ctx.createRadialGradient(x,y,0,x,y,size);
      glow.addColorStop(0,color);glow.addColorStop(1,'#ffba6300');
      disc(x,y,size,glow);
    }
    ctx.restore();
    // Shallow facets return a broken path of moonlight to the eye.
    for(let i=0;i<glints.length;i++){
      const g=glints[i],d=g.depth,t=time*g.speed+g.phase;
      const moonlit=i%2===0;
      const x=(moonlit?mx+(g.x-.5)*r*(.4+2.8*d):w*g.x)+Math.sin(t)*d*5;
      const width=(1+g.size*8)*(.34+1.8*d);
      const shimmer=(.5+.5*Math.cos(t))**2;
      ctx.globalAlpha=(.22+.78*shimmer)*(moonlit?1-Math.abs(g.x-.5)*1.65:.27)*(1-d**6);
      line(x-width/2,d*depth,x+width/2,.6+d*.95,moonlit?'#fff0ac':'#85dcd7');
    }
    // Each attack sends out a pair of foreshortened rings.
    while(ripples.length&&time-ripples[0].time>2.4)ripples.shift();
    for(const drop of ripples){
      for(const delay of [0,.24]){
        const age=(time-drop.time-delay)/2.1;
        if(age<=0||age>=1)continue;
        const radius=(3+54*Math.sqrt(age))*(.4+drop.depth)*(.8+drop.power);
        ctx.globalAlpha=(1-age)**2*(delay ? .4 : .76);
        ctx.strokeStyle='#b4f6e7';ctx.lineWidth=.8;
        ctx.beginPath();ctx.ellipse(drop.x*w,drop.depth*depth,radius,radius*.14,0,0,Math.PI*2);ctx.stroke();
      }
    }
    ctx.restore();
  }
  function hills(){
    const mx=w*.705,my=h*.267,r=h*.111,shore=Math.round(h*.615);
    const time=reduceMotion()?0:source?.context.currentTime||0;
    sky(shore,mx,my,r,time);
    for(let j=0;j<3;j++){
      const color=ctx.createLinearGradient(0,h*(.2+.13*j),0,shore);
      color.addColorStop(0,['#346774','#154b55','#0a3339'][j]);
      color.addColorStop(1,['#91c6a9','#4f9789','#145554'][j]);
      ctx.beginPath();ctx.moveTo(-1,shore+2);
      for(let i=0;i<=240;i++){
        const x=i/240,k=x*bands.length;
        const at=Math.min(bands.length-1,Math.floor(k));
        const v=bands[at]+((bands[at+1]??bands[at])-bands[at])*(k-at);
        const ridge=.075*Math.sin(9*x+j*1.8)+.036*Math.sin(22*x+j)+.014*Math.sin(71*x+j)+.006*Math.sin(179*x+j);
        const valley=Math.min(1,Math.abs(x-.705)*4);
        const y=.52+j*.078-(.16-.03*j+ridge)*valley-(.06+j*.04)*v;
        ctx.lineTo(x*w,shore*y/.68);
      }
      ctx.lineTo(w+1,shore+2);ctx.closePath();
      ctx.fillStyle=color;ctx.fill();
      ctx.strokeStyle=['#c0ead09c','#7be4cfa8','#8fe5c1'][j];ctx.lineWidth=1;ctx.stroke();
    }
    // Low banks of mist fade out before reaching the near shore.
    ctx.save();ctx.translate(0,shore);ctx.scale(1,.06);
    for(let i=0;i<4;i++){
      const x=w*(.25+i*.21)+Math.sin(time*.15+i*3)*10;
      const radius=w*(.18+.04*Math.sin(i*4));
      const mist=ctx.createRadialGradient(x,0,0,x,0,radius);
      mist.addColorStop(0,'#caf5de4a');mist.addColorStop(1,'#caf5de00');
      disc(x,0,radius,mist);
    }
    ctx.restore();
    pavilion(shore);
    lake(shore,mx,r,time);
  }
  // Reuse the header artwork, including its original glyph transforms.
  const svg=document.querySelector('.logo svg');
  let logo,logoWidth;
  function signature(){
    if(!logo){
      logo=new Path2D();
      for(const path of svg.querySelectorAll('path')){
        const matrix=new DOMMatrix();
        for(const op of path.transform.baseVal)matrix.multiplySelf(op.matrix);
        logo.addPath(new Path2D(path.getAttribute('d')),matrix);
      }
    }
    const scale=logoWidth/svg.viewBox.baseVal.width;
    ctx.save();
    ctx.translate(logoWidth*.32,logoWidth*.28);
    ctx.scale(scale,scale);
    ctx.fillStyle='#fff4d959';
    ctx.fill(logo);
    ctx.restore();
  }
  function draw(){
    if(!w||!h||!ctx)return;
    if(scene==='hills')hills();
    else if(scene==='wave')scope();
    else spectrum();
    signature();
  }
  function resize(width,height,scale){
    w=width;h=height;
    if(!w||!h)return;
    logoWidth=Math.min(45,h*.17);
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    ctx=canvas.getContext('2d');
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.lineJoin='round';
    ink=gradient(w,0,['#5cddfa','#6cffc7','#ffe893','#ffa784','#ff89ba']);
    draw();
  }
  function frame(gain){
    const now=performance.now();
    if(now-last<(reduceMotion()?250:25))return;
    measure(gain);last=now;draw();
  }
  return {frame,disconnect,draw,resize,select(name){scene=name;draw();}};
}
