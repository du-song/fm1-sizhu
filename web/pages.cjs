// SPDX-License-Identifier: AGPL-3.0-only
// Prints the text and markup of each page of the site as JSON, for pages.py.
// It runs the same scripts as the browser, so each text has one source.
// Input: the site data (catalogData) as JSON on standard input.
const fs=require('node:fs'),vm=require('node:vm');
const page={catalogData:JSON.parse(fs.readFileSync(0,'utf8')),demoData:JSON.parse(fs.readFileSync(__dirname+'/demo.json','utf8')),location:{pathname:'/'},navigator:{languages:['en']},
  document:{querySelectorAll:()=>[]}};
vm.createContext(page);
vm.runInContext(['browser-language','language','views'].map(f=>fs.readFileSync(__dirname+'/'+f+'.js','utf8')).join('\n')+`
;globalThis.result={origin:siteOrigin,languages:languagePaths,icons:Object.fromEntries(Object.keys(paths).map(k=>[k,icon(k)])),
  pages:Object.keys(languagePaths).flatMap(lang=>{
    setLanguage(lang);
    const one=(view,model)=>({path:pagePath(view,model?.slug),lang,view,slug:model?.slug||'',
      ...viewText(view,model),...viewState(view,model),
      alternates:Object.fromEntries(Object.keys(languagePaths).map(l=>[l,pagePath(view,model?.slug,l)])),
      inner:model?{model:instrumentHTML(model)}:
        view==='home'?{families:familiesHTML()}:
        view==='instruments'?{modelFilters:modelFiltersHTML('all'),models:modelsHTML('all',''),sceneNames:sceneNamesHTML()}:
        view==='projects'?{songs:sketchListHTML(),connect:icon('usb')+tr('Connect')}:
        view==='firmware'?{connect:icon('usb')+tr('Connect'),versions:versionsHTML(),flash:tr('Install')}:
        view==='guide'?{...splitHTML(0),...demoHTML(demoData.scenes)}:{}});
    return [...Object.keys(viewPaths).map(view=>one(view)),...models.map(model=>one('instruments',model))];
  })};`,page);
process.stdout.write(JSON.stringify(page.result));
