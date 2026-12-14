// SPDX-License-Identifier: GPL-3.0-only
// The basic inspector stays usable with this panel closed. All edits go through
// Studio's existing copy, checksum, undo and audition path.
function createAdvanced(state,edit,pitch){
  const section=$('advanced'),panel=$('advancedPanel'),status=$('editStatus');
  const {base,offset,view}=Project;
  const actions=new Map();
  let tab='play',whole=false,group=0,extra=0;
  const range=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
  const offOn=()=>[local('Off','关','關'),local('On','开','開')];
  const label=d=>local(techniqueNames[d.zh]||d.key.replace(/[A-Z]/g,c=>' '+c.toLowerCase()).replace(/^./,c=>c.toUpperCase()),d.zh);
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
    const copy={...d,table:displayTable(k,type,b[base(t)+102]-64)};
    if(k>=97&&k<=99&&type){
      const index=type<5?0:type===5?1:2;
      copy.zh=[['驱动','音色','音量'],['位深','采样率','低通'],['速率','深度','反馈']][index][k-97];
      copy.key=[['Drive','Tone','Level'],['Bits','Rate','Filter'],['Rate','Depth','Feedback']][index][k-97];
    }
    if([18,30,47,118].includes(k)){
      const order=k===47?[0,3,1,4,2,5]:k===118?[9,8,7,6,12,0,10,1,11,4,2,5,3]:[9,8,7,6,0,1,4,2,5,3];
      copy.options=order.map(i=>[i,d.options[i]]);
    }
    // SZ47 exposes SHP in the shared panel, but sz_render reads CUT only.
    if(k===7||k===15){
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
      if(live.active)dispatch(el,el);
    }
    const key=number.dataset.action;
    if(scales.has(key))$('unit-'+key).textContent=scales.get(key)[el.value]??el.value;
  };
  section.ontoggle=render;

  function performance(b,t,s,rows){
    const id=Project.instrument(b,t),enabled=!!(b[2921]&(1<<t));
    const active=whole?id:Project.effective(rows,t,s,106,id);
    const defs=controls.forModel(active),model=models.find(m=>m.id===active);
    const here=rows.filter(e=>e.track===t&&e.step===s);
    const change=(k,value,mode,drag)=>edit(next=>{
      if(whole){next[base(t)+k]=value+64;return;}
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
      const initial=k===106?id:b[base(t)+k]-64;
      const value=whole?initial:Project.effective(rows,t,s,k,initial);
      const update=(v,drag)=>change(k,v,mode==='inherit'?'lock':mode,drag);
      const modeLabel=name+local(' · Apply to',' · 作用范围',' · 作用範圍');
      const modes=[['inherit',local('Inherit','沿用')],['lock',local('This step','仅本步','僅本步')],['automation',local('From here','从此步起','從此步起')]];
      const modeSelect=whole?'':select('mode'+k,mode,modes,m=>change(k,value,m),modeLabel);
      const special=d.key==='diziType'?local('Bangdi → Qudi','梆笛 → 曲笛'):d.key==='ruanType'?local('Zhongruan → Daruan','中阮 → 大阮'):'';
      const title='<label for="adv-value'+k+'">'+(k>=110?'<small>K'+(k-109)+'</small> ':'')+esc(name)+
        (special?'<small class="ends">'+special+'</small>':'')+'</label>';
      let widget;
      if(k===106)widget=select('value106',value,models.map(m=>[m.id,local(m.en,m.zh)+' · '+m.id]),v=>update(Number(v)));
      else if(d.options)widget=input('value'+k,d,value,update);
      else widget='<div class="fader"><input type="range" min="'+d.min+'" max="'+d.max+'" value="'+value+
        '" aria-label="'+esc(name)+'" data-output="adv-value'+k+'"'+bind('range'+k,(v,drag)=>update(Number(v),drag))+'>'+
        input('value'+k,d,value,update)+'</div>';
      return '<div class="controlRow'+(!whole&&event?' programmed':'')+'">'+title+widget+modeSelect+'</div>';
    }
    const scope='<div class="scope">'+
      button('stepScope',local('Step ','第 ')+(s+1)+local('',' 步'),()=>{whole=false;render();},!whole)+
      button('trackScope',local('Track defaults','整轨默认值','整軌預設值'),()=>{whole=true;render();},whole)+
      '<strong>T'+(t+1)+' · '+esc(local(model.en,model.zh))+'</strong></div>';
    const info=whole?local('Existing step events still override these defaults.','原有的单步设置和自动化仍会覆盖这些默认值。','原有的單步設定和自動化仍會優先於這些預設值。'):
      local('Moving a slider locks this step. From here holds until the next change or loop. Inherit removes the event.',
      '拖动滑块只改本步。“从此步起”持续到下次变化或循环结束。“沿用”移除本步设置。',
      '拖曳滑桿只會改變本步。「從此步起」會延續到下次變化或循環結束。「沿用」會移除本步設定。');
    const toggle=field(local('Track events','本轨事件','本軌事件'),select('enabled',Number(enabled),offOn(),v=>edit(next=>{
      if(Number(v))next[2921]|=1<<t;else next[2921]&=~(1<<t);
    })));
    let html=scope+hint(info);
    if(!whole){
      if(!enabled&&rows.some(e=>e.track===t))html+=hint(local('Events are off. Turn them on below to hear changes.','本轨事件已关闭，在下方开启即可听到变化。','本軌事件已關閉，在下方開啟即可聽到變化。'));
      html+=row(106);
    }
    html+=[110,111,112,113,107,108,109].map(row).join('');
    if(!whole){
      const other=here.filter(e=>e.param<106).map(e=>e.param);
      html+=other.map(row).join('');
      const available=defs.flatMap((d,k)=>k<106&&catalogData.panel.motion.includes(k)&&!other.includes(k)?[[k,label(control(d,k,b,t))]]:[]);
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
      if(!a.notes.length)a.type='rest';
      delete a.unusedNotes;
    });
    let html='<div class="scope"><strong>T'+(t+1)+' · '+local('Step ','第 ')+(s+1)+local('',' 步')+'</strong>'+
      chord.map((n,i)=>'<span class="'+(i===part?'currentNote':'')+'">'+pitch(n)+'</span>').join('')+
      button('addNote',local('Add note','添加和弦音','新增和弦音'),add,undefined,chord.length>=4)+
      button('removeNote',local('Remove note','移除选中音','移除選取的音'),remove,undefined,!chord.length)+'</div>';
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
    const p=base(t),defs=controls.forModel(Project.instrument(b,t));
    let html='<div class="scope"><strong>T'+(t+1)+'</strong>'+select('group',group,groups.map(g=>g[0]),v=>{group=Number(v);render();},local('Parameter group','参数组','參數組'))+'</div>';
    if(group===1)html+=hint(local('Shortening a pattern keeps hidden steps. Changing length or division restarts playback.',
      '缩短步数会保留隐藏的内容。调整步数或时值时，试听会从头开始。',
      '縮短步數會保留隱藏的內容。調整步數或時值時，試聽會從頭開始。'));
    html+=fields(groups[group][1].map(i=>{
      const d=control(defs[i],i,b,t);
      if([50,53,56,59,104].includes(i)){
        d.options=d.options.flatMap((name,k)=>k===12?[]:[[k,k===3?local('Shape (inactive)','波形（无效）','波形（無效）'):k>=13&&k<=19?label(defs[k+94]):name]]);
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

  function project(b){
    const v=view(b),route=b[3311]&128?5:v.getInt16(36,true),channels=Project.midi(b);
    const name=String.fromCharCode(...b.slice(3824,3836)).split('\0')[0];
    const title=field(local('FM-1 name · ASCII','机身名称 · ASCII','機身名稱 · ASCII'),'<input type="text" '+(live.active?'disabled ':'')+'maxlength="12" pattern="[ -~]*" value="'+esc(name)+'"'+bind('name',value=>edit(next=>{
      next.fill(0,3824,3836);next.set(new TextEncoder().encode(value),3824);
    })) +'>');
    let html=(live.active?hint(local('Rename the project after ending sync.','结束同步后可修改工程名。','結束同步後即可修改專案名稱。')):'')+fields(title+field(local('Selected track','选中轨道','選取的音軌'),select('selected',b[62],['T1','T2','T3','T4'],x=>edit(next=>next[62]=Number(x))))+
      [1,2,3,4,5,6,7,24,8,9,10,11,14].map(i=>{
        const d=control(controls.globals[i],114+i,b,0);
        return field(label(d),input('global'+i,d,i===14?route:v.getInt16(8+2*i,true),x=>edit(next=>{
          if(i===14)Project.setMidi(next,x,channels);else view(next).setInt16(8+2*i,x,true);
        })));
      }).join(''));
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
    const tabs=[['play',local('Techniques','技法')],['step',local('Step','步进','單步')],['track',local('Track','音轨','音軌')],['project',local('Project','工程','專案')],['sounds',local('Presets','预设','預設音色')]];
    panel.innerHTML='<div class="advTabs">'+tabs.map(([key,text])=>button(key,text,()=>{tab=key;render();},tab===key)).join('')+'</div>'+
      (tab==='project'?project(b):!editable?hint(local('Select a regular SiZhu track.','请选择普通丝竹音轨。','請選擇一般的絲竹音軌。')):
        tab==='sounds'?presets.html(b,t):tab==='play'?performance(b,t,s,rows):tab==='step'?stepControls(b,t,s,part):parameters(b,t));
  }
  const presets=createPresets({state,edit,render,select,button,field,hint});
  return render;
}
