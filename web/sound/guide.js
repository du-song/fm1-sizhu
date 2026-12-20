// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

function startSoundGuide(module) {
const $=id=>document.getElementById(id);
const all=sel=>Array.from(document.querySelectorAll(sel));
const rate=44100, TAU=2*Math.PI, block=2496;
const lang=document.documentElement.lang;
const tr=(en,zh)=>lang==='en'?en:zh;
const audioData=JSON.parse($('sounds').textContent);
const models=[
 {name:tr("Guzheng","古筝"), zh:"古筝", type:tr("Plucked zither","弹拨乐器"), action:tr("A plucked string","指甲拨动琴弦"), art:"zhengArt",
  toneTitle:tr("Ringing string","琴弦振动"), toneText:tr("The model reads two repeating wave shapes, one soft and one bright. It blends them and adds a slightly detuned vibration.","模型读取两种单周期波形（single-cycle waveforms），一种柔和，一种明亮。把两者混合后，再叠加一个略微失谐（detuned）的振动。"),
  noiseTitle:tr("Fingernail contact","指甲触弦"), noiseText:tr("A brief burst of filtered noise gives the pluck its crisp edge. Watch it shrink across this short window.","短暂的滤波噪声（filtered noise）让拨弦（plucking）的起音听起来清脆。看这条波形，它在短短几毫秒内就弱了下来。"),
  shapeText:tr("The bright attack dies away quickly. The string continues to ring as the model gradually removes energy.","明亮的音头（attack transient）很快消退，琴弦还在振动。模型让振动能量逐渐衰减（decay），留下绵长的余音（decay tail）。"),
  listenText:tr("The guzheng is loudest just after the pluck. Listen for the sound fading even while the key is still down.","古筝刚拨响时声音最强。听一听，琴键还没松开，筝声就已经开始减弱了。")},
 {name:tr("Erhu","二胡"), zh:"二胡", type:tr("Bowed fiddle","拉弦乐器"), action:tr("A bowed string","弓毛摩擦琴弦"), art:"erhuArt",
  toneTitle:tr("Bowed string","运弓带动琴弦"), toneText:tr("The model blends soft and firm bow tones. An extra vibration at twice the fundamental adds brightness.","模型混合了轻拉和重拉时的两种琴声，再叠加二次谐波（second harmonic），让音色更明亮。"),
  noiseTitle:tr("Bow friction","弓毛摩擦"), noiseText:tr("Filtered noise gives the bow its grainy catch. The vibrating string changes the strength of that rasp.","滤波噪声（filtered noise）模拟弓毛刚咬住琴弦时的沙沙声。随着琴弦振动，弓毛摩擦声（bow noise）也时强时弱。"),
  shapeText:tr("Filters mimic the bridge and soundbox. The bow keeps feeding energy to the string while the note is held.","滤波器（filter）模拟琴码（bridge）和琴筒（soundbox）的共鸣（resonance）。按住琴键时，琴弓持续给琴弦补充能量，让声音延续下去。"),
  listenText:tr("The bow builds a sustained sound. Listen for the slight wavering in pitch as the preset’s vibrato develops.","随着琴弓拉动，琴声逐渐饱满并持续下去。仔细听二胡揉弦时逐渐出现的音高颤动（vibrato）。")},
 {name:tr("Dizi","竹笛"), zh:"竹笛", type:tr("Bamboo flute","吹管乐器"), action:tr("A vibrating air column","笛管内的空气柱振动"), art:"diziArt",
  toneTitle:tr("Air column","空气柱振动"), toneText:tr("The model adds sine waves at the fundamental and at two, three and four times that frequency, plus higher harmonics.","模型将基频、二倍频、三倍频和四倍频的正弦波（sine waves）叠加，再加入更高次的谐波。"),
  noiseTitle:tr("Breath and buzz","气声与笛膜振动"), noiseText:tr("Filtered noise supplies the breath. The air-column vibration varies its strength to imitate the flute membrane’s buzz.","模型用滤波噪声（filtered noise）模拟气声（breath noise）。气声的强弱随空气柱（air column）的振动而变化，模拟笛膜（dimo）的嗡鸣。"),
  shapeText:tr("The model smooths the mix and changes its level with breath pressure as the tone settles.","模型把混合后的波形处理得更平滑。随着笛声趋于稳定，音量随吹气压力而变化。"),
  listenText:tr("Listen for the air at the onset. The tone stays strong while the player blows, then quickly fades after the key goes up.","留意笛声刚响起时的气声（breath noise）。持续吹气时，笛声保持响亮。松开琴键后，声音很快就消失了。")},
 {name:tr("Piano","钢琴"), zh:"钢琴", type:tr("Struck strings","击弦乐器"), action:tr("A hammer strikes strings","琴槌敲击琴弦"), art:"pianoArt",
  toneTitle:tr("Three strings","三根琴弦"), toneText:tr("For this note, one hammer strikes three strings tuned almost to unison. SiZhu adds sine waves for each string. Higher components fade faster.","这个音由一把琴槌同时敲响三根音高相近的弦。丝竹用多条正弦波（sine waves）叠加出每根弦的振动，频率越高的分量衰减得越快。"),
  noiseTitle:tr("Hammer impact","琴槌撞击"), noiseText:tr("A short burst of low-pass filtered noise supplies the soft thud at the start. Watch it fade while the strings keep ringing.","一小段经过低通滤波（low-pass filtering）的噪声模拟琴槌击弦时的闷响。它很快消失，琴弦仍在振动。"),
  shapeText:tr("The strike and the ringing strings pass through a filter and an amplitude envelope together.","琴槌声和琴弦振动叠加后，一起经过滤波器（filter）和振幅包络（amplitude envelope）处理。"),
  listenText:tr("Hold the note and listen past the attack. The bright edge fades first, leaving a softer, gently pulsing tone.","留意起音（attack）之后的变化。明亮的高频先衰减，余音变得柔和，音量微微起伏。")}
];
const pianoSelected=()=>slot===3;
let slot=0,note=69,freq=440,pitch='A4',data,pcm;
const fmt=n=>n.toLocaleString(tr('en-US','zh-CN'));
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
function makeArt(){
 let paths='';
 for(let i=0;i<44;i++){
  let points=[];
  for(let x=0;x<=620;x+=3){
   let y=132+i*2.27+36*Math.sin(.014*x+i*.04)+12*Math.sin(.032*x+i*.08)+
     31*Math.cos(x*.018-i*.051)*Math.exp(-Math.pow((x-475)/165,2));
   points.push(x+','+y.toFixed(1));
  }
  paths+='<path d="M'+points.join(' ')+'" stroke="'+(i%8===0?'#a37839':'#1b6658')+'" stroke-opacity="'+(.43+i*.007)+'" stroke-width="'+(i%8===0?1.1:.62)+'"/>';
 }
 $('ribbons').innerHTML=paths;
 let str='';
 for(let i=0;i<21;i++){
  const z=i/20,y=-48+z*88,left=-215-12*Math.sin(1.5*z),end=200+6*Math.sin(z*2);
  const x=-164+310*z+2*Math.sin(i*.66),py=y-7-1.6*Math.sin(z*Math.PI);
  const line='M'+left+' '+y+'L'+x+' '+py+'L'+end+' '+(y-4*z);
  str+='<path d="'+line+'" stroke="#703413" stroke-width="1.2" opacity=".32" transform="translate(0 1)" fill="none"/>'+
    '<g transform="translate('+x+' '+py+')"><path d="M-6.5 11L-1.6 0H1.6L6.5 11 3.4 11 0 6 -3.4 11Z" fill="#49251c" stroke="#32170f" stroke-width=".85"/><path d="M-2 0H2" stroke="#fff3c0" stroke-width="1.7"/></g>'+
    '<path d="'+line+'" stroke="'+(i%5===3?'#426f5a':'#fff2c0')+'" stroke-width="'+(1.35-.63*z)+'" fill="none"/>';
 }
 $('strings').innerHTML=str;
}
function choose(){
 const m=models[slot];freq=note===69?440:880;pitch=note===69?'A4':'A5';
 data=audioData[slot+'-'+note]??={};
 if(pianoSelected()&&!data.tone)Object.assign(data,studio.pianoTraces());
 for(const el of all('[data-piano]'))el.hidden=el.dataset.piano!==(pianoSelected()?'yes':'no');
 pcm=data.pcm??=studio.reference();
 const fields={...m,brightness:pianoSelected()?"CUT":"TONE",pitch,note,lower:m.name.toLowerCase(),frequency:freq,period:(1000/freq).toFixed(2),samples:(rate/freq).toFixed(2)};
 all('[data-bind]').forEach(e=>e.textContent=fields[e.dataset.bind]);
 for(let id of ['noiseTitle','toneTitle','toneText','noiseText','shapeText','listenText'])$(id).textContent=m[id];
 for(let inst of models)$(inst.art).setAttribute('visibility',inst===m?'visible':'hidden');
 $('birds').setAttribute('visibility',pianoSelected()?'hidden':'visible');
 $('artName').innerHTML=m.zh[0]+'<tspan x="0" dy="35">'+m.zh[1]+'</tspan>';
 $('displayInst').textContent=m.name.toUpperCase();
 $('displayPitch').textContent=pitch;
 const raised=note===81;
 $('displayOct').textContent=raised?tr('OCT +1','八度 +1'):tr('OCT 0','八度 0');
 $('octaveCaption').textContent=raised?'OCT +1':'OCT 0';
 $('octaveUp').setAttribute('fill',raised?'#f4ba62':'#fffaee');
 $('staffNote').setAttribute('transform','translate(73 '+(raised?6:41)+') rotate(-20)');
 $('ledger').setAttribute('visibility',raised?'visible':'hidden');
 $('increment').textContent=fmt(Math.floor(freq/rate*2**32));
 all('[data-slot]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.slot===slot));
 all('[data-note]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.note===note));
 $('status').textContent=tr(m.name+' selected, '+pitch+', '+freq+' Hz','已选择'+m.name+'，'+pitch+'，'+freq+' 赫兹');
 $('blockTime').textContent=(block*1000/rate).toFixed(2)+'–'+((block+32)*1000/rate).toFixed(2)+tr(' ms',' 毫秒');
 initLab();studio.reload();resetButtons();prepareMotion();drawAll();
}
function canvas(id){
 const c=$(id),r=c.getBoundingClientRect(),dpr=Math.max(2,window.devicePixelRatio||1);
 const w=r.width,h=r.height;
 let cw=Math.round(w*dpr),ch=Math.round(h*dpr);
 if(c.width!==cw)c.width=cw;
 if(c.height!==ch)c.height=ch;
 const g=c.getContext('2d');
 g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
 return {g,w,h};
}
function line(g,x1,y1,x2,y2,col,thick=1){
 g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.strokeStyle=col;g.lineWidth=thick;g.stroke();
}
function circle(g,x,y,r,color){
 g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=color;g.fill();
}
function trace(id,arr,col){
 const {g,w,h}=canvas(id),max=Math.max(...arr.map(x=>Math.abs(x)),1);
 for(let k=0;k<=10;k++)line(g,k*w/10,5,k*w/10,h-5,'#d4dbcfff',.8);
 line(g,0,h/2,w,h/2,'#aabbac');
 g.beginPath();g.strokeStyle=col;g.lineWidth=id==='noise'?1.15:1.85;g.lineJoin='round';
 arr.forEach((v,i)=>g.lineTo(i*w/(arr.length-1),h*.5-v/max*h*.43));g.stroke();
}
function envelope(){
 const {g,w,h}=canvas('envelope');
 const num=Math.floor(w*2);
 line(g,0,h/2,w,h/2,'#9bb0a2');
 for(let k=0;k<num;k++){
  let low=0,high=0,end=Math.floor((k+1)*pcm.length/num);
  for(let j=Math.floor(k*pcm.length/num);j<end;j++){low=Math.min(low,pcm[j]);high=Math.max(high,pcm[j])}
  const x=k*w/num;
  line(g,x,h/2-high*h/40400,x,h/2-low*h/40400,k/num<.64?'#196450':'#a84a2d',.85);
 }
}
function samples(){
 const {g,w,h}=canvas('samplePlot'),n=+$('sample').value,raw=pcm[block+n],word=raw*128;
 const x=i=>8+i*(w-16)/31,y=v=>h*.5-v*h/31300;
 const radius=clamp(w/160,2.45,4.5);
 g.fillStyle='#113e35';g.fillRect(0,0,w,h);
 for(let i=0;i<32;i+=4)line(g,x(i),0,x(i),h,'#cfe4d822');
 g.setLineDash([3,4]);line(g,0,h/2,w,h/2,'#a6c4b2');g.setLineDash([]);
 for(let i=0;i<32;i++)line(g,x(i),h/2,x(i),y(pcm[block+i]),'#85aa986e',1);
 // Finite, windowed sinc interpolation for the illustrative reconstruction.
 const sinc=t=>Math.abs(t)<1e-9?1:Math.sin(Math.PI*t)/(Math.PI*t);
 g.beginPath();
 for(let i=0;i<=31*12;i++){
  const u=i/12,j=Math.floor(u);
  let v=0;
  for(let k=j-11;k<=j+12;k++)v+=pcm[block+k]*sinc(u-k)*sinc((u-k)/12);
  g.lineTo(x(u),y(v));
 }
 g.strokeStyle='#9ed1ba';g.lineWidth=2;g.stroke();
 for(let i=0;i<32;i++)circle(g,x(i),y(pcm[block+i]),radius,'#f5f4dd');
 line(g,x(n),0,x(n),h,'#ffb46b');
 circle(g,x(n),y(raw),radius+3,'#ffb46b');
 circle(g,x(n),y(raw),radius*.83,'#382f25');
 $('which').textContent=(n+1)+' / 32';
 $('follow').textContent=tr('Follow frame ','查看第 ')+(n+1)+tr(' to the speaker ↓',' 帧如何驱动扬声器 ↓');
 $('mixVal').textContent=fmt(raw);
 $('leftVal').textContent=$('rightVal').textContent=fmt(word);
 $('sample').setAttribute('aria-valuetext',tr('Frame ','第 ')+(n+1)+tr(', mix ',' 帧，混音值 ')+raw+tr(', left and right ','，左右声道输出值均为 ')+word);
}
$('sample').addEventListener('input',samples);
function probe(e){
 const r=$('samplePlot').getBoundingClientRect();
 $('sample').value=clamp(Math.round((e.clientX-r.left-8)*31/(r.width-16)),0,31);samples();
}
$('samplePlot').addEventListener('pointerdown',e=>{e.currentTarget.setPointerCapture(e.pointerId);probe(e)});
$('samplePlot').addEventListener('pointermove',e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))probe(e)});
let reading=0;
function buffers(){
 for(let i=0;i<2;i++){
  const el=$('half'+i);
  el.classList.toggle('reading',i===reading);
  el.querySelector('span').textContent=i===reading?tr('Playing','播放中'):tr('Filling','写入中');
 }
 $('swapStatus').textContent=reading?tr('B playing, A filling','正在播放 B 区，写入 A 区'):tr('A playing, B filling','正在播放 A 区，写入 B 区');
}
$('swap').onclick=()=>{reading=1-reading;buffers()};

// Start audio only from an explicit listening action.
let context=null,source=null,token=0,mode='',anim=0;
// Recover slowly varying sine and cosine coefficients at each nominal harmonic.
// Each moving average uses a symmetric, approximately two-period window.
// Three passes separate close bands while letting attacks and vibrato through.
function decompose(input,hz,fs){
 const len=input.length,N=Math.floor((fs/2-1)/hz),half=Math.round(fs/hz),span=2*half+1;
 const tmp=new Float64Array(len),a=new Float64Array(len),b=new Float64Array(len);
 const c=new Float64Array(len),s=new Float64Array(len),bank=[];
 function smooth(src,dst){
  let sum=0;
  for(let i=0;i<half;i++)sum+=src[i];
  for(let i=0;i<len;i++){
   if(i+half<len)sum+=src[i+half];
   if(i>half)sum-=src[i-half-1];
   dst[i]=sum/span;
  }
 }
 for(let h=1;h<=N;h++){
  const step=2*Math.PI*hz*h/fs,co=Math.cos(step),si=Math.sin(step);
  let x=1,y=0;
  for(let j=0;j<len;j++){
   c[j]=x;s[j]=y;a[j]=input[j]*x;b[j]=input[j]*y;
   const z=x*co-y*si;y=x*si+y*co;x=z;
  }
  const part=new Float32Array(len);
  smooth(a,tmp);smooth(tmp,a);smooth(a,tmp);
  for(let j=0;j<len;j++)part[j]=2*tmp[j]*c[j];
  smooth(b,tmp);smooth(tmp,b);smooth(b,tmp);
  let peak=0;
  for(let j=0;j<len;j++){
   part[j]+=2*tmp[j]*s[j];
   peak=Math.max(peak,Math.abs(part[j]));
  }
  bank.push({part,peak,h,hz:h*hz});
 }
 return bank;
}
// Same sample-count rule and low-pass feedback as the 1/8 delay in fx.c.
// Use the isolated, centered track before the master and the chosen send level.
function echoBus(dry,bpm,fs,n){
 const period=Math.floor(fs*60/bpm)>>1;
 const memory=new Int16Array(period),echo=new Int16Array(n);
 let lp=0;
 for(let j=0;j<n;j++){
  const index=j%period,sample=memory[index],send=((dry[j]||0)*104*258)>>15;
  lp+=((sample-lp)*(2000+70*240))>>15;
  memory[index]=Math.max(-32768,Math.min(32767,(send>>1)+((lp*60*230)>>15)));
  echo[j]=(sample*2*90*258)>>15;
 }
 return echo;
}


const selected=Array.from({length:50},(_,i)=>i<6);
let bank=[],rowStart=0,groupSize=6,summed,others,probeStart=0,span=0,position=.235;
let shortNote,fxData,fxType='echo',wetAlone=false,labStart=0;
const pine='#135848',brick='#ac4427',paleInk='#577a70',ash='#82988d';
function partName(h){return (pianoSelected()?'P':'H')+h}
function initLab(){
 bank=pianoSelected()?studio.pianoBank():decompose(pcm,freq,rate);
 summed=new Float32Array(pcm.length);others=new Float32Array(pcm.length);
 shortNote=data.buses??=studio.returns();
 if(rowStart>=bank.length)rowStart=0;
 $('hGroup').replaceChildren();
 for(let i=0;i<bank.length;i+=groupSize){
  const last=Math.min(i+groupSize,bank.length)-1;
  $('hGroup').add(new Option(partName(bank[i].h)+(i===last?'':' – '+partName(bank[last].h)),i));
 }
 $('hGroup').value=rowStart;
 makeRows();computeSum();renderFx();setLabPlaying();
}
function tunePiano(){
 bank=studio.pianoBank();
 makeRows();changeSum(true);setLabPlaying();
}
for(const id of ['stretch','unison','detune'])$(id).oninput=tunePiano;
$('resetPiano').onclick=()=>{
 $('stretch').value=100;$('unison').value=3;$('detune').value=3;
 tunePiano();
};
function makeRows(){
 const html=bank.slice(rowStart,rowStart+groupSize).map(({h,hz})=>{
  const name=partName(h),display=fmt(Number(hz.toFixed(1)))+' Hz';
  return `<div class="hgrid hRow" id="row${h}"><label><input type="checkbox" id="use${h}" data-h="${h}">
   <span><b>${name}${h===1?tr('',' 基音'):''}</b><small>${display}</small></span></label>
   <canvas id="part${h}" role="img" aria-label="${name+tr(' waveform',' 波形')}"></canvas>
   <span id="strength${h}" class="ratio mono"></span><span id="value${h}" class="mval mono"></span>
   <button type="button" class="solo" data-solo="${h}" aria-label="${tr('Solo ','独听 ')+name}" aria-pressed="false">${tr('Solo','独听')}</button></div>`;
 }).join('');
 $('hRows').innerHTML=html;
 all('[data-h]').forEach(el=>{
  const i=Number(el.dataset.h)-1;el.checked=selected[i];
  el.onchange=()=>{selected[i]=el.checked;changeSum()};
 });
 all('[data-solo]').forEach(el=>el.onclick=()=>listen('solo'+el.dataset.solo));
}
function checkedCount(){return bank.reduce((n,item)=>n+Number(selected[item.h-1]),0)}
function computeSum(){
 summed.fill(0);others.fill(0);let extra=0;
 for(let i=0;i<bank.length;i++){
  if(!selected[bank[i].h-1])continue;
  const part=bank[i].part;
  for(let j=0;j<part.length;j++)summed[j]+=part[j];
  if(i<rowStart||i>=rowStart+groupSize){
   extra++;
   for(let j=0;j<part.length;j++)others[j]+=part[j];
  }
 }
 if(pianoSelected())studio.drawBeats();
 const count=checkedCount();
 $('hCount').textContent=tr(count+' / '+bank.length+' selected','已选 '+count+' / '+bank.length+' 个分量');
 $('hOthers').hidden=!extra;$('otherCount').textContent=extra+tr(' more',' 条');
 $('hearMix').disabled=!count;
 bank.slice(rowStart,rowStart+groupSize).forEach(({h})=>{
  $('use'+h).checked=selected[h-1];
  $('row'+h).classList.toggle('hOff',!selected[h-1]);
 });
 all('[data-preset]').forEach(el=>{
  const n=el.dataset.preset==='all'?bank.length:Number(el.dataset.preset);
  el.setAttribute('aria-pressed',count===n&&bank.slice(0,n).every(item=>selected[item.h-1]));
 });
 updateWindow();
}
function changeSum(tuning=false){
 const active=mode;
 computeSum();
 if((active==='mix'||active==='reference')&&checkedCount())listen('mix',true);
 else if(active.startsWith('solo'))tuning?listen(active,true):stopAudio();
 else if(active==='mix'||active==='reference')stopAudio();
 $('hAnnounce').textContent=$('hCount').textContent;
}
function relativeText(percent){return (percent>=10?Math.round(percent):percent<.05?'＜0.1':percent.toFixed(1))+'%'}
function updateWindow(){
 span=Math.round(2*rate/freq);
 probeStart=Math.round(rate*Number($('hWindow').value)/1000);
 $('hProbe').max=span;$('hProbe').value=Math.round(position*span);
 for(const h of bank){
  let total=0;
  for(let i=probeStart;i<probeStart+span;i++)total+=h.part[i]*h.part[i];
  h.rms=Math.sqrt(total/span);
 }
 for(const h of bank){
  h.relative=100*h.rms/Math.max(.001,bank[0].rms);
  const label=$('strength'+h.h);
  if(label)label.textContent=relativeText(h.relative);
 }
 const loud=bank.slice(1).reduce((a,b)=>a.rms>b.rms?a:b);
 const start=+$('hWindow').value;
 $('hCaption').textContent=tr('About two cycles of the fundamental, starting at ','图中从第 ')+start+tr(' ms. ',' 毫秒开始，显示约两个基音周期。')+($('hZoom').checked?tr('Each row is enlarged separately to reveal weaker components. ','各行单独放大，方便看清较弱的分量。'):tr('These components share a vertical scale. ','本组分量用相同的纵轴比例，可直接比较振幅。'))+tr('Relative levels use root mean square (RMS) amplitude over this window, with the fundamental at 100%. The solid sum and dashed original use the same scale. The equation shows rounded samples.','相对振幅按这段时间内的均方根值（root mean square，RMS）计算，基音为 100%。底部实线和虚线比例相同。等式中的数值取整显示。');
 if(pianoSelected()){
  const fourth=bank.find(item=>item.h===4).hz;
  $('hFinding').textContent=tr('At '+pitch+', four times the target frequency is '+fmt(4*freq)+' Hz. P4 is centered at '+fourth.toFixed(1)+' Hz. Solo P4 and vary inharmonicity to hear the shift.',pitch+' 的目标频率乘以四是 '+fmt(4*freq)+' Hz。当前第四分音 P4 的中心频率为 '+fourth.toFixed(1)+' Hz。独听 P4，改变非谐性，听音高怎样移动。');
 }else $('hFinding').textContent=models[slot].name+tr(' ','的 ')+pitch+tr(' · The strongest harmonic above the fundamental here is H',' 在这段时间里，除基音外最强的是 H')+loud.h+tr(' (','（')+fmt(loud.hz)+tr(' Hz), about ',' Hz），振幅约为基音的 ')+relativeText(loud.relative)+tr(' of H1. ','。')+(checkedCount()===0?tr('Every component is off, so the sum is zero.','当前所有分量都已关闭，相加结果是一条零线。'):!selected[0]&&checkedCount()>1?tr('H1 is off. If you still hear the original pitch, the remaining harmonics may suggest a missing fundamental.','基音已关闭。即使如此，其他谐波仍可能让人听出原先的音高。这叫缺失基音效应（missing fundamental effect）。'):checkedCount()===1&&!selected[0]?tr('Only one upper harmonic is on. Compare its pitch with the original.','当前只留了一条高次谐波。听听它的音高比原音高了多少。'):tr('Switch H','试着开关 H')+loud.h+tr(' on and off and listen for a change in brightness.','，听听它怎样改变声音的明亮程度。'));
 drawHarmonics();
}
function unitValue(v){const n=Math.round(v)||0;return (n>0?'+':'')+fmt(n)}
function drawHarmonics(){
 if(!bank.length)return;
 const p=+$('hProbe').value,at=probeStart+p;
 const series=bank.slice(rowStart,rowStart+groupSize);
 let commonPeak=1;
 if(!$('hZoom').checked){
  for(const {part} of series)for(let i=0;i<=span;i++)commonPeak=Math.max(commonPeak,Math.abs(part[probeStart+i]));
 }
 function plot(id,arr,col,reference=false){
  const {g,w,h}=canvas(id);
  if(w<=1)return;
  let peak=id.startsWith('part')?commonPeak:1;
  for(let i=0;i<=span;i++)peak=Math.max(peak,Math.abs(arr[probeStart+i]),reference?Math.abs(pcm[probeStart+i]):0);
  const X=i=>3+(w-6)*i/span,Y=v=>h/2-v*(h/2-4)/peak;
  for(let i=0;i<=4;i++)line(g,X(span*i/4),0,X(span*i/4),h,'#153f3223');
  line(g,0,h/2,w,h/2,'#a3b8aa');
  function wave(seq,color,width){
   g.strokeStyle=color;g.lineJoin='round';g.lineWidth=width;g.beginPath();
   for(let i=0;i<=span;i++)g.lineTo(X(i),Y(seq[probeStart+i]));
   g.stroke();
  }
  if(reference){g.setLineDash([5,3]);wave(pcm,'#73897b',2.1);g.setLineDash([])}
  wave(arr,col,reference?2.35:1.5);
  line(g,X(p),0,X(p),h,'#bc482b',1.15);circle(g,X(p),Y(arr[at]),reference?4:2.8,brick);
 }
 for(const h of series){
  const on=selected[h.h-1];
  plot('part'+h.h,h.part,on?(h.h===1?pine:'#267461'):'#a4afa3');
  $('value'+h.h).textContent=on?unitValue(h.part[at]):'—';
 }
 if(!$('hOthers').hidden){plot('otherWave',others,paleInk);$('otherValue').textContent=unitValue(others[at])}
 plot('sumPlot',summed,pine,true);
 $('sumValue').textContent=unitValue(summed[at]);
 $('refValue').textContent=unitValue(pcm[at]);
 $('hTime').textContent=(at*1000/rate).toFixed(3)+' ms';
 $('hProbe').setAttribute('aria-valuetext',$('hTime').textContent+tr(', sum ','，叠加值 ')+Math.round(summed[at]));
 const terms=series.filter(h=>selected[h.h-1]).map(h=>h.part[at]);
 if(!$('hOthers').hidden)terms.push(others[at]);
 const expr=terms.map((v,i)=>(Math.round(v)<0?(i?' − ':'−'):(i?' + ':''))+fmt(Math.abs(Math.round(v)))).join('');
 $('hEquation').textContent=(expr||'0')+' ≈ '+fmt(Math.round(summed[at])||0);
}
$('hGroup').onchange=()=>{rowStart=+$('hGroup').value;makeRows();computeSum();setLabPlaying()};
$('hWindow').onchange=updateWindow;
$('hZoom').onchange=updateWindow;
$('hProbe').oninput=()=>{position=+$('hProbe').value/span;drawHarmonics()};
function pointAt(e){
 const c=e.target;if(c.tagName!=='CANVAS')return;
 if(e.type==='pointerdown')c.setPointerCapture(e.pointerId);
 if(!c.hasPointerCapture(e.pointerId))return;
 const r=c.getBoundingClientRect();
 position=clamp((e.clientX-r.left-3)/(r.width-6),0,1);
 $('hProbe').value=Math.round(position*span);drawHarmonics();
}
for(let ev of ['pointerdown','pointermove'])document.querySelector('.partials').addEventListener(ev,pointAt);
all('[data-preset]').forEach(el=>el.onclick=()=>{
 const n=el.dataset.preset==='all'?50:Number(el.dataset.preset);
 selected.forEach((_,i)=>selected[i]=i<n);
 if((n===1||n===6)&&rowStart!==0){rowStart=0;$('hGroup').value=0;makeRows()}
 changeSum();setLabPlaying();
});
$('hearMix').onclick=()=>listen('mix');
$('hearDry').onclick=()=>listen('reference');

const fxNames={dry:tr('Dry','干声'),echo:tr('Delay','回声'),room:tr('Reverb','混响'),chorus:tr('Chorus','合唱')};
const fxText={
 dry:tr('Listen for the gap between the release and the next attack. Tempo changes the spacing, while each dry note keeps its original length.','没有加入效果声。听每次起音和松键后的间隙。改变速度时，每个短音（short note）的长度保持不变。'),
 echo:tr('Delay returns the sound half a beat later. Feedback sends some of that echo back through the delay line, so each repeat gets softer.','延迟（delay）把声音推迟半拍再送回来。反馈（feedback）把一部分回声再次送入延迟线，重复声逐次减弱。'),
 room:tr('Room reverb blends a dense series of reflections into a fading tail. The tempo changes how much the tails overlap.','房间混响（room reverb）把密集的反射声叠在一起，形成逐渐变弱的尾音。改变速度会改变尾音重叠的程度。'),
 chorus:tr('SiZhu uses a sine-wave LFO to vary a short delay. As the delay grows, the copy dips in pitch. As it shrinks, the pitch rises. Toggle Wet only to compare the copy with the mix.','丝竹用正弦波 LFO 调制合唱（chorus）的延迟时间。延迟变长时，副本的音高略降，延迟变短时则略升。切换「只听湿声」，比较副本和混合后的声音。')
};
function renderFx(){
 const bpm=+$('tempo').value,beat=Math.floor(rate*60/bpm),len=3*beat+2*rate;
 const [dry,room,chorus]=shortNote;
 const wet=fxType==='echo'?echoBus(dry,bpm,rate,len):fxType==='room'?room:fxType==='chorus'?chorus:[];
 const direct=new Float32Array(len),returns=new Float32Array(len),out=new Float32Array(len);
 for(let k=0;k<4;k++){
  const offset=k*beat;
  for(let j=0;j<dry.length;j++)direct[offset+j]+=dry[j];
  for(let j=0;j<Math.min(wet.length,len-offset);j++)returns[offset+j]+=wet[j];
 }
 if(fxType==='dry')wetAlone=false;
 let peak=1;
 for(let i=0;i<len;i++){
  out[i]=returns[i]+(wetAlone?0:direct[i]);
  peak=Math.max(peak,Math.abs(direct[i]),Math.abs(returns[i]),Math.abs(out[i]));
 }
 fxData={direct,returns,out,beat,peak,len};
 $('wetOnly').disabled=fxType==='dry';$('wetOnly').setAttribute('aria-pressed',wetAlone);
 $('bpmText').textContent=bpm+' BPM';$('tempo').setAttribute('aria-valuetext',tr('','每分钟 ')+bpm+tr(' beats per minute',' 拍'));
 $('wetLabel').textContent=fxType==='dry'?tr('Wet','湿声'):fxNames[fxType];
 $('resultLabel').textContent=wetAlone?tr('Wet only','仅湿声'):tr('Output','输出');
 $('fxTiming').textContent=tr('Beat ','每拍 ')+ +(beat*1000/rate).toFixed(1)+tr(' ms',' 毫秒')+(fxType==='echo'?tr(' · Delay ',' · 回声间隔 ')+ +((beat>>1)*1000/rate).toFixed(1)+tr(' ms',' 毫秒'):' · '+fxNames[fxType]);
 $('fxReadout').textContent=fxText[fxType];
 all('[data-fx]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.fx===fxType));
 all('[data-bpm]').forEach(el=>el.setAttribute('aria-pressed',+el.dataset.bpm===bpm));
 $('beatMarks').innerHTML=Array.from({length:4},(_,k)=>'<span style="left:'+100*k*beat/len+'%">'+(k+1)+'</span>').join('');
 $('timeMarks').innerHTML=Array.from({length:Math.ceil(len/rate)},(_,k)=>'<span style="left:'+100*k*rate/len+'%">'+k+' s</span>').join('');
 drawFx();
}
function drawFx(){
 if(!fxData)return;
 const {direct,returns,out,beat,peak,len}=fxData;
 for(const [id,arr,col] of [['dryLine',direct,pine],['wetLine',returns,brick],['outLine',out,'#153f36']]){
  const {g,w,h}=canvas(id);
  for(let k=0;k<4;k++)line(g,k*beat*w/len,0,k*beat*w/len,h,'#62887378');
  if(fxType==='echo'&&id!=='dryLine'){
   g.setLineDash([2,3]);
   for(let k=0;k<4;k++)line(g,(k+.5)*beat*w/len,0,(k+.5)*beat*w/len,h,'#b75d3199');
   g.setLineDash([]);
  }
  line(g,0,h/2,w,h/2,'#acb7a9');
  const count=Math.ceil(w*1.5);
  for(let k=0;k<count;k++){
   let low=0,high=0,end=Math.floor((k+1)*len/count);
   for(let j=Math.floor(k*len/count);j<end;j++){low=Math.min(low,arr[j]);high=Math.max(high,arr[j])}
   const x=k*w/count;
   line(g,x,h/2-high*h*.47/peak,x,h/2-low*h*.47/peak,col,1.15);
  }
 }
}
let fxTimer;
function changeFx(continuous=false){
 clearTimeout(fxTimer);
 renderFx();
 if(mode==='fx'){
  if(continuous)fxTimer=setTimeout(()=>{if(mode==='fx')listen('fx',true)},95);
  else listen('fx',true);
 }
}
all('[data-fx]').forEach(el=>el.onclick=()=>{fxType=el.dataset.fx;changeFx()});
all('[data-bpm]').forEach(el=>el.onclick=()=>{$('tempo').value=el.dataset.bpm;changeFx()});
$('tempo').oninput=()=>changeFx(true);
$('wetOnly').onclick=()=>{wetAlone=!wetAlone;changeFx()};
$('fxPlay').onclick=()=>listen('fx');
function setLabPlaying(){
 studio.playing();
 const solo=mode.startsWith('solo')?Number(mode.slice(4)):0;
 for(let [id,key,on,off] of [['hearMix','mix',tr('Stop mix','停止循环'),tr('Loop mix','循环试听')],['hearDry','reference',tr('Stop original','停止原声'),tr('Hear original','对照原声')],['fxPlay','fx',tr('Stop','停止短句'),tr('Play four beats','试听四拍')]]){
  $(id).textContent=mode===key?on:off;
  $(id).setAttribute('aria-pressed',mode===key);
 }
 all('[data-solo]').forEach(el=>{
  const active=+el.dataset.solo===solo;
  el.setAttribute('aria-pressed',active);el.textContent=active?tr('Stop','停止'):tr('Solo','独听');
  el.setAttribute('aria-label',tr(active?'Stop solo ':'Solo ',active?'停止独听 ':'独听 ')+partName(el.dataset.solo));
 });
 $('fxCursor').hidden=mode!=='fx';
 if(!mode)$('fxCursor').style.left='0%';
}
function resetButtons(){
 $('hear').classList.remove('playing');$('playText').textContent=tr('Play ','播放 ')+pitch;
 $('pure').textContent=tr(useNote?'Hear '+models[slot].name:'Hear pure '+pitch,useNote?'试听'+models[slot].name:'试听 '+pitch+' 纯音');
 $('cursor').hidden=true;$('progress').style.width='0';
 $('keyCap').setAttribute('fill','#bd4c2a');
 setLabPlaying();
}
function stopAudio(){
 token++;cancelAnimationFrame(anim);clearTimeout(fxTimer);
 if(source){
  const {node,gain}=source,t=context.currentTime;
  node.onended=null;
  if(gain.gain.cancelAndHoldAtTime)gain.gain.cancelAndHoldAtTime(t);
  else gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(0,t,.004);node.stop(t+.028);source=null;
 }
 mode='';resetButtons();
}
async function listen(kind,restart=false){
 const keepTime=['mix','reference'].includes(mode)&&['mix','reference'].includes(kind)&&source!==null;
 const previousStart=labStart;
 const same=mode===kind;
 stopAudio();
 if(same&&!restart)return;
 const solo=kind.startsWith('solo')?Number(kind.slice(4)):0;
 if((kind==='mix'&&!checkedCount())||(solo&&!bank.some(item=>item.h===solo)))return;
 const id=token;mode=kind;
 try{
  $('audioError').hidden=true;
  context??=new (window.AudioContext||window.webkitAudioContext)();
  if(context.state!=='running')await context.resume();
  if(id!==token)return;
  const full=kind==='full',loop=kind==='mix'||kind==='reference',isFx=kind==='fx';
  const lesson=studio.sound(kind);
  const isolated=solo&&bank.find(item=>item.h===solo);
  const values=isFx?fxData.out:solo?isolated.part:kind==='mix'?summed:pcm;
  const len=lesson?lesson.left.length:kind==='pure'?Math.round(rate*1.28):values.length;
  const buffer=lesson?studio.buffer(lesson):context.createBuffer(1,len,rate),out=buffer.getChannelData(0);
  const scale=(isFx?1/112000:solo?Math.min(4/65536,.135/(isolated.peak||1)):1/65536);
  if(!lesson)for(let i=0;i<len;i++)out[i]=kind==='pure'?.115*Math.sin(TAU*i*freq/rate)*Math.min(1,i/480,(len-1-i)/760):
   values[i]*scale*(full||kind==='reference'?1:Math.min(1,(len-1-i)/450));
  const node=context.createBufferSource(),gain=context.createGain();
  node.buffer=buffer;node.loop=loop;node.connect(gain).connect(context.destination);
  source={node,gain};
  node.onended=()=>{if(id===token){cancelAnimationFrame(anim);source=null;mode='';resetButtons()}};
  const t0=context.currentTime,offset=keepTime?Math.max(0,t0-previousStart)%2:0;
  if(keepTime){gain.gain.setValueAtTime(0,t0);gain.gain.linearRampToValueAtTime(1,t0+.012)}
  labStart=t0-offset;
  node.start(t0,offset);
  $('hear').classList.add('playing');$('playText').textContent=tr('Stop','停止');
  if(full){
   $('cursor').hidden=false;if(useNote)$('pure').textContent=tr('Stop','停止试听');
  }else if(kind==='pure')$('pure').textContent=tr('Stop','停止试听');
  setLabPlaying();
  function update(){
   if(id!==token)return;
   const t=context.currentTime-labStart,fraction=t*rate/len,progress=loop?fraction%1:clamp(fraction,0,1);
   $('progress').style.width=100*progress+'%';
   if(lesson)$(lesson.parent+'Progress').style.width=100*progress+'%';
   if(full){
    $('cursor').style.left=100*progress+'%';
    $('keyCap').setAttribute('fill',t<1.28?'#f1a036':'#bd4c2a');
   }else if(isFx)$('fxCursor').style.left=100*progress+'%';
   anim=requestAnimationFrame(update);
  }
  update();
 }catch(error){
  if(id===token){stopAudio();$('audioError').hidden=false}
 }
}
$('hear').onclick=()=>mode?stopAudio():listen('full');
$('pure').onclick=()=>listen(useNote?'full':'pure');
all('[data-slot],[data-note]').forEach(b=>b.onclick=()=>{
 const playing=mode;
 stopAudio();
 if(b.hasAttribute('data-slot'))slot=+b.dataset.slot;
 else note=+b.dataset.note;
 choose();
 if(playing)listen(playing);
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&['mix','reference'].includes(mode))stopAudio()});


// The same damped oscillator is driven analytically by a sine or
// numerically by the actual dry mix. Time here is measured in seconds.
let phase=0.06,running=false,request=0,last=0,useNote=false,duration,driver;
const resonance=300,damping=.55, travelAcross=1/(.58*440);
function prepareMotion(){
 $('frameInfo').hidden=true;
 const name=models[slot].name;
 $('noteMode').setAttribute('aria-pressed',useNote);
 $('sineMode').setAttribute('aria-pressed',!useNote);
 $('sineMode').textContent=tr('Pure '+pitch,pitch+' 纯音');
 $('driveText').textContent=useNote?
   tr('The shaded part of the current trace is the 32-frame block at 56.60 ms. The loop includes six more blocks. We approximate coil current with the shape of the '+name.toLowerCase()+' signal.','电流曲线图中的浅色区域标出了起音后 56.60 毫秒处的 32 帧。动画循环演示这一块和接下来的六块音频，用'+name+'的波形近似表示音圈电流。'):
   tr('Start with the '+freq+' Hz fundamental of '+pitch+' on its own. One cycle takes '+(1000/freq).toFixed(2)+' ms. Then switch to the '+name.toLowerCase()+' to see what changes.','先听 '+pitch+' 的纯音（pure tone）。这里只有基音，频率为 '+freq+' Hz，一个周期约为 '+(1000/freq).toFixed(2)+' 毫秒。再切换到'+name+'，观察振膜的运动有什么变化。');
 if(!useNote){
  duration=1/freq;
  const ratio=freq/resonance,lag=Math.atan2(2*damping*ratio,1-ratio*ratio);
  driver=t=>{const a=TAU*freq*t;return {i:Math.cos(a),x:Math.cos(a-lag),v:-Math.sin(a-lag)}};
 }else{
  const length=224,end=block+length+2;
  duration=length/rate;
  const disp=new Float64Array(end),vel=new Float64Array(end);
  const h=TAU*resonance/rate;
  let x=0,v=0,maxX=0,maxV=0,maxI=0;
  for(let i=0;i<end;i++){
   disp[i]=x;vel[i]=v;
   if(i>=block-rate*travelAcross-2){
    maxX=Math.max(maxX,Math.abs(x));maxV=Math.max(maxV,Math.abs(v));maxI=Math.max(maxI,Math.abs(pcm[i]));
   }
   v+=h*(pcm[i]-2*damping*v-x);
   x+=h*v;
  }
  driver=t=>{
   const n=block+rate*t,k=Math.floor(n),a=n-k;
   const interp=(arr,max)=>(arr[k]*(1-a)+arr[k+1]*a)/(max||1);
   return {i:interp(pcm,maxI),x:interp(disp,maxX),v:interp(vel,maxV)};
  };
 }
}
function changeMode(noteOn){
 if(noteOn===useNote)return;
 stopAudio();useNote=noteOn;phase=.06;$('phase').value=60;
 resetButtons();prepareMotion();speakerFrame();
}
$('sineMode').onclick=()=>changeMode(false);
$('noteMode').onclick=()=>changeMode(true);
$('follow').onclick=()=>{
 move(false);changeMode(true);
 const n=+$('sample').value,raw=pcm[block+n];
 phase=n/224;$('phase').value=Math.round(1000*phase);
 const val=raw===0?tr('zero','电流为零，音圈不受磁力。'):raw>0?tr('positive','电流为正，音圈受力向外。'):tr('negative','电流为负，音圈受力向内。');
 $('frameInfo').textContent=tr('Frame '+(n+1)+' · '+((block+n)/rate*1000).toFixed(3)+' ms into the note · '+fmt(raw*128)+' at the digital output. In this model the '+val+' current gives '+(raw===0?'no magnetic force.':raw>0?'an outward force.':'an inward force.'),'第 '+(n+1)+' 帧 · 起音后 '+((block+n)/rate*1000).toFixed(3)+' 毫秒 · 数字输出值为 '+fmt(raw*128)+'。在这个模型里，'+val);
 $('frameInfo').hidden=false;
 speakerFrame();
 $('motion').focus({preventScroll:true});
 $('driverView').scrollIntoView({block:'start'});
};
function speakerFrame(){
 const time=phase*duration,state=driver(time),current=state.i,speed=state.v;
 const travel=state.x*(freq===440?12:6);
 $('moving').setAttribute('transform','translate('+travel+' 0)');
 $('lead').setAttribute('d','M19 127Q34 97 '+(81+travel)+' 123M19 185Q34 215 '+(81+travel)+' 189');
 $('surround').setAttribute('d','M339 65 Q'+(320+travel/2)+' 39 '+(304+travel)+' 63 M339 247 Q'+(320+travel/2)+' 273 '+(304+travel)+' 249');
 $('spider').setAttribute('d','M178 99 q4 12 9 3 t9 3 L'+(208+travel)+' 123 M178 213 q4 -12 9 -3 t9 -3 L'+(208+travel)+' 189');
 const dir=speed<0?-1:1;
 const tip=315+speed*35;
 $('motionArrow').setAttribute('d',Math.abs(speed)<.12?'M315 154v4':'M315 156 H'+tip+' m'+(-6*dir)+' -5l'+(6*dir)+' 5l'+(-6*dir)+' 5');
 const direction=x=>Math.abs(x)<.00001?tr('Near zero','接近零'):x>0?tr('Outward →','向外 →'):tr('← Inward','← 向内');
 $('forceDir').textContent=direction(current);
 $('coneDir').textContent=direction(speed);
 $('phaseTime').textContent=(time*1000).toFixed(2)+' / '+(duration*1000).toFixed(2)+tr(' ms',' 毫秒');
 if(running)$('phase').value=Math.round(phase*1000);
 const {g,w,h}=canvas('particles');
 const wavelength=w*.58*440/freq,amplitude=.087*wavelength;
 const columns=64,rows=13,gap=(w-2*amplitude-12)/(columns-1);
 for(let j=0;j<columns;j++){
  const x0=j*gap,local=driver(time-travelAcross*x0/w);
  const x=6+amplitude+x0+amplitude*local.x;
  const pressure=local.v;
  const opacity=.30+.66*(pressure+1)/2;
  for(let k=0;k<rows;k++){
   const y=(k+.5)*h/rows;
   const marker=j===22&&k===6;
   if(!marker)circle(g,x,y,clamp(gap*.315,1.05,2.75),'rgba(20,92,73,'+opacity+')');
   else{
    line(g,6+x0,y,6+x0+amplitude*2,y,'#ae4927',1.25);
    circle(g,x,y,6.2,'#f6f1e4');circle(g,x,y,4.7,'#bc4423');
   }
  }
 }
 const {g:ctx,w:width,h:height}=canvas('current');
 const ox=t=>6+t*(width-12),oy=c=>height/2-c*(height/2-7);
 if(useNote){ctx.fillStyle='#e3c59d85';ctx.fillRect(ox(0),0,ox(1/7)-ox(0),height)}
 line(ctx,0,height/2,width,height/2,'#9fafa1');
 ctx.beginPath();
 for(let i=0;i<=160;i++)ctx.lineTo(ox(i/160),oy(driver(duration*i/160).i));
 ctx.lineWidth=2;ctx.strokeStyle='#ad4523';ctx.stroke();
 line(ctx,ox(phase),0,ox(phase),height,'#ae4b2c');
 circle(ctx,ox(phase),oy(current),4.5,'#ad4523');
}
function tick(t){
 if(!running)return;
 const dt=last?Math.min(60,t-last):0;last=t;
 phase=(phase+dt*.001/duration/1100)%1;
 speakerFrame();request=requestAnimationFrame(tick);
}
function move(shouldRun){
 running=shouldRun;cancelAnimationFrame(request);
 if(running)$('frameInfo').hidden=true;
 $('motion').setAttribute('aria-pressed',running);
 $('motion').textContent=running?tr('Pause motion','暂停演示'):tr('Run slow motion','慢动作演示');
 if(running){last=0;request=requestAnimationFrame(tick)}
}
$('motion').onclick=()=>move(!running);
$('phase').addEventListener('input',()=>{move(false);$('frameInfo').hidden=true;phase=+$('phase').value/1000;speakerFrame()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)move(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){move(false);stopAudio()}});
function drawAll(){
 trace('tone',data.tone,'#1d6556');trace('noise',data.noise,'#b64f2d');
 trace('combined',Array.from(pcm.subarray(0,441)),'#103b32');
 envelope();samples();speakerFrame();drawHarmonics();if(pianoSelected())studio.drawBeats();drawFx();studio.redraw();
}
// Local firmware exercises. All output is rendered before playback, at the device rate.
const studio=(()=>{
const floor=Math.floor,round=Math.round,abs=Math.abs,pi=Math.PI,log=Math.log10;
const val=id=>Number($(id).value),put=(id,s)=>$(id).textContent=s;
const controls={shape:'real',filterMode:'low',chord:'three',limiter:'native'};
const cap=(x,low,high)=>Math.min(high,Math.max(low,x)),ord=['attack','decay','sustain','release'];
const samplesOf=ms=>Math.round(ms*rate/1000),blocks=ms=>round(ms*rate/32000);
const pp=x=>(x>0?'+':'')+x,dec=x=>Number(x.toFixed(2)),db=x=>20*log(Math.max(1e-8,x));
const hz=f=>fmt(dec(f))+' Hz',dark='#153f34',light='#587067',grid='#bdcbbd',rust='#ac4427',gray='#719186';
const clips={},painters={},notes=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const noteName=n=>notes[n%12]+(floor(n/12)-1);
function peak(a,lo=0,hi=a.length){let m=0;for(let j=lo;j<hi;j++)m=Math.max(m,abs(a[j]));return m}
function out(id,text){put(id+'Val',text);$(id).setAttribute('aria-valuetext',text)}
function field(id,label){
 const el=$(id).parentElement.querySelector('label');
 el.firstChild.textContent=label;
}
function press(el,yes){el.setAttribute('aria-pressed',String(yes))}
function group(id,key){
 controls[id]=key;
 for(const b of all('[data-control="'+id+'"]'))press(b,key===b.dataset.key);
}
function values(obj){for(const [k,v] of Object.entries(obj))$(k).value=v}
function setClip(id,array,right=null,scale=1/65536){
 clips[id]={left:array,right,scale,parent:({fragment:'osc',source:'env',noFilter:'filter',noMod:'mod'})[id]||id};
}
function draw(id,fn){painters[id]=fn;fn()}
function redraw(){Object.values(painters).forEach(f=>f())}
function sound(kind){return kind.startsWith('lesson-')?clips[kind.slice(7)]:null}
function buffer(clip){
 const a=context.createBuffer(clip.right?2:1,clip.left.length,rate);
 for(let channel=0;channel<a.numberOfChannels;channel++){
  const src=channel?clip.right:clip.left,dest=a.getChannelData(channel);
  for(let i=0;i<dest.length;i++)dest[i]=src[i]*clip.scale*Math.min(1,i/64,(dest.length-1-i)/440);
 }
 return a;
}
let timer=0;
function playing(){
 clearTimeout(timer);
 for(const b of all('[data-study]')){
  const active=mode==='lesson-'+b.dataset.study;
  press(b,active);b.textContent=active?tr('Stop','停止试听'):b.dataset.text;
 }
 for(const i of all('.sprogress i'))i.style.width='0';
}
function changed(...names){
 const id=sound(mode)?.parent;
 if(id&&names.includes(id)){
  const original=mode;
  clearTimeout(timer);
  if($('play'+id).disabled)stopAudio();
  else timer=setTimeout(()=>{if(mode===original)listen(original,true)},135);
 }
}
for(const [id,key] of [['flatEnv','source'],['snippet','fragment'],['filterDry','noFilter'],['modDry','noMod']]){
 const b=$(id);b.dataset.study=key;b.dataset.text=b.textContent;
}
all('[data-study]').forEach(b=>b.onclick=()=>listen('lesson-'+b.dataset.study));
// Voices, envelopes, modulation and mixing come from a fresh instance of the SiZhu engine.

function create(){
 const x=new WebAssembly.Instance(module,{wasi_snapshot_preview1:{random_get:()=>0}}).exports;
 x._initialize();x.begin();return x;
}
const tables=create(),presets=models.map((_,i)=>{
 tables.part(0,i,104,0,100);
 return {env:ord.map((_,j)=>tables.lookup(4,j)),tone:tables.lookup(3,0),vib:[0,50,25,0][i]};
});
const msOf=n=>tables.lookup(0,n)/10;
function deinterleave(x,n){
 const a=new Int32Array(x.memory.buffer,x.samples(),n*2),l=new Float32Array(n),r=new Float32Array(n);
 for(let i=0;i<n;i++){l[i]=a[2*i];r[i]=a[2*i+1]}
 return [l,r];
}
function solo({key=note,velocity=100,params={},gate=1280,duration=2000,count=blocks(duration)}={}){
 const x=create();x.part(0,slot,104,0,velocity);
 for(const [k,v] of Object.entries(params))x.param(+k,v);
 x.press(0,key);
 const on=blocks(gate),n=x.render(count,on);
 const raw=new Int32Array(x.memory.buffer,x.samples(),2*n),points=new Int32Array(x.memory.buffer,x.measure(),count*6);
 const wave=new Float32Array(n),curves=Array.from({length:6},()=>new Float32Array(count));
 for(let i=0;i<n;i++)wave[i]=raw[2*i];
 for(let i=0;i<count;i++)for(let k=0;k<6;k++)curves[k][i]=points[i*6+k];
 return {wave,curves,on,count,n};
}
// Probe the actual piano oscillators. Tables are in level order and can
// omit weak partials, so keep the model's numbers when sorting by pitch.
function pianoPart(strings,detune,stretch,only,frames){
 const x=create();
 x.part(0,slot,104,0,100);
 x.piano(strings,Math.round((2**(detune/1200)-1)*65536),stretch,only);
 x.press(0,note);
 x.render(Math.ceil(frames/32),blocks(1280));
 const raw=new Int32Array(x.memory.buffer,x.samples(),2*frames);
 const part=new Float32Array(frames);
 for(let j=0;j<frames;j++)part[j]=raw[2*j];
 if(only===0){
  const centers={};
  for(let i=0;i<x.partial_count();i++)centers[x.partial_number(i)]=x.partial_hz(i);
  return {part,centers};
 }
 if(only<0)return {part};
 return {part,h:x.partial_number(only-1),hz:x.partial_hz(only-1),peak:peak(part)};
}
function pianoTraces(){
 const {part:tone,centers}=pianoPart(3,3,100,0,441);
 return {tone,centers,noise:pianoPart(0,0,100,-1,441).part};
}
function pianoBank(){
 const strings=val('unison'),detune=val('detune'),stretch=val('stretch');
 $('detune').disabled=strings===1;
 out('stretch',stretch+'%');
 out('detune',strings===1?'—':'±'+detune+tr(' cents',' 音分'));
 const key=[strings,detune,stretch].join('/');
 if(data.tuning!==key){
  data.bank=Array.from({length:Object.keys(data.centers).length},(_,i)=>pianoPart(strings,detune,stretch,i+1,pcm.length)).sort((a,b)=>a.h-b.h);
  data.tuning=key;
 }
 return data.bank;
}
// Charts keep the time axis aligned between control and audio.
function chart(id){
 const {g,w,h}=canvas(id),small=w<460;
 const left=small?6:14,right=w-left,W=right-left;
 const X=t=>left+W*t;
 function label(s,x,y,color=light,align='left',bold=false){
  g.fillStyle=color;g.textAlign=align;g.textBaseline='middle';
  g.font=(bold?'600 ':'')+(small?11:13)+'px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
  g.fillText(s,x,y);
 }
 function gridline(t,top,bottom,c=grid,dash=false){
  if(dash)g.setLineDash([4,4]);line(g,X(t),top,X(t),bottom,c);if(dash)g.setLineDash([]);
 }
 function axis(ticks,y,top,caption){
  for(const [t,s] of ticks){
   gridline(t,top,y);
   label(s,X(t),y+13,light,t<.03?'left':t>.97?'right':'center');
  }
  if(caption)label(caption,left,11,dark,'left',true);
 }
 function time(len,y,top=25){
  const n=small?4:6;
  axis(Array.from({length:n+1},(_,i)=>[i/n,dec(len*i/n)+' s']),y,top);
 }
 function trace(a,y,half,max,col=pine,lo=0,hi=a.length,dashed=false){
  const m=Math.max(max,0.001),z=v=>y-half*v/m,span=hi-lo;
  line(g,left,y,right,y,'#a1b6a6',.8);
  g.beginPath();g.strokeStyle=col;g.lineWidth=dashed?1.4:1.75;g.lineJoin='round';
  if(dashed)g.setLineDash([4,3]);
  if(span>W*3){
   g.lineWidth=1.1;
   const bins=Math.ceil(W*1.6);
   for(let i=0;i<bins;i++){
    const i0=lo+floor(span*i/bins),i1=lo+floor(span*(i+1)/bins);
    let min=a[i0],mx=min;
    for(let j=i0+1;j<i1;j++){min=Math.min(min,a[j]);mx=Math.max(mx,a[j])}
    g.moveTo(X(i/bins),z(min)+.4);g.lineTo(X(i/bins),z(mx)-.4);
   }
  }else for(let j=lo;j<hi;j++)g.lineTo(X((j-lo)/Math.max(1,span-1)),z(a[j]));
  g.stroke();g.setLineDash([]);
 }
 function curve(a,top,bottom,low,high,col=pine){
  const Y=v=>bottom-(bottom-top)*(v-low)/(high-low);
  line(g,left,Y(0),right,Y(0),'#94ad9d',1);
  g.strokeStyle=col;g.lineWidth=1.9;g.beginPath();
  for(let i=0;i<a.length;i++)g.lineTo(X(i/(a.length-1)),Y(a[i]));
  g.stroke();
 }
 return {g,w,h,left,right,W,small,X,label,gridline,axis,trace,time,curve};
}
function shortPlot(id,a,start,title,compare=null){
 const {h,left,right,small,axis,trace,label}=chart(id);
 const hi=start+441,scale=Math.max(1,peak(a,start,hi),compare?peak(compare,start,hi):0);
 const ticks=small?[0,5,10]:[0,2,4,6,8,10];
 axis(ticks.map(i=>[i/10,(round(start*1000/rate)+i)+' ms']),h-24,27,title);
 if(compare){
  label(tr('┄ Dry   ━ Filtered','┄ 干声    ━ 滤波后'),right,11,light,'right');
  trace(compare,h/2+1,(h-60)/2,scale,light,start,hi,true);
 }
 trace(a,h/2+1,(h-60)/2,scale,pine,start,hi);
}
// Hann-windowed radix-2 FFT. Levels are relative to the strongest bin.
function spectrum(a,start){
 const n=4096,R=new Float64Array(n),I=new Float64Array(n);
 for(let i=0;i<n;i++)R[i]=a[start+i]*(.5-.5*Math.cos(TAU*i/(n-1)));
 for(let i=1,j=0;i<n;i++){
  let b=n>>1;
  while(j&b){j^=b;b>>=1}j^=b;
  if(i<j){const s=R[i];R[i]=R[j];R[j]=s}
 }
 for(let size=2;size<=n;size*=2)for(let k=0;k<size/2;k++){
  const c=Math.cos(TAU*k/size),s=-Math.sin(TAU*k/size);
  for(let i=k;i<n;i+=size){
   const j=i+size/2,r=R[j]*c-I[j]*s,im=R[j]*s+I[j]*c;
   R[j]=R[i]-r;I[j]=I[i]-im;R[i]+=r;I[i]+=im;
  }
 }
 const levels=new Float32Array(n/2);
 for(let i=0;i<n/2;i++)levels[i]=Math.hypot(R[i],I[i]);
 const top=peak(levels)||1;
 return levels.map(v=>Math.max(-72,db(v/top)));
}
function drawSpectrum(levels,f){
 const {g,h,small,left,right,X,axis,label,gridline}=chart('oscFreq');
 const limit=cap(Math.ceil(f*9/2000)*2000,4000,20000),bottom=h-25;
 const Y=d=>29-(bottom-29)*d/72;
 axis([0,1,2,3,4].map(n=>[n/4,n===4?limit/1000+' kHz':String(n*limit/4000)]),bottom,29,tr('Spectrum · level','频谱 · 相对振幅'));
 label(tr('0 to −72 dB','0 至 −72 dB'),right,11,light,'right');
 for(let d of [-18,-36,-54])line(g,left,Y(d),right,Y(d),grid,.8);
 g.strokeStyle=pine;g.lineWidth=1.45;g.beginPath();g.moveTo(left,bottom);
 for(let k=0;k<levels.length&&k*rate/4096<=limit;k++)g.lineTo(X(k*rate/4096/limit),Y(levels[k]));
 g.lineTo(right,bottom);g.stroke();g.lineTo(left,bottom);g.fillStyle='#23634d25';g.fill();
 for(let n=1;n<=Math.min(8,limit/f-.15);n++){
  if(small&&f/limit*(right-left)<23&&n%2===0)continue;
  gridline(n*f/limit,28,bottom,'#ad432870',true);
  label('H'+n,X(n*f/limit),bottom-9,rust,'center',true);
 }
}
function basic(shape,f,maxH){
 const n=2*rate,a=new Float32Array(n),step=TAU*f/rate;
 for(let k=1;k<=maxH;k++){
  if((shape==='sine'&&k>1)||((shape==='square'||shape==='triangle')&&k%2===0))continue;
  const coeff=shape==='triangle'?(k%4===1?1:-1)/(k*k):1/k;
  const c=Math.cos(step*k),s=Math.sin(step*k);
  let x=1,y=0;
  for(let j=0;j<n;j++){a[j]+=coeff*y;const p=x*c-y*s;y=x*s+y*c;x=p}
 }
 const scale=10800/peak(a);for(let j=0;j<n;j++)a[j]*=scale*Math.min(1,j/500,(n-j)/1500);
 return a;
}
let sourceKey='',oscData,lastTone=106,partials=16;
function brightnessLabel(){return pianoSelected()?tr('Cutoff · CUT','截止频率 · CUT'):tr('Tone · TONE','音色 · TONE')}
function setShape(key){
 if(controls.shape==='real')lastTone=val('synthTone');else if(controls.shape!=='sine')partials=val('synthTone');
 group('shape',key);const real=key==='real';
 field('synthTone',real?brightnessLabel():tr('Harmonic limit','最高谐波次数'));
 $('synthTone').min=real?0:1;$('synthTone').max=real?127:40;$('synthTone').disabled=key==='sine';
 $('synthTone').value=real?lastTone:key==='sine'?1:partials;
}
function renderOsc(){
 const type=controls.shape,real=type==='real',key=note+val('transpose'),f=freq*Math.pow(2,val('transpose')/12);
 if(!real){
  $('synthTone').max=Math.min(40,floor((rate/2-1)/f));
  if(type!=='sine')$('synthTone').value=partials;
 }
 const a=val('synthTone'),id=[slot,key,type,a].join('/');
 if(id!==sourceKey){
  oscData=real?solo({key,params:{4:a}}).wave:basic(type,f,a);
  sourceKey=id;
 }
 const start=samplesOf(val('oscTime')),bins=spectrum(oscData,start);
 out('transpose',pp(val('transpose'))+' · '+noteName(key));out('synthTone',real?String(a):'H'+a);
 out('oscTime',val('oscTime')+' ms');
 setClip('osc',oscData);setClip('fragment',oscData.slice(start,start+8820));
 const descr={real:models[slot].name+(pianoSelected()?' · CUT ':' · TONE ')+a,sine:tr('Sine','正弦波'),triangle:tr('Triangle','三角波'),square:tr('Square','方波'),saw:tr('Sawtooth','锯齿波')}[type];
 put('oscDisplay',(real?models[slot].name:descr)+' · '+noteName(key));
 const main=bins.indexOf(peakMag(bins));
 put('oscRead',descr+tr(' · The target fundamental is ','，目标基频为 ')+hz(f)+tr(', or about ','，每周期约 ')+dec(1000/f)+tr(' ms per cycle. ',' 毫秒。')+(type==='sine'?tr('Only the fundamental is present.','这里只包含基频。'):real?tr('The strongest frequency bin is near ','这段声音的最强频率格在 ')+fmt(round(main*rate/4096))+tr(' Hz.',' Hz 附近。'):'H'+a+tr(' is the upper limit. ',' 是上限。')+(type==='saw'?tr('Both odd and even harmonics are available.','奇次和偶次都参与叠加。'):tr('Only odd harmonics contribute.','只叠加奇次谐波。'))));
 if(real&&pianoSelected())$('oscRead').textContent+=tr(' H1–H8 mark exact multiples for comparison. The piano peaks can sit slightly higher.',' H1–H8 标记整数倍频率，便于对照。钢琴的峰值可能略偏高。');
 draw('osc',()=>{shortPlot('oscWave',oscData,start,tr('Waveform · 10 ms','波形 · 10 ms'));drawSpectrum(bins,f)});
}
function peakMag(a){let m=-Infinity;for(const v of a)m=Math.max(m,v);return m}

const stages=[72,82,58,84];
function setEnvelope(factory){
 const vals=factory?presets[slot].env:stages;
 ord.forEach((id,i)=>$(id).value=vals[i]);
 values({gateMs:factory?1280:1300,strike:100});
}
function renderEnv(){
 const params=ord.map(val),[a,d,s,r]=params,gate=val('gateMs'),velocity=val('strike');
 const seconds=Math.min(5,Math.max(2,Math.ceil((gate+msOf(r)*1.3+100)/250)/4));
 const {wave,curves,on,count}=solo({params,velocity,gate,duration:seconds*1000});
 // Keep excitation going for the full comparison, even past key up.
 const natural=solo({params:[0,0,127,0],velocity,gate:6000,count}).wave;
 setClip('source',natural);
 const fa=msOf(a),fd=msOf(d),fr=msOf(r),at=gate/1000;
 const factory=params.every((v,i)=>v===presets[slot].env[i]);
 put('envPreset',factory?tr('Preset ADSR','预设 ADSR'):params.every((v,i)=>v===stages[i])?tr('Four stages','四段示例'):tr('Custom ADSR','自定 ADSR'));
 ord.forEach((k,i)=>out(k,params[i]+' · '+(i===2?round(100*s/127)+'%':fmt(msOf(params[i]))+' ms')));
 out('gateMs',fmt(gate)+' ms');out('strike',String(velocity));setClip('env',wave);
 const atOff=round(curves[0][on-1]/32768*100);
 const stage=fa>gate?tr('Attack is still rising.','起音还没到峰值。'):s>=126?tr('Sustain is close to the peak, so decay is hard to see.','延音接近峰值，衰减段很难分辨。'):gate<fa+fd?tr('Decay is still in progress.','衰减还没结束。'):tr('Gain is near the sustain level.','包络已接近延音电平。');
 put('envRead',tr('At key up, gain is about ','松键时，包络增益约为最大值的 ')+atOff+tr('% of maximum. ','%。')+stage+(seconds===5&&fr+gate>5000?tr(' This preview fades out at five seconds.','本次只画出并试听前 5 秒，长尾音会淡出。'):tr(' Shorten the gate to move the start of release.','试着缩短按键时长，观察释放从哪里开始。')));
 draw('env',()=>{
  const {h,left,right,g,X,label,curve,time,gridline,trace,small}=chart('envPlot');
  const stop=on/count,Y=h*.69,top=h*.45,base=Y-16;
  const endA=Math.min(stop,fa/1000/seconds),endD=Math.min(stop,(fa+fd)/1000/seconds);
  const bnds=[0,endA,endD,stop,1],tags=small?['A','D','S','R']:[tr('Attack','A 起音'),tr('Decay','D 衰减'),tr('Sustain','S 延音'),tr('Release','R 释放')];
  time(seconds,h-25,28);
  for(let k=0;k<4;k++){
   const x=X(bnds[k]),dx=X(bnds[k+1])-x;
   g.fillStyle=['#c47b3221','#829a6228','#397f6824','#bf4b2620'][k];g.fillRect(x,top-18,dx,base-top+18);
   if(dx>15)label(dx<58?tags[k][0]:tags[k],x+dx/2,top-7,k===3?rust:dark,'center',true);
  }
  label(tr('Gate','门信号 · Gate'),left,12,dark,'left',true);label(tr('Key up ','松键 ')+dec(at)+' s',right,12,rust,'right');
  g.beginPath();g.moveTo(left,56);g.lineTo(left,34);g.lineTo(X(stop),34);g.lineTo(X(stop),56);g.lineTo(right,56);g.strokeStyle=rust;g.lineWidth=2;g.stroke();
  label(tr('Held source','持续按键的声源'),left,72,'#376d92','left',true);
  trace(natural,(top+52)/2,(top-112)/2,24000,'#376d92');
  label('ADSR',left,top-28,dark,'left',true);
  g.setLineDash([3,4]);line(g,left,base-(base-top)*s/128,right,base-(base-top)*s/128,gray);g.setLineDash([]);
  curve(curves[0],top,base,0,32768);gridline(stop,25,h-24,rust,true);
  label(tr('Dry signal','实际干声'),left,Y+4,dark,'left',true);
  trace(wave,(h+Y-9)/2,(h-Y-44)/2,24000,rust);
 });
}
// Educational second-order filter. One coefficient set drives both the plot and the audio.
function renderFilter(){
 const fc=round(80*Math.pow(150,val('cutHz')/1000)),q=val('qValue'),type=controls.filterMode;
 const w=TAU*fc/rate,C=Math.cos(w),alpha=Math.sin(w)/(2*q),z=1+alpha;
 const b0=(type==='low'?(1-C)/2:type==='high'?(1+C)/2:alpha)/z;
 const b1=(type==='low'?1-C:type==='high'?-1-C:0)/z,b2=type==='band'?-b0:b0;
 const a1=-2*C/z,a2=(1-alpha)/z;
 const filtered=new Float32Array(pcm.length);
 for(let i=2;i<pcm.length;i++)filtered[i]=b0*pcm[i]+b1*pcm[i-1]+b2*pcm[i-2]-a1*filtered[i-1]-a2*filtered[i-2];
 const scale=Math.min(1/65536,.38/Math.max(peak(filtered),peak(pcm),1));
 setClip('filter',filtered,null,scale);setClip('noFilter',pcm,null,scale);
 out('cutHz',hz(fc));out('qValue',q.toFixed(1));field('cutHz',type==='band'?tr('Center frequency','中心频率 · Center'):tr('Cutoff','截止频率 · Cutoff'));
 function response(f){
  const w=TAU*f/rate,c=Math.cos(w),s=Math.sin(w),c2=Math.cos(2*w),s2=Math.sin(2*w);
  return db(Math.hypot(b0+b1*c+b2*c2,b1*s+b2*s2)/Math.hypot(1+a1*c+a2*c2,a1*s+a2*s2));
 }
 const center=n=>pianoSelected()?data.centers[n]:n*freq;
 const gain=n=>partName(n)+' ('+hz(center(n))+') '+pp(dec(response(center(n))))+' dB';
 put('filterRead',tr('Gain · ','增益 · ')+gain(1)+' / '+gain(3)+' · '+(type==='band'?tr('Sweep the center frequency across the peaks. Which stands out?','把中心频率移过不同的峰，听哪一个最突出。'):tr('Lower gain makes a frequency quieter.','增益越低，相应的频率就越弱。')));
 draw('filter',()=>{
  const {g,h,small,left,right,X,label,gridline,axis}=chart('response');
  const fx=f=>Math.log(f/50)/Math.log(400),Y=d=>30+(h-60)*(20-cap(d,-45,20))/65;
  axis((small?[50,200,1000,5000,20000]:[50,100,250,500,1000,2000,5000,10000,20000]).map(f=>[fx(f),f<1000?f:f/1000+'k']),h-24,29,tr('Response · dB','频率响应 · dB'));
  label(tr('Frequency · Hz','频率 · Hz'),right,11,light,'right');
  for(const d of [0,-24]){
   line(g,left,Y(d),right,Y(d),gray,1);label(d+' dB',left+2,Y(d)-8);
  }
  gridline(fx(fc),27,h-24,rust,true);
  g.beginPath();for(let i=0;i<=500;i++)g.lineTo(X(i/500),Y(response(50*400**(i/500))));
  g.strokeStyle=pine;g.lineWidth=2.25;g.stroke();
  for(let n=1;n<=3;n++){
   const x=X(fx(center(n))),y=Y(response(center(n)));circle(g,x,y,3.5,rust);label(partName(n),x,y-12,rust,'center',true);
  }
  shortPlot('filtered',filtered,5292,'120–130 ms',pcm);
 });
}
function modLayout(reset){
 const lfo=$('ctrlSource').value==='lfo';
 const ampOpt=$('target').querySelector('[value=amp]');ampOpt.disabled=!lfo;
 if(!lfo&&$('target').value==='amp')$('target').value='tone';
 const dest=$('target').value;
 $('speed').disabled=$('lfoWave').disabled=!lfo;
 $('depth').min=dest==='amp'?0:-64;$('depth').max=dest==='amp'?127:63;
 if(reset)$('depth').value={amp:106,tone:pianoSelected()?-45:45,pitch:8}[dest];
 field('depth',tr('Depth · ','深度 · ')+{amp:'AMP',tone:'FLT',pitch:'PIT'}[dest]);
}
function renderMod(){
 const lfo=$('ctrlSource').value==='lfo',dest=$('target').value,depth=val('depth');
 const params={5:val('speed'),6:val('lfoWave')};
 if(!pianoSelected())params[12]=val('vib');
 if(!lfo)ord.forEach((id,k)=>params[k]=val(id));
 const index=lfo?{pitch:7,amp:9,tone:8}[dest]:dest==='tone'?11:10;
 const base=solo({params}).wave;
 params[index]=depth;
 const {curves,wave}=solo({params});
 const f=tables.lookup(1,val('speed'))/100;
 out('speed',lfo?hz(f):tr('Off','停用'));out('depth',dest==='amp'?depth+'':pp(depth));out('vib',String(val('vib')));
 const drive=lfo?curves[1]:curves[0],target=new Float32Array(drive.length);
 let lo=Infinity,hi=-Infinity;
 for(let i=0;i<drive.length;i++){
  const alive=curves[5][i]>0;
  const x=dest==='pitch'?(alive?(curves[2][i]-note*16)/16:0):dest==='amp'?curves[3][i]/32768*100:cap(presets[slot].tone+curves[4][i],0,127);
  target[i]=x;if(alive){lo=Math.min(lo,x);hi=Math.max(hi,x)}
 }
 const name={pitch:tr('Pitch shift','音高偏移'),amp:tr('Gain','振幅增益'),tone:pianoSelected()?tr('Cutoff','截止参数'):tr('Tone','音色参数')}[dest],unit={pitch:tr(' semitones',' 半音'),amp:'%',tone:''}[dest];
 const range=dec(lo)+tr(' to ',' 至 ')+dec(hi)+unit;
 put('modRead',(lfo?tr('The LFO cycles about ','LFO 每秒循环约 ')+f+tr(' times per second. ',' 次。'):tr('Using the ADSR settings from chapter 05 with a 1.28 s gate. ','控制源沿用第 05 章的 ADSR 设置，按键时长固定为 1.28 秒。'))+name+tr(' ranges from ','的实际范围为 ')+range+tr('. ','。')+(depth===0?tr('At zero depth the bypass sounds the same.','调制深度为零，此时与对照相同。'):tr('Choose Play bypass to compare.','点「听无调制版」作对比。')));
 setClip('mod',wave);setClip('noMod',base);
 draw('mod',()=>{
  const {h,left,right,label,curve,time,gridline,trace}=chart('modPlot');
  time(2,h-25);gridline(.64,26,h-25,rust,true);
  label(lfo?tr('LFO','低频振荡器 · LFO'):tr('Envelope','振幅包络 · ENV'),left,12,dark,'left',true);
  label(tr('Key up 1.28 s','松键 1.28 s'),right,12,rust,'right');
  curve(drive,30,h*.29,lfo?-32768:0,32768,pine);
  label(name,left,h*.35,dark,'left',true);label(range,right,h*.35,rust,'right');
  const m=Math.max(.5,abs(lo),abs(hi));
  curve(target,h*.41,h*.61,dest==='pitch'?-m:0,dest==='pitch'?m:dest==='tone'?127:100,rust);
  label(tr('Dry signal','实际干声'),left,h*.67,dark,'left',true);
  trace(wave,h*.85-12,h*.15-15,Math.max(peak(base),peak(wave),1),pine);
 });
}

const voicings={one:[1],triad:[0,1,2],three:[0,4,8],nine:[0,1,2,3,4,5,6,7,8]};
let chord=new Set(voicings.three),only=-1,bandX,bandLen,rawMix,lastSlot=-1;
function setChord(k){
 group('chord',k);chord=new Set(voicings[k]);only=-1;
}
for(let i=1;i<3;i++){
 const select=$('track'+i);
 models.forEach((m,j)=>select.add(new Option(m.name,j)));
 select.value=i;
}
function renderBand(){
 const parts=[slot,val('track1'),val('track2')];
 const x=create(),keys=[-12,-8,-5,-5,0,4,0,4,7].map(n=>note+n);
 bandX=x;
 const use=i=>only<0||only===i;
 for(let i=0;i<3;i++){
  const level=val('level'+i),pan=val('pan'+i),ratio=tables.lookup(2,level)/4096;
  const name=models[parts[i]].name;
  $('soloT'+i).setAttribute('aria-label',tr('Solo track '+(i+1)+' · ','独听第 '+(i+1)+' 轨 · ')+name);
  $('keys'+i).setAttribute('aria-label',name+tr(' notes','轨的音符'));
  x.part(i,parts[i],level,pan,100);press($('soloT'+i),only===i);
  out('level'+i,level+' · '+(ratio?db(ratio).toFixed(1)+' dB':tr('Silent','静音')));
  out('pan'+i,pan===0?tr('Center','居中'):(pan<0?tr('L ','左 '):tr('R ','右 '))+abs(pan));
 }
 const used=keys.map((n,j)=>chord.has(j)&&use(floor(j/3)));
 used.forEach((on,j)=>{if(on)x.press(floor(j/3),keys[j])});
 const lost=[],active=[];
 keys.forEach((n,j)=>{
  const i=floor(j/3),b=$('key'+i+(j%3)),taken=used[j]&&!x.kept(i,n);
  b.textContent=noteName(n);press(b,chord.has(j));
  b.classList.toggle('taken',taken);b.classList.toggle('quiet',!use(i));
  b.setAttribute('aria-label',models[parts[i]].name+' '+noteName(n)+(taken?tr(', voice reassigned','，已让出发声单元'):''));
  if(taken)lost.push(models[parts[i]].name+' '+noteName(n));
  if(used[j]&&!taken)active.push(j);
 });
 const n=x.render(blocks(2000),blocks(1280));
 bandLen=n;rawMix=new Int32Array(x.memory.buffer,x.inputs(),2*n);
 const [l,r]=deinterleave(x,n);setClip('band',l,r);
 put('voiceBudget',active.length+' / '+x.nvoices()+tr(' voices',' 个发声单元'));
 const pkL=peak(l),pkR=peak(r),lev=p=>p?db(p/32768).toFixed(1)+' dBFS':tr('Silent','静音');
 $('playband').disabled=$('playmaster').disabled=pkL===0&&pkR===0;
 put('bandRead',tr((!active.length?'Select a note to start. ':lost.length?lost.join(', ')+' gave up its voice. ':only>=0?'Solo · '+models[parts[only]].name+'. ':active.length+(active.length===1?' note. ':' notes together. '))+'Left peak '+lev(pkL)+', right peak '+lev(pkR)+'.',(!active.length?'当前没有发声的音，请选一个音符。':lost.length?lost.join('、')+' 让出了发声单元。':only>=0?'仅听'+models[parts[only]].name+'轨。':'当前有 '+active.length+' 个音同时发声。')+'左声道峰值 '+lev(pkL)+'，右声道峰值 '+lev(pkR)+'。'));
 draw('band',()=>{
  const {h,left,right,time,trace,label}=chart('stereo');
  time(2,h-25);label(tr('Left · L','左声道 · L'),left,12,dark,'left',true);label(lev(pkL),right,12,light,'right');
  label(tr('Right · R','右声道 · R'),left,h*.49,rust,'left',true);label(lev(pkR),right,h*.49,light,'right');
  trace(l,h*.25,h*.18-10,32768,pine);trace(r,h*.73,h*.18-10,32768,rust);
 });
 renderMaster(true);
}
function loudest(start=0,end=bandLen){
 let idx=start*2;
 for(let j=start*2;j<end*2;j++)if(abs(rawMix[j])>abs(rawMix[idx]))idx=j;
 return idx;
}
function renderMaster(toPeak=false){
 const dbGain=val('push'),boost=Math.fround(10**(dbGain/20)),native=controls.limiter==='native';
 const maxAt=loudest();
 if(toPeak)$('zoomMs').value=cap(round(maxAt*500/rate)-10,0,1980);
 const begin=Math.min(bandLen-882,samplesOf(val('zoomMs'))),end=begin+882;
 const chan=loudest(begin,end)%2;
 bandX.mastering(bandLen,boost);
 const [l,r]=deinterleave(bandX,bandLen);
 const input=new Float32Array(882),output=new Float32Array(882);
 let over=0;
 for(let i=0;i<bandLen;i++){
  const xl=rawMix[2*i]*boost,xr=rawMix[2*i+1]*boost;
  if(Math.max(abs(xl),abs(xr))>=32768)over++;
  if(!native){l[i]=cap(xl,-32768,32767);r[i]=cap(xr,-32768,32767)}
  if(i>=begin&&i<end){input[i-begin]=chan?xr:xl;output[i-begin]=chan?r[i]:l[i]}
 }
 const maxIn=abs(rawMix[maxAt])*boost/32768,maxOut=Math.max(peak(l),peak(r))/32768;
 const p=v=>v?pp(dec(db(v)))+' dBFS':tr('Silent','静音');
 out('push',pp(dbGain)+' dB');out('zoomMs',val('zoomMs')+' ms');
 put('masterRead',tr('Input peak ','全段输入峰值 ')+p(maxIn)+tr(', output peak ','，输出峰值 ')+p(maxOut)+tr('. ','。')+(over?tr('At least one channel exceeds full scale in ','约 ')+dec(over/bandLen*100)+tr('% of frames. ','% 的帧至少一个声道越界。'):tr('No samples exceed full scale. ','没有采样点越界。'))+(native?tr('SiZhu begins limiting below full scale.','丝竹在达到满刻度前就开始限制峰值。'):tr('Hard clipping flattens any peaks above the limit.','越界部分被截平。')));
 setClip('master',l,r,1/110000);
 draw('master',()=>{
  const {g,h,left,right,axis,trace,label}=chart('masterPlot'),half=h*.18-7;
  const max=Math.max(36000,peak(input)*1.04);
  const ticks=(($('masterPlot').clientWidth<410)?[0,10,20]:[0,5,10,15,20]).map(i=>[i/20,(val('zoomMs')+i)+' ms']);
  axis(ticks,h-25,25,tr('Input · ','输入 · ')+(chan?tr('right','右声道'):tr('left','左声道')));
  label(native?tr('SiZhu output','输出 · 丝竹'):tr('Hard clip','输出 · 硬削波'),left,h*.49,dark,'left',true);
  for(const [a,y,scale] of [[input,h*.25,max],[output,h*.735,36000]]){
   trace(a,y,half,scale,pine);g.setLineDash([4,3]);
   for(const dir of [-1,1])line(g,left,y+dir*half*32768/scale,right,y+dir*half*32768/scale,rust);
   g.setLineDash([]);
  }
 });
}
function reload(){
 const switched=lastSlot!==slot;
 if(switched){
  if(lastSlot<0)setEnvelope(true);
  else if(ord.every((id,j)=>val(id)===presets[lastSlot].env[j]))ord.forEach((id,j)=>$(id).value=presets[slot].env[j]);
  lastTone=presets[slot].tone;if(controls.shape==='real')$('synthTone').value=lastTone;
  if(controls.shape==='real')field('synthTone',brightnessLabel());
  $('target').querySelector('[value=tone]').textContent=pianoSelected()?tr('Cutoff · FLT','截止频率 · FLT'):tr('Tone · FLT','音色 · FLT');
  $('vib').closest('.fader').hidden=pianoSelected();
  $('vib').value=presets[slot].vib;
 }
 lastSlot=slot;
 renderOsc();renderEnv();renderFilter();modLayout(false);renderMod();renderBand();
}
function refresh(id){
 if(id==='osc')renderOsc();
 if(id==='env'){renderEnv();if($('ctrlSource').value==='env'){renderMod();changed('mod')}}
 if(id==='filter')renderFilter();
 if(id==='mod')renderMod();
 if(id==='band'){renderBand();changed('master')}
 if(id==='master')renderMaster();
 changed(id);
}
for(const id of ['osc','env','filter','mod','band','master']){
 const box=$(id+'Box');
 box.querySelectorAll('input,select').forEach(el=>{
  el[el.tagName==='SELECT'?'onchange':'oninput']=()=>{
   if(el.id==='synthTone'&&controls.shape!=='real')partials=val('synthTone');
   if(el.id==='ctrlSource'||el.id==='target')modLayout(true);
   refresh(id);
  };
 });
 box.querySelectorAll('[data-control]').forEach(b=>b.onclick=()=>{
  const {control,key}=b.dataset;
  if(control==='shape')setShape(key);
  else if(control==='chord')setChord(key);
  else group(control,key);
  refresh(id);
 });
 $('reset'+id).onclick=()=>{
  if(id==='osc'){setShape('real');values({transpose:0,oscTime:120,synthTone:presets[slot].tone});partials=16}
  if(id==='env')setEnvelope(true);
  if(id==='filter'){group('filterMode','low');values({cutHz:560,qValue:0.8})}
  if(id==='mod'){values({ctrlSource:'lfo',target:'pitch',lfoWave:0,speed:86,vib:presets[slot].vib});modLayout(true)}
  if(id==='band'){setChord('three');values({track1:1,track2:2,level0:104,level1:104,level2:104,pan0:0,pan1:0,pan2:0})}
  if(id==='master'){group('limiter','native');values({push:9});renderMaster(true);changed('master');return}
  refresh(id);
 };
}
$('clearStages').onclick=()=>{setEnvelope(false);refresh('env')};
for(let i=0;i<3;i++)$('soloT'+i).onclick=()=>{only=only===i?-1:i;refresh('band')};
for(const b of all('[data-voice]'))b.onclick=()=>{
 const j=+b.dataset.voice;
 if(chord.has(j))chord.delete(j);else chord.add(j);
 if(only!==floor(j/3))only=-1;
 group('chord',Object.keys(voicings).find(k=>voicings[k].length===chord.size&&voicings[k].every(n=>chord.has(n)))||'other');
 refresh('band');
};
// Recreate the saved listening examples on demand. No audio files on the home page.
function reference(){
 return Int16Array.from(solo({count:Math.ceil(2*rate/32)}).wave.subarray(0,2*rate));
}
function returns(){
 return [9000,88200,9200].map((n,bus)=>{
  const x=create();
  x.part(0,slot,104,0,100);
  x.demo_bus(bus);
  x.press(0,note);
  x.short_note(bus,n);
  return Int16Array.from(new Int32Array(x.memory.buffer,x.samples(),n));
 });
}
function drawBeats(){
 const {h,time,trace}=chart('beats');
 time(2,h-24,2);
 trace(summed,(h-24)/2,(h-28)/2,Math.max(1,peak(summed)),pine);
}
return {drawBeats,pianoTraces,pianoBank,reload,playing,redraw,sound,buffer,reference,returns};
})();


makeArt();buffers();choose();
const resize=new ResizeObserver(()=>drawAll());
for(let id of ['tone','envelope','particles','current','samplePlot','sumPlot','dryLine','envPlot','oscFreq','stereo'])resize.observe($(id));
window.addEventListener('beforeprint',()=>{move(false);stopAudio();drawAll()});
window.addEventListener('afterprint',drawAll);
document.getElementById('engineStatus').hidden=true;
}
const dspUrl=document.currentScript.dataset.engine;
fetch(dspUrl).then(response=>{
 if(!response.ok)throw Error('Could not load the SiZhu sound engine');
 return response.arrayBuffer();
}).then(bytes=>WebAssembly.compile(bytes)).then(startSoundGuide).catch(error=>{
 const status=document.getElementById('engineStatus');
 status.hidden=false;
 status.textContent=status.dataset.error;
 console.error(error);
});
