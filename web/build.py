"""Build the SiZhu project site for Cloudflare Pages."""
from pathlib import Path
import argparse, base64, hashlib, json, re, subprocess
from zipfile import ZipFile, ZIP_DEFLATED

src = Path(__file__).resolve().parent
root = src.parent
from target import source, target, release_key
from releases import firmware_packages
from liushang import listener_files
from sizhu_identity import release_for_tag
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--local-firmware', nargs='?', const=release_for_tag(target).github_tag,
                    type=release_key, metavar='sizhu-NNNN', help='Bundle a local package (default: simulator version)')
parser.add_argument('--main-commit', metavar='SHA', help='Include the firmware built from this main commit')
args=parser.parse_args()
web = src/'vendor'
# Pages serves l.html at /l. Only the browser receives the take after #.
site=listener_files()
urls={}
def b64(b):
    return base64.b64encode(b).decode()
def digest(b):
    return hashlib.sha256(b).hexdigest()
def asset(key, data, ext):
    path=f'assets/{key}-{digest(data)[:16]}.{ext}'
    site[path]=data
    # Root-absolute: the pages are at more than one folder depth.
    urls[key]='/'+path
def jsonstr(data):
    return json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')

# Direct-ID projects are validated
# against the same registry and original bytes as the firmware release.
import sys
sys.path.insert(0, str(source/'tools'))
import szp1
import sizhu_registry
import readers
import hant
sizhu_registry.validate()
sizhu_registry.check_models()
library=src/'music/library'
songs=json.loads((library/'manifest.json').read_text())
wasm=(src/'sim/fm1.wasm').read_bytes()
assert release_for_tag(target).display.encode() in wasm,'Rebuild the simulator for '+target
asset('simWasm',wasm,'wasm')
panel=json.loads(subprocess.check_output(['node',src/'sim/controls.cjs']))
for i,s in enumerate(songs):
    assert s['engine']==target, 'Recompile and render the library for '+target
    stem=s['stem']
    # jianpu.cn has no HTTPS service. Its score pages are the only plain HTTP references.
    assert s['ref'].startswith(('https://','http://www.jianpu.cn/pu/'))
    # Stable download paths for the project index, cache-busted in the player.
    preview=f'music/{stem}.mp3'
    audio=(library/(stem+'.mp3')).read_bytes()
    if not audio:
        raise ValueError('Empty preview for '+stem)
    site[preview]=audio
    urls['audio'+str(i)]='/'+preview+'?v='+digest(audio)[:16]
    direct=(library/(stem+'.szp1.fun')).read_bytes()
    szp1.validate_project(direct)
    assert digest(direct)==s['szp1Sha']
    site[f'music/{stem}.szp1.fun']=direct
    assert direct[:4]==b'SZP1' and not direct[65] and not direct[67]
    assert len(s['trackIds'])==4 and sizhu_registry.names[s['trackIds'][0]]==s['zhInst']
    for t,uid in enumerate(s['trackIds']):
        assert uid in sizhu_registry.slots and direct[3760+4*t:3764+4*t]==uid.to_bytes(2,'little')*2
        assert direct[182+692*t]==sizhu_registry.engine['engine_id']
    assert 0<s['locks']<s['motion']==direct[2920]<=128
    for k in range(s['motion']):
        place,param,value=direct[2924+3*k:2927+3*k]
        assert (1<<(place>>6)) & direct[2921] and place%64<s['steps']
        if direct[szp1.DIRECT+k//8] & (1<<(k%8)):
            assert (param | value<<8) in sizhu_registry.slots
        else:
            assert (107<=param%128<=113 and value<=127) or (param==128+13 and value<=63)
    s.update(id=i,direct=b64(direct),slot=0)
firmware=[]
for info,raw in firmware_packages(args.local_firmware,args.main_commit):
    asset('fw-'+info['tag'],raw,'fwsc')
    firmware.append(info)
# Never publish drafts, even when repackaging an old local build.
published=json.loads((src/'music/published.json').read_text())
assert len(songs)==len(published)>0
for song,entry in zip(songs,published):
    assert all(song[k]==entry[k] for k in ('stem','title','num','ref','en'))
    if entry['file'].endswith('.szp1.fun'):
        assert digest((src/'music'/entry['file']).read_bytes())==song['szp1Sha'], 'Rebuild the reviewed project'
    if 'previewFor' in entry:
        assert entry['previewFor'] in song['trackIds'][1:], 'Preview instrument missing from ensemble'
        song['previewFor']=entry['previewFor']
    if 'parts' in entry or 'performance' in entry:
        filename=song['stem']+'-full.mp3'
        audio=(library/filename).read_bytes()
        assert audio
        if 'performance' in entry:
            assert entry['file'] in entry['performance'] and 'parts' not in entry
        else:
            assert entry['parts'][0]==song['stem']
        site['music/'+filename]=audio
        urls['full'+str(song['id'])]='/music/'+filename+'?v='+digest(audio)[:16]

def lib(name, symbols):
    code=(web/(name+'.js')).read_text().replace('export ','')
    return 'const {'+symbols+'}=(()=>{\n'+code+'\nreturn {'+symbols+'};})();\n'
js=lib('fm1backup','bkU32,bkR32,bkPack,bkUnpack,bkCrc,bkCheck,bkManifest,captureBackup,BackupConnection')+lib('fm1ota','Updater')+lib('fm1pkg','Package,logicalImage,sha256hex,validateStockPackage')
import llm
models=llm.models()
# MIDI import reads 曲笛 or daruan in a track name as the parent model with its K4 value.
keys={uid:key for key,uid in sizhu_registry.by_key.items()}
variants=[dict(id=parent,k4=k4,zh=sizhu_registry.names[uid],key=keys[uid]) for uid,(parent,k4) in sorted(sizhu_registry.endpoints.items())]
# Every Chinese name the page shows needs a reviewed Traditional form.
hant_table=hant.load()
hant.check(hant_table,[m['zh'] for m in models]+[k for m in models for k in m['knobs']]+
           [s.get(k,'') for s in songs for k in ('title','zhInst')]+[t for s in songs for t in s.get('techniques',[])],'models and projects')
for illustration in (src/'media').glob('*.svg'):
    site['media/'+illustration.name]=illustration.read_bytes()
for filename in ('pipa.webp','sizhu-social.jpg','sound-social.jpg','favicon.png','apple-touch-icon.png','sizhu-title.woff',
                 'mi-youren-1933.220.jpg','bada-1953.247.jpg'):
    site['media/'+filename]=(src/'media'/filename).read_bytes()
for plate in (src/'media/scrolls').glob('*.webp'):
    site['media/scrolls/'+plate.name]=plate.read_bytes()
site['media/sizhu.gif']=(root/'doc/media/sizhu.gif').read_bytes()
site['media/sizhu.svg']=(source/'assets/sizhu.svg').read_bytes()
# The pages share one script, one data file and one style sheet. The file names carry a hash, so browsers keep them.
catalog=dict(songs=songs,models=models,variants=variants,hant=hant_table,panel=panel,simulator=release_for_tag(target).editor,firmware=firmware,fromRelease=not args.local_firmware,urls=urls,engine=sizhu_registry.engine)
# The guide's live demo: scene scripts for the simulator (web/demo.js), fetched when the guide shows.
asset('demo',(src/'demo.json').read_bytes(),'json')
asset('data',("'use strict';\nconst catalogData="+jsonstr(catalog)+";\n").encode(),'js')
asset('app',("'use strict';\n"+js+(src/'browser-language.js').read_text()+(src/'language.js').read_text()+(src/'views.js').read_text()+(src/'device.js').read_text()+(src/'samples.js').read_text()+(src/'overview.js').read_text()+(src/'controls.js').read_text()+(src/'project.js').read_text()+(src/'score.js').read_text()+(src/'midi.js').read_text()+(src/'live.js').read_text()+(src/'presets.js').read_text()+(src/'advanced.js').read_text()+(src/'paintings.js').read_text()+(src/'visualizer.js').read_text()+(src/'media.js').read_text()+(src/'studio.js').read_text()+(src/'demo.js').read_text()+(src/'credits.js').read_text()+(src/'page.js').read_text()+(src/'sim/player.js').read_text()).encode(),'js')
asset('site',((src/'frame.css').read_text()+(src/'page.css').read_text()+(src/'overview.css').read_text()+(src/'studio.css').read_text()).encode(),'css')
html=(src/'page.html').read_text().replace('@@overview@@',(src/'overview.html').read_text())
for name,value in dict(target=target.upper(),logo=(source/'assets/sizhu.svg').read_text(),css=urls['site'],data=urls['data'],js=urls['app']).items():
    html=html.replace('@@'+name+'@@',value)
# One file for each address of the site, in each language, with the text of that page.
import pages
other_pages=readers.paths
page_files,page_data=pages.files(html,catalog,hant_table,target.upper(),other_pages)
site.update(page_files)
dest=src/'build/pages/index.html'
site.update(readers.files(html,page_data,hant_table,target.upper(),asset,urls))
# /llms.txt and the documents that it links to, for LLM tools that write scores.
site.update(llm.site_files())
site['_headers']=b"""/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Permissions-Policy: midi=(self)
  Link: </llms.txt>; rel="alternate"; type="text/markdown"; title="SiZhu instructions for AI assistants"
/l
  X-Robots-Tag: noindex
/Liushang-source.zip
  Cache-Control: no-cache
/assets/*
  Cache-Control: public, max-age=31536000, immutable
https://:project.pages.dev/*
  X-Robots-Tag: noindex
/llms.txt
  Content-Type: text/plain; charset=utf-8
  Access-Control-Allow-Origin: *
/llms-full.txt
  Content-Type: text/plain; charset=utf-8
  Access-Control-Allow-Origin: *
/doc/*
  Content-Type: text/markdown; charset=utf-8
  Access-Control-Allow-Origin: *
"""
site['agpl.txt']=(root/'LICENSE').read_bytes()
site['license.txt']=(source/'LICENSE').read_bytes()
site['licensing.txt']=(source/'LICENSING.md').read_bytes()
site['attribution.txt']=(source/'LICENSES/ATTRIBUTION-samples-to-SZ48.txt').read_bytes()
for path in (source/'LICENSES').glob('*.txt'):
    site['LICENSES/'+path.name]=path.read_bytes()
pages.check(site,page_data,other_pages)
# Keep device, recovery and existing deep links. The main app takes the three
# home routes and provides distinct metadata for shared scores and performances.
from experience import site_build
subprocess.run(['sh',src/'experience/jade-build.sh'],check=True)
site_build.build(site,asset,urls,catalog,args.main_commit)
for entry in (f'/{prefix}{route}' for prefix in ('', 'zh-hans/', 'zh-hant/', 'en/') for route in ('', 's', 'l')):
    site['_headers']+=(entry+'\n  Cache-Control: no-cache\n').encode()
for entry in ('s','en/s','en/l','zh-hans/s','zh-hans/l','zh-hant/s','zh-hant/l'):
    site['_headers']+=('/'+entry+'\n  X-Robots-Tag: noindex\n').encode()
if max(map(len,site.values()))>25*1024**2 or len(site)>1000:
    raise ValueError('Cloudflare Pages dashboard upload limits exceeded')
dest.parent.mkdir(parents=True,exist_ok=True)
# Only include files produced by this build in either upload method.
for old in dest.parent.rglob('*'):
    if old.is_symlink():
        raise ValueError(f'Unexpected symlink: {old}')
    if old.is_file() and old.relative_to(dest.parent).as_posix() not in site:
        if (old==dest.parent/'fm1-liushang/Liushang-Install.html' and
                old.read_bytes()==site['fm1-liushang/Liushang-Install.bin']):
            old.unlink()
            continue
        if old.parent==dest.parent/'music' and re.fullmatch(r'[0-9]{3}\.(mp3|szp1\.fun)',old.name):
            # Retire generated copies only. Keep any unrecognized local edits safe.
            cached=library/old.name
            if cached.is_file() and old.read_bytes()==cached.read_bytes():
                old.unlink()
                continue
        if old.parent==dest.parent/'assets' and re.fullmatch(r'(experience|concert|scoreplate|wenkai\d+|theme-[0-9]{2}|audio\d+|simWasm|fw-(?:sz\d+|main)|app|data|site|demo|frame|frameJS|sound|soundCSS|soundEngine|soundTC)-[0-9a-f]{16}\.(mp3|wasm|fwsc|js|css|json|jpg|bin)',old.name) and digest(old.read_bytes())[:16]==old.stem.split('-')[-1]:
            old.unlink()
            continue
        raise ValueError(f'Unexpected file in generated site: {old}. Move it before deploying.')
archive=dest.parent.with_name('fm1-sizhu-pages.zip')
with ZipFile(archive,'w',ZIP_DEFLATED) as z:
    for name,data in site.items():
        path=dest.parent/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(data)
        z.writestr(name,data)
print(archive,len(site),'files')
print(dest,len(songs),'projects',len(firmware),'builds',dest.stat().st_size,'bytes')
