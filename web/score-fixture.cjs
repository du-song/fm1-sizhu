// SPDX-License-Identifier: GPL-3.0-only
const fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const run=(cmd,args)=>JSON.parse(execFileSync(cmd,args,{maxBuffer:1<<26}));
const catalogData={...run(process.env.PYTHON||'python3',[__dirname+'/instruments.py','--data']),hant:{},
  panel:run(process.execPath,[__dirname+'/sim/controls.cjs'])};
const page={console,TextEncoder,atob,btoa,Intl,catalogData,models:catalogData.models,navigator:{languages:['en']},location:{pathname:'/'},
  document:{querySelectorAll:()=>[]}};
vm.createContext(page);
vm.runInContext(['browser-language','language','device','controls','project','score'].map(f=>fs.readFileSync(__dirname+'/'+f+'.js','utf8')).join('\n')+
  '\n;globalThis.api={Project,Score,projectFormat};',page);
module.exports={...page.api,catalogData};
