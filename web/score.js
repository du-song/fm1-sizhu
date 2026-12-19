// SPDX-License-Identifier: GPL-3.0-only
// SiZhu score v1: a short text score that becomes one SZP1 project.
// doc/SCORE-FORMAT.md is the reference. Change both together.
const Score=(()=>{
  const {base,offset,view}=Project;
  const fail=detail=>{throw Error(local('Invalid score · ','乐谱无效 · ','樂譜無效 · ')+detail);};
  const need=(ok,detail)=>{if(!ok)fail(detail);};
  const index=key=>controls.track.findIndex(d=>d.key===key);
  // A step of two or four bars is of no use in a phrase of 64 steps.
  const divisions=controls.track[index('division')].options.filter(x=>!x.endsWith('BAR'));
  const semitones={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
  const fields=['format','version','name','title','source','bpm','division','bar','tracks','globals','samples'];
  const trackFields=['instrument','engine','preset','sample','parameters','notes','level','pan','gate','velocity','techniques'];
  const is=file=>[].concat(file).some(x=>x?.format==='sizhu-score');
  function int(v,min,max,key){
    need(Number.isInteger(v)&&v>=min&&v<=max,key+' ('+min+'…'+max+')');
    return v;
  }
  function known(obj,names,where){
    need(obj&&typeof obj==='object'&&!Array.isArray(obj),where);
    for(const k of Object.keys(obj))need(names.includes(k),where+': unknown field "'+k+'". Use '+names.join(', '));
  }
  function pitch(text,where){
    const m=/^([A-G])(#|♯|s|b|♭)?(\d)$/.exec(text);
    need(m,where+': "'+text+'" is not a note. Write C4, F#4 or Bb3');
    const n=12*(Number(m[3])+1)+semitones[m[1]]+(!m[2]?0:'b♭'.includes(m[2])?-1:1);
    need(n>=0&&n<=127,where+': "'+text+'" is outside MIDI 0…127');
    return n;
  }
  // One token is one step. Bar lines only help the writer to count.
  function steps(notes,bar,velocity,where){
    need(typeof notes==='string'||(Array.isArray(notes)&&notes.every(x=>typeof x==='string')),where+': notes');
    const bars=[].concat(notes).join(' | ').split('|').map(x=>x.split(/[\s,]+/).filter(Boolean));
    while(bars.length>1&&!bars[0].length)bars.shift();
    while(bars.length>1&&!bars.at(-1).length)bars.pop();
    bars.forEach((tokens,i)=>{
      // A first or last bar can be incomplete: an upbeat, or the end of the phrase.
      // Notes without bar lines are not checked.
      const inner=i>0&&i<bars.length-1;
      need(!bar||bars.length===1||(inner?tokens.length===bar:tokens.length<=bar),
        where+', bar '+(i+1)+': '+tokens.length+' steps, expected '+bar);
    });
    const tokens=bars.flat();
    // With bar lines, a message also gives the place in the bar: that is how the writer counts.
    const places=bars.length>1?bars.flatMap((x,i)=>x.map((_,j)=>' (bar '+(i+1)+', step '+(j+1)+')')):[];
    need(tokens.length>=1&&tokens.length<=64,where+': '+tokens.length+' steps (1…64)');
    const rows=[];
    let sounding=false;
    tokens.forEach((token,i)=>{
      const at=where+', step '+(i+1)+(places[i]||'');
      const row={type:'rest',notes:[],velocity:0,accent:false,slide:false,nudge:0,ratchet:1,chance:100,drumHits:0,drumAccents:0};
      const [head,loud,...more]=token.split('v');
      need(!more.length,at+': "'+token+'"');
      if(head==='0'||head==='.'){
        need(loud===undefined,at+': a rest takes no "v"');
        sounding=false;
      }else if(head==='-'){
        need(sounding,at+': "-" has no note to hold. Write the note again, or 0 for a rest');
        need(loud===undefined,at+': put "v" on the note, not on "-"');
        row.type='tie';
      }else{
        const parts=head.split('+');
        need(parts.length<=4,at+': a step holds 4 notes at most');
        row.type='note';
        row.notes=parts.map(x=>pitch(x,at));
        need(loud===undefined||/^\d{1,3}$/.test(loud),at+': "'+token+'"');
        row.velocity=loud===undefined?velocity:int(Number(loud),1,127,at+': velocity');
        sounding=true;
      }
      rows.push(row);
    });
    return rows;
  }
  // Compact scores may use either a choice label or the stored number.
  function setting(d,value,where){
    if(d.options&&typeof value==='string'){
      const options=d.options.map((opt,i)=>Array.isArray(opt)?opt:[i,opt]);
      const match=options.find(([,name])=>String(name).toLowerCase()===value.toLowerCase());
      need(match,where+': '+d.key+' · '+options.map(([,name])=>name).join(', '));
      return match[0];
    }
    const x=int(value,d.min,d.max,where+': '+d.key);
    if(Array.isArray(d.options?.[0]))need(d.options.some(([v])=>v===x),where+': '+d.key);
    return x;
  }
  function encode(file){
    known(file,fields,'score');
    need(file.format==='sizhu-score'&&file.version===1,'format "sizhu-score", version 1');
    const {blank,factory}=catalogData.panel;
    const b=from64(blank),v=view(b);
    const name=file.name??'SCORE';
    need(typeof name==='string'&&/^[ -~]{1,12}$/.test(name),'name: 1…12 printable ASCII characters');
    for(const key of ['title','source'])need(file[key]===undefined||(typeof file[key]==='string'&&file[key].length<=200),key);
    b.fill(0,3824,3836);
    b.set(new TextEncoder().encode(name),3824);
    v.setInt16(8,int(file.bpm,40,240,'bpm'),true);
    if(file.samples!==undefined)Project.setSamples(b,Samples.fromJSON(file.samples));
    if(file.globals!==undefined){
      const ids=[1,2,3,4,5,6,7,8,9,10,11,24];
      known(file.globals,ids.map(i=>controls.globals[i].key),'globals');
      for(const i of ids){
        const d=controls.globals[i],value=file.globals[d.key];
        if(value!==undefined)v.setInt16(8+2*i,setting(d,value,'globals'),true);
      }
    }
    const division=divisions.indexOf(file.division??'1/16');
    need(division>=0,'division: use '+divisions.join(', '));
    const bar=file.bar===undefined?0:int(file.bar,1,64,'bar');
    need(Array.isArray(file.tracks)&&file.tracks.length>=1&&file.tracks.length<=4,'tracks: 1…4 tracks');
    let longest=0;
    file.tracks.forEach((track,t)=>{
      const where='track '+(t+1),p=base(t);
      known(track,trackFields,where);
      const id=track.instrument,model=models.find(m=>m.id===id);
      if(track.engine===undefined){
        need(model&&factory[id],where+': unknown instrument '+JSON.stringify(id)+'. Use an ID from the instrument table');
        need(track.preset===undefined&&track.sample===undefined,where+': preset and sample require a Felucca engine');
        Project.applySound(b,t,Project.factorySound(catalogData.engine.engine_id,id));
      }else{
        need(id===undefined&&track.techniques===undefined,where+': choose either engine or instrument');
        const entry=Object.entries(catalogData.panel.engines).find(([key,bank])=>
          Number(key)===track.engine||bank.name===String(track.engine).toUpperCase());
        need(entry,where+': unknown engine '+track.engine);
        const [key,bank]=entry;
        const sound=track.preset===undefined?bank.presets[0]:bank.presets.find(p=>
          p.slot===track.preset||p.name.toUpperCase()===String(track.preset).toUpperCase());
        need(sound,where+': unknown preset for '+bank.name);
        Project.applySound(b,t,Project.factorySound(Number(key),sound.slot));
      }
      const defs=trackControls(b,t);
      if(track.sample!==undefined){
        need([4,8,13].includes(Project.engine(b,t)),where+': sample requires SAMPLE, GRAIN or SLICE');
        b[p+106]=64+setting(defs[106],track.sample,where);
      }
      if(track.parameters!==undefined){
        const allowed=defs.filter((d,k)=>![0,29,30,32,39].includes(k)&&
          (k<106||!id&&d.label&&!(track.sample!==undefined&&k===106)&&!(Project.engine(b,t)===12&&k===113)));
        known(track.parameters,allowed.map(d=>d.key),where+' parameters');
        for(const [key,value] of Object.entries(track.parameters)){
          const i=index(key);
          b[p+i]=64+setting(defs[i],value,where);
        }
      }
      // A new project has level 104 and pan 0. Its gate of 64 would halve each note.
      for(const [key,value] of [['level',track.level],['pan',track.pan],['gate',track.gate??127]]){
        const i=index(key),d=defs[i];
        if(value!==undefined)b[p+i]=64+int(value,d.min,d.max,where+': '+key);
      }
      if(track.techniques!==undefined){
        need(track.techniques&&typeof track.techniques==='object'&&!Array.isArray(track.techniques),where+': techniques');
        for(const [key,value] of Object.entries(track.techniques)){
          const i=defs.findIndex((d,k)=>k>=110&&d.key===key);
          need(i>=0,where+': '+model.en+' has no technique "'+key+'". Use '+defs.slice(110).map(d=>d.key).join(', '));
          b[p+i]=64+int(value,0,127,where+': '+key);
        }
      }
      const velocity=track.velocity===undefined?96:int(track.velocity,1,127,where+': velocity');
      const rows=steps(track.notes,bar,velocity,where);
      need(rows.some(row=>row.type==='note'),where+': no notes');
      rows.forEach((row,i)=>Project.writeStep(b,offset(t,i),row));
      b[p+index('length')]=64+rows.length;
      b[p+index('division')]=64+division;
      longest=Math.max(longest,rows.length);
    });
    // Parts without a line stay silent. They must not make the phrase longer.
    for(let t=file.tracks.length;t<4;t++){
      b[base(t)+index('length')]=64+longest;
      b[base(t)+index('division')]=64+division;
    }
    b[62]=0;
    v.setUint32(3836,projectHash(b),true);
    projectFormat(b);
    return b;
  }
  // #score=bpm=72&div=1/16&t=2:E4,G4,-,0 or #score= and the JSON, percent-encoded.
  function fromLink(text){
    const decode=x=>{
      try{return decodeURIComponent(x);}
      catch{fail('link: bad percent-encoding');}
    };
    if(/^\s*(\{|%7B|\[|%5B)/i.test(text))return JSON.parse(decode(text));
    const file={format:'sizhu-score',version:1,tracks:[]};
    for(const part of text.split('&')){
      const cut=part.indexOf('='),key=part.slice(0,cut),value=decode(part.slice(cut+1));
      need(cut>0,'link: "'+part+'" is not key=value');
      if(key==='t'){
        const m=/^(\d+):(.*)$/s.exec(value);
        need(m,'link: write t=<instrument ID>:<notes>');
        file.tracks.push({instrument:Number(m[1]),notes:m[2]});
      }else if(key==='bpm'||key==='bar'){
        need(/^\d+$/.test(value),'link: '+key);
        file[key]=Number(value);
      }else if(key==='div')file.division=value;
      else if(key==='name'||key==='title')file[key]=value.replace(/_/g,' ');
      else fail('link: unknown field "'+key+'". Use name, title, bpm, div, bar, t');
    }
    return file;
  }
  // One library row for each phrase. A file can hold one score or a list.
  function entries(file,label){
    const list=[].concat(file);
    need(list.length>=1&&list.length<=64,'1…64 phrases');
    return list.map((score,i)=>{
      let bytes;
      try{bytes=encode(score);}
      catch(e){
        if(list.length>1)e.message+=' (phrase '+(i+1)+')';
        throw e;
      }
      return {bytes,title:score.title||projectName(bytes),en:label};
    });
  }
  return {is,encode,fromLink,entries,divisions};
})();
