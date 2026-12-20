// SPDX-License-Identifier: AGPL-3.0-only
const assert = require('node:assert/strict');

// Exercise the published controls and inspect the audio sent to Web Audio.
module.exports = async function soundGuide(browser, base) {
  const page = await browser.newPage({viewport:{width:1280,height:900}, reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  page.setDefaultTimeout(7000);
  await page.addInitScript(()=>{
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args){
      window.lastAudio = this.buffer;
      return start.apply(this,args);
    };
  });
  async function play(selector, channels=1){
    await page.evaluate(()=>{window.lastAudio=null;});
    await page.click(selector);
    await page.waitForFunction(()=>window.lastAudio);
    const result = await page.evaluate(()=>{
      const b=window.lastAudio;
      return [b.sampleRate,b.numberOfChannels,...Array.from({length:b.numberOfChannels},(_,i)=>{
        const a=b.getChannelData(i);
        return a.every(Number.isFinite) && a.some(v=>Math.abs(v)>0.00001);
      })];
    });
    assert.deepEqual(result,[44100,channels,...Array(channels).fill(true)],selector);
    await page.keyboard.press('Escape');
  }
  const wave = id=>page.locator(id).evaluate(c=>c.toDataURL());
  try {
    await page.goto(new URL('/sound/',base).href);
    await page.waitForSelector('#engineStatus[hidden]',{state:'attached'});
    assert.equal(await page.locator('.chapterNav a').count(),10);
    assert.equal(await page.locator('header nav a').count(),5);
    assert.equal(await page.locator('link[href*="/assets/site-"]').count(),0);
    for(const slot of [0,1,2,3]){
      await page.click('[data-slot="'+slot+'"]');
      for(const note of [81,69]){
        await page.click('[data-note="'+note+'"]');
        assert.equal(await page.innerText('.pitchInfo strong'),note===69?'A4 · 440 Hz':'A5 · 880 Hz');
        assert.equal(await page.getAttribute('#ledger','visibility'),note===81?'visible':'hidden');
        await play('#hear');
        assert.equal(await page.evaluate(()=>window.lastAudio.length),88200);
        assert.match(await page.innerText('#hCount'),slot===3?(note===69?/\/ 12/:/\/ 7/):note===69?/\/ 50/:/\/ 25/);
      }
    }
    assert.ok(await page.isHidden('#vib'));
    assert.match(await page.innerText('[for=synthTone]'),/CUT/);
    assert.match(await page.innerText('#row4'),/1,764.6/);
    await page.locator('#stretch').press('Home');
    assert.match(await page.innerText('#row4'),/1,760 Hz/);
    await page.selectOption('#hGroup','6');
    await play('[data-solo="14"]');
    await page.click('[data-preset="1"]');
    const pulse=await wave('#beats');
    await play('#hearMix');
    const samples=()=>page.evaluate(()=>Array.from(window.lastAudio.getChannelData(0).slice(22050,22150)));
    const threeStrings=await samples();
    await page.selectOption('#unison','1');
    assert.ok(await page.isDisabled('#detune'));
    assert.notEqual(await wave('#beats'),pulse);
    await play('#hearMix');
    assert.notDeepEqual(await samples(),threeStrings);
    await page.click('#resetPiano');
    assert.equal(await page.inputValue('#unison'),'3');
    await page.locator('#detune').press('End');
    assert.notEqual(await wave('#beats'),pulse);
    await page.click('#resetPiano');
    await page.selectOption('#track1','3');
    await page.selectOption('#track2','0');
    await page.click('[data-key="nine"]');
    assert.match(await page.innerText('#voiceBudget'),/8 \/ 8/);
    assert.equal(await page.locator('.keys .taken').count(),1);
    await page.click('#noteMode');
    await play('#flatEnv');
    const fundamental=await wave('#sumPlot');
    await page.check('#use2');
    assert.notEqual(await wave('#sumPlot'),fundamental);
    await play('#hearMix');
    await play('[data-solo="2"]');
    await play('#hearDry');
    await page.click('[data-preset="0"]');
    assert.ok(await page.isDisabled('#hearMix'));
    const envelope=await wave('#envPlot');
    await page.locator('#attack').press('End');
    assert.notEqual(await wave('#envPlot'),envelope);
    for(const id of ['playosc','playenv','playfilter','playmod','playband','playmaster','pure']){
      await play('#'+id,['playband','playmaster'].includes(id)?2:1);
    }
    await page.click('[data-bpm="90"]');
    assert.equal(await page.inputValue('#tempo'),'90');
    for(const effect of ['dry','echo','room','chorus']){
      await page.click('[data-fx="'+effect+'"]');
      await play('#fxPlay');
    }
    await page.click('#motion');
    const phase=await page.inputValue('#phase');
    await page.waitForFunction(s=>document.getElementById('phase').value!==s,phase);
    await page.click('#motion');
    await page.click('.chapterNav [href="#harmonics"]');
    for(const lang of ['zh-Hans','zh-Hant','en']){
      const prefix=lang==='en'?'':'/'+lang.toLowerCase();
      await page.click('header [data-lang="'+lang+'"]');
      await page.waitForURL('**'+prefix+'/sound/#harmonics');
      await page.waitForSelector('#engineStatus[hidden]',{state:'attached'});
      assert.equal(await page.getAttribute('html','lang'),lang);
      assert.equal(await page.getAttribute('header .logo','href'),prefix+'/');
      assert.equal(await page.getAttribute('footer [data-sound]','href'),prefix+'/sound/');
      await page.setViewportSize({width:320,height:800});
      await page.click('[data-slot="3"]');
      assert.ok(await page.isVisible('#stretch'));
      assert.match(await page.innerText('.trackName strong'),/Piano|钢琴|鋼琴/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320,lang);
      await play('#hearMix');
      await page.click('[data-slot="1"]');
      assert.ok(await page.isHidden('#stretch'));
      assert.ok(await page.isVisible('#vib'));
      assert.match(await page.innerText('[for=synthTone]'),/TONE/);
    }
    assert.deepEqual(errors,[]);
  } finally {
    await page.close();
  }
};
