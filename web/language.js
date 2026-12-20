// SPDX-License-Identifier: GPL-3.0-only
// A page file holds its own section as live markup. The other sections wait in <template>
// elements, so that their text is not in the page twice. Put them in place before any script reads them.
for(const t of document.querySelectorAll('template[data-view]'))t.replaceWith(t.content);
let language=addressLanguage()||savedLanguage();
let chinese=language!=='en';
function setLanguage(next){language=next;chinese=next!=='en';}
// Names from site data are stored in Simplified Chinese. web/hant.tsv holds their
// reviewed Traditional forms, one entry for each run of Han characters (U+3400–U+9FFF).
const hantNames=catalogData.hant;
const toHant=s=>String(s).replace(/[㐀-鿿]+/g,run=>hantNames[run]??run);
const term=s=>language==='zh-Hant'&&s?(Array.isArray(s)?s.map(toHant):toHant(s)):s;
// Prose passes its own Traditional text. Calls without it show converted names.
const local=(en,zh,hant)=>language==='en'?en:language==='zh-Hans'?zh:hant??term(zh);
const techniqueNames={
  '喉压':'throat pressure','低音':'lower octave',
  '拨力':'pluck force','口型':'mouth shape','舌位':'tongue position','阻尼':'reed damping',
  '笛型':'dizi type','琴型':'ruan type',
  '摇指':'finger tremolo','揉弦':'vibrato','刮奏':'glissando','泛音':'harmonics','颤弓':'bow tremolo','弓压':'bow pressure','滑音':'slide','吐音':'tonguing',
  '气震音':'breath vibrato','花舌':'flutter tongue','滚奏':'roll','击点':'strike position','击力':'strike force','止音':'damping','吟猱':'pitch inflection',
  '按弦':'stopped strings','轮指':'finger roll','绞弦':'twisted strings','扫弦':'strum','闷音':'palm muting','弹挑':'alternate picking','拨弦':'pluck',
  '轮音':'hammer roll','颤竹':'hammer tremolo','反竹':'reverse mallet','气声':'breath noise','震音':'tremolo','和音':'harmony','副管':'drone pipe','颤音':'trill','鼓边':'rim stroke'
};
const englishTechnique=k=>techniqueNames[k]||k;
// Each entry holds Simplified, then Traditional Chinese.
const zhText={
  'This project uses a different SiZhu format.':['项目格式与当前丝竹固件不兼容。','專案格式與目前絲竹韌體不相容。'],
  'Unsupported SZP1 instrument or control layout.':['此版本不支持工程中的乐器或控制布局。','此版本不支援專案中的樂器或控制佈局。'],
  'Connected':['已连接','已連線'],'Disconnect from the FM-1?':['断开与 FM-1 的连接？','要中斷與 FM-1 的連線嗎？'],
  'Protected':['受保护','受保護'],'All four slots are protected':['四个槽位均受保护','四個槽位均受保護'],
  'Not an SZP1 project':['非 SZP1 工程','非 SZP1 專案'],
  'Connect':['连接','連線'],'Disconnect':['断开连接','中斷連線'],'Disconnected':['未连接','未連線'],'Offline':['离线','離線'],'Refresh to read':['请刷新','請重新讀取'],'Unavailable':['不可用','不可用'],
  'Untitled':['未命名','未命名'],'Empty':['空','空'],'Load':['载入','載入'],'Install':['安装','安裝'],'Cancel':['取消','取消'],'Close':['关闭','關閉'],'Confirm':['确认','確認'],'Resume':['继续安装','繼續安裝'],'Restore':['恢复','還原'],
  'Review recovery':['查看恢复选项','查看復原選項'],'Save backup':['保存备份','儲存備份'],
  'All':['全部','全部'],'Strings':['弹拨与击弦','彈撥與擊弦'],'Bowed':['拉弦','拉弦'],'Winds':['吹管','吹管'],'Percussion':['打击乐','打擊樂'],'Imported':['已导入','已匯入'],
  'Choose a project slot':['选择项目槽位','選擇專案槽位'],'Confirm installation':['确认安装','確認安裝'],'Back up before updating':['更新前备份','更新前備份'],'Sources & credits':['来源与致谢','來源與致謝'],
  'Starting update':['正在启动更新','正在啟動更新'],'Verifying firmware':['正在校验固件','正在驗證韌體'],'Waiting for the update loader':['等待更新程序启动','等待更新程式啟動'],
  'Writing firmware':['正在写入固件','正在寫入韌體'],'Waiting for reboot':['等待重启','等待重新開機'],'Checking installed version':['正在检查已安装的版本','正在檢查已安裝的版本'],
  'Looking for your FM-1…':['正在查找 FM-1…','正在尋找 FM-1…'],'Reading the four project slots…':['正在读取四个项目槽位…','正在讀取四個專案槽位…'],'Backing up the FM-1…':['正在备份 FM-1…','正在備份 FM-1…'],
  'Disconnected.':['已断开连接。','已中斷連線。'],'Slots refreshed.':['已刷新槽位。','已重新讀取槽位。'],'Complete backup verified. Check your browser downloads.':['完整备份已通过校验。请查看浏览器下载记录。','完整備份已通過驗證。請查看瀏覽器的下載項目。'],
  'Checking saved projects…':['正在检查已保存的项目…','正在檢查已儲存的專案…'],
  'FM-1 in update mode. Resume with the same firmware package.':['FM-1 处于更新模式，请选择上次使用的固件包继续安装。','FM-1 處於更新模式，請選擇上次使用的韌體檔繼續安裝。'],
  'FM-1 connected. Install SiZhu firmware to transfer projects.':['已连接 FM-1。请安装丝竹固件后再传输工程。','已連接 FM-1。請安裝絲竹韌體後再傳輸專案。'],
  'USB disconnected. Reconnect and check your slots.':['USB 已断开。请重新连接并检查槽位。','USB 連線已中斷。請重新連接並檢查槽位。'],'Device disconnected.':['设备已断开。','裝置已中斷連線。'],
  'MIDI permission denied. Allow MIDI and SysEx in your browser settings.':['未获得 MIDI 权限。请在浏览器设置中允许 MIDI 和 SysEx 访问。','未取得 MIDI 權限。請在瀏覽器設定中允許存取 MIDI 和 SysEx。'],
  'Previews and downloads are available here. Use desktop Chrome or Edge for USB MIDI.':['当前可以试听和下载。连接 USB MIDI 请使用桌面版 Chrome 或 Edge。','目前可以試聽和下載。連接 USB MIDI 請使用桌面版 Chrome 或 Edge。'],
  'Open this site in desktop Chrome or Edge for USB MIDI.':['请用桌面版 Chrome 或 Edge 打开此网站以使用 USB MIDI。','請用桌面版 Chrome 或 Edge 開啟此網站以使用 USB MIDI。'],
  'Connect only one FM-1, then retry.':['请只连接一台 FM-1 后重试。','請只連接一台 FM-1，然後再試一次。'],'FM-1 not found. Use a USB data cable, close other MIDI editors and try again.':['未找到 FM-1。请检查 USB 数据线，关闭其他 MIDI 编辑器后重试。','找不到 FM-1。請檢查 USB 傳輸線，關閉其他 MIDI 編輯器後再試一次。'],
  'Unknown editor protocol.':['无法识别编辑器协议。','無法識別編輯器協定。'],'Unknown slot.':['无法识别槽位。','無法識別槽位。'],'Slot is empty.':['此槽位为空。','此槽位為空。'],'Could not load this slot.':['无法载入此槽位。','無法載入此槽位。'],
  'Could not play the preview.':['无法播放试听音频。','無法播放試聽音訊。'],'Select individual .fun, project JSON or MIDI files.':['请选择单个 .fun 文件、项目 JSON 文件或 MIDI 文件。','請選擇單一 .fun 檔案、專案 JSON 檔案或 MIDI 檔案。'],
  'Choose a 3,840-byte SZP1 project.':['请选择 3,840 字节的 SZP1 项目。','請選擇 3,840 位元組的 SZP1 專案。'],'Project checksum mismatch.':['项目校验失败。','專案檢查碼不符。'],
  'Unknown SiZhu index table.':['无法识别丝竹乐器索引表。','無法識別絲竹樂器索引表。'],
  'Project file checksum mismatch.':['项目文件校验失败。','專案檔案檢查碼不符。'],'Invalid JSON file.':['JSON 文件无效。','JSON 檔案無效。'],
  'Unexpected read offset. Retry.':['读取位置异常，请重试。','讀取位置異常，請重試。'],'Device contents changed. Refresh the slots.':['设备内容已改变，请刷新槽位。','裝置內容已改變，請重新讀取槽位。'],
  'Unexpected write reply.':['设备写入响应异常。','裝置寫入回應異常。'],'Contents changed. Check the device again.':['内容已改变，请重新检查设备。','內容已改變，請重新檢查裝置。'],
  'Device contents changed. Review the slot again.':['设备内容已改变，请重新检查槽位。','裝置內容已改變，請重新檢查槽位。'],
  'Incorrect firmware file size.':['固件文件大小不正确。','韌體檔案大小不正確。'],
  'Firmware SHA-256 mismatch. Check the file and selected version.':['固件 SHA-256 校验失败。请核对文件和所选版本。','韌體 SHA-256 檢查碼不符。請核對檔案和所選版本。'],'Incorrect firmware identity.':['固件标识不匹配。','韌體識別資訊不符。'],
  'Select the unmodified official FM-1 V15 or V16 file (FM-1.fwsc).':['请选择未经修改的官方 FM-1 V15 或 V16 文件（FM-1.fwsc）。','請選擇未經修改的官方 FM-1 V15 或 V16 檔案（FM-1.fwsc）。'],
  'The official firmware has an unsupported FM-1 layout.':['此官方固件的 FM-1 布局不受支持。','此官方韌體的 FM-1 配置不受支援。'],
  'Recovery interrupted. Reconnect and resume with the same build.':['恢复中断。请重新连接并选择相同版本继续安装。','復原中斷。請重新連接並選擇相同版本繼續安裝。'],
  'Device changed. Reconnect first.':['设备已改变，请先重新连接。','裝置已改變，請先重新連接。'],'The connected device changed. Reconnect before installing.':['连接的设备已改变。请重新连接后再安装。','連接的裝置已改變。請重新連接後再安裝。'],
  'Stop playback first':['请先停止播放。','請先停止播放。'],'Invalid archive object':['备份对象无效。','備份物件無效。'],'Archive data failed validation':['备份数据校验失败。','備份資料驗證失敗。'],'Flash write failed':['闪存写入失败。','快閃記憶體寫入失敗。'],'Start a fresh backup':['请重新备份。','請重新備份。'],
  'Backup timed out. Keep the FM-1 connected and stopped.':['备份超时。请保持 FM-1 连接并停止播放。','備份逾時。請保持 FM-1 連接並停止播放。'],
  'Backup connection closed or busy':['备份连接已关闭或正忙。','備份連線已關閉或忙碌中。'],'Backup connection closed':['备份连接已关闭。','備份連線已關閉。'],
  'The device changed during backup. Try again while stopped.':['备份期间设备内容发生变化。请停止播放后重试。','備份期間裝置內容發生變化。請停止播放後重試。'],
  'Backup checksum mismatch':['备份校验失败。','備份檢查碼不符。'],'Unsupported archive protocol':['不支持此备份协议。','不支援此備份協定。'],'Incomplete archive manifest':['备份清单不完整。','備份清單不完整。'],
  'Unexpected backup reply':['备份响应异常。','備份回應異常。'],'Invalid archive bytes':['备份数据无效。','備份資料無效。'],'Invalid archive number':['备份数值无效。','備份數值無效。'],
  'Unexpected archive object':['备份对象异常。','備份物件異常。'],'Archive object too large':['备份对象过大。','備份物件過大。'],'Short archive chunk':['备份数据块不完整。','備份資料區塊不完整。'],
  'Trailing archive bytes':['备份末尾有多余数据。','備份結尾有多餘資料。'],'Invalid backup object':['备份对象无效。','備份物件無效。'],'Invalid sample backup':['采样备份无效。','取樣備份無效。'],'Short sample backup':['采样备份不完整。','取樣備份不完整。'],
  'Invalid sample zone':['采样区域无效。','取樣區域無效。'],'Backup is missing the current music or settings':['备份缺少当前音乐或设置。','備份缺少目前的音樂或設定。']
};
const tr=key=>chinese && Object.hasOwn(zhText,key)?zhText[key][language==='zh-Hant'?1:0]:key;
const otaErrors={
  notfound:['未找到 FM-1。请检查 USB 数据线并关闭其他 MIDI 编辑器。','找不到 FM-1。請檢查 USB 傳輸線並關閉其他 MIDI 編輯器。'],model:['固件与设备型号不匹配。','韌體與裝置型號不符。'],badreq:['固件读取请求异常。','韌體讀取請求異常。'],
  noloader:['未检测到更新程序。请重新插拔 USB 数据线，选择相同固件继续安装。','未偵測到更新程式。請重新插拔 USB 傳輸線，選擇相同韌體繼續安裝。'],
  noreturn:['FM-1 未重新连接。请检查设备并重新开机。','FM-1 未重新連接。請檢查裝置並重新開機。'],mismatch:['设备报告的固件版本与预期不一致。','裝置回報的韌體版本與預期不一致。']
};
function errorText(e) {
  if(e.name==='NotAllowedError')return 'MIDI permission denied. Allow MIDI and SysEx in your browser settings.';
  if(e.name==='SyntaxError')return 'Invalid JSON file.';
  if(otaErrors[e.code])return ()=>local(e.message,...otaErrors[e.code]);
  if(['lost','stopped'].includes(e.code))return ()=>local(e.message,e.message.includes('nothing was written')?
    '更新在写入前中断，尚未写入固件。请检查连接。':'固件写入中断。请重新连接设备，选择相同固件继续安装。',e.message.includes('nothing was written')?
    '更新在寫入前中斷，尚未寫入韌體。請檢查連線。':'韌體寫入中斷。請重新連接裝置，選擇相同韌體繼續安裝。');
  return e.message;
}
// A Chinese page file holds the Chinese text. Its English text is then in data-en.
const staticLabels=[...document.querySelectorAll('[data-zh]')].map(node=>[node,node.dataset.en??node.innerHTML]);
function translateHeader(){
  document.documentElement.lang=language;
  for(const [node,en] of staticLabels)node.innerHTML=local(en,node.dataset.zh,node.dataset.zhHant);
  $('visualToggle').title=$('visualToggle').textContent.trim();
  document.querySelector('footer [data-sound]').href=languagePaths[language]+'/sound/';
  // Each link to a page of the site goes to that page in the current language.
  for(const a of document.querySelectorAll('a[href^="/"]')){
    const to=a.target==='_blank'?null:readPath(a.pathname);
    if(to&&!a.dataset.lang)a.href=pagePath(to.view,to.model?.slug)+a.hash;
  }
  document.querySelector('nav').setAttribute('aria-label',local('Sections','页面导航','頁面導覽'));
  $('filter').placeholder=local('Search by title, instrument, ID or technique','搜索曲名、乐器、ID 或技法','搜尋曲名、樂器、ID 或技法');
  $('filter').setAttribute('aria-label',$('filter').placeholder);
  $('refresh').title=local('Refresh slots','刷新槽位','重新讀取槽位');
  $('refresh').setAttribute('aria-label',$('refresh').title);
}
