// SPDX-License-Identifier: AGPL-3.0-only
function siteCredits(local){
  const ccmusicLink='<a href="https://github.com/ccmusic-database" target="_blank" rel="noopener noreferrer">CCMusic</a>';
  return '<p>'+local(
  'The sketches use the linked scores as starting points. Previews and the simulator use the SiZhu synthesis engine.',
  '示例草稿参考所附乐谱编配。试听和模拟器均采用丝竹合成引擎。',
  '範例草稿參考所附樂譜編配。試聽和模擬器均採用絲竹合成引擎。')+
  '</p><p>'+
  local('Studio artwork adapted from the Cleveland Museum of Art','编曲室画面取材自克利夫兰艺术博物馆馆藏','編曲室畫面取材自克里夫蘭藝術博物館館藏')+' (CC0)<br>'+
  [
    ['1933.220',local('Mi Youren','米友仁')],
    ['1968.213',local('Xie Shichen','谢时臣','謝時臣')],
    ['1953.247',local('Bada Shanren','八大山人')],
    ['2023.161',local('Hong Fan','洪範')],
    ['1961.206',local('Yan Hui','颜辉','顏輝')],
    ['2025.192',local('Zhu Yunming','祝允明')]
  ].map(([id,name])=>'<a href="https://www.clevelandart.org/art/'+id+'" target="_blank" rel="noopener noreferrer">'+name+'</a>').join(' · ')+'</p><p>'+
  local('Research reference · ','研究参考 · ','研究參考 · ')+ccmusicLink+
  ' · <a href="https://github.com/du-song/fm1-sizhu/blob/main/doc/REFERENCES.md" target="_blank" rel="noopener noreferrer">'+
  local('Full reference list','完整参考文献','完整參考文獻')+'</a></p><p>'+
  local('Independent SiZhu code','丝竹独立开发的代码','絲竹獨立開發的程式碼')+' · <a href="/agpl.txt">AGPLv3</a><br>'+
  '<a href="https://github.com/hugelton/Felucca" target="_blank" rel="noopener noreferrer">Felucca</a>'+local(' and derived code',' 及其衍生代码',' 及其衍生程式碼')+' · <a href="/license.txt">GPLv3</a><br>'+
  'Felucca © 2026 Leo Kuroshita, Hügelton Instruments</p><p>'+
  local('File-specific licenses take precedence.','各文件另有许可声明的，以该声明为准。','各檔案另有許可聲明的，以該聲明為準。')+'<br>'+
  '<a href="https://github.com/du-song/fm1-sizhu" target="_blank" rel="noopener noreferrer">'+local('Source code','源代码','原始碼')+'</a> · '+
  '<a href="/licensing.txt">'+local('Licensing','许可说明','許可說明')+'</a> · <a href="/attribution.txt">'+local('Attribution','署名')+'</a></p>'+
  '<p>'+local('Fonts','字体','字體')+' · Ma Shan Zheng / Inter Tight (SIL OFL)</p>';
}
