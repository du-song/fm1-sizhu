// SPDX-License-Identifier: AGPL-3.0-only
// Standard MIDI File import for Studio. A part is one channel of one track.
// Every target is a playable SiZhu model. No part goes to another engine.
const Midi=(()=>{
  const gmNames=('Acoustic Grand Piano,Bright Acoustic Piano,Electric Grand Piano,Honky-tonk Piano,Electric Piano 1,Electric Piano 2,Harpsichord,Clavinet,'+
    'Celesta,Glockenspiel,Music Box,Vibraphone,Marimba,Xylophone,Tubular Bells,Dulcimer,'+
    'Drawbar Organ,Percussive Organ,Rock Organ,Church Organ,Reed Organ,Accordion,Harmonica,Tango Accordion,'+
    'Nylon Guitar,Steel Guitar,Jazz Guitar,Clean Guitar,Muted Guitar,Overdriven Guitar,Distortion Guitar,Guitar Harmonics,'+
    'Acoustic Bass,Finger Bass,Pick Bass,Fretless Bass,Slap Bass 1,Slap Bass 2,Synth Bass 1,Synth Bass 2,'+
    'Violin,Viola,Cello,Contrabass,Tremolo Strings,Pizzicato Strings,Orchestral Harp,Timpani,'+
    'String Ensemble 1,String Ensemble 2,Synth Strings 1,Synth Strings 2,Choir Aahs,Voice Oohs,Synth Voice,Orchestra Hit,'+
    'Trumpet,Trombone,Tuba,Muted Trumpet,French Horn,Brass Section,Synth Brass 1,Synth Brass 2,'+
    'Soprano Sax,Alto Sax,Tenor Sax,Baritone Sax,Oboe,English Horn,Bassoon,Clarinet,'+
    'Piccolo,Flute,Recorder,Pan Flute,Blown Bottle,Shakuhachi,Whistle,Ocarina,'+
    'Square Lead,Sawtooth Lead,Calliope Lead,Chiff Lead,Charang Lead,Voice Lead,Fifths Lead,Bass + Lead,'+
    'New Age Pad,Warm Pad,Polysynth Pad,Choir Pad,Bowed Pad,Metallic Pad,Halo Pad,Sweep Pad,'+
    'Rain,Soundtrack,Crystal,Atmosphere,Brightness,Goblins,Echoes,Sci-fi,'+
    'Sitar,Banjo,Shamisen,Koto,Kalimba,Bagpipe,Fiddle,Shanai,'+
    'Tinkle Bell,Agogo,Steel Drums,Woodblock,Taiko Drum,Melodic Tom,Synth Drum,Reverse Cymbal,'+
    'Guitar Fret Noise,Breath Noise,Seashore,Bird Tweet,Telephone Ring,Helicopter,Applause,Gunshot').split(',');
  // The sizes of one family as [median pitch below, model, K4]. The limits follow the medians
  // of the published projects where these separate the sizes (dahu 55, erhu 67, gaohu 76,
  // ruan 59, liuqin 67, sheng 81). The other limits follow the usual range of each instrument.
  const ladders={
    bowed:[[57,38],[64,37],[75,33],[128,34]],          // dahu, zhonghu, erhu, gaohu
    plucked:[[48,16,127],[60,16,0],[70,12],[128,15]],  // daruan, zhongruan, pipa, liuqin
    flute:[[64,109],[70,97,127],[128,97,0]],           // dongxiao, qudi, bangdi
    reed:[[57,121],[73,120],[128,117]],                // bass sheng, alto sheng, sheng
    rawap:[[66,26],[128,25]]                           // bass rawap, folk rawap
  };
  // GM programs 0 to 127 in runs of [last program, target]. A target is a model,
  // [model, K4] or a family. The close relatives get their own entry: koto to guzheng,
  // shamisen and banjo to sanxian, shanai to suona, dulcimer to yangqin, harp to konghou.
  const gm=[[5,95],[6,2],[7,95],[10,206],[11,151],[13,160],[14,151],[15,95],[23,'reed'],[31,'plucked'],[39,[16,127]],
    [42,'bowed'],[43,38],[44,'bowed'],[45,'plucked'],[46,9],[47,162],[51,'bowed'],[55,'reed'],[56,129],[58,'reed'],[59,129],
    [60,'reed'],[61,129],[63,'reed'],[64,129],[70,136],[71,128],[72,[97,0]],[73,'flute'],[74,101],[75,110],[76,115],[77,109],
    [78,[97,0]],[79,115],[80,'flute'],[81,'bowed'],[83,'flute'],[84,'plucked'],[85,'bowed'],[86,'reed'],[87,'plucked'],[97,'reed'],
    [98,206],[99,2],[103,'reed'],[104,'rawap'],[106,22],[107,2],[108,95],[109,127],[110,'bowed'],[111,129],[112,156],[113,191],
    [114,206],[115,225],[116,162],[117,167],[118,163],[119,210],[127,163]];
  // A part without a program change: read a Western name as its GM program.
  const western=[[/bassoon/i,70],[/contrabass|double ?bass/i,43],[/harpsichord/i,6],[/piano|keys|钢琴|鋼琴/i,0],[/accordion|手风琴/i,21],
    [/organ|风琴|風琴/i,19],[/guitar|gtr|吉他/i,24],[/bass|贝斯|貝斯/i,32],[/violin|小提琴/i,40],[/viola|中提琴/i,41],
    [/cello|大提琴/i,42],[/harp|竖琴|豎琴/i,46],[/string|弦乐|弦樂/i,48],[/choir|vocal|voice|vox|人声|人聲/i,52],[/trumpet/i,56],
    [/trombone/i,57],[/tuba/i,58],[/horn/i,60],[/brass/i,61],[/sax/i,65],[/oboe/i,68],[/clarinet/i,71],[/piccolo/i,72],
    [/flute/i,73],[/recorder/i,74],[/melody|lead|旋律/i,81]];
  // Short and common names that the registry does not hold.
  const extra={dizi:97,bambooflute:97,xiao:109,zheng:2,bili:138,rawap:25,bangzi:226,gehu:38,
    '笛子':97,'笛':97,'箫':109,'筝':2,'胡琴':33,'热瓦普':25,'梆子':226,'打击乐':248};
  // GM drum notes to the kit pads. The note modulo 12 selects a pad (sz_kit in eng_sizhu.c):
  // 0 large drum, 1 bangu, 2 wooden fish, 3 large gong, 4 cymbals, 5 tanggu, 6 nanbangzi,
  // 7 paigu, 8 small gong, 9 hand drum, 10 paired bells, 11 bronze bell.
  const pads={35:0,36:0,37:6,38:1,39:6,40:1,41:5,43:5,45:5,47:7,48:7,50:7,42:2,44:2,46:4,49:4,55:4,57:4,52:8,
    51:10,53:10,59:10,54:10,56:8,58:6,60:9,61:9,62:9,63:9,64:9,65:7,66:7,67:8,68:8,69:2,70:2,73:2,74:2,75:6,76:2,77:2,
    78:9,79:9,80:10,81:10};
  const kit=248;
  // Below this median the lower variant plays: qudi and daruan have K4 at 127.
  const sizes={97:70,16:48};
  // [division, steps in a quarter note], coarse to fine.
  const grids=[[0,1],[1,2],[4,3],[2,4],[5,6],[3,8]];
  // A factory sound keeps these. The values agree with the published projects.
  const defaults={level:88,arpMode:0,root:0,scale:0,quantize:0,transpose:0,swing:0,pan:0,mute:0,slicer:0,chord:0,voicing:0,timingQuantize:0};
  const rest={type:'rest',notes:[],velocity:0,accent:false,slide:false,nudge:0,ratchet:1,chance:100,drumHits:0,drumAccents:0};
  const is=b=>[[77,84,104,100],[82,73,70,70]].some(tag=>tag.every((x,i)=>b[i]===x));   // MThd or RIFF

  // An older file does not give its code page. Use the reading that names an instrument.
  function text(bytes){
    const read=(label,fatal=true)=>{
      try{return new TextDecoder(label,{fatal}).decode(bytes).replace(/\0/g,'').trim();}catch(e){return null;}
    };
    const unicode=read('utf-8');
    if(unicode!==null)return unicode;
    const readings=[read('gbk'),read('big5')].filter(x=>x!==null);
    return readings.find(named)??readings[0]??read('latin1',false)??'';
  }
  function measure(p,ppq){
    p.notes.sort((a,b)=>a.tick-b.tick||a.pitch-b.pitch);
    const pitches=p.notes.map(n=>n.pitch).sort((a,b)=>a-b);
    p.low=pitches[0];p.high=pitches.at(-1);p.median=pitches[pitches.length>>1];
    let groups=0,chords=0,last=-Infinity,size=0;
    for(const n of p.notes){
      if(n.tick-last>ppq/8){groups++;last=n.tick;size=1;}
      else if(++size===2)chords++;
    }
    p.chords=chords/groups;
  }
  function parse(data){
    const bad=()=>requireOK(false,local('Choose a Standard MIDI File (.mid).','请选择标准 MIDI 文件（.mid）。','請選擇標準 MIDI 檔案（.mid）。'));
    let pos=data[0]===82?20:0;   // A RIFF file holds the same chunks after its own header.
    const byte=()=>{
      if(pos>=data.length)bad();
      return data[pos++];
    };
    const word=n=>{let v=0;while(n--)v=v*256+byte();return v;};
    const tag=()=>String.fromCharCode(byte(),byte(),byte(),byte());
    const varlen=()=>{let v=0,b;do{b=byte();v=v*128+(b&127);}while(b&128);return v;};
    if(tag()!=='MThd')bad();
    const header=word(4),next=pos+header;
    word(4);
    const division=word(2);
    pos=next;
    // SMPTE time gives frames a second and ticks a frame. Read it at 120 BPM.
    const smpte=division&0x8000;
    const ppq=smpte?(256-(division>>8))*(division&255)/2:division;
    if(!ppq)bad();
    const tempos=[],meters=[],programs=[];
    let parts=[],track=0;
    while(pos+8<=data.length){
      const id=tag(),size=word(4),end=Math.min(pos+size,data.length);
      if(id!=='MTrk'){pos=end;continue;}
      const channels={},held=new Map(),names=['',''];
      const partOf=ch=>channels[ch]??={track,channel:ch,program:null,notes:[],name:'',hint:''};
      let tick=0,run=0;
      while(pos<end){
        tick+=varlen();
        let status=data[pos];
        if(status&128){
          pos++;
          if(status<240)run=status;
        }else status=run;
        if(status===255){
          const type=byte(),length=varlen(),body=data.subarray(pos,pos+length);
          if(type===3||type===4)names[type-3]||=text(body);
          else if(type===81&&length===3&&!smpte){
            const quarter=body[0]<<16|body[1]<<8|body[2];
            if(quarter)tempos.push([tick,6e7/quarter]);
          }
          // An impossible time signature is 4/4, as in the FM-1's own player.
          else if(type===88&&length>=2)meters.push(body[0]&&body[1]<=6?[tick,body[0],1<<body[1]]:[tick,4,4]);
          pos+=length;
        }else if(status===240||status===247){
          const length=varlen();
          pos+=length;
        }else if(status<128)bad();
        else{
          const kind=status>>4,ch=status&15,a=byte(),b=kind===12||kind===13?0:byte();
          const key=ch*128+a;
          if(kind===9&&b){
            const n={tick,end:tick,pitch:a,velocity:b};
            partOf(ch).notes.push(n);
            const same=held.get(key);
            if(same)same.push(n);
            else held.set(key,[n]);
          }else if(kind===8||kind===9){
            const n=held.get(key)?.shift();
            if(n)n.end=tick;
          }else if(kind===12){
            programs[ch]??=a;
            partOf(ch).program??=a;
          }
        }
      }
      for(const list of held.values())for(const n of list)n.end=tick;
      const used=Object.values(channels).filter(p=>p.notes.length);
      // The name of a track with more than one channel is the title of the song.
      if(used.length===1){
        used[0].name=names[0]||names[1];
        used[0].hint=names.join(' ');
      }
      parts.push(...used);
      pos=end;track++;
    }
    // Channel 10 is one kit, also when the file has a track for each drum.
    const drums=parts.filter(p=>p.channel===9);
    if(drums.length){
      const all={...drums[0],drums:true,notes:drums.flatMap(p=>p.notes),name:drums.length>1?'':drums[0].name};
      parts=parts.flatMap(p=>p===drums[0]?[all]:p.channel===9?[]:[p]);
    }
    let guesses=0;
    for(const p of parts){
      p.program??=p.drums?null:programs[p.channel]??null;
      measure(p,ppq);
      p.match=match(p,guesses);
      if(p.match.by==='guess')guesses++;
    }
    tempos.sort((a,b)=>a[0]-b[0]);meters.sort((a,b)=>a[0]-b[0]);
    return {ppq,parts,tempo:tempos[0]?.[1]??120,meter:meters[0]?.slice(1)??[4,4],
      changes:new Set(tempos.map(t=>Math.round(t[1]))).size>1||new Set(meters.map(m=>m[1]+'/'+m[2])).size>1};
  }

  let aliases;
  function names(){
    if(aliases)return aliases;
    const plain=s=>s.toLowerCase().replace(/[^a-z]/g,'');
    const rows=[];
    // A short Latin name, such as bo, is also a part of other words.
    const add=(name,id,k4)=>{
      if(name.length>2||/[^a-z]/.test(name))rows.push({name,id,k4});
    };
    const both=(zh,id,k4)=>{
      add(zh,id,k4);
      if(toHant(zh)!==zh)add(toHant(zh),id,k4);
    };
    for(const m of models){
      both(m.zh,m.id);add(plain(m.en),m.id);
      if(!/^(inst|min)-/.test(m.key))add(plain(m.key),m.id);
    }
    for(const v of catalogData.variants){
      both(v.zh,v.id,v.k4);add(plain(v.key),v.id,v.k4);
    }
    for(const [name,id] of Object.entries(extra))/[a-z]/.test(name)?add(name,id):both(name,id);
    return aliases=rows.sort((a,b)=>b.name.length-a.name.length);
  }
  // The longest name wins: 低音笙 before 笙, bass sheng before sheng.
  function named(hint){
    const words=hint.toLowerCase().match(/[a-z]+/g)??[];
    const joined=new Set(words.flatMap((w,i)=>[w,w+(words[i+1]??'')]));
    return names().find(a=>/[^a-z]/.test(a.name)?hint.includes(a.name):joined.has(a.name));
  }
  function resolve(target,part){
    if(typeof target==='string'){
      const [,id,k4]=ladders[target].find(([limit])=>part.median<limit);
      return {id,k4};
    }
    return Array.isArray(target)?{id:target[0],k4:target[1]}:{id:target};
  }
  function match(part,order){
    const known=m=>models.some(x=>x.id===m.id)?m:{...m,id:models[0].id};
    if(part.drums)return known({id:kit,by:'drums'});
    const hit=named(part.hint);
    if(hit)return {id:hit.id,k4:hit.k4,by:'name'};
    const program=part.program??western.find(([pattern])=>pattern.test(part.hint))?.[1];
    if(program==null){
      // No program and no name: go by texture, and give each solo line a different family.
      const target=part.chords>1/3?2:part.median<50?[16,127]:['bowed','flute','plucked','reed'][order%4];
      return known({...resolve(target,part),by:'guess'});
    }
    let target=gm.find(([last])=>program<=last)[1];
    // A line instrument cannot hold the chords of a section. The sheng can.
    if(part.chords>1/3&&(target==='bowed'||target==='flute'))target='reed';
    return known({...resolve(target,part),by:'gm'});
  }

  // options: parts (indexes), start (bar from 0, or null for the first note), count and division (or null).
  function plan(song,{parts,start,count,division}){
    // The notes of a part are in time sequence.
    const chosen=parts.map(i=>song.parts[i].notes),onsets=chosen.flatMap(notes=>notes.map(n=>n.tick));
    const first=Math.min(...chosen.map(notes=>notes[0].tick)),last=Math.max(...chosen.map(notes=>notes.at(-1).tick));
    let bpm=song.tempo,stretch=1;
    while(bpm>240.5){bpm/=2;stretch*=2;}
    while(bpm<39.5){bpm*=2;stretch/=2;}
    const beat=song.ppq*stretch;
    const fit=k=>{
      const step=beat/k,limit=Math.min(beat/16,step/4);
      return onsets.filter(t=>Math.abs(t-Math.round(t/step)*step)<=limit).length>=.9*onsets.length;
    };
    const grid=grids.find(g=>g[0]===division)??grids.find(g=>fit(g[1]))??grids[3];
    const step=beat/grid[1],bar=song.ppq*4*song.meter[0]/song.meter[1];
    // A project holds complete bars when the bar fits the grid.
    const perBar=Math.round(bar/step*1e6)/1e6;
    const length=Number.isInteger(perBar)&&perBar<=64?Math.floor(64/perBar)*perBar:64;
    const bars=Math.floor(last/bar)+1;
    const from=Math.max(0,Math.min(start??Math.floor(first/bar),bars-1));
    const projects=Math.max(1,Math.min(count,Math.ceil((last+1-from*bar)/(length*step))));
    const to=Math.min(bars,Math.ceil((from*bar+projects*length*step)/bar));
    return {bpm:Math.round(bpm),division:grid[0],step,bar,length,bars,from,to,projects,together:song.ppq/16};
  }
  function arrange(part,id,p){
    const total=p.projects*p.length,start=p.from*p.bar,cells=new Map();
    const hits=part.drums&&id===kit;
    let lost=0;
    for(const n of part.notes){
      const s=Math.round((n.tick-start)/p.step);
      if(s<0||s>=total)continue;
      // Only notes that start together make a chord. When a step gets notes from
      // different times, the notes nearest to the grid line stay.
      const off=Math.abs(n.tick-start-s*p.step);
      let cell=cells.get(s);
      if(cell&&Math.abs(n.tick-cell.tick)>p.together){
        if(off>=cell.off){lost++;continue;}
        lost+=cell.notes.size;cell=null;
      }
      cell??={notes:new Map(),end:s+1,tick:n.tick,off};
      cells.set(s,cell);
      const pitch=hits?60+(pads[n.pitch]??2):n.pitch;
      cell.notes.set(pitch,Math.max(n.velocity,cell.notes.get(pitch)??0));
      if(!hits)cell.end=Math.max(cell.end,Math.round((n.end-start)/p.step));
    }
    const steps=Array(total).fill(rest),at=[...cells.keys()].sort((a,b)=>a-b);
    at.forEach((s,i)=>{
      const cell=cells.get(s);
      let pitches=[...cell.notes.keys()].sort((a,b)=>a-b);
      // A step holds four notes. Keep the bass and the top of a larger chord.
      if(pitches.length>4)pitches=[pitches[0],...pitches.slice(-3)];
      const note={...rest,type:'note',notes:pitches,velocity:Math.max(...pitches.map(x=>cell.notes.get(x)))};
      // A new note stops the one before it. A tie cannot start a project: its note is in the project before.
      const end=Math.min(cell.end,at[i+1]??total);
      for(let k=s;k<end;k++)steps[k]=k===s||k%p.length===0?note:{...rest,type:'tie'};
    });
    return {steps,lost};
  }
  // The number of notes that share a step with notes from a different time. A shorter step keeps them.
  const lost=(song,p,tracks)=>tracks.reduce((sum,{part,id})=>sum+arrange(song.parts[part],id,p).lost,0);
  // Bowed and wind parts follow the note lengths. The other families ring.
  function gate(part,id,p){
    if(!['拉弦','吹奏','人声'].includes(models.find(m=>m.id===id).family))return 127;
    const ratios=part.notes.map(n=>Math.min(1,(n.end-n.tick)/p.step)).sort((a,b)=>a-b);
    const middle=ratios[ratios.length>>1];
    return middle>=.75?127:middle>=.45?96:64;
  }
  // tracks: a maximum of four {part, id}. Returns one SZP1 project for each 64 steps or less.
  function build(song,p,tracks,stem){
    const {base,offset,view}=Project,{factory}=catalogData.panel;
    const index=key=>controls.track.findIndex(d=>d.key===key);
    const lanes=tracks.map(({part,id})=>{
      const x=song.parts[part];
      const k4=x.match.id===id&&x.match.k4!=null?x.match.k4:sizes[id]?(x.median<sizes[id]?127:0):null;
      return {id,k4,steps:arrange(x,id,p).steps,gate:gate(x,id,p)};
    });
    const ascii=stem.replace(/[^ -~]/g,'').trim();
    return Array.from({length:p.projects},(_,k)=>{
      // A published project supplies the effects, the MIDI setup and the retained FM6 patches.
      const b=from64(catalogData.songs[0].direct),v=view(b);
      v.setInt16(8,p.bpm,true);v.setInt16(10,0,true);
      b[62]=b[2836]=b[3812]=b[3813]=0;
      Project.writeEvents(b,[]);
      for(let t=0;t<4;t++){
        const lane=lanes[t],at=base(t),id=lane?.id??Project.instrument(b,t);
        b[at+114]=catalogData.engine.engine_id;b[at+115]=0;
        factory[id].forEach((x,i)=>{
          if(x!==null&&i!==106)b[at+i]=64+x;
        });
        for(const pos of [3760,3762])v.setUint16(pos+4*t,id,true);
        for(const [key,x] of Object.entries({...defaults,length:p.length,division:p.division,gate:lane?.gate??127}))b[at+index(key)]=64+x;
        if(lane?.k4!=null)b[at+113]=64+lane.k4;
        for(let i=0;i<64;i++)Project.writeStep(b,offset(t,i),lane&&i<p.length?lane.steps[k*p.length+i]:rest);
      }
      const name=(ascii.slice(0,p.projects>1?10:12).trim()||'MIDI')+(p.projects>1?' '+(k+1):'');
      b.fill(0,3824,3836);
      b.set(new TextEncoder().encode(name),3824);
      v.setUint32(3836,projectHash(b),true);
      projectFormat(b);
      return b;
    });
  }
  return {is,parse,plan,lost,build,gmNames,grids};
})();
