// SPDX-License-Identifier: AGPL-3.0-only
// The catalog changes language in place, preserving the current search.
const frameLabels=Array.from(document.querySelectorAll('header [data-zh],footer [data-zh]'),
  el=>[el,el.dataset.en??el.textContent]);
const frameLinks=Array.from(document.querySelectorAll('header .logo,header nav a,.catalog-title a,footer [data-sound]'),
  el=>[el,el.getAttribute('href')]);
function setFrameLanguage(lang){
  document.documentElement.lang=lang;
  setNavLabel(lang);
  for(const [el,en] of frameLabels){
    el.textContent=lang==='en'?en:lang==='zh-Hant'?el.dataset.zhHant??el.dataset.zh:el.dataset.zh;
  }
  for(const [el,path] of frameLinks)el.href=languagePaths[lang]+path;
  for(const el of document.querySelectorAll('[data-lang]')){
    if(el.dataset.lang===lang)el.setAttribute('aria-current','true');
    else el.removeAttribute('aria-current');
  }
}
function setNavLabel(lang){
  document.querySelector('header nav').setAttribute('aria-label',
    lang==='en'?'Sections':lang==='zh-Hant'?'頁面導覽':'页面导航');
}
if(document.getElementById('journey')){
  // The guide has a separate address for each language. Keep the current chapter.
  setNavLabel(document.documentElement.lang);
  const links=document.querySelectorAll('#languages a');
  const chapter=()=>links.forEach(a=>a.hash=location.hash);
  chapter();
  window.addEventListener('hashchange',chapter);
  for(const el of links)el.addEventListener('click',()=>{
    try{localStorage.setItem(languageKey,el.dataset.lang);}catch{}
  });
}
const creditDialog=document.getElementById('dialog');
document.getElementById('credits').onclick=()=>{
  const lang=document.documentElement.lang;
  const local=(en,zh,hant=zh)=>lang==='en'?en:lang==='zh-Hant'?hant:zh;
  document.getElementById('question').textContent=document.getElementById('credits').textContent;
  document.getElementById('body').innerHTML=siteCredits(local);
  document.getElementById('accept').hidden=true;
  document.getElementById('cancel').textContent=local('Close','关闭','關閉');
  creditDialog.showModal();
};
document.getElementById('cancel').onclick=()=>creditDialog.close();
