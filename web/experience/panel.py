# SPDX-License-Identifier: AGPL-3.0-only
"""Build the shared player directly from the pinned device simulator."""
from pathlib import Path
import json,re
from base64 import b64encode
import authoring
base=Path(__file__).resolve().parent
web=base.parent
def b64(file):return b64encode(file.read_bytes()).decode()
def js(obj):return authoring.inline(obj)
def river_meta(screen,constants):
 core=(river/'firmware/river.c').read_text()
 opts=core.split('static const LS_Options *ls_options')[1].split('return bank')[0]
 groups={k:[int(x) for x in nums.split(',')] for k,nums in re.findall(r'(\w+)=\{\d+,\{([\d,]+)\}\}',opts)}
 bank=[groups[k] for k in re.findall(r'&(\w+)',opts.split('bank[3][4]=')[1])]
 names=dict(re.findall(r'\[(\d+)\]="([^"]+)"',screen.split('ls_instruments[54]={')[1].split('};')[0]))
 def strings(key):return re.findall(r'"([^"]+)"',screen.split('ls_'+key+'[]={')[1].split('};')[0])
 def nums(src,key):return list(map(int,re.search(key+r'\[\d+\]=\{([0-9,]+)\}',src)[1].split(',')))
 s=dict(modes=strings('modes'),styles=strings('styles'),knobs=strings('labels'),amb=strings('amb'),stages=strings('stages'),cuts=nums(constants,'ls_cut'),white=nums(core,'ls_white'),black=nums(core,'ls_black'),instruments=names,options=[bank[i:i+4] for i in range(0,len(bank),4)])
 assert len(s['modes'])==3
 assert len(bank)==4*len(s['styles']) and all(str(i) in names for part in bank for i in part)
 assert len(s['cuts'])==len(s['stages'])+1 and len(s['knobs'])==4 and len(s['white'])==16
 return s
def sources(catalog,packages):
 codec='const catalogData='+js(catalog)+', models=catalogData.models;\n'
 for file in ('browser-language','language','device','controls','project','score'):
  s=(web/(file+'.js')).read_text()
  if file=='device':s=s.split('function firmwareFormat')[0]
  codec+=s+'\n'
 codec+='setLanguage("zh-Hans");return {models,Score,techniqueIds,hant:catalogData.hant,panel:catalogData.panel,engine:catalogData.engine};'
 wasm=b64(river/'.build/panel.wasm')
 parts=(river/'sim/panel.js').read_text().replace('再演绎','重新演绎')
 controls="const riverLabels=(()=>{"+parts[parts.index('const turns='):parts.index('const titles=')]+parts[parts.index('const turnsEn='):parts.index('let english')]+parts[parts.index('const blacks='):parts.index('const keys=')]+"return {turns,actions,turnsEn,actionsEn,blacks,blacksEn}})();"
 decode=(river/'sim/listen.js').read_text().split('const broken=')[1].split('function setPlaying')[0]
 audio=(river/'sim/audio.js').read_text().split('if(typeof AudioWorkletProcessor')[0]
 # Give the FM-1 panel the existing player, including the exact transport and
 # oscillator state. Its own local slot bank is separate from the shared take.
 restore=authoring.cut(audio,' if(Array.isArray(book)',' if(take){')
 audio=authoring.patches(audio,restore,' function restoreSlots(book){\n'+restore+' }\n restoreSlots(book)\n')
 audio=authoring.patches(audio,'return {frame,input,block}', '''return {frame,input,block,device:s,
  attachPanel(draw,slots){
   send=draw;take=null
   restoreSlots(slots)
   revision=s.status(42);countdown=0
  }
 }''')
 screen=(river/'firmware/screen.c').read_text()
 titles='['+screen.split('ls_titles[]={')[1].split('};')[0]+']'
 constants=(river/'.build/score.h').read_text()
 palette=constants.split('ls_default[]={')[1].split('};')[0]
 studio=(web/'sim/player.js').read_text().split('function registerSimulator')[0]
 return 'const installData='+js(packages)+';\nconst riverUI='+js(river_meta(screen,constants))+';\nconst lib=(()=>{'+codec+'})();\nconst ls64='+js(wasm)+', sz64='+js(b64(web/'build/sim/jade.wasm'))+', titles='+titles+',palettes=['+palette+'];\nconst broken='+decode+audio+studio+controls
