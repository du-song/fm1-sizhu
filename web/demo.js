// SPDX-License-Identifier: GPL-3.0-only
// The guide's live demo: the SiZhu firmware (sim/fm1.wasm) plays a scene script in the browser, and the page draws
// the FM-1 with fingertip marks from the same script. web/demo.json holds the scenes (made from the internal demo's
// scene scripts). An event is [ms, code, a, b, c]: codes 1..9 are sim_demo commands (sim/bridge.c), 20 key down,
// 21 key up, 22 buttons, 23 an encoder. A negative time is setup.
function registerDemo(){
  class SiZhuDemo extends AudioWorkletProcessor {
    constructor({processorOptions:{module,seed}}){
      super();
      this.module=module;this.seed=seed;
      this.scene=null;this.playing=false;this.target=0;this.next=0;this.live=false;
      this.port.onmessage=({data})=>{
        if(data.scene)this.load(data.scene);
        if('seek' in data)this.seek(data.seek);
        if('play' in data)this.playing=data.play;
        if(data.exit)this.done=true;
        this.live=true;
      };
    }
    // A new device for each start: the firmware boots once in an instance.
    boot(){
      const seed=this.seed;
      const ex=this.ex=new WebAssembly.Instance(this.module,{wasi_snapshot_preview1:{random_get(ptr,n){
        if(n>seed.length)return 1;
        new Uint8Array(ex.memory.buffer,ptr,n).set(seed.subarray(0,n));
        return 0;
      }}}).exports;
      ex._initialize();
      if(ex.sim_demo(0,0,0,0)!==sampleRate)throw Error('FM-1 initialization failed');
      this.left=new Float32Array(ex.memory.buffer,ex.web_out_l(),1024);
      this.right=new Float32Array(ex.memory.buffer,ex.web_out_r(),1024);
      this.lcd=new Uint16Array(ex.memory.buffer,ex.sim_screen(),240*240);
      this.keys=0;this.i=0;this.frame=0;
      const ev=this.scene.ev;
      for(;this.i<ev.length&&ev[this.i][0]<0;this.i++)this.apply(ev[this.i]);
      for(let k=0;k<30;k++)ex.web_render(1024);       // the setup is drawn, the tails are silent
    }
    load(scene){this.scene=scene;this.end=Math.round(scene.dur*sampleRate);this.boot();this.target=0;this.post(true);}
    seek(t){
      const f=Math.max(0,Math.min(this.end,Math.round(t*sampleRate)));
      if(f<this.frame)this.boot();
      this.target=f;
    }
    apply(e){
      const ex=this.ex;
      if(e[1]===20){this.keys|=1<<e[2];ex.web_keys(this.keys);}
      else if(e[1]===21){this.keys&=~(1<<e[2]);ex.web_keys(this.keys);}
      else if(e[1]===22)ex.web_buttons(e[2]);
      else if(e[1]===23)ex.web_enc(e[2],e[3]);
      else ex.sim_demo(e[1],e[2]||0,e[3]||0,e[4]||0);
    }
    // n frames, each event at its own sample; out: write them there
    render(n,l,r){
      const ev=this.scene.ev;
      let o=0;
      while(o<n){
        while(this.i<ev.length&&ev[this.i][0]*sampleRate/1000<=this.frame)this.apply(ev[this.i++]);
        const next=this.i<ev.length?Math.ceil(ev[this.i][0]*sampleRate/1000):Infinity;
        const m=Math.max(1,Math.min(n-o,1024,next-this.frame));
        this.ex.web_render(m);
        if(l){l.set(this.left.subarray(0,m),o);r.set(this.right.subarray(0,m),o);}
        o+=m;this.frame+=m;
      }
    }
    post(screen){
      const msg={t:this.frame/sampleRate,ct:currentTime,playing:this.playing,ready:this.frame>=this.target};
      if(screen){const fb=this.lcd.slice();msg.fb=fb;this.port.postMessage(msg,[fb.buffer]);}
      else this.port.postMessage(msg);
    }
    process(_,outputs){
      if(this.done)return false;
      if(!this.scene)return true;
      const [l,r]=outputs[0];
      if(this.frame<this.target){                       // a seek: up to half a second for each block, silent
        this.render(Math.min(this.target-this.frame,sampleRate>>1));
        if(this.frame>=this.target)this.post(true);
        return true;
      }
      if(this.playing){
        this.render(Math.min(l.length,this.end-this.frame),l,r);
        if(this.frame>=this.end){this.playing=false;this.post(true);this.port.postMessage({ended:true});return true;}
      }
      // Paused, the picture stands still: one more post for the new state, then none.
      if(this.live&&currentTime>=this.next){this.next=currentTime+1/30;this.live=this.playing;this.post(true);}
      return true;
    }
  }
  registerProcessor('sizhu-demo',SiZhuDemo);
}

const demo=(()=>{
  const byId=id=>document.getElementById(id);
  const root=byId('demo');
  if(!root)return {render(){},view(){}};
  const NS='http://www.w3.org/2000/svg';
  const mk=(tag,attrs,parent)=>{const e=document.createElementNS(NS,tag);if(attrs)for(const k in attrs)e.setAttribute(k,attrs[k]);if(parent)parent.appendChild(e);return e;};
  const {sin,PI,min,max,abs,exp}=Math;
  const clamp=(x,a,b)=>x<a?a:x>b?b:x,lerp=(a,b,t)=>a+(b-a)*t;
  const sst=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const F=v=>(Math.round(v*10)/10).toString(),F2=v=>(Math.round(v*100)/100).toString();
  const tx=demoText;

  // ---- the device (a drawing; the screen is the firmware's) ----
  const WX=[0,-1,34,-1,68,-1,102,136,-1,170,-1,204],BX=[-1,17,-1,51,-1,85,-1,-1,153,-1,187,-1];
  const KEYS=[];
  for(let k=0;k<27;k++){
    const s=k%12,base=k<12?31:k<24?269:507,white=WX[s]>=0;
    const x=base+(white?WX[s]:BX[s]),y=white?265:211;
    KEYS.push({k,x,y,white,tip:[x+14,y+(white?22:25)]});
  }
  const KC=DEMO_KNOBS;
  const BTN={FX:[336,106],HOME:[336,146]};
  const knobDeg=v=>-135+270*v/127;
  const svg=byId('demoDevice');
  svg.innerHTML=demoDeviceSVG([]);
  const keyNodes=KEYS.map(K=>{
    const g=mk('g',{transform:`translate(${K.x} ${K.y})`},byId('demoKeys'));
    mk('rect',{x:0,y:3,width:28,height:48,rx:14,fill:K.white?'#a5b6a2':'#7f9585',stroke:'none'},g);
    const glow=mk('rect',{x:-3,y:-3,width:34,height:54,rx:17,fill:'#c9502b',stroke:'none',filter:'url(#demoGlow)',opacity:0},g);
    const body=mk('g',null,g);
    const pill=mk('rect',{width:28,height:48,rx:14,fill:K.white?'#fffaee':'#234a40'},body);
    const line=mk('path',{d:'M14 11v15',stroke:K.white?'#b1b69f':'#a8bba6','stroke-width':3,'stroke-linecap':'round'},body);
    return {K,glow,body,pill,line,sig:''};
  });
  const arc=(r,d0,d1)=>{
    if(d1-d0<0.6)return '';
    const p=d=>[r*sin(d*PI/180),-r*Math.cos(d*PI/180)],a=p(d0),b=p(d1);
    return `M${a[0].toFixed(2)} ${a[1].toFixed(2)}A${r} ${r} 0 ${d1-d0>180?1:0} 1 ${b[0].toFixed(2)} ${b[1].toFixed(2)}`;
  };
  const knobNodes=KC.map(C=>{
    const g=mk('g',{transform:`translate(${C[0]} ${C[1]})`},byId('demoPKnobs'));
    const name=mk('text',{class:'dk',x:0,y:-30},g);
    mk('path',{d:arc(22.5,-135,135),stroke:'#c3cfbf','stroke-width':2.4,'stroke-linecap':'round',fill:'none'},g);
    const val=mk('path',{d:'',stroke:'#346357','stroke-width':2.4,'stroke-linecap':'round',fill:'none'},g);
    mk('circle',{cy:3.5,r:16.2,fill:'#122e26'},g);
    const cap=mk('circle',{r:16.2,fill:'#346357'},g);
    const ptr=mk('path',{d:'M0 -14.4v7',stroke:'#fffaee','stroke-width':2.8,'stroke-linecap':'round'},g);
    return {name,val,cap,ptr,sig:''};
  });
  const markNodes=[],linkNodes=[],kmarkNodes=[],tapNodes=[];
  for(let i=0;i<16;i++){
    const g=mk('g',{opacity:0},byId('demoMarks'));
    markNodes.push({g,edge:mk('circle',{class:'mk-edge',r:0},g),dot:mk('circle',{class:'mk-dot',r:0},g),core:mk('circle',{class:'mk-core',r:0},g),sig:''});
  }
  for(let i=0;i<4;i++)linkNodes.push(mk('path',{class:'mk-link',opacity:0},byId('demoLinks')));
  const modeNode=mk('rect',{class:'mk-mode',width:36,height:35,rx:6,opacity:0},byId('demoKMarks'));
  for(let i=0;i<2;i++){
    const g=mk('g',{opacity:0},byId('demoKMarks'));
    tapNodes.push({g,box:mk('rect',{class:'mk-btn',width:36,height:35,rx:6},g),ring:mk('circle',{class:'mk-ring',r:0},g),
      edge:mk('circle',{class:'mk-edge',r:0},g),dot:mk('circle',{class:'mk-dot',r:0},g),sig:''});
  }
  for(let i=0;i<4;i++){
    const g=mk('g',{opacity:0},byId('demoKMarks'));
    kmarkNodes.push({g,t:[mk('path',{class:'mk-tail'},g),mk('path',{class:'mk-tail'},g)],e:[mk('circle',{class:'mk-edge',r:7.4},g),mk('circle',{class:'mk-edge',r:7.4},g)],
      d:[mk('circle',{class:'mk-dot',r:5.8},g),mk('circle',{class:'mk-dot',r:5.8},g)],sig:''});
  }

  // ---- a scene, ready to draw ----
  const upper=(list,T)=>{let lo=0,hi=list.length;while(lo<hi){const m=(lo+hi)>>1;if(list[m].t<=T)lo=m+1;else hi=m;}return lo;};
  function prepare(sc,idx){
    const notes=sc.notes.map(n=>({...n,f:n.f??1,g:n.g?1:0,tip:KEYS[n.k].tip})).sort((a,b)=>a.t-b.t||a.k-b.k);
    const keyNotes=KEYS.map(()=>[]);
    notes.forEach(n=>keyNotes[n.k].push(n));
    const inLeg=k=>sc.leg.some(r=>k>=r[0]&&k<=r[1]);
    for(const H of ['L','R']){
      const hn=notes.filter(n=>n.h===H),byF=[[],[],[],[],[]];
      hn.forEach(n=>byF[n.f].push(n));
      byF.forEach(list=>list.forEach((n,j)=>{
        n.prevF=list[j-1]||null;n.end=n.t+n.d;n.pass=false;n.from=null;n.legFrom=null;
        if(n.g&&n.prevF){n.slide=true;n.slideW=clamp(min(n.t-n.prevF.t,0.35),0.03,0.35);}
      }));
      hn.forEach((n,j)=>{
        if(n.slide&&n.prevF){n.from=n.prevF;if(n.t-n.slideW<n.prevF.end+0.25){n.prevF.end=min(n.prevF.end,n.t-n.slideW);n.prevF.pass=true;}}
        n.land=j>0?clamp((n.t-hn[j-1].t)*0.8,0.05,0.22):0.22;
        n.rel=j<hn.length-1?clamp((hn[j+1].t-n.t-n.d)*0.8+0.06,0.06,0.2):0.2;
        n.legato=!!n.slide;
        for(let q=j-1;q>=0&&!n.legato&&inLeg(n.k);q--){
          const m=hn[q];
          if(m.t<n.t-0.05&&m.t+m.d>n.t-0.01&&m.k!==n.k){n.legato=true;n.legFrom=m;}
          if(n.t-m.t>4)break;
        }
      });
    }
    return {sc,idx,dur:sc.dur,notes,keyNotes,maxD:max(0,...notes.map(n=>n.d)),turns:sc.turns.slice().sort((a,b)=>a.t-b.t)};
  }

  // ---- state ----
  let data=null,loading=null,D=null,idx=0,T=0,sync=null,seekT=null,playing=false,want=false,shown=false;
  let session=null,capSig='',labSig='',modeSig='',zoneNodes=[];
  const lcd=byId('demoLcd').getContext('2d'),frame=lcd.createImageData(240,240);
  const playBtn=byId('demoPlay'),bigBtn=byId('demoBig'),seek=byId('demoSeek'),msg=byId('demoMsg');

  function keyState(k,t){
    const list=D.keyNotes[k],hi=upper(list,t);let down=0;
    for(let j=hi-1;j>=0&&j>=hi-12;j--){
      const n=list[j],end=n.t+n.d;
      if(t>end+0.08&&t-n.t>0.6)continue;
      down=max(down,sst((t-n.t)/0.025)*(1-sst((t-end)/0.06)));
    }
    return down;
  }
  function labelsAt(t){let k=D.sc.knobs,at=null;for(const r of D.sc.relabel)if(r.t<=t){k=r.knobs;at=r.t;}return {k,at};}
  function knobValue(i,t){
    let v=D.sc.knobs[i].v??0,tv=-1e9,moving=false;
    for(const r of D.sc.relabel)if(r.t<=t&&r.t>=tv&&r.knobs[i].v!=null){v=r.knobs[i].v;tv=r.t;}
    for(const u of D.turns){
      if(u.k!==i+1)continue;
      if(u.t<=t&&u.t>=tv){v=t>=u.t+u.d?u.b:lerp(u.a,u.b,(t-u.t)/u.d);tv=u.t;}
      if(t>=u.t-0.25&&t<=u.t+u.d+0.35)moving=true;
    }
    return {v,moving};
  }
  function drawMarks(t){
    let mi=0,li=0;
    for(let j=upper(D.notes,t+0.24)-1;j>=0;j--){
      const n=D.notes[j];
      if(t-n.t>D.maxD+0.4)break;
      const start=n.from?n.t-n.slideW:n.t-n.land;
      if(t<start||t>n.end+(n.pass?0:n.rel))continue;
      if(n.legFrom&&li<4&&t>n.t-0.12&&t<n.t+0.5){
        const a=n.legFrom.tip,b=n.tip,o=sst((t-(n.t-0.12))/0.1)*(1-sst((t-n.t-0.12)/0.36)),L=linkNodes[li++],lift=10+0.12*abs(b[0]-a[0]);
        L.setAttribute('d',`M${F(a[0])} ${F(a[1])}Q${F((a[0]+b[0])/2)} ${F(min(a[1],b[1])-lift)} ${F(b[0])} ${F(b[1])}`);
        L.setAttribute('opacity',F(0.8*o));
      }
      if(mi>=16)continue;
      const M=markNodes[mi++];
      let x=n.tip[0],y=n.tip[1],land=1,down=t>=n.t?1:0;
      if(n.from){const q=sst((t-start)/max(0.02,n.slideW));x=lerp(n.from.tip[0],x,q);y=lerp(n.from.tip[1],y,q);down=1;}
      else if(t<n.t)land=sst((t-start)/n.land);
      const rel=t>n.end?clamp((t-n.end)/n.rel,0,1):0,pop=down&&!n.from?1+0.22*exp(-(t-n.t)/0.07):1;
      const R=(down?12*pop:lerp(30,12,land))*(1+0.35*rel),op=(down?1:land)*(1-rel),flash=down&&!n.from?0.7*exp(-(t-n.t)/0.14):0;
      const sig=`${F(x)}|${F(y)}|${F(R)}|${op.toFixed(2)}|${down}|${flash.toFixed(2)}`;
      if(sig===M.sig)continue;
      M.sig=sig;M.g.setAttribute('opacity',F2(op));
      for(const c of [M.dot,M.edge,M.core]){c.setAttribute('cx',F(x));c.setAttribute('cy',F(y));}
      M.dot.setAttribute('r',F(R));M.dot.setAttribute('fill-opacity',down?0.92:0);
      M.edge.setAttribute('r',F(R+1.9));
      M.core.setAttribute('r',F(R*0.42));M.core.setAttribute('opacity',F2(0.25*down+0.75*flash));
    }
    for(;mi<16;mi++){const M=markNodes[mi];if(M.sig!==''){M.sig='';M.g.setAttribute('opacity',0);}}
    for(;li<4;li++)linkNodes[li].setAttribute('opacity',0);
    // the page in use: a steady frame on its button, a line under the stage
    let mode='HOME';
    for(const u of D.sc.taps)if(t>=u.t+u.d)mode=u.b;
    if(mode!==modeSig){modeSig=mode;modeNode.setAttribute('x',BTN[mode][0]);modeNode.setAttribute('y',BTN[mode][1]);modeNode.setAttribute('opacity',1);modeText();}
    let bi=0;
    for(const u of D.sc.taps){
      if(bi>=2||t<u.t-0.35||t>u.t+u.d+0.9)continue;
      const N=tapNodes[bi++],P=BTN[u.b],cx=P[0]+18,cy=P[1]+17.5,end=u.t+u.d;
      const land=sst((t-(u.t-0.35))/0.3),down=t>=u.t&&t<=end,after=t>end?(t-end)/0.9:0;
      const R=down?10.5:t<u.t?lerp(28,10.5,land):10.5*(1+0.5*after),op=t<u.t?land:1-sst(after/0.45),lit=t<u.t?0:1-sst(after);
      N.g.setAttribute('opacity',1);N.box.setAttribute('x',P[0]);N.box.setAttribute('y',P[1]);N.box.setAttribute('opacity',F2(lit));
      for(const c of [N.ring,N.edge,N.dot]){c.setAttribute('cx',F(cx));c.setAttribute('cy',F(cy));}
      N.dot.setAttribute('r',F(R));N.dot.setAttribute('fill-opacity',down?0.92:0);N.dot.setAttribute('opacity',F2(op));
      N.edge.setAttribute('r',F(R+1.9));N.edge.setAttribute('opacity',F2(op));
      N.ring.setAttribute('r',F(12+30*after));N.ring.setAttribute('opacity',F2(after>0?0.9*(1-after):0));
    }
    for(;bi<2;bi++)tapNodes[bi].g.setAttribute('opacity',0);
    const on=[null,null,null,null];
    for(const u of D.turns){
      if(t<u.t-0.3||t>u.t+u.d+0.4)continue;
      const q=clamp((t-u.t)/u.d,0,1),d0=knobDeg(u.a),d1=knobDeg(lerp(u.a,u.b,q));
      on[u.k-1]={deg:d1,moved:d1-d0,show:sst((t-(u.t-0.3))/0.22)*(1-sst((t-(u.t+u.d+0.12))/0.26)),land:sst((t-(u.t-0.3))/0.26)};
    }
    for(let i=0;i<4;i++){
      const N=kmarkNodes[i],k=on[i];
      if(!k||k.show<=0.01){if(N.sig!==''){N.sig='';N.g.setAttribute('opacity',0);}continue;}
      const sig=`${k.deg.toFixed(1)}|${k.show.toFixed(2)}|${k.land.toFixed(2)}`;
      if(sig===N.sig)continue;
      N.sig=sig;N.g.setAttribute('opacity',F2(k.show));
      const cx=KC[i][0],cy=KC[i][1],rr=16.8+13*(1-k.land),tail=clamp(k.moved,-70,70);
      const pt=(a,r)=>{const q=a*PI/180;return [cx+r*sin(q),cy-r*Math.cos(q)];};
      for(let h=0;h<2;h++){
        const a=k.deg+62+180*h,P=pt(a,rr),Q=pt(a-tail,rr);
        for(const c of [N.d[h],N.e[h]]){c.setAttribute('cx',F(P[0]));c.setAttribute('cy',F(P[1]));}
        N.t[h].setAttribute('d',abs(tail)>2?`M${F(Q[0])} ${F(Q[1])}A${F(rr)} ${F(rr)} 0 0 ${tail>0?1:0} ${F(P[0])} ${F(P[1])}`:'');
      }
    }
  }
  function draw(t){
    if(!D)return;
    T=t=clamp(t,0,D.dur);
    drawMarks(t);
    const zoneOn=D.sc.zones.map(()=>false);
    for(let k=0;k<27;k++){
      const N=keyNodes[k],down=keyState(k,t);
      if(down>0.5)D.sc.zones.forEach((z,i)=>{if(k>=z.a&&k<=z.b)zoneOn[i]=true;});
      const sig=down.toFixed(2);
      if(sig===N.sig)continue;
      N.sig=sig;
      N.body.setAttribute('transform',`translate(0 ${F(1.7*down)})`);
      N.glow.setAttribute('opacity',F(0.8*down));
      const pressed=down>0.5;
      N.pill.setAttribute('fill',N.K.white?(pressed?'#fff0e2':'#fffaee'):(pressed?'#2f5c4f':'#234a40'));
      N.line.setAttribute('stroke',pressed?'#d77f5f':(N.K.white?'#b1b69f':'#a8bba6'));
    }
    zoneNodes.forEach((z,i)=>z.classList.toggle('on',!!zoneOn[i]));
    const lab=labelsAt(t),key=D.idx+':'+lab.at+':'+language;
    if(key!==labSig){labSig=key;knobLabels(lab.k);}
    for(let i=0;i<4;i++){
      const N=knobNodes[i],kv=knobValue(i,t),deg=knobDeg(kv.v),sig=`${kv.v.toFixed(1)}|${kv.moving}`;
      if(sig===N.sig)continue;
      N.sig=sig;
      N.val.setAttribute('d',arc(22.5,-135,deg));N.val.setAttribute('stroke',kv.moving?'#b74a2d':'#346357');
      N.ptr.setAttribute('transform',`rotate(${deg.toFixed(1)})`);
      N.cap.setAttribute('fill',kv.moving?'#f4ba62':'#346357');N.ptr.setAttribute('stroke',kv.moving?'#234a40':'#fffaee');
      const s=strip[i];s.bar.style.width=(kv.v/127*100).toFixed(1)+'%';s.el.classList.toggle('on',kv.moving);
    }
    let cc=null;
    for(const c of D.sc.caps)if(c.t<=t&&t<c.t+c.d)cc=c;
    const csig=(cc?cc.t:'-')+language;
    if(csig!==capSig){
      capSig=csig;
      byId('demoCapHead').textContent=cc?tx(cc.h):'';
      byId('demoCapText').textContent=cc?tx(cc.x):'';
    }
    byId('demoCap').style.opacity=(cc?clamp(min((t-cc.t)/0.3,(cc.t+cc.d-t)/0.3),0,1):0).toFixed(2);
    if(document.activeElement!==seek){seek.value=t.toFixed(2);seek.style.setProperty('--p',(t/D.dur*100).toFixed(2)+'%');}
    const time=demoClock(t)+' / '+demoClock(D.dur);
    if(byId('demoTime').textContent!==time)byId('demoTime').textContent=time;
  }
  byId('demoStrip').innerHTML=[0,1,2,3].map(i=>demoCardHTML(i,'')).join('');
  const strip=[...byId('demoStrip').children].map(el=>({el,name:el.querySelector('span'),bar:el.querySelector('i i')}));
  function knobLabels(ks){
    ks.forEach((k,i)=>{
      const text=demoKnobText(k),N=knobNodes[i];
      N.name.textContent=text.svg;
      N.name.removeAttribute('textLength');N.name.removeAttribute('lengthAdjust');
      try{if(N.name.getComputedTextLength()>60){N.name.setAttribute('textLength',60);N.name.setAttribute('lengthAdjust','spacingAndGlyphs');}}catch{}
      strip[i].name.textContent=text.card;
      N.sig='';
    });
  }
  function modeText(){
    byId('demoModeBtn').textContent=modeSig;
    byId('demoModeText').textContent=demoModeText(modeSig);
  }
  function zones(){
    const g=byId('demoZones');g.innerHTML='';zoneNodes=[];
    if(D.sc.zones.length<2)return;
    for(const z of D.sc.zones){
      const x0=KEYS[z.a].x,x1=KEYS[z.b].x+28,cx=(x0+x1)/2,y=327.5,n=mk('g',{class:'zone'},g);
      const t=mk('text',{class:'zl',x:cx,y:y+2.6},n);t.textContent=tx(z.n);
      let w=40;try{w=t.getComputedTextLength()+8;}catch{}
      mk('path',{d:`M${x0+3} ${y-3.5}V${y}H${cx-w/2}M${cx+w/2} ${y}H${x1-3}V${y-3.5}`},n);
      zoneNodes.push(n);
    }
  }
  function head(){
    const sc=D.sc;
    byId('demoTitle').textContent=tx(sc.title);
    byId('demoInst').textContent=tx(sc.inst);
    byId('demoNote').textContent=tx(sc.note);
    seek.max=sc.dur;
    const list=byId('demoScenes'),had=[...list.children].indexOf(document.activeElement);
    list.innerHTML=demoSceneButtons(data.scenes,idx);
    list.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>choose(i));
    if(had>=0)list.children[had]?.focus();                // the new buttons: keep the keyboard where it was
  }
  function choose(i){
    idx=i;D=prepare(data.scenes[i],i);labSig=capSig=modeSig='';
    keyNodes.forEach(n=>n.sig='');knobNodes.forEach(n=>n.sig='');
    head();zones();T=0;sync=null;seekT=null;
    lcd.clearRect(0,0,240,240);
    if(session?.node){session.node.port.postMessage({scene:data.scenes[i],play:want});seekT=0;}
    draw(0);
  }

  // ---- the firmware ----
  function status(text){msg.textContent=text||'';msg.hidden=!text;}
  function setPlaying(on){
    playing=on;
    playBtn.classList.toggle('playing',on);
    playBtn.setAttribute('aria-label',on?local('Pause','暂停','暫停'):local('Play','播放'));
    bigBtn.hidden=on||!!session?.node;
  }
  function frameIn(m){
    if(m.fb){
      const fb=m.fb;
      for(let i=0;i<fb.length;i++){
        const p=(fb[i]>>>8)|(fb[i]<<8);
        frame.data[i*4]=(p>>11&31)*255/31;frame.data[i*4+1]=(p>>5&63)*255/63;frame.data[i*4+2]=(p&31)*255/31;frame.data[i*4+3]=255;
      }
      lcd.putImageData(frame,0,0);
    }
    if(m.ended){want=false;setPlaying(false);sync=null;return;}
    if(m.ready&&seekT!=null&&m.t>=seekT-0.01){seekT=null;status('');}
    if(seekT==null)sync={t:m.t,ct:m.ct,playing:m.playing};
  }
  async function start(){
    if(session)return;
    const sim=session={};
    status(local('Starting the firmware…','正在启动固件…','正在啟動韌體…'));
    try{
      const audio=sim.audio=new AudioContext({sampleRate:44100});
      const url='data:text/javascript;charset=utf-8,'+encodeURIComponent('('+registerDemo.toString()+')()');
      simModule??=assetBytes('simWasm').then(bytes=>WebAssembly.compile(bytes)).catch(err=>{simModule=null;throw err;});
      await Promise.all([audio.resume(),audio.audioWorklet.addModule(url),simModule]);
      if(sim.closed)return;
      const node=sim.node=new AudioWorkletNode(audio,'sizhu-demo',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],
        processorOptions:{module:await simModule,seed:crypto.getRandomValues(new Uint8Array(64))}});
      node.onprocessorerror=fail;
      node.port.onmessage=({data})=>{if(!sim.closed)frameIn(data);};
      sim.gain=audio.createGain();sim.gain.gain.value=2.5;
      node.connect(sim.gain).connect(audio.destination);
      seekT=T>0.05&&T<D.dur-0.05?T:0;
      node.port.postMessage({scene:data.scenes[idx],seek:seekT,play:want});
      if(seekT)status(local('Catching up…','正在跟上进度…','正在跟上進度…'));else status('');
      setPlaying(want);
    }catch(e){fail(e);}
  }
  function fail(e){
    console.error(e);
    stop();
    status(local('The simulator cannot start in this browser. Try desktop Chrome, Edge or Safari.','此浏览器无法启动模拟器。请使用桌面版 Chrome、Edge 或 Safari。','此瀏覽器無法啟動模擬器。請使用桌面版 Chrome、Edge 或 Safari。'));
  }
  function stop(){
    const sim=session;session=null;want=false;sync=null;setPlaying(false);
    if(!sim)return;
    sim.closed=true;sim.node?.port.postMessage({exit:true});sim.node?.disconnect();sim.audio?.close();
  }
  function toggle(){
    if(!D)return;
    want=!playing;
    if(want&&T>=D.dur-0.05){T=0;seekT=0;session?.node?.port.postMessage({seek:0});}
    if(!session){if(want)start();return;}
    session.audio?.resume();
    session.node?.port.postMessage({play:want});
    setPlaying(want);
  }
  playBtn.onclick=bigBtn.onclick=toggle;
  seek.oninput=()=>{seekT=Number(seek.value);sync=null;draw(seekT);seek.style.setProperty('--p',(seekT/D.dur*100).toFixed(2)+'%');};
  seek.onchange=()=>{
    seekT=Number(seek.value);
    if(session?.node){status(local('Catching up…','正在跟上进度…','正在跟上進度…'));session.node.port.postMessage({seek:seekT});}
    else T=seekT;
  };
  function tick(){
    if(!shown)return;
    requestAnimationFrame(tick);
    if(!D)return;
    if(seekT!=null){draw(seekT);return;}
    if(sync&&session?.audio){
      const a=session.audio,late=(a.outputLatency||0)+(a.baseLatency||0);
      const t=sync.playing?sync.t+min(0.1,max(0,a.currentTime-sync.ct))-late:sync.t-late;
      draw(max(0,t));
    }else draw(T);
  }
  async function load(){
    loading??=fetch(catalogData.urls.demo,{mode:'same-origin',redirect:'error'}).then(r=>{if(!r.ok)throw Error('demo');return r.json();});
    try{data=await loading;}catch(e){loading=null;console.error(e);status(local('The demo did not load. Reload the page.','演示未能加载，请刷新页面。','示範未能載入，請重新整理頁面。'));return;}
    if(!D)choose(0);
  }
  return {
    // the guide is on show (or not): the drawing runs only then, and the sound stops when it goes
    view(on){
      if(on===shown)return;
      shown=on;
      if(on){load();requestAnimationFrame(tick);}
      else stop();
    },
    render(){if(D){labSig=capSig='';head();zones();modeText();setPlaying(playing);draw(T);}}
  };
})();
