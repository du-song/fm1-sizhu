# 丝竹工程 JSON v1

[English](PROJECT-JSON.en.md) · [精简乐谱格式（英文）](SCORE-FORMAT.md)

在编曲室下载草稿、曲库原稿或可识别的 FM-1 槽位，可以得到 UTF-8 文本文件。根对象的 `format` 为 `"sizhu-project"`，`version` 为整数 `1`。编辑后直接导入即可，网页会校验数值、重建 [SZP1](SZP1.md) 并计算校验和。手工改文件时无需计算 CRC。每个文件最大 1 MiB。

旧版 `felucca-project` JSON 和 3,840 字节的 SZP1 `.fun` 仍可导入。要迁移旧工程，导入后下载草稿。无法无损转换的槽位会按原始 Felucca 格式归档。整机备份继续使用 Felucca 备份格式，SZP1 槽位只保存采样编号，文本 JSON 可附带采样音频。

## 引擎、效果与采样

四轨可分别使用丝竹或 Felucca 引擎。[引擎表](PROJECT-JSON.en.md#engines)列出编号与八个参数的顺序。非丝竹轨的 `instrumentId` 和 `browseId` 都是 0，专属参数在 `parameters.engine1` 至 `engine8`，自动化也用这些键。导入时可用名称，例如 `"engineId": "GRAIN"` 和 `"engine1": "USR2"`，导出时为数字 8 和 6。插入效果和发送量保存在每轨的 `parameters` 中，共用效果保存在 `globals` 中。FM6 的六个算子按 6 到 1 的顺序保存在 `fm6.operators` 中。

SAMPLE 和 GRAIN 的 `engine1` 可选钢琴 0、长笛 2、萨克斯 3、USR1 至 USR3（5 至 7）。SLICE 的钢琴为 4，USR1 至 USR3 为 1 至 3。三个采样槽位由四轨共用，空槽试听为正弦波。

在“采样”中添加本地音频或读取真机槽位，再下载草稿，JSON 的 `samples` 数组会包含音频。每项有唯一的 `slot`（1 至 3）、`name`、`zones`（1 至 16 个音区）、`ima`（IMA ADPCM 音频的 Base64 文本）和 `crc32`（音频字节的无符号校验值）。[音区字段](PROJECT-JSON.en.md#user-samples)可单独编辑。导出可识别的真机工程槽位时也会读取引用的已有采样。导入文件不会写入设备。安装工程后，请将采样单独上传至相应槽位，替换采样会影响所有引用它的工程。

## 例子

下面是二胡轨道的一部分。乐器编号来自[永久乐器表](../src/registry/instruments.csv)，技法的键是固定字符串。中文、英文界面导出相同的键。

```json
{
  "instrumentId": 33,
  "browseId": 33,
  "body": { "position": 74, "tone": 104, "ring": 89 },
  "techniques": { "bowTremolo": 0, "vibrato": 40, "bowPressure": 78, "slide": 0 }
}
```

以下是根对象中 `motion` 数组的片段。第一轨从第 3 步开始增加揉弦，第 5 步临时改用竹笛并加花舌，第 6 步锁结束，自动恢复二胡，同时把声像临时锁定为 −12。

```json
[
  { "track": 1, "step": 3, "mode": "automation", "techniqueId": "vibrato", "value": 64 },
  { "track": 1, "step": 5, "mode": "lock", "instrumentId": 97 },
  { "track": 1, "step": 5, "mode": "lock", "techniqueId": "flutterTongue", "value": 85 },
  { "track": 1, "step": 6, "mode": "lock", "parameter": "pan", "value": -12 }
]
```

## 字段约定

| 字段 | 含义 |
|---|---|
| `name`、`selectedTrack`、`physRevision` | 机身工程名（最多 12 个可打印 ASCII 字符）、选中轨 1–4、PHYS 布局版本 |
| `globals` | 有符号全局参数。包括 `bpm`、`clock`、`tune`、总线效果及 `midiRoute`。保留兼容字段 |
| `tuning` | 可选。`temperament` 为 `"pythagorean"`（五度相生律）或 `"just"`（纯律），`tonic` 为主音 0–11（C 至 B）。省略即十二平均律，导出十二平均律的工程时不写此字段。SZ48 及更早的固件不能载入带律制的工程 |
| `midiChannels` | 四轨的实际 MIDI 通道 1–16、`omni` 或 `off`。路由 5 采用逐轨设置 |
| `tracks` | 按 T1 至 T4 排列。每轨含 `engineId`、`controlRevision`、`preset`、发声 `instrumentId`、浏览 `browseId`、`parameters`、`motionEnabled`、`steps` 与 `fm6` |
| `body`、`techniques` | 丝竹轨另有 3 个音色参数与 4 个技法默认值，均为 0–127。笛型 0/127 代表梆笛/曲笛，琴型 0/127 代表中阮/大阮 |
| `steps` | 每轨完整 64 步，按时间排列。实际演奏长度取 `parameters.length`。缩短轨道仍保留后面的音符和事件 |
| `motion` | 四轨共享最多 128 个事件。轨号和步号从 1 起算。同轨同一步每个参数只能出现一次。保留录入顺序 |
| `userPreset` | SZ53 起可选的用户音色名称关联。每轨的 `slot` 取 1–32，`tag` 取 0–255。保留设备导出的值。新建工程或传给旧版时省略。详见 [SZP1](SZP1.md#用户音色关联) |
| `fm6` | 每轨保留的 FM6 音色，含算法、反馈、LFO、音高包络及六个运算器的独立参数 |
| `chain` | 前 `length` 段生效，共保留 16 行。每行 `slots` 对应四轨，A–D 或 `-` 静音，`repeat` 为 1–16 |
| `firmware`、`slot`、`created` | 导出元数据。槽位提示 0–3 依次对应 A–D。读取格式只看 `format` 和 `version` |

每步的 `type` 为 `note`、`tie` 或 `rest`。`notes` 最多四个 MIDI 音高，`velocity` 为 0–127（0 使用 96），`accent` 重音使力度变为 127。`slide` 为滑音开关。`nudge` 为 −8 至 7，`ratchet` 为 1–4。关闭时间量化后微移作用于非连击音。`chance` 为 0–100 的百分数或循环条件字符串，如 `"1/3"`、`"fill"`、`"notFill"`。`drumHits` 和 `drumAccents` 为八条鼓道的掩码，低位对应第一道。可选的 `unusedNotes` 和 `explicit100` 保留未用音位和旧的 100% 写法。

## 换引擎或重写固件

1. 按版本选择读取器，按永久 ID 查找乐器。浏览游标只影响浏览位置。丝竹引擎当前为 15，其他引擎的乐器 ID 为 0，专属参数保存在 `engine1` 至 `engine8`，需结合引擎号和控制版本解释。
2. 读取具名参数和技法。技法 ID 以 [controls.js](../web/controls.js) 的 `techniqueIds` 为准，当前乐器的四个技法见 [play.csv](../src/registry/play.csv)。不要从显示顺序推算 ID。修改乐器时需相应替换默认技法及受影响的事件。网页换乐器会保留原旋钮的数值和事件位置。
3. 逐轨按步号解析换乐器事件，再解析同一步的技法。事件可指定 `instrumentId`，或指定 `techniqueId` 和 `value`，或指定 `parameter` 和 `value`。自动化持续到下一次修改或本轮结束。锁仅在当步通过概率和条件时生效，下一步回到此前自动化值或轨道默认值。关闭轨道事件保留全部编程数据。
4. v1 的枚举顺序、参数范围以 [controls.js](../web/controls.js) 为准。若新固件重排旋钮、改变值域或合并技法，按原 ID 显式迁移。无法识别的版本、乐器或技法应提示用户。旧文件可由独立读取器处理，无需恢复旧二进制结构。

[网页编解码器](../web/project.js) · [模拟器测试](../web/sim/studio.cjs)
