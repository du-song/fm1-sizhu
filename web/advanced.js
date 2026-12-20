// SPDX-License-Identifier: GPL-3.0-only
// The basic inspector stays usable with this panel closed. All edits go through
// Studio's existing copy, checksum, undo and audition path.
function createAdvanced(state,edit,pitch){
  const section=$('advanced'),panel=$('advancedPanel'),status=$('editStatus');
  const {base,offset,view}=Project;
  const actions=new Map();
  let tab='play',soundDefaults=false,engineDefaults=true,fxDefaults=true,group=0,extra=0;
  const range=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
  const offOn=()=>[local('Off','关','關'),local('On','开','開')];
  const panelNames={
    WAVE:['Waveform','波形'],WAVE2:['Waveform 2','波形 2'],CUT:['Cutoff','截止频率','截止頻率'],RES:['Resonance','共振'],
    DTN:['Detune','失谐','失諧'],DRV:['Drive','驱动','驅動'],NOIS:['Noise','噪声','雜訊'],KTR:['Key tracking','键盘跟踪','鍵盤追蹤'],
    FDBK:['Feedback','反馈','回授'],SET:['Sample set','采样组','取樣組'],SRC:['Source','音源'],KIT:['Kit','鼓组','鼓組'],
    ALG:['Algorithm','算法','演算法'],FB:['Feedback','反馈','回授'],MLVL:['Modulator level','调制音量','調變音量'],
    MRAT:['Modulator ratio','调制频率比','調變頻率比'],MEG:['Modulator envelope','调制包络','調變波封'],
    VMOD:['Velocity sensitivity','力度灵敏度','力度靈敏度'],DTUN:['Detune','失谐','失諧'],SLOT:['Patch','音色'],
    CRSH:['Crush','位深'],SWP:['Sweep','扫频','掃頻'],VIB:['Vibrato','颤音','顫音'],ARP:['Arpeggiator','琶音'],
    PTCH:['Pitch','音高'],SPRD:['Spread','声场宽度','聲場寬度'],DENS:['Density','密度'],RAND:['Random','随机','隨機'],
    DECY:['Decay','衰减','衰減'],DCAY:['Decay','衰减','衰減'],DAMP:['Damping','阻尼'],BRIT:['Brightness','亮度'],
    CHRD:['Chord','和弦'],POS:['Position','位置'],ACC:['Accent','重音'],STRC:['Structure','结构','結構'],
    TUNE:['Tuning','调音','調音'],LOOP:['Loop','循环','循環'],INST:['Waveform','波形'],REV:['Reverse','反向'],
    SYNC:['Sync','同步'],MIX:['Mix','混合'],SUB:['Sub oscillator','低音振荡器','低音振盪器'],
    DCW:['Phase distortion','相位失真'],ENV:['Envelope','包络','波封'],LINE:['Routing','连接方式','連接方式'],FOLD:['Wave folding','波形折叠','波形摺疊'],
    CHIP:['Chip','芯片','晶片'],DUTY:['Duty cycle','占空比','工作週期'],TONE:['Tone','音色'],DCY:['Decay','衰减','衰減'],'WAV#':['Wave number','波形编号','波形編號'],
    BITS:['Bit reduction','位深削减','位元深度削減'],VOWL:['Vowel','元音'],VOWL2:['Vowel 2','元音 2'],TALK:['Morph','元音过渡','元音過渡'],
    SHIFT:['Shift','偏移'],BUZZ:['Buzz','嗡鸣','嗡鳴'],BRTH:['Breath','气声','氣聲'],Q:['Resonance','共振'],
    INT2:['Interval 2','音程 2'],INT3:['Interval 3','音程 3'],MODE:['Mode','模式'],PW:['Pulse width','脉宽','脈寬'],
    REG:['Registration','音栓组合','音栓組合'],BODY:['Body','主体','主體'],TOP:['Treble','高音'],PERC:['Percussion','打击音','打擊音'],CLICK:['Key click','按键声','按鍵聲'],
    SIZE:['Grain size','颗粒大小','顆粒大小'],MODEL:['Model','模型'],BOW:['Bowing','弓奏'],EXC:['Exciter','激励','激勵'],
    HARM:['Harmonics','泛音'],BEND:['Pitch bend','弯音','彎音'],SYMP:['Sympathetic resonance','共鸣','共鳴'],
    SNAP:['Snap','瞬态','瞬態'],KICK:['Kick','底鼓'],COLR:['Color','音色'],FREQ:['Frequency','频率','頻率'],
    TRK:['Key tracking','键盘跟踪','鍵盤追蹤'],DRFT:['Drift','漂移'],LEN:['Length','长度','長度'],START:['Start','起点','起點'],
    SR:['Sustain rate','持续衰减率','持續衰減率'],NOISE:['Noise','噪声','雜訊'],ECHO:['Echo','回声','回聲'],DELAY:['Delay','延迟','延遲'],FIR:['Filter','滤波器','濾波器'],
    CLK:['Clock','时钟','時鐘'],DIV:['Division','分割'],ROTR:['Rotary','旋转','旋轉']
  };
  const label=d=>d.label?(panelNames[d.label]?local(...panelNames[d.label])+' · '+d.label:d.label):local(techniqueNames[d.zh]||d.key.replace(/[A-Z]/g,c=>' '+c.toLowerCase()).replace(/^./,c=>c.toUpperCase()),d.zh);
  const hint=text=>'<p class="explain">'+esc(text)+'</p>';
  const fields=html=>'<div class="fields">'+html+'</div>';
  const field=(text,html)=>'<label><span>'+esc(text)+'</span>'+html+'</label>';
  function bind(id,fn){
    actions.set(id,fn);
    return ' id="adv-'+id+'" data-action="'+id+'"';
  }
  function button(id,text,fn,pressed,disabled=false){
    return '<button'+bind(id,fn)+(pressed===undefined?'':' aria-pressed="'+pressed+'"')+
      (disabled?' disabled':'')+'>'+esc(text)+'</button>';
  }
  function select(id,value,options,fn,title){
    return '<select'+bind(id,fn)+(title?' aria-label="'+esc(title)+'"':'')+'>'+options.map((opt,i)=>{
      const [v,text]=Array.isArray(opt)?opt:[i,opt];
      return '<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(text)+'</option>';
    }).join('')+'</select>';
  }
  function displayTable(k,type=0,sync=0){
    const {tables,formats}=catalogData.panel;
    const insert=k>=97&&k<=99&&type?(type<5?1:type===5?5:6):0;
    const note=sync&&[1,2,4].includes(k)?1:0;
    return tables[formats[[k,insert,note].join('.')]];
  }
  function control(d,k,b,t,type=b[base(t)+96]-64){
    const copy={...d,table:d.label?d.table:displayTable(k,type,b[base(t)+102]-64)};
    if(k>=97&&k<=99&&type){
      const index=type<5?0:type===5?1:2;
      copy.zh=[['驱动','音色','音量'],['位深','采样率','低通'],['速率','深度','反馈']][index][k-97];
      copy.key=[['drive','tone','level'],['bits','rate','filter'],['rate','depth','feedback']][index][k-97];
    }
    if([18,30,47,118].includes(k)){
      const order=k===47?[0,3,1,4,2,5]:k===118?[9,8,7,6,12,0,10,1,11,4,2,5,3]:[9,8,7,6,0,1,4,2,5,3];
      copy.options=order.map(i=>[i,d.options[i]]);
    }
    // SZ47 exposes SHP in the shared panel, but sz_render reads CUT only.
    if((k===7||k===15)&&Project.instrument(b,t)){
      copy.key=d.key+' (inactive)';
      copy.zh=d.zh+'（无效）';
    }
    if(k===103)copy.options=[offOn()[0],...range(1,10)];
    return copy;
  }
  const scales=new Map();
  function input(id,d,value,fn,title){
    if(d.options)return select(id,value,d.options[0]==='Off'&&d.options[1]==='On'?offOn():d.options,v=>fn(Number(v)),title);
    if(d.table)scales.set(id,d.table);
    const unit=d.table?'<span class="units" id="unit-'+id+'">'+esc(d.table[value]??value)+'</span>':'';
    return (unit?'<span class="measured">':'')+'<input type="number" required min="'+d.min+'" max="'+d.max+'" value="'+value+'"'+
      (title?' aria-label="'+esc(title)+'"':'')+bind(id,v=>fn(Number(v)))+'>'+(unit?unit+'</span>':'');
  }
  function dispatch(el,drag){
    const id=el.dataset.action;
    if(!actions.has(id))return;
    try{
      if(el.validity&&!el.validity.valid)throw Error(local('Enter a valid value.','请输入有效值。','請輸入有效值。')+
        (el.type==='number'?' '+el.min+'…'+el.max:''));
      actions.get(id)(el.value,drag);
    }catch(e){
      render();
      status.textContent=tr(e.message);
    }
    if(!el.isConnected&&document.activeElement===document.body)
      $('adv-'+id)?.focus({preventScroll:true});
  }
  panel.onclick=e=>{if(e.target.matches('button'))dispatch(e.target);};
  panel.onchange=e=>dispatch(e.target);
  panel.oninput=e=>{
    const el=e.target;
    const number=el.type==='range'?$(el.dataset.output):el;
    if(number!==el){
      number.value=el.value;
      if(live.active||state().playing)dispatch(el,el);
    }
    const key=number.dataset.action;
    if(scales.has(key))$('unit-'+key).textContent=scales.get(key)[el.value]??el.value;
  };
  section.ontoggle=render;

  const heading=text=>'<h3 class="subhead">'+esc(text)+'</h3>';
  function globalField(b,i){
    const d=control(controls.globals[i],114+i,b,0);
    return field(label(d),input('global'+i,d,view(b).getInt16(8+2*i,true),x=>edit(next=>view(next).setInt16(8+2*i,x,true))));
  }
  function performance(b,t,s,rows,fx){
    const bank=catalogData.panel.engines[Project.engine(b,t)];
    const whole=fx?fxDefaults:bank?engineDefaults:soundDefaults;
    const scopeTo=value=>{
      if(fx)fxDefaults=value;
      else if(bank)engineDefaults=value;
      else soundDefaults=value;
      render();
    };
    const id=Project.instrument(b,t),enabled=!!(b[2921]&(1<<t));
    const active=whole||!id?id:Project.effective(rows,t,s,106,id);
    const defs=trackControls(b,t,whole?[]:rows,s),model=models.find(m=>m.id===active);
    const here=rows.filter(e=>e.track===t&&e.step===s);
    const change=(k,value,mode,drag)=>edit(next=>{
      if(whole){
        next[base(t)+k]=value+64;
        if(k===113&&bank?.name==='FM6'&&value<8)
          Project.writePatch(next,t,Array.from(from64(bank.presets.find(p=>p.slot===value).patch)));
        return;
      }
      const index=rows.findIndex(e=>e.track===t&&e.step===s&&e.param===k);
      const copy=rows.slice();
      if(mode==='inherit'){if(index>=0)copy.splice(index,1);}
      else {
        copy[index<0?copy.length:index]={track:t,step:s,param:k,value,lock:mode==='lock'};
        if(!rows.some(e=>e.track===t))next[2921]|=1<<t;
      }
      Project.writeEvents(next,copy);
    },drag);
    function row(k){
      const insert=b[base(t)+96]-64;
      const d=control(defs[k],k,b,t,whole?insert:Project.effective(rows,t,s,96,insert));
      const name=label(d),event=here.find(e=>e.param===k);
      const mode=!event?'inherit':event.lock?'lock':'automation';
      const initial=id&&k===106?id:b[base(t)+k]-64;
      const value=whole?initial:Project.effective(rows,t,s,k,initial);
      const update=(v,drag)=>change(k,v,mode==='inherit'?'lock':mode,drag);
      const modeLabel=name+local(' · Apply to',' · 作用范围',' · 作用範圍');
      const modes=[['inherit',local('Inherit','沿用')],['lock',local('This step','仅本步','僅本步')],['automation',local('From here','从此步起','從此步起')]];
      const modeSelect=whole?'':select('mode'+k,mode,modes,m=>change(k,value,m),modeLabel);
      const special=d.key==='diziType'?local('Bangdi → Qudi','梆笛 → 曲笛'):d.key==='ruanType'?local('Zhongruan → Daruan','中阮 → 大阮'):'';
      const title='<label for="adv-value'+k+'">'+(id&&k>=110?'<small>K'+(k-109)+'</small> ':'')+esc(name)+
        (special?'<small class="ends">'+special+'</small>':'')+'</label>';
      let widget;
      if(whole&&live.active&&bank?.name==='FM6'&&k===113)widget=hint(local('End sync to change patches.','请结束同步后再切换音色。','請結束同步後再切換音色。'));
      else if(id&&k===106)widget=select('value106',value,live.models.map(m=>[m.id,local(m.en,m.zh)+' · '+m.id]),v=>update(Number(v)));
      else if(d.options){
        if(whole&&k===113&&bank?.name==='FM6'&&value!==8)d.options=d.options.filter(([v])=>v!==8);
        widget=input('value'+k,d,value,update);
      }
      else widget='<div class="fader"><input type="range" min="'+d.min+'" max="'+d.max+'" value="'+value+
        '" aria-label="'+esc(name)+'" data-output="adv-value'+k+'"'+bind('range'+k,(v,drag)=>update(Number(v),drag))+'>'+
        input('value'+k,d,value,update)+'</div>';
      return '<div class="controlRow'+(!whole&&event?' programmed':'')+'">'+title+widget+modeSelect+'</div>';
    }
    const scope='<div class="scope">'+
      button('stepScope',local('Step ','第 ')+(s+1)+local('',' 步'),()=>scopeTo(false),!whole)+
      button('trackScope',local('Track defaults','整轨默认值','整軌預設值'),()=>scopeTo(true),whole)+
      '<strong>T'+(t+1)+' · '+esc(model?local(model.en,model.zh):bank?.name||'DIGITAL')+'</strong></div>';
    const info=whole?local('Existing step events still override these defaults.','原有的单步设置和自动化仍会覆盖这些默认值。','原有的單步設定和自動化仍會優先於這些預設值。'):
      local('Moving a slider locks this step. From here holds until the next change or loop. Inherit removes the event.',
      '拖动滑块只改本步。“从此步起”持续到下次变化或循环结束。“沿用”移除本步设置。',
      '拖曳滑桿只會改變本步。「從此步起」會延續到下次變化或循環結束。「沿用」會移除本步設定。');
    const toggle=field(local('Track events','本轨事件','本軌事件'),select('enabled',Number(enabled),offOn(),v=>edit(next=>{
      if(Number(v))next[2921]|=1<<t;else next[2921]&=~(1<<t);
    })));
    let html=scope+hint(info);
    if(!whole&&!enabled&&rows.some(e=>e.track===t))html+=hint(local('Events are off. Turn them on below to hear changes.','本轨事件已关闭，在下方开启即可听到变化。','本軌事件已關閉，在下方開啟即可聽到變化。'));
    if(fx){
      html+=heading(local('Track insert','音轨插入效果','音軌插入效果'))+[96,97,98,99,100].map(row).join('')+
        heading(local('Distortion & sends','失真与发送','失真與傳送'))+[33,34,35,36].map(row).join('');
      if(!whole)return html+fields(toggle);
      return html+heading(local('Shared by all tracks','所有音轨共用','所有音軌共用'))+
        fields([10,11,4,5,6,7,24,8,9].map(i=>globalField(b,i)).join(''));
    }
    const motion=bank?.motion||catalogData.panel.motion;
    if(id){
      if(!whole)html+=row(106);
      html+=[110,111,112,113,107,108,109].map(row).join('');
    }else{
      if([4,8,13].includes(Project.engine(b,t)))html+=hint(local('Use Samples to attach audio to USR1–3.',
        '在“采样”中为 USR1–3 添加音频。','在「取樣」中為 USR1–3 加入音訊。'));
      html+=range(106,113).filter(k=>defs[k].label||here.some(e=>e.param===k)).map(row).join('');
      if(bank?.name==='DRUM'&&whole)html+=heading(local('Lane levels','鼓道音量'))+range(83,90).map(row).join('');
    }
    if(!whole){
      const other=here.filter(e=>e.param<106).map(e=>e.param);
      html+=other.map(row).join('');
      const available=defs.flatMap((d,k)=>k<106&&motion.includes(k)&&!other.includes(k)?[[k,label(control(d,k,b,t))]]:[]);
      if(!available.some(([k])=>k===extra))extra=available[0]?.[0];
      const picker=available.length?field(local('Other parameter','其它参数','其他參數'),select('extra',extra,available,v=>extra=Number(v)))+
        button('addEvent',local('Add lock','添加参数锁','新增參數鎖'),()=>{
          const v=Project.effective(rows,t,s,extra,b[base(t)+extra]-64);
          change(extra,v,'lock');
        },undefined,rows.length===128):'';
      html+='<div class="eventTools">'+toggle+picker+'</div>';
      if(rows.length===128)html+=hint(local('All 128 events are used. Set an event to Inherit to free space.','128 条事件已用满。将已有事件设为“沿用”可腾出空间。','128 個事件已全部用完。將既有事件設為「沿用」即可騰出空間。'));
    }
    return html;
  }

  let copied;
  function stepControls(b,t,s,part){
    const p=offset(t,s),step=Project.readStep(b,p);
    const update=fn=>edit(next=>{
      fn(step);
      Project.writeStep(next,p,step);
    });
    const chord=step.type==='note'?step.notes:[];
    const add=()=>update(a=>{
      a.type='note';
      const last=chord.at(-1);
      a.notes=[...chord,last===undefined?60:last>123?last-4:last+4];
      delete a.unusedNotes;
    });
    const remove=()=>update(a=>{
      a.notes.splice(part,1);
      if(!a.notes.length&&!a.drumHits)a.type='rest';
      delete a.unusedNotes;
    });
    let html='<div class="scope"><strong>T'+(t+1)+' · '+local('Step ','第 ')+(s+1)+local('',' 步')+'</strong>'+
      chord.map((n,i)=>'<span class="'+(i===part?'currentNote':'')+'">'+pitch(n)+'</span>').join('')+
      button('addNote',local('Add note','添加和弦音','新增和弦音'),add,undefined,chord.length>=4)+
      button('removeNote',local('Remove note','移除选中音','移除選取的音'),remove,undefined,!chord.length)+'</div>';
    const here=e=>e.track===t&&e.step===s;
    const paste=clip=>edit(next=>{
      next.set(clip.bytes,p);
      const rows=Project.events(b).filter(e=>!here(e));
      const events=clip.events.filter(e=>clip.engine===Project.engine(b,t)||!Project.privateEvent(e,e.track));
      if(events.length&&!rows.some(e=>e.track===t))next[2921]|=1<<t;
      Project.writeEvents(next,rows.concat(events.map(e=>({...e,track:t,step:s}))));
    });
    html+='<div class="scope">'+button('copy',local('Copy step','复制单步','複製單步'),()=>{
      copied={bytes:b.slice(p,p+9),engine:Project.engine(b,t),events:Project.events(b).filter(here)};
      render();
    })+button('paste',local('Paste','粘贴','貼上'),()=>paste(copied),undefined,!copied)+
      button('clear',local('Clear step','清空单步','清除單步'),()=>paste({bytes:[0,0,0,0,16,0,0,0,0],events:[]}))+'</div>';
    const number=(k,name,min,max)=>field(name,input(k,{min,max},step[k],v=>update(a=>a[k]=v)));
    const toggle=(k,name)=>field(name,select(k,Number(step[k]),offOn(),v=>update(a=>a[k]=!!Number(v))));
    const chances=[...range(0,100).reverse().map(i=>[i,i+'%']),...Project.conditions.map(c=>[c,c])];
    html+=fields(number('nudge',local('Nudge','微移'),-8,7)+number('ratchet',local('Hits','连击次数','連擊次數'),1,4)+
      field(local('Chance / condition','概率 / 条件','機率 / 條件'),select('chance',step.chance,chances,v=>update(a=>{
        a.chance=Project.conditions.includes(v)?v:Number(v);delete a.explicit100;
      })))+toggle('accent',local('Accent','重音'))+toggle('slide',local('Slide','滑音'))+
      field(local('Track timing quantize','本轨时间量化','本軌時間量化'),select('quantize',b[base(t)+94]-64,offOn(),v=>edit(next=>next[base(t)+94]=64+Number(v)))));
    html+=hint(local('Nudge applies to single hits with timing quantize off. A condition such as 1/3 plays on the first of every three loops.',
      '关闭时间量化后，微移对非连击音生效。条件 1/3 表示每三轮循环只在第一轮演奏。',
      '關閉時間量化後，微移對非連擊音生效。條件 1/3 表示每三輪循環只在第一輪演奏。'));
    const drumLabels=local(['Kick','Snare','Clap','Closed hat','Open hat','Tom','Rim','Bell'],['底鼓','军鼓','拍手','闭镲','开镲','嗵鼓','鼓边','铃'],['低音大鼓','小鼓','拍手','閉合腳踏鈸','開放腳踏鈸','通鼓','鼓邊','鈴']);
    if(Project.engine(b,t)===10){
      const first=s-s%8,last=Math.min(first+7,b[base(t)+29]-65);
      const steps=range(first,last);
      html+=heading(local('Drum pattern','鼓组节奏','鼓組節奏'))+
        hint(local('Tap a pad to cycle through hit, accent and off.','点按鼓垫可切换击打、重击和关闭。','點選鼓墊可切換擊打、重擊和關閉。'))+
        '<div class="drumGrid" style="--steps:'+steps.length+'"><span></span>'+steps.map(i=>'<small>'+(i+1)+'</small>').join('')+
        drumLabels.map((name,lane)=>'<span>'+name+'</span>'+steps.map(i=>{
          const pos=offset(t,i),bit=1<<lane,hit=b[pos+6]&bit,accent=b[pos+7]&bit;
          const title=name+' · '+(i+1)+' · '+(accent?local('Accent','重音'):hit?local('Hit','击打','擊打'):offOn()[0]);
          return '<button aria-label="'+esc(title)+'" aria-pressed="'+!!hit+'"'+bind('pad'+lane+'-'+i,()=>edit(next=>{
            if(!hit){
              next[pos+6]|=bit;
              next[pos+4]&=~24;
            }else if(!accent)next[pos+7]|=bit;
            else{next[pos+6]&=~bit;next[pos+7]&=~bit;}
          }))+'>'+(accent?'◆':hit?'●':'·')+'</button>';
        }).join('')).join('')+'</div>';
    }
    html+=hint(local('Drum lanes add fixed MIDI notes on the current instrument.','鼓道会用当前乐器演奏对应的固定 MIDI 音。','鼓道會用目前樂器演奏對應的固定 MIDI 音。'));
    html+=fields(drumLabels.map((name,i)=>{
      const bit=1<<i;
      return field(name,select('drum'+i,step.drumAccents&bit?2:step.drumHits&bit?1:0,
        [local('Off','关','關'),local('Hit','击打','擊打'),local('Accent','重击','重擊')],v=>update(a=>{
          a.drumHits=(a.drumHits&~bit)|(Number(v)?bit:0);
          a.drumAccents=(a.drumAccents&~bit)|(v==='2'?bit:0);
          if(Number(v))a.type='note';
        })));
    }).join(''));
    return html;
  }

  function parameters(b,t){
    const groups=[
      [local('Mix & effects','混音与效果','混音與效果'),[0,39,40,95,33,34,35,36,...range(96,100)]],
      [local('Pattern & pitch','节奏与音高','節奏與音高'),[29,30,31,32,94,28,25,26,27,81,82]],
      [local('Envelope & voices','包络与发声','波封與發聲'),[1,2,3,4,102,37,38,41,42,43,44,5,6,7]],
      ['LFO',[9,10,11,12,91,92,93,13,14,15,16]],
      [local('Arpeggiator & slicer','琶音与切片','琶音與切片'),[...range(17,24),...range(45,48)]],
      [local('Modulation & pressure','调制与触后','調變與觸後'),[...range(49,60),103,104,105]],
    ];
    const p=base(t),defs=trackControls(b,t),sz=Project.instrument(b,t);
    if(Project.engine(b,t)===0)groups[2][1].push(101);
    if(Project.engine(b,t)===10)groups.push([local('Lane levels','鼓道音量'),range(83,90)]);
    if(group>=groups.length)group=0;
    let html='<div class="scope"><strong>T'+(t+1)+'</strong>'+select('group',group,groups.map(g=>g[0]),v=>{group=Number(v);render();},local('Parameter group','参数组','參數組'))+'</div>';
    if(group===1)html+=hint(local('Shortening a pattern keeps hidden steps. Changing length or division restarts playback.',
      '缩短步数会保留隐藏的内容。调整步数或时值时，试听会从头开始。',
      '縮短步數會保留隱藏的內容。調整步數或時值時，試聽會從頭開始。'));
    html+=fields(groups[group][1].map(i=>{
      const d=control(defs[i],i,b,t);
      if([50,53,56,59,104].includes(i)){
        d.options=d.options.flatMap((name,k)=>k===12&&sz?[]:[[k,k===3&&sz?local('Shape (inactive)','波形（无效）','波形（無效）'):k>=12&&k<=19&&(!sz?defs[k+94].label:true)?label(defs[k+94]):name]]);
      }
      return field(label(d),input('param'+i,d,b[p+i]-64,v=>edit(next=>{
        if(i===103&&v&&next[p+103]===64&&next[p+104]===64){
          next[p+104]=66;next[p+105]=96; // ui_input.c at_turn_on: CUT +32
        }
        next[p+i]=64+v;
      })));
    }).join(''));
    return html;
  }

  // The packed voice orders operators 6 through 1. The panel numbers them 1 through 6.
  let operator=0;
  function fmVoice(b,t){
    if(live.active)return hint(local('End sync to edit the embedded FM6 patch.','结束同步后可编辑 FM6 音色。','結束同步後即可編輯 FM6 音色。'));
    const voice=Project.readVoice(Project.patch(b,t)),part=operator?voice.operators[6-operator]:voice;
    const change=(key,value)=>edit(next=>{
      part[key]=value;
      Project.writePatch(next,t,Project.voiceData(voice));
      next[base(t)+113]=64+8; // SLOT OWN
    });
    const number=(key,text,max=99,bias=0)=>field(text,input('fm-'+key,{min:bias,max:max+bias},part[key]+bias,x=>change(key,x-bias)));
    const choice=(key,text,options)=>field(text,select('fm-'+key,Number(part[key]),options,x=>
      change(key,typeof part[key]==='boolean'?!!Number(x):Number(x))));
    const envelope=(key,text)=>fields(part[key].map((value,i)=>field(text+' '+(i+1),
      input('fm-'+key+i,{min:0,max:99},value,x=>change(key,part[key].map((v,j)=>i===j?x:v))))).join(''));
    const curves=['−LIN','−EXP','+EXP','+LIN'];
    let html='<div class="scope"><strong>T'+(t+1)+' · FM6</strong>'+range(0,6).map(i=>
      button('op'+i,i?'OP '+i:local('Voice','音色'),()=>{operator=i;render();},operator===i)).join('')+'</div>'+
      hint(local('Editing creates a custom voice (OWN). Sound controls and step events still apply.',
        '编辑后音色存为 OWN，音色参数和单步事件仍生效。','編輯後音色存為 OWN，音色參數和單步事件仍生效。'));
    if(operator){
      html+=fields(choice('fixed',local('Mode','模式'),['Ratio','Fixed'])+
        number('coarse',local('Coarse','粗调','粗調'),31)+number('fine',local('Fine','微调','微調'))+
        number('detune',local('Detune','失谐','失諧'),14,-7)+number('output',local('Output','输出','輸出'))+
        number('velocitySensitivity',local('Velocity sensitivity','力度灵敏度','力度靈敏度'),7)+
        number('ampSensitivity',local('Amp sensitivity','振幅灵敏度','振幅靈敏度'),3))+
        heading(local('Key scaling','键盘缩放','鍵盤縮放'))+fields(number('breakpoint',local('Breakpoint','分界点','分界點'))+
          number('rateScaling',local('Rate scaling','速率缩放','速率縮放'),7)+
          choice('leftCurve',local('Left curve','左侧曲线','左側曲線'),curves)+number('leftDepth',local('Left depth','左侧深度','左側深度'))+
          choice('rightCurve',local('Right curve','右侧曲线','右側曲線'),curves)+number('rightDepth',local('Right depth','右侧深度','右側深度')))+
        heading(local('Operator envelope','算子包络','運算子波封'));
    }else{
      html+=fields(field(local('Name · ASCII','名称 · ASCII','名稱 · ASCII'),'<input type="text" maxlength="10" pattern="[ -~]*" value="'+esc(voice.name)+'"'+bind('fm-name',x=>change('name',x.padEnd(10)))+'>')+
        number('algorithm',local('Algorithm','算法','演算法'),31,1)+number('feedback',local('Feedback','反馈','回授'),7)+
        number('transpose',local('Transpose','移调','移調'),48,-24)+choice('keySync',local('Key sync','按键同步','按鍵同步'),offOn()))+
        heading('LFO')+fields(choice('wave',local('Wave','波形'),['Triangle','Saw ↓','Saw ↑','Square','Sine','S&H'])+
          number('lfoRate',local('Rate','速率'))+number('lfoDelay',local('Delay','延迟','延遲'))+
          number('pitchDepth',local('Pitch depth','音高深度'))+number('ampDepth',local('Amp depth','振幅深度'))+
          number('pitchSensitivity',local('Pitch sensitivity','音高灵敏度','音高靈敏度'),7)+choice('lfoSync',local('Sync','同步'),offOn()))+
        heading(local('Pitch envelope','音高包络','音高波封'));
    }
    return html+envelope(operator?'rates':'pitchRates',local('Rate','速率'))+
      envelope(operator?'levels':'pitchLevels',local('Level','电平','位準'));
  }

  function sampleBank(b,t){
    if(live.active)return hint(local('End sync to attach samples.','结束同步后可添加采样。','結束同步後即可加入取樣。'));
    const clips=Project.samples(b),source=catalogData.panel.engines[Project.engine(b,t)]?.controls[0]?.options;
    const update=(slot,clip)=>edit(next=>{
      const keep=clips.filter(x=>x.slot!==slot);
      if(clip)keep.push(clip);
      Project.setSamples(next,keep);
    });
    return hint(local('These slots are shared by all four tracks and saved in the draft JSON. Select Use on a SAMPLE, GRAIN or SLICE track to hear one.',
      '四轨共用以下采样，音频随草稿 JSON 保存。选择 SAMPLE、GRAIN 或 SLICE 音轨，点“使用”即可试听。',
      '四軌共用以下取樣，音訊隨草稿 JSON 儲存。選擇 SAMPLE、GRAIN 或 SLICE 音軌，點選「使用」即可試聽。'))+
      range(1,3).map(slot=>{
        const clip=clips.find(c=>c.slot===slot),usr='USR'+slot;
        const choice=source?.find(([,name])=>name===usr),current=choice&&choice[0]===b[base(t)+106]-64;
        const attach=read=>()=>task(async()=>{
          const sample=read?await Samples.read(device,slot):await Samples.attach(slot);
          if(sample)update(slot,sample);
        });
        const zone=clip?.zones[0];
        const detail=clip?clip.zones.length===1?(zone.frames*65536/44100/zone.rateQ16).toFixed(2)+' s':clip.zones.length+local(' zones',' 个音区',' 個音域'):'';
        return '<div class="scope sampleSlot"><strong>'+usr+' · '+esc(clip?.name||tr(clip?'Untitled':'Empty'))+'</strong><small>'+detail+'</small>'+
          (choice?button('use'+slot,local('Use on T','用于 T','用於 T')+(t+1),()=>edit(next=>next[base(t)+106]=64+choice[0]),!!current):'')+
          button('attach'+slot,clip?local('Replace','替换','取代'):local('Add audio','添加音频','加入音訊'),attach(false))+
          (clip?button('remove'+slot,local('Remove','移除'),()=>update(slot)):'')+
          (device?.samples?.[slot-1]?.size?button('read'+slot,local('Read FM-1','读取真机','讀取實機'),attach(true)):'')+
          (clip&&device?.samples?.[slot-1]?button('upload'+slot,local('Upload to FM-1','上传至真机','上傳至實機'),()=>task(()=>Samples.open(device,slot-1,clip))):'')+'</div>';
      }).join('')+
      hint(local('Empty USR slots use a sine tone in preview. Installing the project leaves the FM-1 sample slots unchanged.',
        '空槽位试听时使用正弦波。安装工程不会改变真机采样槽位。','空槽位試聽時使用正弦波。安裝專案不會變更實機取樣槽位。'));
  }

  function project(b){
    const v=view(b),route=b[3311]&128?5:v.getInt16(36,true),channels=Project.midi(b);
    const name=String.fromCharCode(...b.slice(3824,3836)).split('\0')[0];
    const title=field(local('FM-1 name · ASCII','机身名称 · ASCII','機身名稱 · ASCII'),'<input type="text" '+(live.active?'disabled ':'')+'maxlength="12" pattern="[ -~]*" value="'+esc(name)+'"'+bind('name',value=>edit(next=>{
      next.fill(0,3824,3836);next.set(new TextEncoder().encode(value),3824);
    })) +'>');
    let html=(live.active?hint(local('Rename the project after ending sync.','结束同步后可修改工程名。','結束同步後即可修改專案名稱。')):'')+fields(title+field(local('Selected track','选中轨道','選取的音軌'),select('selected',b[62],['T1','T2','T3','T4'],x=>edit(next=>next[62]=Number(x))))+
      [1,2,3].map(i=>globalField(b,i)).join('')+
      field(label(controls.globals[14]),input('global14',controls.globals[14],route,x=>edit(next=>Project.setMidi(next,x,channels)))));
    if(!live.active){
      html+=fields(field(local('Temperament','律制'),select('temper',b[3812],
        [local('Equal','十二平均律'),local('Pythagorean','五度相生律'),local('Just','纯律','純律')],x=>edit(next=>{
          next[3812]=Number(x);if(!next[3812])next[3813]=0;
        })))+(b[3812]?field(local('Tonic','主音'),select('tonic',b[3813],controls.track[25].options,x=>edit(next=>next[3813]=Number(x)))):''));
    }
    if(route===5)html+=fields(channels.map((ch,t)=>field('MIDI · T'+(t+1),select('midi'+t,ch,
      [...range(1,16),'omni','off'].map(c=>[c,c]),x=>edit(next=>{
        channels[t]=Number(x)||x;Project.setMidi(next,route,channels);
      })))).join(''));
    const rows=Project.readChain(b),count=b[2836];
    html+=hint(local('Studio plays this project on its own clock. MIDI routing and song sections apply on the FM-1.',
      '试听使用内部时钟，仅播放当前工程。MIDI 路由和播放链在机身上生效。',
      '試聽使用內部時鐘，僅播放目前專案。MIDI 路由和播放鏈在機身上生效。'));
    html+=fields(field(local('Song sections','播放链段数','播放鏈段數'),input('sections',{min:0,max:16},count,n=>edit(next=>{
      for(let i=count;i<n;i++)rows[i].repeat ||=1;
      Project.writeChain(next,rows,n);
    }))));
    for(let i=0;i<count;i++){
      const row=rows[i];
      html+='<div class="chainRow"><strong>'+(i+1)+'</strong>'+row.slots.map((slot,t)=>field('T'+(t+1),select('slot'+i+'-'+t,slot,
        Array.from('ABCD-',c=>[c,c]),c=>edit(next=>{row.slots[t]=c;Project.writeChain(next,rows,count);})))).join('')+
        field(local('Plays','次数','次數'),input('repeat'+i,{min:1,max:16},row.repeat,n=>edit(next=>{
          row.repeat=n;Project.writeChain(next,rows,count);
        })))+'</div>';
    }
    return html;
  }

  function render(){
    const {b,track:t,step:s,part,editable}=state(),rows=Project.events(b);
    const count=rows.filter(e=>e.track===t&&e.step===s).length;
    $('eventSummary').textContent=local('Step events ','本步事件 ')+count+' · '+local('Used ','已用 ')+rows.length+'/128';
    status.textContent='';
    if(!section.open)return;
    actions.clear();scales.clear();
    const fm=Project.engine(b,t)===12;
    const tabs=[
      ['play',Project.instrument(b,t)?local('Techniques','技法'):local('Sound','音色')],
      ['step',local('Step','步进','單步')],['track',local('Track','音轨','音軌')],['fx','FX'],
      ...(fm?[['voice','FM6']]:[]),
      ['samples',local('Samples','采样','取樣')],['project',local('Project','工程','專案')],['sounds',local('Presets','预设','預設音色')]
    ];
    if(!fm&&tab==='voice')tab='play';
    panel.innerHTML='<div class="advTabs">'+tabs.map(([key,text])=>button(key,text,()=>{tab=key;render();},tab===key)).join('')+'</div>'+
      (tab==='project'?project(b):tab==='samples'?sampleBank(b,t):!editable?hint(local('Choose a factory sound above.','请先选择出厂音色。','請先選擇出廠音色。')):
        tab==='sounds'?presets.html(b,t):tab==='voice'?fmVoice(b,t):tab==='step'?stepControls(b,t,s,part):
        tab==='track'?parameters(b,t):performance(b,t,s,rows,tab==='fx'));
  }
  const presets=createPresets({state,edit,render,select,button,field,hint});
  return render;
}
