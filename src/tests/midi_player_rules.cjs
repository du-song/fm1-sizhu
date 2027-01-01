// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Song Du
// The MIDI file player's instrument choice (firmware/src/midi_player.c mp_pick) against Studio's own (web/midi.js
// measure, match and build's K4). tests/ui_test.c (the USB STICK build) writes the cases: each a part's notes, its
// program (-1 none) and its order among the guesses, and the model and K4 (-1 none) the firmware chose.
//   node tests/midi_player_rules.cjs build/mp_pick_cases.txt
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const index = fs.readFileSync(path.join(__dirname, '..', 'firmware', 'src', 'sizhu_index.h'), 'utf8');
const ids = index.match(/sz_ids\[\]\s*=\s*\{([^}]*)\}/)[1].replace(/#[^\n]*/g, '').split(',').map(Number);
// The registry's names are left out: no part has a name here (the firmware reads none).
const models = ids.map(id => ({id, zh: '', en: '', key: 'inst-' + id}));
const source = fs.readFileSync(path.join(root, 'web', 'midi.js'), 'utf8');
const exported = 'return {is,parse,plan,lost,build,gmNames,grids};';
if (!source.includes(exported)) throw new Error('web/midi.js: its exports changed; update this test');
const Midi = new Function('models', 'catalogData', 'toHant',
  source.replace(exported, 'return {is,parse,plan,lost,build,gmNames,grids,measure,match,sizes};') + '\nreturn Midi;')(
  models, {variants: []}, s => s);

const lines = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n');
let bad = 0;
for (const line of lines) {
  const [input, output] = line.split(' -> ');
  const [order, program, ppq, ...notes] = input.split(' ');
  const part = {program: +program < 0 ? null : +program, hint: '', drums: false,
    notes: notes.map(n => { const [tick, pitch] = n.split(':').map(Number); return {tick, pitch}; })};
  Midi.measure(part, +ppq);
  const m = Midi.match(part, +order);
  const k4 = m.k4 != null ? m.k4 : Midi.sizes[m.id] ? (part.median < Midi.sizes[m.id] ? 127 : 0) : -1;
  const want = `${m.id} ${k4}`;
  if (want !== output) {
    if (bad++ < 10) console.log(`FAIL ${input}: firmware ${output}, Studio ${want}`);
  }
}
console.log(`midi_player_rules: ${lines.length} cases, ${bad ? bad + ' differ' : 'the firmware chooses as Studio'}`);
process.exit(bad ? 1 : 0);
