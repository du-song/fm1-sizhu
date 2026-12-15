// SPDX-License-Identifier: AGPL-3.0-only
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
  $('families').innerHTML=familiesHTML();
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
  const scenes=modelGroup==='scenes';
  $('models').hidden=scenes;
  document.querySelector('.scenes').hidden=!scenes&&modelGroup!=='all';
  $('modelFilter').disabled=scenes;
  $('modelFilters').innerHTML=modelFiltersHTML(modelGroup);
  $('sceneNames').innerHTML=sceneNamesHTML();
  if(scenes)return;
  $('models').innerHTML=modelsHTML(modelGroup,q);
  if(activeView==='instruments'&&playing&&!$('models').querySelector('[data-sample="'+playing.id+'"]'))player.pause();
  updateAuditions();
}
$('modelFilter').oninput=renderModels;
$('modelFilters').onclick=e=>{
  const b=e.target.closest('[data-family]');
  if(b)go(pagePath('instruments')+(b.dataset.family==='all'?'':'#'+b.dataset.family));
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
