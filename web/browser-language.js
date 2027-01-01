// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Song Du
// The main page and the catalog share this file. A saved choice wins. Until the
// visitor picks a language, use the first browser language that the site supports.
const languageKey='sizhu.installer.language';
const languages=['en','zh-Hans','zh-Hant'];
function browserLanguage(){
  const tags=navigator.languages?.length?navigator.languages:[navigator.language||''];
  for(const tag of tags){
    const t=String(tag).toLowerCase();
    if(t==='en'||t.startsWith('en-'))return 'en';
    if(t!=='zh'&&!t.startsWith('zh-'))continue;
    // zh-TW, zh-HK, zh-MO and zh-Hant-* use Traditional characters.
    let script;
    try{script=new Intl.Locale(tag).maximize().script;}catch{ /* Some browsers lack Intl.Locale. */ }
    script??=/^zh-(hant|tw|hk|mo)\b/.test(t)?'Hant':'Hans';
    return script==='Hant'?'zh-Hant':'zh-Hans';
  }
  return 'en';
}
function savedLanguage(){
  try{
    const saved=localStorage.getItem(languageKey);
    if(languages.includes(saved))return saved;
  }catch{ /* Storage is optional on file URLs. */ }
  return browserLanguage();
}
// The main site gives the language in the address: /zh-hans/… and /zh-hant/….
// An address without a language part gives none: the visitor's own language applies.
function addressLanguage(){
  const part=location.pathname.split('/')[1];
  return part==='zh-hans'?'zh-Hans':part==='zh-hant'?'zh-Hant':null;
}
const languagePaths={en:'','zh-Hans':'/zh-hans','zh-Hant':'/zh-hant'};
