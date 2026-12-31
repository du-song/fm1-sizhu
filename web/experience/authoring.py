# SPDX-License-Identifier: AGPL-3.0-only
"""Build both local workspaces from SiZhu's original editor and lesson sources."""
from base64 import b64encode
import hashlib, html, json, re, subprocess, sys, tempfile
from pathlib import Path
base=Path(__file__).resolve().parent
web=base.parent
def src(name):return (web/name).read_text()
def inline(value):return json.dumps(value,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
def data(p):return b64encode(p.read_bytes()).decode()
def cut(s,a,b):return s[s.index(a):s.index(b,s.index(a))]
def patches(s,old,new):
    assert s.count(old)==1,old
    return s.replace(old,new)

def studio(scores):
    page=src('page.html')
    template=cut(page,'<div id="notice"','@@overview@@')+cut(page,'<section id="projects"','<section id="firmware"')+cut(page,'<dialog id="dialog"','<dialog id="sim"')
    template=template.replace('id="projects" hidden','id="projects"').replace('id="showDevice"','id="showDevice" hidden')
    template=re.sub('<button id="draftInstall".*?</button>','<button id="toPanel">在模拟器中打开</button>',template)
    template=re.sub(r'<button id="showDevice".*?</button>', '', template)
    template=template.replace('编曲室','编曲')
    css='\n'.join(src(f+'.css') for f in ['frame','page','studio']).replace(':root{',':host{')
    css=re.sub(r'@font-face\{[^}]+\}', '', css)
    css=css.replace('url(/media/pipa.webp)','none')+'\n'+(base/'editor.css').read_text()
    parts=[]
    code=src('page.js')
    parts.append("const $=id=>root.getElementById(id);")
    parts.append(cut(src('vendor/fm1backup.js'),'function bkCrc(bytes)','function bkCheck('))
    parts.append(src('browser-language.js'))
    parts.append(src('language.js').split('const staticLabels=')[0].replace('document.querySelectorAll','root.querySelectorAll'))
    parts.append("setLanguage(siteLocale);")
    parts.append(src('views.js').split('const modelName=')[0])
    parts.append(src('device.js').split('function checkPorts(')[0])
    parts.extend(src(x+'.js') for x in ['samples','controls','project','score','midi','presets','advanced'])
    paintings=src('paintings.js')
    art=['mi-youren-1933.220.jpg','bada-1953.247.jpg',*['scrolls/'+name+'.webp' for name in ('1968.213','2023.161','1985.366','2025.192-9','2025.192-10','2025.192-11')]]
    images={f:'/media/'+f for f in art}
    parts.append('const artFiles=studioArt();')
    parts.append(patches(paintings,"image.src='/media/'+file;","image.src=artFiles[file];"))
    parts.extend([src('visualizer.js'),src('media.js')])
    studio_code=patches(src('studio.js'),"  $('draftInstall').onclick=()=>task(()=>installSong(copy()));","  $('toPanel').onclick=()=>{stop();loadPanel(Project.copy(bytes()),Project.samples(bytes()));};")
    parts.append(patches(studio_code,'return {select,render,stop,bytes,receive,','return {select,render,stop,bytes,receive,get session(){return engine;},'))
    player=src('sim/player.js')
    parts.append(cut(player,'function registerSimulator(', "const simulator=$('sim')"))
    parts.append(cut(player,'function closeEngine(','function simulatorModule('))
    parts.append('async function simulatorModule(){return SZ;}')
    engine_code=cut(player,'async function startEngine(','function createKeys(')
    parts.append(patches(engine_code,'else onFrame(data);','else {if(data.duration)sim.duration=data.duration;onFrame(data);}'))
    parts.append(cut(code,'const songBytes=','async function task('))
    imports=cut(code,'function downloadSong(s)','async function installSong(')
    opening=cut(imports,'function openScore(text){',"$('import').onclick")
    shared=patches(opening,'function openScore(text){','function openScore(text,shared=false){')
    shared=patches(shared,'Score.entries(Score.fromLink(text),','Score.entries(shared?text:Score.fromLink(text),')
    shared=patches(shared,'studio.select(first,true);','studio.select(first,!shared);if(shared){notice();return first;}')
    shared=patches(shared,'}catch(e){notice(errorText(e),true);','}catch(e){if(shared)throw e;notice(errorText(e),true);')
    parts.append(imports.replace(opening,shared).replace('尚未写入设备。','不会写入设备。').replace('已将链接中的乐谱打开为草稿。点击“试听”即可播放，不会写入设备。','已打开乐谱。点「试听」听一遍。'))
    parts.append((base/'editor.js').read_text())
    js='\n'.join(parts)
    js=js.replace('document.activeElement','root.activeElement')
    return 'function studioArt(){return '+inline(images)+'}\n'+'''function mountStudio(host,loadPanel){
 "use strict";
 const root=host.attachShadow({mode:"open"})
 root.innerHTML='''+inline('<style>'+css+'</style>'+template)+''';
 const catalogData={...'''+inline(scores)+''',models:lib.models,panel:lib.panel,engine:lib.engine,hant:lib.hant,firmware:[]};
 '''+js+'\n}\n'
def lesson(lang):
    article=src('sound/'+('en' if lang=='en' else 'zh-Hans')+'.html.in').replace('@@art@@',src('sound/instruments.svg')).replace('@@keyboard@@',src('sound/keyboard.html.in'))
    article=article.replace('丝竹声音引擎','丝竹声音合成引擎').replace('合成器原理说明','合成原理')
    article=article.replace('丝竹（SiZhu）是 <span class="deviceName">M-VAVE FM-1</span> 合成器的开源固件。我们以它的声音合成系统为例，跟着一个音符从琴键走到扬声器。','丝竹和流觞共用丝竹声音合成引擎。以 <span class="deviceName">M-VAVE FM-1</span> 为例，跟着一个音符从琴键走到扬声器。')
    if lang=='zh-Hant':
        import hant
        tc=hant.load(web/'sound/traditional.tsv')
        article=hant.HAN.sub(lambda m: tc.get(m[0],m[0]),article)
    for family in ('bowed','winds'):
        image=web/'media'/(family+'.svg')
        article=patches(article,'href="/media/'+image.name+'"','href="data:image/svg+xml;base64,'+data(image)+'"')
    article=article.replace('href="/','href="https://sizhu.org/')
    assert 'href="https://sizhu.org/media/' not in article
    css=src('sound/guide.css')+'\n'+(base/'lesson.css').read_text()
    source=src('sound/guide.js').split('const dspUrl=')[0].rstrip()
    assert source.endswith('}')
    source=source[:-1].replace('document.getElementById','root.getElementById').replace('document.querySelector','root.querySelector')
    source=patches(source,"JSON.parse($('sounds').textContent)",src('sound/traces.json').strip())
    return '''function mountLesson(host,goTo){
 const root=host.attachShadow({mode:"open"})
 root.innerHTML='''+inline('<style>'+css+'</style><div id="journey" lang="zh-Hans">'+article+'</div>')+''';
 '''+source+'''
 const anchors=all('a[href^="#"]')
 for(const a of all('a[href^="https:"]')){
    a.target="_blank";a.rel="noopener noreferrer"
 }
 for(const a of anchors){
    const id=a.getAttribute("href").slice(1)
    if(!$(id))continue
    a.href="#sound-"+id
    a.onclick=ev=>{
      if(ev.altKey||ev.metaKey||ev.ctrlKey||ev.shiftKey)return
      ev.preventDefault()
      goTo(id)
    }
 }
 return {
   stop(){move(false);stopAudio()},
   open(id){drawAll();if(id&&$(id))$(id).scrollIntoView({block:"start"})}
 }
 }
 return startSoundGuide(new WebAssembly.Module(bytes("'''+data(web/'build/sound/lesson.wasm')+'''")))
}
'''
def demos():
    """Use the guide's firmware event scheduler inside the shared FM-1 panel."""
    scenes=json.loads(src('demo.json'))['scenes']
    assert [s['id'] for s in scenes]==['erhu','zheng','dizi','qin','opera','ensemble','space']
    def chinese(obj):
        if isinstance(obj,dict):
            if 'zh' in obj:return obj.get('en',obj['zh']) if english else obj['zh']
            return {k:chinese(v) for k,v in obj.items()}
        if isinstance(obj,list):return [chinese(v) for v in obj]
        return obj
    for scene in scenes:
        # The panel reads held keys from the engine. The standalone drawing also
        # has finger positions, which are not needed by the clickable keys.
        scene.pop('notes')
        scene.pop('leg')
        assert all(a[0]<=b[0] for a,b in zip(scene['ev'],scene['ev'][1:]))
    english=True
    en=inline(chinese(scenes))
    english=False
    upstream=src('demo.js')
    scheduler=cut(upstream,'    boot(){','    load(scene)')+cut(upstream,'    apply(e){','    post(screen)')
    return '''
// SPDX-License-Identifier: GPL-3.0-only
// SiZhu's original web/demo.js firmware commands and sample-accurate renderer.
function jadeScenes(){return siteLocale==='en'?'''+en+''':''' +inline(chinese(scenes))+'''}
function jadeVoice(module,scene,seed){
  const sampleRate=44100
  class Voice {
    constructor(){
      this.module=module;this.seed=seed;this.scene=scene;
      this.end=Math.round(scene.dur*sampleRate);this.boot()
    }
'''+scheduler+'''
  }
  return new Voice()
}
'''

def extras(scores):
    contents=demos()+studio(scores)+"""
function mountLesson(host,goTo){
 const fn=siteLocale==='en'?lessonEnglish:siteLocale==='zh-Hant'?lessonTraditional:lessonChinese
 return fn(host,goTo)
}
"""
    # Each article uses the same digital signal processor.
    for name,variant in (('English','en'),('Traditional','zh-Hant'),('Chinese','zh-Hans')):
        result=lesson(variant).replace('function mountLesson(','function lesson'+name+'(')
        result=result.replace('lang="zh-Hans"','lang="'+variant+'"',1)
        if variant=='zh-Hant':
            import hant
            tc=hant.load(web/'sound/traditional.tsv')
            result=hant.HAN.sub(lambda m:tc.get(m[0],m[0]),result)
        contents+=result
    blob=data(web/'build/sound/lesson.wasm')
    contents='const lessonWasm="'+blob+'";\n'+contents.replace('"'+blob+'"','lessonWasm')
    assert '</script>' not in contents
    return contents
def artcredits():
    credits=src('credits.js')
    # The same artist list, museum records and source images as the main site.
    works=re.findall(r"\['([0-9.]+)',local\('[^']+','([^']+)'",credits)
    assert len(works)==6
    names=['云山图','巫峡云涛图','鱼石图','墨竹雪图','梅花','闲居秋日·草书']
    wiki=['米友仁','謝時臣','朱耷',None,'汪士慎','祝允明']
    en=['Mi_Youren','Xie_Shichen','Bada_Shanren',None,'Wang_Shishen','Zhu_Yunming']
    files=['mi-youren-1933.220.jpg','scrolls/1968.213.webp','bada-1953.247.jpg','scrolls/2023.161.webp','scrolls/1985.366.webp','scrolls/2025.192-9.webp']
    rows=[]
    for (key,person),name,file,article,en_article in zip(works,names,files,wiki,en,strict=True):
        url='https://www.clevelandart.org/art/'+key
        author=f'<a data-wiki="{article}" data-english="{en_article}" href="https://zh.wikipedia.org/wiki/{article}">{person}</a>' if article else person
        rows.append(f'<div class="artWork"><a href="{url}" aria-label="{name}"><img alt="" loading="lazy" data-scroll="{file}"></a><span>{author}<small><a href="{url}">{name} <i data-i="external"></i></a></small></span></div>')
    return ''.join(rows)

def score_documents():
    """Generate the normal SiZhu reference files with the public score URL."""
    sys.path.insert(0,str(web))
    import llm
    rules=(base/'score-link.md').read_text().strip()
    for name,data_bytes in llm.site_files().items():
        txt=data_bytes.decode()
        txt=txt.replace('https://sizhu.org/#score=', 'https://sizhu.org/s#')
        txt=txt.replace('the address of the site, then `#score=`, then', '`https://sizhu.org/s#` followed by')
        txt=txt.replace('`#score=`','`https://sizhu.org/s#`')
        txt=txt.replace('opens the music in Studio.', 'opens a compact player. Select 进入编曲 to edit the score in Studio.')
        txt=txt.replace('to click **Play** in Studio. Studio does not start to play without a click.', 'to press **Play**. Playback starts with a tap. Select 进入编曲 to keep listening in Studio.')
        txt=txt.replace('The person opens the link.', 'The link opens a compact player. Select 进入编曲 to open the same draft in Studio.')
        txt=txt.replace('[Open in Studio]','[Listen to the score]').replace('[Open Mo Li Hua in Studio]','[Listen to Mo Li Hua]')
        txt=txt.replace('Put the fields after `https://sizhu.org/s#` with `&` between them. This link holds the score above.',rules)
        txt=txt.replace('A link has `https://sizhu.org/s#` followed by the fields with `&` between them. This link holds the score at the top of this page.',
                        'Use `https://sizhu.org/s?t=TITLE&i=IDS#SCORE` as described in [llms.txt](https://sizhu.org/llms.txt). Before the fragment, `t` is the percent-encoded title and `i` lists the numeric instrument IDs. After `#`, join compact score fields with `&` and use one `t` per track. This example uses the score above.')
        txt=txt.replace('https://sizhu.org/s#name=MO_LI_HUA&title=Mo_Li_Hua&',
                        'https://sizhu.org/s?t=Mo%20Li%20Hua&i=2,16#name=MO_LI_HUA&')
        txt=txt.replace('`name=` and `title=` use `_` for a space, and only letters, digits and `_`.',
                        'Separate fields with `&`. Optional `name=` is the ASCII device name. Use `_` for a space in that field.')
        txt=txt.replace('| `title=Mo_Li_Hua` | The title in Studio. Write `_` for a space |\n','')
        txt=txt.replace('in `name` and `title`.', 'in the device `name` field.')
        txt=txt.replace('put the complete JSON after `https://sizhu.org/s#`','put the complete JSON after `#` in the same URL')
        txt=txt.replace('Put the score in the address after `https://sizhu.org/s#`.', 'Use the public title and instrument IDs followed by the score fragment.')
        if name in ('llms.txt','llms-full.txt'):
            assert rules in txt and '?t=Mo%20Li%20Hua&i=2,16#' in txt
        assert '#score=' not in txt and '@@instruments@@' not in txt
        yield name,txt.encode()
