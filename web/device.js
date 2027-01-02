// SPDX-License-Identifier: GPL-3.0-only
// Project operations over the Felucca editor protocol. Slot writes never target the live object.
const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const to64 = b => btoa(String.fromCharCode(...b));
const equal = (a,b) => a.length===b.length && a.every((v,i)=>v===b[i]);
const bytesText = b => String.fromCharCode(...b).split('\0')[0].trim();
const slotName = k => 'ABCD'[k];
const projectName = b => b.length ? bytesText(b.slice(-16,-4)) || 'Untitled' : 'Empty';
const requireOK = (ok,msg) => { if(!ok) throw Error(msg); };
function projectHash(b) {
  let hash=2166136261;
  for(const x of b.subarray(0,-4))hash=Math.imul(hash^x,16777619);
  return hash>>>0;
}
function projectChecksumOK(b) {
  return b.length===3840 && new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(3836,true)===projectHash(b);
}
function projectFormat(b) {
  const code=bytesText(b.slice(0,4));
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
  requireOK(b.length===3840 && code==='SZP1' && v.getUint32(4,true)===3840,'Choose a 3,840-byte SZP1 project.');
  requireOK(projectChecksumOK(b),'Project checksum mismatch.');
  requireOK(!b[65] && !b[67] && b[63]===4 && b[66]===114,'Unknown SiZhu index table.');
  const {slots,control_revisions:revs,engine_id:sz}=catalogData.engine;
  const valid=ok=>requireOK(ok,'Unsupported SZP1 instrument or control layout.');
  const isSz=t=>b[182+692*t]===sz;
  // Temperament 0 equal, 1 Pythagorean, 2 just; tonic 0 (C) to 11 (B), only with a temperament.
  valid(b[3812]<3 && b[3813]<12 && (b[3812] || !b[3813]) && !b[3822] && !b[3823] && b[2920]<=128);
  valid(b[2921]<16 && b[2836]<=16);
  for(let i=0;i<b[2836];i++){
    const p=2840+5*i;
    valid(b[p+4]>=1&&b[p+4]<=16&&b.subarray(p,p+4).every(x=>x<=4));
  }
  for(let t=0;t<4;t++){
    const off=68+692*t, id=v.getUint16(3760+4*t,true), cursor=v.getUint16(3762+4*t,true);
    valid(revs[b[off+114]]===b[3808+t]);
    valid(b[3818+t]<=32 && (b[3818+t] || !b[3814+t]));
    valid(b.subarray(off,off+114).every(x=>x<=191));
    for(let i=0;i<64;i++){
      const p=off+116+i*9,m=b[p+4];
      valid(m<128&&(m&7)<=4&&(m>>3&3)<=2&&(b[p+8]&127)<=112&&!(b[p+7]&~b[p+6]));
    }
    if(isSz(t)){
      for(const k of [50,53,56,59,104]){
        requireOK(!(b[off+k]===76&&b[off+k+1]!==64&&(k===104||b[off+k-1]!==64)),
          local('Continuous instrument modulation is unavailable.','无法连续调制乐器编号。','無法連續調變樂器編號。'));
      }
      valid(slots.includes(id) && b[off+106]===64);
      valid(!b[off+115] || (b[off+115]===255 && !cursor && slots[t]===id));
    } else valid(!id && !cursor);
  }
  for(let i=0;i<128;i++){
    const pos=2924+3*i, mask=1<<(i%8), at=i>>3;
    const active=i<b[2920] && isSz(b[pos]>>6);
    if(b[3776+at]&mask) valid(active && slots.includes(v.getUint16(pos+1,true)));
    else valid(!(b[3792+at]&mask) && !(active && (b[pos+1]&127)===106));
  }
  const seen=new Set();
  for(const {track,step,param,value} of Project.events(b)){
    const key=(64*track+step)*128+param;
    valid(!seen.has(key)&&controls.automatable(param)&&value>=-64);
    seen.add(key);
  }
  return 'direct';
}
function firmwareFormat(version,identity){
  return firmware.some(f=>f.editor===version && f.product===identity)?'direct':null;
}
// Display the reason a project cannot be loaded, even when replacement is supported.
function slotIssue(d,b){
  if(!b.length)return '';
  if(bytesText(b.slice(0,4))!=='SZP1')return projectChecksumOK(b)?'Not an SZP1 project':'Project checksum mismatch.';
  try{return projectFormat(b)===d.format?'':'This project uses a different SiZhu format.';}
  catch(e){return e.message;}
}
function parseProject(file) {
  if(file?.format==='sizhu-project')return Project.encode(file);
  requireOK(file?.format==='felucca-project' && file.version===1 && file.object?.size===3840,local('Choose a SiZhu or Felucca project JSON file.','请选择丝竹或 Felucca 单个工程的 JSON 文件。','請選擇單一絲竹或 Felucca 專案的 JSON 檔案。'));
  const b=from64(file.object.data);
  requireOK(b.length===file.object.size && bkCrc(b)===file.object.crc,'Project file checksum mismatch.');
  projectFormat(b);
  if(file.samples!==undefined)Project.setSamples(b,Samples.fromJSON(file.samples));
  return b;
}
function legacyFile(bytes,slot,firmware) {
  return {format:'felucca-project',version:1,firmware,created:new Date().toISOString(),slot,
    ...(Project.samples(bytes).length?{samples:Project.samples(bytes).map(Samples.toJSON)}:{}),
    object:{size:bytes.length,crc:bkCrc(bytes),data:to64(bytes)}};
}
function checkPorts(access) {
  const matches=group=>[...group.values()].filter(p=>p.state!=='disconnected' && /fm-1|felucca|SMK|elite|ota|composite|sinco|usb-midi/i.test(p.name));
  const inputs=matches(access.inputs), outputs=matches(access.outputs);
  requireOK(inputs.length<=1 && outputs.length<=1,local('Select one device and retry.','请选择一台设备后重试。','請選擇一台裝置後重試。'));
  return {input:inputs[0],output:outputs[0]};
}
async function findDevice(access) {
  checkPorts(access);
  const updater=new Updater(access);
  const dev=await updater.find(id=>/^(ota-)?(FM-1|SMK-37 (?:Elite|Pro))$/.test(id.model),{studio:true});
  requireOK(dev,local('No synthesizer found. Check the USB cable and close other MIDI editors.',
    '未找到合成器设备。请检查 USB 数据线并关闭其他 MIDI 编辑器。','找不到合成器裝置。請檢查 USB 傳輸線並關閉其他 MIDI 編輯器。'));
  dev.link.close();
  const {input,output}=dev.link;
  const checkPair=()=>{
    const pair=checkPorts(access);
    requireOK(input===pair.input && output===pair.output,'Device changed. Reconnect first.');
  };
  checkPair();
  const loader=dev.id.model.startsWith('ota-');
  const smk=dev.id.model.includes('SMK-37 '),model=dev.id.model;
  const updateSmk=()=>local('Install the latest SiZhu development build for SMK-37, then reconnect.',
    '请先安装最新版 SMK-37 丝竹开发版，再重新连接。','請先安裝最新版 SMK-37 絲竹開發版，再重新連接。');
  // Stock, LiuShang, OTA and short IDs must never receive editor commands.
  if(smk)requireOK(/^SMK-37 (Elite|Pro)_8964053$/.test(dev.id.text),updateSmk());
  const port=new BackupConnection(input,output);
  // The shared MIDI link has a single reply slot. Serialize editor reads,
  // writes and transport while forwarding unsolicited WATCH notifications.
  let tail=Promise.resolve();
  const request=(cmd,args=[],timeout=4000)=>{
    const next=tail.then(()=>{checkPair();return port.request([cmd,args],{timeout});});
    tail=next.catch(()=>{});
    return next;
  };
  const device={input,output,port,request,loader,model,smk,version:dev.id.text,updater,identity:dev.id.text};
  const reply=input.onmidimessage;
  input.onmidimessage=e=>{
    reply(e);
    const b=e.data;
    if(device.push&&b.length>=6&&equal(b.slice(0,4),[240,125,70,76])&&b.at(-1)===247)
      device.push(b[4],Array.from(b.slice(5,-1)));
  };
  try {
    if(!loader && (/felucca/i.test(dev.name)||dev.id.version>=900)) {
      let info;
      try{info=await request(1,[],smk?1500:4000);}
      catch(error){if(smk)throw Error(updateSmk());throw error;}
      device.version=bytesText(info.slice(0,24));
      if(smk){
        const storage=info.at(-4);
        requireOK(device.version==='SiZhu '+model.slice(7)+' 053' && catalogData.simulator==='SiZhu SZ53' &&
          [0,1,2].includes(storage) && equal(info.slice(-6),[0x37,2,storage,0x58,1,82]),updateSmk());
        requireOK(storage!==0,local('Cannot verify device storage. Reconnect after checking the flash.',
          '无法验证设备闪存，请检查后重新连接。','無法驗證裝置快閃記憶體，請檢查後重新連線。'));
        requireOK(storage===2,local('Back up first. Power on holding BT + PATCH for 3 seconds to initialize SiZhu storage. This erases previous settings and projects.',
          '请先备份。按住 BT + PATCH 开机并持续 3 秒，初始化丝竹存储。这会清除原有设置和工程。',
          '請先備份。按住 BT + PATCH 開機並持續 3 秒，初始化絲竹儲存空間。這會清除原有設定和專案。'));
        device.format='direct';
      }else{
        requireOK(/^SiZhu SZ[1-9][0-9]{1,3}$/.test(device.version) || /^FELUCCA /.test(device.version),'Unknown editor protocol.');
        device.format=firmwareFormat(device.version,device.identity);
      }
      // SiZhu INFO trailer: current-project transport v1, command 82.
      device.canPlay=!!device.format && equal(info.slice(-3),[0x58,1,82]);
      const off=info.indexOf(0)+1;
      device.studio=!!device.format&&(smk||device.version===catalogData.simulator)&&
        equal(info.slice(off,off+5),[16,114,27,64,106])&&
        info.some((x,i)=>x===0x53&&info[i+1]===1&&info[i+2]===3);
      if(smk){
        requireOK(device.studio,updateSmk());
        await readInstrumentBank(device);
        requireOK(device.instruments.size===catalogData.engine.slots.length,updateSmk());
      }
      device.editor=true;
    }
    return device;
  } catch(e) { port.close(); throw e; }
}
async function listObjects(d) {
  return bkManifest(await d.request(65));
}
async function readObjectChunk(d,id,off,n) {
  const a=await d.request(66,[id,...bkU32(off),n&127,n>>7]);
  bkCheck(a[1]);
  requireOK(a[0]===id && bkR32(a,2)===off && (a[7]|a[8]<<7)===n,'Unexpected read offset. Retry.');
  return bkUnpack(a.slice(9),n);
}
async function getObject(d,o,progress=()=>{}) {
  const b=new Uint8Array(o.size);
  for(let off=0;off<o.size;off+=256) {
    const n=Math.min(256,o.size-off);
    b.set(await readObjectChunk(d,o.id,off,n),off);
    progress((off+n)/o.size);
  }
  requireOK(bkCrc(b)===o.crc,'Device contents changed. Refresh the slots.');
  return b;
}
async function readSlots(d) {
  const manifest=await listObjects(d);
  const next=[];
  for(const o of manifest.slice(2,6)) next.push(await getObject(d,o));
  d.slots=next;
  if(d.format)d.samples=await Samples.list(d,manifest);
}
// SZ48 and earlier read the temperament bytes as reserved: they refuse the project and then lock its slot.
function temperamentOK(version,b) {
  const release=/^SiZhu (?:SZ|Elite |Pro )(\d+)$/.exec(version||'');
  return !b[3812] || (!!release && +release[1]>48);
}
// ED_NAMES lists local slots in order. SZ45–48 have the first 45 sounds,
// SZ49–51 the first 52. Verify every name before using a shorter bank.
async function readInstrumentBank(d) {
  if(d.instruments)return;
  const {names}=catalogData.panel,{engine_id,slots}=catalogData.engine;
  const a=await d.request(10,[engine_id]),count=a[1];
  const check=ok=>requireOK(ok,local('Incompatible instrument table.','真机乐器表不兼容。','實機樂器表不相容。'));
  check(a[0]===engine_id&&count>=45&&count<=names.length);
  let p=2;
  for(let i=0;i<count;i++){
    const end=a.indexOf(0,p);
    check(end>=p&&bytesText(a.slice(p,end))===names[i]);
    p=end+1;
  }
  d.instruments=new Set(slots.slice(0,count));
}
const missingInstrument=()=>local('This device lacks an instrument used in the project. Choose another sound or update the firmware.',
  '真机缺少工程中的乐器，请改用其他音色或更新固件。','實機缺少專案中的樂器，請改用其他音色或更新韌體。');
function instrumentsFit(d,b) {
  const ids=[0,1,2,3].map(t=>Project.instrument(b,t));
  // Parameter 106 on other engines is an ordinary control, not a permanent ID.
  return ids.every(id=>!id||d.instruments.has(id))&&Project.events(b).every(e=>
    e.param!==106||!ids[e.track]||d.instruments.has(e.value));
}
async function checkProjectBank(d,b) {
  if(d.smk)requireOK(!Samples.referenced(b).has(3)&&!Project.samples(b).some(s=>s.slot===3),
    local('SMK-37 has USR1 and USR2. Remove USR3 audio and assignments before transfer.',
      'SMK-37 只有 USR1 和 USR2。请先移除 USR3 的采样和音色引用。',
      'SMK-37 只有 USR1 和 USR2。請先移除 USR3 的取樣和音色參照。'));
  // Earlier firmware treats the link bytes as reserved and locks an unsupported slot.
  if(b.subarray(3818,3822).some(Boolean)){
    const version=/^SiZhu (?:SZ|Elite |Pro )(\d+)$/.exec(d.version);
    requireOK(version && Number(version[1])>=53,local('User Bank links require SZ53 or newer. Update the firmware before sending this project.',
      '此工程关联了用户音色，请先更新到 SZ53 或更高版本再传输。','此專案關聯了使用者音色，請先更新至 SZ53 或更新版本再傳輸。'));
  }
  await readInstrumentBank(d);
  requireOK(instrumentsFit(d,b),missingInstrument());
}
async function writeProject(d,k,b,previousCRC,progress) {
  requireOK(Number.isInteger(k) && k>=0 && k<4,'Unknown slot.');
  requireOK(projectFormat(b)===d.format,'This project uses a different SiZhu format.');
  requireOK(temperamentOK(d.version,b),local('This project uses a temperament. Update the firmware before you send it.',
    '此工程使用了五度相生律或纯律，请先更新固件再传输。','此專案使用了五度相生律或純律，請先更新韌體再傳輸。'));
  await checkProjectBank(d,b);
  const id=2+k;
  async function put(op,payload=[]) {
    const a=await d.request(67,[op,id,...payload]);
    requireOK(a.length===3 && a[0]===op && a[1]===id,'Unexpected write reply.');
    bkCheck(a[2]);
  }
  await put(0,[...bkU32(b.length),...bkU32(bkCrc(b))]);
  try {
    for(let off=0;off<b.length;off+=256) {
      await put(1,[...bkU32(off),...bkPack(b.subarray(off,off+256))]);
      progress((off+256)/b.length);
    }
    if(previousCRC===null)await put(2);
    else await put(4,bkU32(previousCRC)); // Only the reviewed, backed-up slot may be replaced.
  } catch(e) { await put(3).catch(()=>{}); throw e; }
  const after=await getObject(d,(await listObjects(d))[id]);
  requireOK(equal(after,b),local('Slot '+slotName(k)+' was written but readback differs. Refresh and check the slot before continuing.','槽位 '+slotName(k)+' 写入后回读不一致。请刷新并检查槽位。','槽位 '+slotName(k)+' 寫入後讀回的資料不一致。請重新讀取並檢查槽位。'));
  d.slots[k]=after;
}
async function assetBytes(key) {
  const url=catalogData.urls[key];
  const response=await fetch(url,{mode:'same-origin',redirect:'error'});
  requireOK(response.ok,local('Download failed. Reload and try again.','下载失败，请刷新页面后重试。','下載失敗，請重新整理頁面後再試一次。'));
  return new Uint8Array(await response.arrayBuffer());
}
async function firmwareImage(f,downloaded) {
  const raw=downloaded??await assetBytes('fw-'+f.tag);
  requireOK(raw.length===f.size,'Incorrect firmware file size.');
  requireOK(await sha256hex(raw)===f.sha,'Firmware SHA-256 mismatch. Check the file and selected version.');
  const pkg=new Package(raw);
  requireOK(pkg.product===f.product,'Incorrect firmware identity.');
  return logicalImage(raw);
}
