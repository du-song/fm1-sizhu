# SPDX-License-Identifier: AGPL-3.0-only
"""Assemble three public entry points and one shared player for Pages."""
from base64 import b64encode
from html import escape
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import hashlib,json,re,subprocess,sys
root=Path(__file__).resolve().parent
web=root.parent
sys.path.insert(0,str(root))
import authoring, guides, panel, liushang
from authoring import inline
origin='https://sizhu.org'
routes={
 '':('home','丝竹与流觞 · SiZhu & LiuShang','中国传统乐器的 54 种音色。在线试奏、编曲、聆听即兴合奏，探索两款 FM-1 固件。','Play 54 instrument sounds, arrange music and explore two FM-1 instruments for Chinese music.','絲竹與流觴 · SiZhu & LiuShang','中國傳統樂器的 54 種音色。線上試奏、編曲、聆聽即興合奏，探索兩款 FM-1 韌體。','SiZhu & LiuShang · Chinese instruments'),
 's':('score','丝竹 · 乐谱试听与编曲','打开分享的乐谱，试听丝竹音色，进入四轨编曲。','Hear a shared score and open it in the four-track SiZhu editor.','絲竹 · 樂譜試聽與編曲','開啟分享的樂譜，試聽絲竹音色，進入四軌編曲。','SiZhu · Listen to a score & compose'),
 'l':('listen','流觞 · 即兴合奏','聆听这一版流觞即兴合奏，跟弹、调整织体与配器，分享给朋友。','Listen to a LiuShang performance, play along and change the ensemble.','流觴 · 即興合奏','聆聽這一版流觴即興合奏，跟彈、調整織體與配器，分享給朋友。','LiuShang · Improvised Ensemble')
}
def read(path):return (root/path).read_text()
def head(route,lang,css,card):
    key,cn,desc,en,tw,td,et=routes[route]
    paths={'en':'/en/','zh-Hans':'/zh-hans/','zh-Hant':'/zh-hant/'}
    locale={'en':'en_US','zh-Hans':'zh_CN','zh-Hant':'zh_TW'}
    suffix=route if route else ''
    canonical=origin+(paths[lang] if lang else '/')+suffix
    title,info=(et,en) if lang=='en' else (tw,td) if lang=='zh-Hant' else (cn,desc)
    alternate=''.join(f'<link rel="alternate" hreflang="{l}" href="{origin}{p}{suffix}">' for l,p in paths.items())
    pic=origin+card
    alt={'home':'丝竹 · SiZhu · 中国传统乐器与声音合成','score':'丝竹乐谱 · SiZhu Score Editor','listen':'流觞即兴 · Generated with LiuShang'}[key]
    title,info=escape(title),escape(info)
    return f"""<title>{title}</title>
<meta name="description" content="{info}">
<link rel="canonical" href="{canonical}">{alternate}
<link rel="alternate" hreflang="x-default" href="{origin}/{suffix}">
<link rel="alternate" type="text/markdown" href="/llms.txt" title="SiZhu AI">
<link rel="icon" href="/media/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/media/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="丝竹与流觞 · SiZhu &amp; LiuShang">
<meta property="og:locale" content="{locale[lang or 'zh-Hans']}">
<meta property="og:url" content="{canonical}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{info}">
<meta property="og:image" content="{pic}">
<meta property="og:image:secure_url" content="{pic}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{info}">
<meta name="twitter:image" content="{pic}">
<meta name="twitter:image:alt" content="{alt}">
<link rel="stylesheet" href="{css}">"""

def convert_hant(material):
    import hant
    runs=sorted(set(hant.HAN.findall(material)))
    traditional=subprocess.run(['opencc','-c','s2twp.json'],input='\n'.join(runs)+'\n',text=True,capture_output=True,check=True).stdout.splitlines()
    mapping=dict(zip(runs,traditional,strict=True))
    mapping.update(hant.load())
    mapping.update({'丝竹':'絲竹','流觞':'流觴','固件':'韌體','安装':'安裝','安装固件':'安裝韌體','模拟器':'模擬器','即兴':'即興','编曲':'編曲','扫码播放':'掃碼播放','切换主题':'切換主題','重新演绎':'重新演繹','项目':'專案','音色列表':'音色列表','编曲室':'編曲','试听':'試聽','保存':'儲存','用':'用'})
    return {k:v for k,v in mapping.items() if k!=v}

def translations(screen,models):
    result=json.loads(read('english.json'))
    for key in ('titles','styles','stages','modes','amb','labels'):
        def field(s):
            m=re.search(r'ls_'+s+r'\[\]=\{([^}]+)\}',screen)
            return re.findall(r'"([^"]*)"',m[1]) if m else []
        for cn,en in zip(field(key),field(key+'_en')):result.setdefault(cn,en)
    for item in models:result.setdefault(item['zh'],item['en'])
    for name,word in re.findall(r"'([^']+)':'([^']+)'",(web/'language.js').read_text().split('const techniqueNames={')[1].split('};')[0]):
        result.setdefault(name,word)
    return result

def build(site,asset,urls,catalog,main):
    with TemporaryDirectory(dir=web/'build') as td:
        data=Path(td)
        with ZipFile(liushang.DIRECTORY/'Liushang-source.zip') as z:
            for k in z.namelist():
                if k.startswith(('firmware/','sim/','docs/')):z.extract(k,data)
        (data/'.build').mkdir()
        for k in ['panel.wasm','score.h']:(data/'.build'/k).write_bytes((liushang.DIRECTORY/k).read_bytes())
        panel.river=guides.river=data
        guides.voices=catalog['models']
        render(site,asset,urls,catalog,main,data)
def render(site,asset,urls,catalog,main,data):
    screen=(data/'firmware/screen.c').read_text()
    meta=panel.river_meta(screen,(data/'.build/score.h').read_text())
    firmware=[]
    for item in catalog['firmware']:
        if item['tag']=='main':continue
        path=urls['fw-'+item['tag']]
        release=item['url'].split('/download/')[-1].split('/')[0]
        firmware.append(dict(item,url=path,notes='https://github.com/du-song/fm1-sizhu/releases/tag/'+release))
    filename='liushang-ls09.fwsc'
    package=site['fm1-liushang/'+filename]
    # This self-contained installer must reach disk byte for byte. HTML pages
    # can acquire an analytics script in transit, so serve a named attachment.
    installer='fm1-liushang/Liushang-Install'
    site[installer+'.bin']=site.pop(installer+'.html')
    assert hashlib.sha256(site[installer+'.bin']).hexdigest()==liushang.manifest['files']['Liushang-Install.html']
    site['_headers']+=f"""
/{installer}.bin
  Content-Disposition: attachment; filename="Liushang-Install.html"
  Content-Type: application/octet-stream
  Cache-Control: no-cache, no-transform
""".encode()
    site['_redirects']=site.get('_redirects',b'')+f"""
/{installer}.html /{installer}.bin 302
/{installer} /{installer}.bin 302
""".encode()
    packs=dict(sz=firmware,ls=[dict(tag='ls09',url='/fm1-liushang/'+filename,sha=hashlib.sha256(package).hexdigest(),size=len(package),filename=filename,notes='#guide-l')],tool='/fm1-liushang/Liushang-Install.bin')
    assert firmware
    controls={k:catalog[k] for k in ('models','engine','panel','hant')}
    core=panel.sources(controls,packs)
    editor={k:catalog[k] for k in ('songs','simulator','variants')}
    extra=authoring.extras(editor)
    articles=guides.manuals(meta)
    english=guides.manuals(meta,True)
    for path in (data/'docs').glob('*.png'):site['media/liu-'+path.name]=path.read_bytes()
    css='\n'.join(read(f+'.css') for f in ('preview','jade','install','listen','guide','mini','integration','locales'))
    template=read('preview.in')
    scripts='\n'.join(read(f+'.js') for f in ('preview','install','listen','export','jade','mini'))
    translations_en=translations(screen,catalog['models'])
    loc='''<label class="locale"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3C6.5 7 6.5 17 12 21C17.5 17 17.5 7 12 3Z"/></svg><select aria-label="语言 / Language"><option value="zh-Hans">简体中文</option><option value="zh-Hant">繁體中文</option><option value="en">English</option></select></label>'''
    items={'about':read('about.in'),'locale':loc,'credits':read('credits.in').replace('@@artcredits@@',authoring.artcredits()),
           'szrevision':main or 'main','lsrevision':liushang.manifest['commit'],
           'modes':''.join('<option value="'+str(i)+'"'+(' selected' if i==1 else '')+'>'+escape(meta['modes'][i])+'</option>' for i in (1,2,0)),
           'logo':(web.parent/'src/assets/sizhu.svg').read_text(),'manuals':'<div id="books">'+articles+'</div>',
           'encoder':panel.b64(liushang.DIRECTORY/'lame.min.js'),'brush':panel.b64(root/'brush.woff'),'titleTC':panel.b64(root/'title-tc.woff'),
           'bamboo':panel.b64(web/'media/scrolls/2023.161.webp'),'boat':panel.b64(web/'media/scrolls/1968.213.webp')}
    for key in ['strings','bowed','winds','percussion']:items[key]=panel.b64(web/('media/'+key+'.svg'))
    for key,value in items.items():
        marker='@@'+key+'@@'
        template=template.replace(marker,value)
        scripts=scripts.replace(marker,value)
        css=css.replace(marker,value)
    language_data=convert_hant(template+scripts+core+read('editor.js')+extra+' '.join(translations_en))
    setup='const siteEnglish='+inline(translations_en)+', siteTraditional='+inline(language_data)+', englishBooks='+inline(english)+';\n'
    js=';\n'.join([setup,(web/'browser-language.js').read_text(),read('locales.js'),core,extra,scripts])
    assert not re.search(r'@@[a-zA-Z0-9]+@@',js+css)
    assert all(phrase in translations_en for phrase in ('模拟器','安装','使用手册','编曲','即兴','扫码播放','重新演绎','切换主题'))
    asset('experience',js.encode(),'js')
    for file,key in [('2023.161','bamboo'),('1968.213','boat')]:
        css=css.replace('data:image/webp;base64,'+items[key],'/media/scrolls/'+file+'.webp')
    asset('concert',css.encode(),'css')
    for route,(name,*_) in routes.items():
        card='media/share-'+name+'.jpg'
        raw=(root/'cards'/f'{name}.jpg').read_bytes()
        from PIL import Image
        from io import BytesIO
        with Image.open(BytesIO(raw)) as image:
            assert image.format=='JPEG' and image.size==(1200,630)
        site[card]=raw
        for prefix,lang in [('',None),('en/','en'),('zh-hans/','zh-Hans'),('zh-hant/','zh-Hant')]:
            meta=head(route,lang,urls['concert'],'/'+card+'?v='+hashlib.sha256(raw).hexdigest()[:10])
            html=template.replace('@@head@@',meta).replace('@@script@@',urls['experience']).replace('@@lang@@',lang or 'zh-Hans')
            assert '@@' not in html and '第二版预览' not in html and '本地预览' not in html
            site[prefix+(route or 'index')+'.html']=html.encode()
    # Render social metadata at the edge, never a distinct asset per seed.
    themes={}
    names=re.findall(r'"([^"]+)"',screen.split('ls_titles[]={')[1].split('};')[0])
    assert len(names)==14
    # Reject mixed-font display headings when new firmware introduces a theme.
    from fontTools.ttLib import TTFont
    for font,labels in [('brush.woff',names+['丝竹','流觞']),
                        ('title-tc.woff',[language_data.get(n,n) for n in names]+['絲竹','流觴'])]:
        with TTFont(root/font) as face:
            missing=set(''.join(labels))-set(map(chr,face.getBestCmap()))
            assert not missing,(font,sorted(missing))
    for i,cn in enumerate(names):
        code=f'{i:02}'
        name='theme-'+code
        raw=(root/'cards'/f'{name}.jpg').read_bytes()
        with Image.open(BytesIO(raw)) as image:
            assert image.format=='JPEG' and image.size==(1200,630)
        asset(name,raw,'jpg')
        themes[code]=dict(cn=cn,en=translations_en[cn],tw=language_data.get(cn,cn),image=origin+urls[name])
    assert len({t['image'].split('-')[-1] for t in themes.values()})==len(themes)
    import score_fonts
    labels=json.loads(read('cards/score-labels.json'))
    assert set(labels)=={'dot'}|{str(model['id']) for model in catalog['models']}
    asset('scoreplate',(root/'cards/score-template.bin').read_bytes(),'bin')
    font,coverage=score_fonts.bake(asset,urls)
    site['media/OFL-LXGWWenKaiTC.txt']=(root/'OFL-LXGWWenKaiTC.txt').read_bytes()
    cards=dict(labels=labels,plate=urls['scoreplate'],font=font,coverage=coverage)
    code=read('score-card.js')
    cards['version']=hashlib.sha256((code+inline(cards)).encode()).hexdigest()[:12]
    worker=code.replace('/*@@cards@@*/{}',inline(cards))+'\n'+read('theme-worker.js').replace('/*@@themes@@*/{}',inline(themes))
    site['_worker.js']=worker.encode()
    paths=[f'/{prefix}{k}' for prefix in ('','en/','zh-hans/','zh-hant/') for k in ('l','s')]
    site['_routes.json']=inline(dict(version=1,include=paths+['/og/s/*'],exclude=[])).encode()
    for removed in ('下载本版流觞','克利夫兰艺术博物馆','部分曲目和编曲'):
        assert removed not in items['credits']
    assert '<h2>其他</h2><p>项目研发过程中使用了 AI 工具。</p>' in items['credits']
    assert len({hashlib.sha256(site['media/share-'+n[0]+'.jpg']).hexdigest() for n in routes.values()})==3
    for path,raw in authoring.score_documents():site[path]=raw
    assert b'https://sizhu.org/s?t=TITLE&i=IDS#SCORE' in site['llms.txt']
    assert b'https://sizhu.org/s#' in site['llms.txt']
    print('Unified site: 3 entry points, 3 languages, 3 entry cards, 14 theme cards,',len(editor['songs']),'projects')
