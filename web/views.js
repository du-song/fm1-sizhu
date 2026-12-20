// SPDX-License-Identifier: AGPL-3.0-only
// The addresses of the site, and the text and markup that each page file holds.
// The build runs this file in Node (pages.cjs) to write the page files. The browser
// runs it to draw the same parts again when the visitor changes the page or the language.
// It reads catalogData and the language helpers. It does not read the document.
const siteOrigin='https://sizhu.rollingcode.org';
const languagePaths={en:'','zh-Hans':'/zh-hans','zh-Hant':'/zh-hant'};
// The Studio section keeps the name "projects" in the script. Its address is /studio/.
const viewPaths={home:'/',firmware:'/firmware/',instruments:'/instruments/',projects:'/studio/',guide:'/guide/'};
const {songs,firmware,models}=catalogData;
const esc=t=>String(t).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const paths={
 search:'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15l6 6',
 upload:'M12 16V3m-5 5 5-5 5 5M3 14v6h18v-6',
 download:'M12 3v13m-5-5 5 5 5-5M3 15v5h18v-5',
 refresh:'M21 11a9 9 0 1 0-2 7M21 4v7h-7',
 usb:'M12 21V3m-3 3 3-4 3 4M12 17l-7-5V9m7 5 7-5V6M4 9h2M18 6h2M11 21h2',
 play:'M7 4L20 12L7 20Z', pause:'M6 5h3v14H6zM15 5h3v14h-3z',stop:'M5 5h14v14H5z'
};
const icon=k=>'<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8" fill="'+(['pause','play'].includes(k)?'currentColor':'none')+'"><path d="'+paths[k]+'"/></svg>';
const families=[
  {key:'strings',en:'Plucked & struck',zh:'弹拨与击弦',types:['弹拨','击弦']},
  {key:'bowed',en:'Bowed strings',zh:'拉弦',types:['拉弦','擦弦']},
  {key:'winds',en:'Winds & voice',zh:'吹管与人声',types:['吹奏','人声']},
  {key:'percussion',en:'Percussion',zh:'打击乐',types:['打击','组合']}
];
const familyOf=m=>families.find(f=>f.types.includes(m.family));
const sceneNames=['Bamboo 竹风','Rain 细雨','Shore 海岸','Steppe 草原','Desert 大漠','Spring 山泉','Courtyard 庭院','Night 月夜'];
// One model holds two instruments, or the twelve sounds of the kit.
const modelAlt=m=>({16:['Zhongruan / Daruan','中阮 / 大阮'],97:['Bangdi / Qudi','梆笛 / 曲笛'],248:['Large drum, Bangu, Wooden fish, Large gong, Cymbals, Tanggu, Nanbangzi, Paigu, Small gong, Hand drum, Paired bells, Bronze bells','大鼓、板鼓、木鱼、大锣、钹、堂鼓、南梆子、排鼓、小锣、手鼓、碰铃、编钟']}[m.id]);

// An address without a language part is English. The instrument part is the slug of the model.
const pagePath=(view,slug,lang=language)=>languagePaths[lang]+viewPaths[view]+(slug?slug+'/':'');
// Returns null when the path is not a page of the site.
function readPath(path){
  const lang=Object.keys(languagePaths).find(l=>languagePaths[l]&&(path+'/').startsWith(languagePaths[l]+'/'))||'en';
  let rest=path.slice(languagePaths[lang].length).replace(/index\.html$/,'')||'/';
  if(!rest.endsWith('/'))rest+='/';
  const view=Object.keys(viewPaths).find(v=>viewPaths[v]===rest);
  if(view)return {lang,view,model:null};
  const part=rest.match(/^\/instruments\/([a-z0-9-]+)\/$/);
  const model=part&&models.find(m=>m.slug===part[1]);
  return model?{lang,view:'instruments',model}:null;
}
function matches(q,id,fields){
  const number=q.match(/^id\s*(\d+)$/);
  if(number)return Number(number[1])===id;
  // Match Simplified and Traditional input in every language.
  const text=fields.concat(id).join(' ');
  return (text+' '+toHant(text)).toLowerCase().includes(q);
}
const modelName=m=>local(m.en,m.zh);
const knobNames=m=>m.knobs.map(k=>local(englishTechnique(k),k));
const leadSketches=m=>songs.filter(s=>s.trackIds[0]===m.id);
const sampleOf=m=>leadSketches(m)[0]||songs.find(s=>s.previewFor===m.id);

// The words at the top of a page, its browser title and its description.
function viewText(view,model){
  const n=models.length,k=sceneNames.length,s=songs.length;
  if(model){
    const f=familyOf(model),knobs=knobNames(model),zh=term(model.zh);
    const listen=sampleOf(model)?local(' Listen to it in your browser.','可在浏览器中试听。','可在瀏覽器中試聽。'):'';
    return {
      kicker:local(f.en,f.zh)+' · INST '+String(model.slot).padStart(2,'0')+' · ID '+model.id,
      heading:local(model.en+' '+model.zh,model.zh+' '+model.en),
      subtitle:local('The four PLAY knobs control '+knobs.slice(0,3).join(', ')+' and '+knobs[3]+'.','四个 PLAY 旋钮控制'+knobs.join('、')+'。','四個 PLAY 旋鈕控制'+knobs.join('、')+'。'),
      title:local(model.en+' '+model.zh+' for the M-VAVE FM-1 · SiZhu',model.zh+' '+model.en+' · FM-1 中国乐器 · 丝竹',zh+' '+model.en+' · FM-1 中國樂器 · 絲竹'),
      description:local('Play the '+model.en.toLowerCase()+' ('+model.zh+') on the M-VAVE FM-1 with SiZhu. Its four knobs control '+knobs.slice(0,3).join(', ')+' and '+knobs[3]+'.',
        '用丝竹固件在 M-VAVE FM-1 上演奏'+model.zh+'（'+model.en+'）。四个旋钮控制'+knobs.join('、')+'。',
        '用絲竹韌體在 M-VAVE FM-1 上演奏'+zh+'（'+model.en+'）。四個旋鈕控制'+knobs.join('、')+'。')+listen
    };
  }
  return {
    // The brush-style wordmark keeps 丝竹 in every language, like the logo.
    home:{kicker:local('Open-source firmware','开源固件','開源韌體')+' · M-VAVE FM-1',heading:local('SiZhu','丝竹','丝竹'),
      subtitle:local('Try '+n+' Chinese instruments and their playing techniques on the FM-1 or in your browser. The same knob controls repeated plucks on the guzheng and rapid bow strokes on the erhu.',
        '在 FM-1 或浏览器里演奏 '+n+' 种中国乐器及其技法。同一个旋钮，弹古筝时控制摇指，拉二胡时控制颤弓。',
        '在 FM-1 或瀏覽器裡演奏 '+n+' 種中國樂器及其技法。同一個旋鈕，彈古箏時控制搖指，拉二胡時控制顫弓。'),
      title:local('SiZhu · Chinese instruments for the FM-1','丝竹 · FM-1 中国乐器固件','絲竹 · FM-1 中國樂器韌體'),
      description:local('SiZhu is open-source firmware for the M-VAVE FM-1. Play '+n+' Chinese instruments, add one of '+k+' soundscapes or try the same sound engine in your browser.',
        '丝竹是 M-VAVE FM-1 的开源固件。支持 '+n+' 种中国乐器和 '+k+' 种环境音。无需连接设备，也能在浏览器里试奏和编曲。',
        '絲竹是 M-VAVE FM-1 的開源韌體。支援 '+n+' 種中國樂器和 '+k+' 種環境音。無需連接裝置，也能在瀏覽器裡試奏和編曲。')},
    instruments:{kicker:local(n+' instruments · '+k+' soundscapes',n+' 种乐器 · '+k+' 种环境音',n+' 種樂器 · '+k+' 種環境音'),heading:local('Instruments','乐器','樂器'),
      subtitle:local('Explore each instrument’s four PLAY controls and listen to its sound.','查看每件乐器的四个 PLAY 旋钮技法，试听对应选段。','查看每件樂器的四個 PLAY 旋鈕技法，試聽對應選段。'),
      title:local(n+' Chinese instruments for the FM-1 · SiZhu',n+' 种中国乐器 · 丝竹',n+' 種中國樂器 · 絲竹'),
      description:local('Guzheng, erhu, dizi, pipa and '+(n-4)+' more Chinese instruments for the M-VAVE FM-1. See the four playing techniques of each instrument and listen to its sound.',
        '古筝、二胡、竹笛、琵琶等 '+n+' 种中国乐器，可在 M-VAVE FM-1 上演奏。查看每件乐器的四种演奏技法并试听。',
        '古箏、二胡、竹笛、琵琶等 '+n+' 種中國樂器，可在 M-VAVE FM-1 上演奏。查看每件樂器的四種演奏技法並試聽。')},
    projects:{kicker:local('SiZhu · '+s+' sketches','丝竹 · '+s+' 份草稿','絲竹 · '+s+' 份草稿'),heading:local('Studio','编曲室','編曲室'),
      subtitle:local('Start a blank project, edit a sketch or import your own. Mix instruments, synths, drums and samples across four tracks.','新建、导入或改编乐曲。在四条音轨上搭配民族乐器、合成器、鼓组和采样。','新增、匯入或改編樂曲。在四條音軌上搭配民族樂器、合成器、鼓組和取樣。'),
      title:local('Studio for Chinese instruments · SiZhu','编曲室 · 在线编配中国乐曲 · 丝竹','編曲室 · 線上編配中國樂曲 · 絲竹'),
      description:local('Edit '+s+' sketches of Chinese music in your browser. Change notes, instruments and tempo, hear the result on a simulated FM-1 and install it on your own device.',
        '在浏览器中编辑 '+s+' 份中国乐曲草稿：修改音符、乐器和速度，用 FM-1 模拟器试听，再安装到自己的设备。',
        '在瀏覽器中編輯 '+s+' 份中國樂曲草稿：修改音符、樂器和速度，用 FM-1 模擬器試聽，再安裝到自己的裝置。')},
    firmware:{kicker:'M-VAVE FM-1',heading:local('Firmware','固件','韌體'),
      subtitle:local('Back up your projects and update the FM-1 over USB MIDI.','通过 USB MIDI 备份工程并更新 FM-1 固件。','透過 USB MIDI 備份專案並更新 FM-1 韌體。'),
      title:local('Firmware for the M-VAVE FM-1 · SiZhu','M-VAVE FM-1 固件 · 丝竹','M-VAVE FM-1 韌體 · 絲竹'),
      description:local('Back up your projects, then install the SiZhu firmware on the M-VAVE FM-1 from your browser over USB MIDI.',
        '通过 USB MIDI 在浏览器中备份工程，并为 M-VAVE FM-1 安装丝竹固件。',
        '透過 USB MIDI 在瀏覽器中備份專案，並為 M-VAVE FM-1 安裝絲竹韌體。')},
    guide:{kicker:'M-VAVE FM-1',heading:local('Playing guide','演奏指南'),
      subtitle:local('From your first notes to split keyboards and expressive playing.','从在线试奏到键盘分区与演奏技法。','從線上試奏到鍵盤分區與演奏技法。'),
      title:local('Playing guide for the FM-1 · SiZhu','FM-1 演奏指南 · 丝竹','FM-1 演奏指南 · 絲竹'),
      description:local('Learn to play Chinese instruments on the M-VAVE FM-1: try the simulator, split the keyboard between parts and use the four knobs for playing techniques.',
        '学习在 M-VAVE FM-1 上演奏中国乐器：在线试奏、键盘分区，以及用四个旋钮控制演奏技法。',
        '學習在 M-VAVE FM-1 上演奏中國樂器：線上試奏、鍵盤分區，以及用四個旋鈕控制演奏技法。')}
  }[view];
}
// Which parts of the page show for a section. The page file and the script use the same answer.
function viewState(view,model){
  const hardware=['projects','firmware'].includes(view);
  const hidden={workspace:!hardware,devicePanel:!hardware,connect:!hardware,heroActions:view!=='home',modelList:!!model,model:!model};
  for(const id of Object.keys(viewPaths))hidden[id]=id!==view;
  return {hidden,front:view==='home'};
}

const auditionButton=(sample,label)=>sample?'<button class="audition" data-sample="'+sample.id+'" aria-pressed="false" aria-label="'+esc(label)+'" title="'+
  esc(local(sample.inst+' · '+sample.en,sample.zhInst+' · '+sample.title))+'">'+icon('play')+'</button>':'';
function familiesHTML(){
  return families.map(f=>{
    const example=songs.find(s=>s.group.toLowerCase()===f.key);
    const listen=auditionButton(example,example&&local('Preview '+example.en,'试听'+example.title,'試聽'+term(example.title)));
    const count=models.filter(m=>familyOf(m)===f).length;
    return '<article class="family '+f.key+'"><a href="'+pagePath('instruments')+'#'+f.key+'">'+
      '<img src="/media/'+f.key+'.svg" alt=""><h3>'+esc(local(f.en,f.zh))+' <span>↗</span></h3>'+
      '<p>'+count+local(' instruments',' 种乐器',' 種樂器')+'</p></a>'+
      listen+'</article>';
  }).join('');
}
function modelFiltersHTML(group){
  const groups=[{key:'all',en:'All',zh:'全部'},...families,{key:'scenes',en:'Soundscapes',zh:'环境音'}];
  return groups.map(f=>'<button data-family="'+f.key+'" aria-pressed="'+(f.key===group)+'">'+esc(local(f.en,f.zh))+'</button>').join('');
}
const sceneNamesHTML=()=>sceneNames.map(s=>'<span>'+local(...s.split(' '))+'</span>').join('');
const knobsHTML=m=>'<div class="knobs">'+knobNames(m).map((k,i)=>'<span><small>K'+(i+1)+'</small>'+esc(k)+'</span>').join('')+'</div>';
function modelsHTML(group,q){
  return models.map(m=>{
    if(group!=='all'&&familyOf(m).key!==group)return '';
    const alt=modelAlt(m),slot=String(m.slot).padStart(2,'0');
    if(!matches(q,m.id,[m.zh,m.en,slot,...(alt||[]),...m.knobs,...m.knobs.map(englishTechnique)]))return '';
    const works=leadSketches(m).length,name=modelName(m);
    const action=works?'<a href="'+pagePath('projects')+'#instrument='+m.id+'">'+works+local(works===1?' sketch':' sketches',' 份草稿')+' →</a>':'';
    return '<article class="model"><div class="modelTitle">'+auditionButton(sampleOf(m),local('Preview ','试听','試聽')+name)+
      '<div><b><a href="'+pagePath('instruments',m.slug)+'">'+esc(name)+'</a></b> '+esc(local(m.zh,m.en))+
      '<small>INST '+slot+' · ID '+m.id+'</small>'+(alt?'<small>'+local(...alt)+'</small>':'')+'</div></div>'+knobsHTML(m)+action+'</article>';
  }).join('')||'<p class="pad">'+local('No matches. Try another name or technique.','未找到匹配的乐器，请尝试其他名称或技法。','找不到符合的樂器，請改用其他名稱或技法。')+'</p>';
}
// The page of one instrument. Each fact comes from the registry or from the published sketches.
function instrumentHTML(m){
  const f=familyOf(m),name=modelName(m),alt=modelAlt(m);
  const sketch=s=>'<li><b>'+esc(term(s.title))+'</b> '+esc(s.en)+' <small>'+s.bpm+' BPM</small></li>';
  const lead=leadSketches(m),other=songs.filter(s=>s.trackIds[0]!==m.id&&s.trackIds.includes(m.id));
  const related=models.filter(x=>familyOf(x)===f&&x!==m);
  return '<a class="back" href="'+pagePath('instruments')+'#'+f.key+'">← '+esc(local('All '+f.en.toLowerCase(),'全部'+f.zh+'乐器','全部'+term(f.zh)+'樂器'))+'</a>'+
    '<div class="modelTitle">'+auditionButton(sampleOf(m),local('Preview ','试听','試聽')+name)+
    '<div><b>'+esc(name)+'</b> '+esc(local(m.zh,m.en))+(alt?'<small>'+local(...alt)+'</small>':'')+'</div></div>'+
    '<h2>'+local('PLAY knobs','PLAY 旋钮','PLAY 旋鈕')+'</h2>'+knobsHTML(m)+
    (language==='en'&&m.cue?'<h2>Listening cue</h2><p>'+esc(m.cue)+'</p>':'')+
    (lead.length?'<h2>'+local('Sketches for '+m.en.toLowerCase(),m.zh+'草稿')+'</h2><ul class="sketches">'+lead.map(sketch).join('')+'</ul>'+
      '<a href="'+pagePath('projects')+'#instrument='+m.id+'">'+local('Open in Studio','在编曲室中打开','在編曲室中開啟')+' →</a>':'')+
    (other.length?'<h2>'+local('Ensembles with '+m.en.toLowerCase(),'含'+m.zh+'的合奏')+'</h2><ul class="sketches">'+other.map(sketch).join('')+'</ul>':'')+
    '<h2>'+esc(local('More '+f.en.toLowerCase(),'更多'+f.zh+'乐器','更多'+term(f.zh)+'樂器'))+'</h2><p class="related">'+
    related.map(x=>'<a href="'+pagePath('instruments',x.slug)+'">'+esc(modelName(x))+'</a>').join(' ')+'</p>';
}
// The list of sketches as text, for the Studio page file. The script draws the full rows over it.
const sketchListHTML=()=>songs.map(s=>'<article class="row"><div class="track"><b>'+esc(term(s.title))+'</b><span>'+esc(s.en)+'</span><small>'+
  esc(chinese&&s.zhInst?term(s.zhInst):s.inst)+' · ID '+s.trackIds[0]+' · '+s.bpm+' BPM</small></div></article>').join('');
// The keyboard layouts of the guide: the buttons, the 27 keys and the legend for one layout.
// The guide's live demo (demo.js) and its first picture in the page files (pages.cjs): the same text from one source.
// A scene comes from web/demo.json; each text has en, zh and hant.
const demoText=o=>o?local(o.en,o.zh,o.hant):'';
const demoClock=t=>{const m=Math.floor(t/60),s=Math.floor(t-m*60);return m+':'+(s<10?'0':'')+s;};
// A knob's name on the drawing, and on its card under it. SPACE SIZE ECHO SHIMMER stay as the device prints them.
function demoKnobText(k){
  const name=demoText(k.n),sub=demoText(k.s);
  return {svg:sub&&language==='en'&&!/^[A-Z]+$/.test(name)?sub:name,card:sub?name+' · '+sub:name};
}
function demoModeText(mode){
  return mode==='FX'
    ?local('K1 to K4 are SPACE, SIZE, ECHO and SHIMMER. Tap HOME for the techniques.','K1–K4 为 SPACE、SIZE、ECHO 和 SHIMMER。轻按 HOME 回到技法。','K1–K4 為 SPACE、SIZE、ECHO 和 SHIMMER。輕按 HOME 回到技法。')
    :local('K1 to K4 are the playing techniques of the instrument.','K1–K4 控制乐器的演奏技法。','K1–K4 控制樂器的演奏技法。');
}
const DEMO_KNOBS=[[362,56],[427,56],[492,56],[557,56]];
// The FM-1 as drawn: demo.js adds the keys, the four knobs and the marks; knob names: the page files' first picture
function demoDeviceSVG(names){
  const button=(b,i)=>`<use href="#demoButton" x="${40*i}"/><text class="dl" x="${18+40*i}" y="21">${b}</text>`;
  return '<defs><filter id="demoGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3.4"/></filter>'+
    '<g id="demoKnob"><circle cy="3.5" r="16.2" fill="#122e26"/><circle r="16.2" fill="#346357"/><circle cy="-.6" r="13" stroke="#598274" stroke-width=".85"/>'+
    '<path d="M0 -14.4v7" stroke="#fffaee" stroke-width="2.8" stroke-linecap="round"/></g><rect id="demoButton" width="36" height="35" rx="6" fill="#fffaee"/></defs>'+
    '<g fill="none" stroke="#234a40" stroke-width="1.8"><rect x="4" y="11" width="592" height="332" rx="22" fill="#8fa99a"/>'+
    '<rect x="4" y="3" width="592" height="332" rx="22" fill="#e6e8d8"/><rect x="144" y="17" width="171" height="171" rx="15" fill="#234a40"/>'+
    '<g class="dl"><text x="45" y="24">MASTER</text><text x="105" y="24">SELECT</text><text x="45" y="89">PRESETS</text><text x="105" y="89">ALGORITHM</text></g>'+
    [[45,49,-50],[105,49,20],[45,114,55],[105,114,140]].map(([x,y,a])=>`<use href="#demoKnob" transform="translate(${x} ${y}) rotate(${a})"/>`).join('')+
    '<g id="demoPKnobs">'+names.map((n,i)=>`<text class="dk" x="${DEMO_KNOBS[i][0]}" y="${DEMO_KNOBS[i][1]-30}">${esc(n)}</text>`).join('')+'</g>'+
    '<rect x="19" y="151" width="112" height="37" rx="9" fill="#b8c6b4"/><rect x="330" y="100" width="250" height="88" rx="10" fill="#b8c6b4"/>'+
    '<g stroke-width="1.3"><g transform="translate(24 156)"><rect width="49" height="25" rx="5" fill="#fffaee"/><text class="dl" x="24" y="16">OCT-</text>'+
    '<rect x="53" width="49" height="25" rx="5" fill="#fffaee"/><text class="dl" x="77" y="16">OCT+</text></g>'+
    '<g transform="translate(336 106)">'+['FX','SCL','ENV','LFO','EDIT','GLO'].map(button).join('')+'</g>'+
    '<g transform="translate(336 146)">'+['HOME','SAVE','ARP','SEQ'].map(button).join('')+
    '<rect x="160" width="36" height="35" rx="6" fill="#f4ba62"/><path d="M173 11v13l12-6.5Z" fill="#234a40" stroke="none"/>'+
    '<use href="#demoButton" x="200"/><circle cx="218" cy="18" r="4" fill="#b74a2d" stroke="none"/></g>'+
    '<rect x="17" y="202" width="566" height="120" rx="14" fill="#d1dbc9"/><g id="demoKeys"></g></g><g id="demoZones"></g></g>'+
    '<g id="demoLinks"></g><g id="demoMarks"></g><g id="demoKMarks"></g>';
}
const demoCardHTML=(i,text)=>'<div class="ks"><b>K'+(i+1)+'</b><span>'+esc(text)+'</span><i><i></i></i></div>';
const demoSceneButtons=(scenes,pick)=>scenes.map((s,i)=>'<button type="button" aria-pressed="'+(i===pick)+'">'+esc((i+1)+' · '+demoText(s.title))+'</button>').join('');
// The page files show the first scene at its start, as demo.js draws it before Play.
function demoHTML(scenes){
  const s=scenes[0],k=s.knobs.map(demoKnobText);
  return {demoScenes:demoSceneButtons(scenes,0),demoTitle:esc(demoText(s.title)),demoInst:esc(demoText(s.inst)),demoNote:esc(demoText(s.note)),
    demoDevice:demoDeviceSVG(k.map(x=>x.svg)),demoTime:demoClock(0)+' / '+demoClock(s.dur),demoModeText:esc(demoModeText('HOME')),
    demoStrip:k.map((x,i)=>demoCardHTML(i,x.card)).join('')};
}
function splitHTML(split){
  const ranges=[[27],[14,27],[9,18,27],[7,14,22,27]][split];
  return {
    splits:['G4','A4','B4','C5'].map((key,i)=>'<button aria-pressed="'+(i===split)+'" data-split="'+i+'">GLO + '+key+'</button>').join(''),
    splitKeys:Array.from({length:27},(_,i)=>{
      const part=ranges.findIndex(n=>i<n);
      const black=[1,3,6,8,10].includes((i+5)%12);
      return '<i class="part'+part+(black?' black':'')+'"></i>';
    }).join(''),
    splitLegend:split===0?local('All 27 keys play the selected part.','全部 27 键演奏当前声部。','全部 27 鍵都演奏目前選取的聲部。'):
      ranges.map((n,i)=>'<span class="part'+i+'">T'+(i+1)+' · '+((ranges[i-1]||0)+1)+'–'+n+'</span>').join('')
  };
}
const buildLabel=f=>f.commit?local('Latest main build','main 最新开发版','main 最新開發版'):f.editor;
const versionsHTML=()=>firmware.map(f=>'<option value="'+f.tag+'">'+esc(buildLabel(f))+'</option>').join('');
