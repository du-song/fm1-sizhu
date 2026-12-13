// SPDX-License-Identifier: AGPL-3.0-only
// Play one pass through a reviewed project on the site's virtual FM-1.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const [file, output, channel] = process.argv.slice(2);
const project = fs.readFileSync(file);
const wasm = new WebAssembly.Module(fs.readFileSync(__dirname+'/../sim/fm1.wasm'));
const ex = new WebAssembly.Instance(wasm, {wasi_snapshot_preview1:{
  random_get(ptr,n){new Uint8Array(ex.memory.buffer,ptr,n).fill(42);return 0;}
}}).exports;
ex._initialize();
const mem = ex.memory.buffer;
new Uint8Array(mem,ex.sim_bytes(),3840).set(project);
assert.equal(ex.sim_init(),44100);
const steps = project[97]-64, division = project[98]-64;
assert.ok(division===0 || division===1);
const frames = (Math.floor(60*44100/ex.sim_tempo(0))>>division)*steps;
const left = new Float32Array(mem,ex.web_out_l(),1024);
const right = new Float32Array(mem,ex.web_out_r(),1024);
const mono = new Float32Array(frames);
const seen = new Set();
for(let i=0;i<frames;i+=1024){
  ex.web_render(1024);
  for(let j=0;j<Math.min(1024,frames-i);j++)mono[i+j]=channel==="left" ? left[j] : (left[j]+right[j])/2;
  seen.add(ex.sim_step());
}
assert.equal(seen.size,steps);
fs.writeFileSync(output,Buffer.from(mono.buffer));
