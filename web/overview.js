// SPDX-License-Identifier: AGPL-3.0-only
const families=[
  {key:'strings',en:'Plucked & struck',zh:'弹拨与击弦',types:['弹拨','击弦']},
  {key:'bowed',en:'Bowed strings',zh:'拉弦',types:['拉弦','擦弦']},
  {key:'winds',en:'Winds',zh:'吹管',types:['吹奏']},
  {key:'percussion',en:'Percussion',zh:'打击乐',types:['打击','组合']}
];
const models=catalogData.models;
const familyOf=m=>families.find(f=>f.types.includes(m.family));
const sceneNames=['Bamboo 竹风','Rain 细雨','Shore 海岸','Steppe 草原','Desert 大漠','Spring 山泉','Courtyard 庭院','Night 月夜'];
let modelGroup='all';
// The animation strip shows guzheng, erhu, qudi and rain side by side.
const lessonButtons=$('lessonControls').querySelectorAll('button');
lessonButtons.forEach((button,index)=>{
  button.onclick=()=>{
    for(const choice of lessonButtons){
      choice.setAttribute('aria-pressed',choice===button);
      $(choice.getAttribute('aria-controls')).hidden=choice!==button;
    }
    $('lessonScreen').style.transform='translateX('+(-25*index)+'%)';
  };
});
function renderHome(){
  $('families').innerHTML=families.map(f=>{
    const example=songs.find(s=>s.group.toLowerCase()===f.key);
    const title=local(f.en,f.zh);
    const listen=example?'<button class="audition" data-sample="'+example.id+'" aria-label="'+esc(local('Preview '+example.en,'试听'+example.title,'試聽'+term(example.title)))+'"></button>':'';
    const count=models.filter(m=>familyOf(m)===f).length;
    return '<article class="family '+f.key+'"><a href="#instruments/'+f.key+'">'+
      '<img src="/media/'+f.key+'.svg" alt=""><h3>'+esc(title)+' <span>↗</span></h3>'+
      '<p>'+count+local(' instruments',' 种乐器',' 種樂器')+'</p></a>'+
      listen+'</article>';
  }).join('');
  updateAuditions();
}
function updateAuditions(){
  for(const b of document.querySelectorAll('[data-sample]')){
    const active=Number(b.dataset.sample)===playing?.id&&!player.paused;
    b.setAttribute('aria-pressed',active);
    const sample=songs[Number(b.dataset.sample)];
    b.title=local(sample.inst+' · '+sample.en,sample.zhInst+' · '+sample.title);
    b.innerHTML=icon(active?'pause':'play');
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-sample]');
  if(b)preview(songs[Number(b.dataset.sample)]);
});
function renderModels(){
  const q=$('modelFilter').value.trim().toLowerCase();
  const groups=[{key:'all',en:'All',zh:'全部'},...families,{key:'scenes',en:'Soundscapes',zh:'环境音'}];
  const scenes=modelGroup==='scenes';
  $('models').hidden=scenes;
  document.querySelector('.scenes').hidden=!scenes&&modelGroup!=='all';
  $('modelFilter').disabled=scenes;
  $('modelFilters').innerHTML=groups.map(f=>'<button data-family="'+f.key+'" aria-pressed="'+(f.key===modelGroup)+'">'+esc(local(f.en,f.zh))+'</button>').join('');
  $('sceneNames').innerHTML=sceneNames.map(s=>'<span>'+local(...s.split(' '))+'</span>').join('');
  if(scenes)return;
  $('models').innerHTML=models.map(m=>{
    if(modelGroup!=='all'&&familyOf(m).key!==modelGroup)return '';
    const alt={16:['Zhongruan / Daruan','中阮 / 大阮'],97:['Bangdi / Qudi','梆笛 / 曲笛'],248:['Large drum, Bangu, Wooden fish, Large gong, Cymbals, Tanggu, Nanbangzi, Paigu, Small gong, Hand drum, Paired bells, Bronze bells','大鼓、板鼓、木鱼、大锣、钹、堂鼓、南梆子、排鼓、小锣、手鼓、碰铃、编钟']}[m.id];
    const slot=String(m.slot).padStart(2,'0');
    if(!matches(q,m.id,[m.zh,m.en,slot,...(alt||[]),...m.knobs,...m.knobs.map(englishTechnique)]))return '';
    const works=songs.filter(s=>s.trackIds[0]===m.id);
    const sample=works[0]||songs.find(s=>s.previewFor===m.id);
    const name=local(m.en,m.zh);
    const knobs=m.knobs.map((k,i)=>'<span><small>K'+(i+1)+'</small>'+esc(local(englishTechnique(k),k))+'</span>').join('');
    const listen=sample?'<button class="audition" data-sample="'+sample.id+'" aria-label="'+esc(local('Preview ','试听','試聽')+name)+'"></button>':'';
    const action=works.length?'<a href="#projects/'+m.id+'">'+works.length+local(works.length===1?' sketch':' sketches',' 份草稿')+' →</a>':'';
    return '<article class="model"><div class="modelTitle">'+listen+'<div><b>'+esc(name)+'</b> '+esc(local(m.zh,m.en))+
      '<small>INST '+slot+' · ID '+m.id+'</small>'+(alt?'<small>'+local(...alt)+'</small>':'')+'</div></div><div class="knobs">'+knobs+'</div>'+action+'</article>';
  }).join('')||'<p class="pad">'+local('No matches. Try another name or technique.','未找到匹配的乐器，请尝试其他名称或技法。','找不到符合的樂器，請改用其他名稱或技法。')+'</p>';
  if(activeView==='instruments'&&playing&&!$('models').querySelector('[data-sample="'+playing.id+'"]'))player.pause();
  updateAuditions();
}
$('modelFilter').oninput=renderModels;
$('modelFilters').onclick=e=>{
  const b=e.target.closest('[data-family]');
  if(b)location.hash='instruments'+(b.dataset.family==='all'?'':'/'+b.dataset.family);
};

let split=0;
function renderSplit(){
  const ranges=[[27],[14,27],[9,18,27],[7,14,22,27]][split];
  const layouts=['G4','A4','B4','C5'];
  $('splits').innerHTML=layouts.map((key,i)=>'<button aria-pressed="'+(i===split)+'" data-split="'+i+'">GLO + '+key+'</button>').join('');
  $('splitKeys').innerHTML=Array.from({length:27},(_,i)=>{
    const part=ranges.findIndex(n=>i<n);
    const black=[1,3,6,8,10].includes((i+5)%12);
    return '<i class="part'+part+(black?' black':'')+'"></i>';
  }).join('');
  $('splitLegend').innerHTML=split===0?local('All 27 keys play the selected part.','全部 27 键演奏当前声部。','全部 27 鍵都演奏目前選取的聲部。'):
    ranges.map((n,i)=>'<span class="part'+i+'">T'+(i+1)+' · '+((ranges[i-1]||0)+1)+'–'+n+'</span>').join('');
}
$('splits').onclick=e=>{
  const b=e.target.closest('[data-split]');
  if(b){split=Number(b.dataset.split);renderSplit();$('splits').children[split].focus();}
};
