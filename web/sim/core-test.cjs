// SPDX-License-Identifier: GPL-3.0-only
// Exercise the shared runtime without loading either website's DOM.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({WebAssembly});
vm.runInContext(fs.readFileSync(__dirname+'/core.js','utf8'),context);
const options={module:new WebAssembly.Module(fs.readFileSync(__dirname+'/fm1.wasm')),
  project:new Uint8Array(3840),seed:new Uint8Array(64),samples:[]};
const a=context.instantiateFM1(options),b=context.instantiateFM1(options);
assert.notEqual(a.memory,b.memory);
assert.throws(()=>context.instantiateFM1({...options,samples:[{slot:0,bytes:[]}]}),/Invalid sample slot/);
const transport=context.createSiZhuTransport({loadModule:()=>options.module,samplesFor:()=>[]});
assert.equal(typeof transport.startEngine,'function');
const sim={};
transport.closeEngine(sim);
assert(sim.closed);
let processor;
vm.runInNewContext('('+context.registerSimulator+')('+context.instantiateFM1+')',{
  AudioWorkletProcessor:class {},registerProcessor(name,c){assert.equal(name,'sizhu-fm1');processor=c;}
});
assert.equal(typeof processor,'function');
console.log('Isolated FM-1 instances and shared worklet registration OK');
