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
  for(const [id,markup] of Object.entries(splitHTML(split)))$(id).innerHTML=markup;
}
$('splits').onclick=e=>{
  const b=e.target.closest('[data-split]');
  if(b){split=Number(b.dataset.split);renderSplit();$('splits').children[split].focus();}
};
