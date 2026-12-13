// SPDX-License-Identifier: GPL-3.0-only
const languageKey='sizhu.installer.language';
let chinese=false;
try { chinese=localStorage.getItem(languageKey)==='zh-Hans'; } catch { /* Storage is optional on file URLs. */ }
const local=(en,zh)=>chinese?zh:en;
const techniqueNames={
  '摇指':'finger tremolo','揉弦':'vibrato','刮奏':'glissando','泛音':'harmonics','颤弓':'bow tremolo','弓压':'bow pressure','滑音':'slide','吐音':'tonguing',
  '气震音':'breath vibrato','花舌':'flutter tongue','滚奏':'roll','击点':'strike position','击力':'strike force','止音':'damping','吟猱':'pitch inflection',
  '按弦':'stopped strings','轮指':'finger roll','绞弦':'twisted strings','扫弦':'strum','闷音':'palm muting','弹挑':'alternate picking','拨弦':'pluck',
  '轮音':'hammer roll','颤竹':'hammer tremolo','反竹':'reverse mallet','气声':'breath noise','震音':'tremolo','和音':'harmony','副管':'drone pipe','颤音':'trill','鼓边':'rim stroke'
};
const englishTechnique=k=>techniqueNames[k]||k;
const zhText={
  'SZP1 · Guzheng tremolo timing':'SZP1 · 古筝摇指节奏',
  'Project transfers require SZ40 or SZ41.':'传输项目需要 SZ40 或 SZ41 固件。',
  'This project uses a different SiZhu format.':'项目格式与当前丝竹固件不兼容。',
  'SZP1 · High erhu C6 and C♯6':'SZP1 · 二胡高音 C6 和 C♯6',
  'Unsupported SZP1 instrument or control layout.':'此版本不支持工程中的乐器或控制布局。',
  'No compatible project slot.':'没有可用的兼容槽位。',
  'Connect':'连接','Disconnect':'断开连接','Disconnected':'未连接','Offline':'离线','Refresh to read':'请刷新','Unavailable':'不可用',
  'Untitled':'未命名','Empty':'空','Load':'载入','Install':'安装','Cancel':'取消','Close':'关闭','Confirm':'确认','Resume':'继续安装',
  'Review recovery':'查看恢复选项','Review installation':'查看安装选项','Save backup':'保存备份',
  'All':'全部','Strings':'弹拨与击弦','Bowed':'拉弦','Winds':'吹管','Percussion':'打击乐','Imported':'已导入',
  'Choose a project slot':'选择项目槽位','Confirm installation':'确认安装','Back up before updating':'更新前备份','Sources & credits':'来源与致谢',
  'Starting update':'正在启动更新','Verifying firmware':'正在校验固件','Waiting for the update loader':'等待更新程序启动',
  'Writing firmware':'正在写入固件','Waiting for reboot':'等待重启','Checking installed version':'正在检查已安装的版本',
  'Looking for your FM-1…':'正在查找 FM-1…','Reading the four project slots…':'正在读取四个项目槽位…','Backing up the FM-1…':'正在备份 FM-1…',
  'Disconnected.':'已断开连接。','Slots refreshed.':'已刷新槽位。','Complete backup verified. Check your browser downloads.':'完整备份已通过校验。请查看浏览器下载记录。',
  'Checking saved projects…':'正在检查已保存的项目…',
  'FM-1 in update mode. Resume with the same firmware package.':'FM-1 处于更新模式，请选择上次使用的固件包继续安装。',
  'FM-1 connected. Install SiZhu firmware to use the project library.':'已连接 FM-1。请安装丝竹固件后再使用项目库。',
  'USB disconnected. Reconnect and check your slots.':'USB 已断开。请重新连接并检查槽位。','Device disconnected.':'设备已断开。',
  'MIDI permission denied. Allow MIDI and SysEx in your browser settings.':'未获得 MIDI 权限。请在浏览器设置中允许 MIDI 和 SysEx 访问。',
  'Previews and downloads are available here. Use desktop Chrome or Edge for USB MIDI.':'当前可以试听和下载。连接 USB MIDI 请使用桌面版 Chrome 或 Edge。',
  'Open this site in desktop Chrome or Edge for USB MIDI.':'请用桌面版 Chrome 或 Edge 打开此网站以使用 USB MIDI。',
  'Connect only one FM-1, then retry.':'请只连接一台 FM-1 后重试。','FM-1 not found. Use a USB data cable, close other MIDI editors and try again.':'未找到 FM-1。请检查 USB 数据线，关闭其他 MIDI 编辑器后重试。',
  'Unknown editor protocol.':'无法识别编辑器协议。','Unknown slot.':'无法识别槽位。','Slot is empty.':'此槽位为空。','Could not load this slot.':'无法载入此槽位。',
  'Could not play the preview.':'无法播放试听音频。','Select individual .fun or project JSON files.':'请选择单个 .fun 文件或项目 JSON 文件。',
  'Choose a 3,840-byte SZP1 project.':'请选择 3,840 字节的 SZP1 项目。','Project checksum mismatch.':'项目校验失败。',
  'Unknown SiZhu index table.':'无法识别丝竹乐器索引表。','Choose a single Felucca project JSON file.':'请选择单个 Felucca 项目的 JSON 文件。',
  'Project file checksum mismatch.':'项目文件校验失败。','Invalid JSON file.':'JSON 文件无效。',
  'Unexpected read offset. Retry.':'读取位置异常，请重试。','Device contents changed. Refresh the slots.':'设备内容已改变，请刷新槽位。',
  'Unexpected write reply.':'设备写入响应异常。','Contents changed. Check the device again.':'内容已改变，请重新检查设备。',
  'Device contents changed. Review the slot again.':'设备内容已改变，请重新检查槽位。',
  'Incorrect firmware file size.':'固件文件大小不正确。',
  'Firmware SHA-256 mismatch. Check the file and selected version.':'固件 SHA-256 校验失败。请核对文件和所选版本。','Incorrect firmware identity.':'固件标识不匹配。',
  'Recovery interrupted. Reconnect and resume with the same build.':'恢复中断。请重新连接并选择相同版本继续安装。',
  'Device changed. Reconnect first.':'设备已改变，请先重新连接。','The connected device changed. Reconnect before installing.':'连接的设备已改变。请重新连接后再安装。',
  'Stop playback first':'请先停止播放。','Invalid archive object':'备份对象无效。','Archive data failed validation':'备份数据校验失败。','Flash write failed':'闪存写入失败。','Start a fresh backup':'请重新备份。',
  'Backup timed out. Keep the FM-1 connected and stopped.':'备份超时。请保持 FM-1 连接并停止播放。',
  'Backup connection closed or busy':'备份连接已关闭或正忙。','Backup connection closed':'备份连接已关闭。',
  'The device changed during backup. Try again while stopped.':'备份期间设备内容发生变化。请停止播放后重试。',
  'Backup checksum mismatch':'备份校验失败。','Unsupported archive protocol':'不支持此备份协议。','Incomplete archive manifest':'备份清单不完整。',
  'Unexpected backup reply':'备份响应异常。','Invalid archive bytes':'备份数据无效。','Invalid archive number':'备份数值无效。',
  'Unexpected archive object':'备份对象异常。','Archive object too large':'备份对象过大。','Short archive chunk':'备份数据块不完整。',
  'Trailing archive bytes':'备份末尾有多余数据。','Invalid backup object':'备份对象无效。','Invalid sample backup':'采样备份无效。','Short sample backup':'采样备份不完整。',
  'Invalid sample zone':'采样区域无效。','Backup is missing the current music or settings':'备份缺少当前音乐或设置。'
};
const tr=key=>chinese && Object.hasOwn(zhText,key)?zhText[key]:key;
const otaErrors={
  notfound:'未找到 FM-1。请检查 USB 数据线并关闭其他 MIDI 编辑器。',model:'固件与设备型号不匹配。',badreq:'固件读取请求异常。',
  noloader:'未检测到更新程序。请重新插拔 USB 数据线，选择相同固件继续安装。',
  noreturn:'FM-1 未重新连接。请检查设备并重新开机。',mismatch:'设备报告的固件版本与预期不一致。'
};
function errorText(e) {
  if(e.name==='NotAllowedError')return 'MIDI permission denied. Allow MIDI and SysEx in your browser settings.';
  if(e.name==='SyntaxError')return 'Invalid JSON file.';
  if(otaErrors[e.code])return ()=>local(e.message,otaErrors[e.code]);
  if(['lost','stopped'].includes(e.code))return ()=>local(e.message,e.message.includes('nothing was written')?
    '更新在写入前中断，尚未写入固件。请检查连接。':'固件写入中断。请重新连接设备，选择相同固件继续安装。');
  return e.message;
}
const staticLabels=[...document.querySelectorAll('[data-zh]')].map(node=>[node,node.innerHTML]);
function translateHeader(){
  const lang=chinese?'zh-Hans':'en';
  document.documentElement.lang=lang;
  document.title=local('SiZhu · FM-1 Installer','丝竹 · FM-1 安装器');
  for(const [node,en] of staticLabels)node.innerHTML=local(en,node.dataset.zh);
  document.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.lang===lang));
  document.querySelector('nav').setAttribute('aria-label',local('Sections','页面导航'));
  $('filter').placeholder=local('Search by title, instrument, ID or technique','搜索曲名、乐器、ID 或技法');
  $('filter').setAttribute('aria-label',$('filter').placeholder);
  $('lookup').placeholder=local('Search by instrument, number or piece','搜索乐器、编号或曲名');
  $('lookup').setAttribute('aria-label',local('Search repertoire','搜索名曲'));
  $('refresh').title=local('Refresh slots','刷新槽位');
  $('refresh').setAttribute('aria-label',$('refresh').title);
}
const listeningNotes={
  1:'Compare the bent notes in Lotus Emerging from the Water with the slides and pauses in Lady Liu Qingniang.',
  5:'In Three Variations on Plum Blossoms, listen for the guqin harmonics over the sustained xiao line.',
  6:'Compare the sweeping strums of Ambush from Ten Sides with the rippling tremolo in Flute and Drum at Sunset.',
  7:'The first two performances use the zhongruan and the last two use the daruan. The last piece comes from the guqin repertoire.',
  8:'Listen for the clear attack of each note in the fast high passages.',
  9:'Listen to the alternating strokes in Plum Blossom Tune, then compare Waves Washing the Sand with the pipa version.',
  10:'In Deep in the Night, follow the short yueqin notes between the long jinghu bow strokes.',
  11:'Listen for the decay of the solo arpeggios, then try the concerto.',
  12:'Listen to the two hammers turn isolated raindrops into a stream of notes in Rain on Banana Leaves.',
  33:'Listen for the way the rod bends the pitch of a single harmonic.',
  34:'Compare the vocal accompaniment in Xilinjiang with the solo in Lift Your Veil. Both projects use the bass rawap.',
  2:'Compare how the bow changes shape the phrases in Liu Tianhua’s A Beautiful Evening and Lament in Illness.',
  15:'Compare the ornamented long tones in Autumn Moon over the Calm Lake with the bouncing notes of A Hungry Horse Shakes Its Bell.',
  16:'Follow the lower voice in the erhu and zhonghu duet Meeting at the Oboo.',
  17:'Compare the high and midrange banhu in the first piece.',
  18:'Compare Deep in the Night with the yueqin and drum versions. Listen for the short bow strokes in Lady Liu Qingniang.',
  40:'Compare the hoofbeat rhythm of Ten Thousand Galloping Horses with the long bows of Swan Goose.',
  41:'Listen for speech-like slides in Song Fei’s performance.',
  3:'Listen for breath changes in Flight of the Partridge and the opera-like accents of Three, Five, Seven.',
  19:'In Moon over the Mountain Pass, listen to the breath in the long notes and how each phrase fades.',
  20:'Follow the highest voice as the players pass a phrase between them.',
  21:'Begin with the deep, breathy solo. The other two pieces are modern song arrangements.',
  22:'Listen for the change in attack as the player moves between pipes.',
  23:'Listen for the alternation of single notes and chords in The Peacock Spreads Its Tail.',
  24:'Listen for bird calls in Birds Paying Homage to the Phoenix, then compare the two opening tunes.',
  25:'Compare Hu Zhihou’s solo with Min Huifen’s erhu version. The third work is a concerto.',
  26:'The first performance features Xie Jun and orchestra. Gu Lin wrote and performed the last two.',
  27:'Compare Wang Tiechui’s long phrases with the short notes that drive Lu Chunling’s rhythm.',
  35:'The first features a reconstructed bili, the second a xiao and bili duet. The exact bili size is unconfirmed.',
  36:'The first work pairs bass sheng with piano. The second adapts a song.',
  42:'Compare the short rhythmic figures of Beating Miao Cloth with the interplay of lusheng and ensemble in Night Festivities in a Dong Village.',
  4:'Compare the low drum sounds in The Tiger Grinds Its Teeth with the answering metallic strikes in Squabbling Ducks.',
  13:'Listen for the metallic ring that continues after each strike.',
  14:'Compare the decay of struck stone and bronze bells.',
  28:'Deep in the Night draws on the same performance as the yueqin entry. Follow the drum under the melody.',
  39:'Follow the rhythm across drums of different pitches.',
  43:'In Drinking Alone, listen for the large tanggu answering each plucked guzheng phrase.',
  45:'Find the dance pulse of Dolan Meshrep, then listen for the alternation of palm and fingertip strokes in Scenes of Xinjiang.',
  29:'Listen to the drum cues, then follow how they lead the ensemble.',
  31:'Notice the pitch change after a strong strike in these Peking opera cues.',
  38:'Listen for the clappers alongside the drum. The exact clapper model is unconfirmed.',
  44:'Compare these cues with the large gong. Listen for the rise in pitch after each stroke.'
};
