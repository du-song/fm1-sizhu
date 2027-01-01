<p align="center"><img src="doc/media/sizhu.png" width="76" height="56" alt="丝竹 SiZhu"></p>

<h1 align="center">SiZhu Firmware · 丝竹固件</h1>

<p align="center">
  <a href="https://sizhu.org/#sim">Simulator</a> ·
  <a href="https://sizhu.org/#studio">Studio</a> ·
  <a href="doc/USAGE.md">Playing guide</a> ·
  <a href="#简体中文">简体中文</a>
</p>

SiZhu is open-source firmware for playing and sequencing music on the M-VAVE FM-1. Built on [Felucca](https://github.com/hugelton/Felucca), it uses the [SiZhu Engine](https://github.com/du-song/sizhu) to synthesize 54 sounds in real time.

![SiZhu simulator showing guzheng, erhu, qudi and the Rain soundscape](doc/media/sizhu.gif)

Split the keyboard between instruments or arrange a phrase on four tracks. The four knobs change function with each instrument. **K3** controls string sweeps on guzheng, bow pressure on erhu and flutter tonguing on dizi.

**[Hear one phrase on all three instruments][demo]** in Studio. Press **Play**, select the erhu track, then raise **K3** under **Techniques & more → Track defaults** and play it again.

## Backup and installation

**Back up the entire device before switching firmware.** A project export omits user samples. In a hardware test, switching to stock V15 and back reset the current project and cleared slot D.

Open [Backup and install](https://sizhu.org/#install) in desktop Chrome or Edge. SiZhu uses its own [SZP1](doc/SZP1.md) format. It cannot load projects from other firmware. Older projects may need their original firmware to restore. To return to stock, open the [Firmware page](https://sizhu.org/firmware/), choose **Restore stock firmware** and supply M-VAVE’s official `FM-1.fwsc`.

## Playing and building

<details>
<summary>Playing techniques</summary>

On guzheng, hold a key and turn **K1** to about 70% for repeated plucks. On erhu, **K1** controls bow tremolo and **K4** controls slides. A slide can continue through a change of bow direction.

Record knob movements as you play or set a technique for a single step. The FM-1 displays instrument names and techniques in Simplified Chinese.

[All four controls by instrument](doc/USAGE.md#playing-techniques) · [How synthesis works](https://sizhu.org/sound/) · [Engine integration](src/firmware/src/eng_sizhu.c)

</details>

<details>
<summary>Keyboard, sequencer and USB playback</summary>

Each track can use a different engine. A guzheng melody can play over FM6 chords, a DRUM pattern and your own SAMPLE recording. PHYS, the arpeggiator, modulation matrix and effects are also available.

| Control | On the FM-1 |
| --- | --- |
| [HOME](doc/USAGE.md#play-from-home) | Play one part across all 27 keys or split them into two, three or four zones. Four tracks share eight voices. The Chinese percussion kit puts 12 sounds in each octave. |
| [SEQ / SONG](doc/USAGE.md#arrange-saved-patterns-in-song) | Sequence up to 64 steps per track. Chain up to 16 sections in SONG. Each track can take its pattern from a different slot (A–D) and keep its current sound. |
| [USB DISK · MIDI](doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1) | Play a MIDI file from a USB drive. With the internal clock, switch any track between FILE and your own pattern on the next beat. To use USB drives on the FM-1, see the [power and connection requirements](doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1). |
| [USB DISK · WAV](doc/USAGE.md#play-a-wav-or-turn-it-into-an-instrument) | Stream a WAV from disk or trim up to seven seconds into one of three user slots. Play the clip at different pitches with SAMPLE, trigger slices with SLICE or use it for granular synthesis with GRAIN. |
| [SPACE](doc/USAGE.md#set-the-space) | Set reverb, room size, echo and shimmer. In AMBIENCE, add one of eight synthesized stereo soundscapes. |
| [TUNING](doc/USAGE.md#shape-a-sound) | Set the tonic and fine tuning per project. Choose equal temperament, Pythagorean tuning or just intonation. |

Use TRS MIDI for an external controller. Set USB to **COMPUTER** for MIDI and stereo recording on a computer.

</details>

<details>
<summary>Instrument list and soundscapes</summary>

| Family | Instruments |
| --- | --- |
| Plucked & struck | Guqin, Guzheng, Duxianqin, Konghou, Pipa, Liuqin, Ruan (Zhongruan, Daruan), Yueqin, Sanxian, Folk rawap, Bass rawap, Kouxian (jaw harp), Yangqin |
| Bowed strings | Erhu, Gaohu, Zhonghu, Dahu, Banhu, Jinghu, Yehu, Erxian, Zhuihu, Morin khuur |
| Winds & voice | Dizi (Bangdi, Qudi), Dongdi, Dongxiao, Paixiao, Xun, Sheng, Alto sheng, Bass sheng, Lusheng, Hulusi, Bawu, Suona, Guanzi, Small bili, Khoomei (throat singing) |
| Percussion | Bronze bells, Paired bells, Stone chimes, Large drum, Tanggu, Bangu, Paigu, Hand drum, Large gong, Small gong, Yunluo, Cymbals, Small cymbals, Wooden fish, Nanbangzi, Percussion kit |
| Soundscapes | Bamboo, Rain, Shore, Steppe, Desert, Spring, Courtyard, Night |

[Instrument sounds](https://sizhu.org/instruments/) · [Full catalog](https://sizhu.org/catalog/)

</details>

<details>
<summary>Studio and file formats</summary>

Open a [sketch](web/music/SiZhu-Projects.md) in [Studio](https://sizhu.org/#studio) or import [MIDI](doc/USAGE.md#play-a-midi-file), a [text score](doc/SCORE-FORMAT.md) or [project JSON](doc/PROJECT-JSON.en.md). Loop a phrase, edit the notes and techniques, then export the project.

For printed or numbered notation, the [transcription guide](https://sizhu.org/llms.txt) explains how to create a playable link with an AI assistant. The [connected editor](https://sizhu.org/studio/) also supports [uploading your own samples](doc/USAGE.md#upload-a-sample-from-your-computer).

</details>

<details>
<summary>Play in RemoteFM1</summary>

[Download SiZhu SZ53 for RemoteFM1](https://github.com/du-song/fm1-sizhu/releases/download/sizhu-0053/sizhu-0053.rfm1), then choose **Add firmware…** in [RemoteFM1](https://github.com/Quixotic7/RemoteFM1) to import it. You can play the on-screen keyboard without flashing an FM-1. On HOME, turn PRESETS to switch instruments and watch the English labels on K1–K4 change.

</details>

<details>
<summary>Build from source</summary>

```sh
git clone --recurse-submodules https://github.com/du-song/fm1-sizhu.git
```

[Build instructions](src/BUILDING.md) · [Simulator and website](web/README.md) · [Instrument and technique IDs](doc/INSTRUMENT-IDS.md) · [Upstream revisions](src/UPSTREAM.lock)

</details>

For an ensemble that improvises on a theme, see [LiuShang](https://github.com/du-song/liushang) or [play it online](https://sizhu.org/#loom).

## License and credits

Copyright (C) 2026–2027 Song Du

The [SiZhu Engine and adapter](src/sizhu-engine/) use [MPL-2.0](src/LICENSES/MPL-2.0.txt). Original firmware code defaults to [AGPLv3](LICENSE). Felucca and code derived from it remain under [GPLv3](src/LICENSE). File-specific licenses take precedence. See the [upstream licensing notes](src/LICENSING.md), [third-party licenses](src/LICENSES/), [credits](src/CREDITS.md), and [sample sources for SZ48 and earlier](src/LICENSES/ATTRIBUTION-samples-to-SZ48.txt).

SiZhu synthesizes the audio previews of [library excerpts](web/music/SiZhu-Projects.md) to demonstrate instrument sounds and playing techniques. Copyright in protected compositions and arrangements remains with the respective rights holders. The code licenses do not grant permission to use those works commercially.

The engine draws on [CCMusic](https://github.com/ccmusic-database)’s database of traditional Chinese instrument sounds. See the [references](doc/REFERENCES.md). AI tools were used during development.

## 简体中文

**丝竹固件**基于 [Felucca](https://github.com/hugelton/Felucca) 开发，支持在 M-VAVE FM-1 上演奏和编曲。[丝竹声音引擎](https://github.com/du-song/sizhu)实时合成 54 种音色。

[模拟器](https://sizhu.org/#sim) · [四轨编曲](https://sizhu.org/#studio) · [演奏手册](https://sizhu.org/#guide) · [流觞即兴](https://sizhu.org/#loom)

可以把琴键分区，左手弹阮，右手拉二胡。换一件乐器，旋钮的作用也会变。同一个 **K3**，在古筝上控制刮奏，在二胡上控制弓压，在竹笛上控制花舌。

**[听三件乐器演奏同一句旋律][demo]**。点「试听」，选中二胡轨，在「技法与更多参数」里选「整轨默认值」，调高弓压再听一次。

### 备份与安装

**切换固件前，请先完整备份设备。** 实测从丝竹切换到原厂 V15 再切回时，当前工程被重置，D 槽被清空。单个工程文件不含用户采样。请在电脑版 Chrome 或 Edge 中打开[固件页](https://sizhu.org/zh-hans/firmware/)，先备份再安装。恢复原厂固件时，选择「恢复原厂固件」并提供 M-VAVE 官方的 `FM-1.fwsc` 文件。

丝竹使用[自有工程格式 SZP1](doc/SZP1.md)，无法直接载入原厂或其他固件的工程。恢复旧工程可能需要原来的固件。乐器编号跨版本保持不变，音色会随引擎更新略有变化。

<details>
<summary>演奏技法</summary>

乐器名称和技法以简体中文显示，演奏时屏幕上的乐器也随音符而动。按住古筝的一个音，把 K1 拧到约 70%，就能听到连续的摇指。换成二胡，K1 控制颤弓，K4 控制滑音。换弓时，左手的滑音仍在继续。

这些细节由[声音引擎](src/firmware/src/eng_sizhu.c)实时计算。比如古琴滑音时，音高变化和手指擦弦声共用同一条时间曲线。可以录下技法参数的变化，也可以只给某一步设定技法。

[各乐器的四个旋钮](doc/USAGE.md#playing-techniques) · [合成原理](https://sizhu.org/zh-hans/sound/)

</details>

<details>
<summary>琴键、音序器和 USB 播放</summary>

丝竹保留了 [Felucca](https://github.com/hugelton/Felucca) 的 FM 合成（FM6）、物理建模（PHYS）、采样（SAMPLE）、鼓机（DRUM）、四轨音序器和效果器。每轨可以选用不同的声音引擎。比如，第一轨用古筝弹旋律，第二轨用 FM6 铺和弦，第三轨编鼓点，第四轨用 SAMPLE 演奏自己的录音。

| 控件 | 在 FM-1 上操作 |
| --- | --- |
| [HOME](doc/USAGE.md#play-from-home) | 27 个琴键可独奏，也可分为两到四区。四轨共享 8 复音。民乐打击乐组每个八度有 12 种声音。 |
| [SEQ / SONG](doc/USAGE.md#arrange-saved-patterns-in-song) | 每轨最多 64 步。SONG 可编排 16 段，每段的四轨可分别从 A–D 调用音序，沿用当前音色。 |
| [USB DISK · MIDI](doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1) | 从 U 盘播放 MIDI 文件时，使用内部时钟可以让任意一轨在下一拍切换到自己的音序，其他轨继续播放。使用 U 盘需另接电源，详见[连接说明](doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1)。 |
| [USB DISK · WAV](doc/USAGE.md#play-a-wav-or-turn-it-into-an-instrument) | 从 U 盘播放整段 WAV，或截取最多 7 秒，存入三个用户采样槽之一。用 SAMPLE 变调演奏、SLICE 切片或 GRAIN 做颗粒合成。 |
| [SPACE](doc/USAGE.md#set-the-space) | 调节混响量、空间大小、回声和泛音混响。在 AMBIENCE 里可另选一种立体声环境音，共八种。 |
| [TUNING](doc/USAGE.md#shape-a-sound) | 每个工程可设置主音、微调音高，选择十二平均律、五度相生律或纯律。 |

丝竹重新实现了钢琴等音色的合成算法，也保留了 Felucca 的琶音器和调制矩阵。可接入 TRS MIDI，或将 USB 端口切到 COMPUTER，用电脑收发 MIDI、录制立体声输出。

</details>

<details>
<summary>乐器与环境音</summary>

| 分类 | 乐器 |
| --- | --- |
| 弹拨与击弦 | 古琴、古筝、独弦琴、箜篌、琵琶、柳琴、阮（中阮、大阮）、月琴、三弦、民间热瓦普、低音热瓦普、口弦、扬琴 |
| 拉弦 | 二胡、高胡、中胡、大胡、板胡、京胡、椰胡、二弦、坠胡、马头琴 |
| 吹管与人声 | 竹笛（梆笛、曲笛）、侗笛、洞箫、排箫、埙、笙、中音笙、低音笙、芦笙、葫芦丝、巴乌、唢呐、管子、小筚篥、呼麦 |
| 打击乐 | 编钟、碰铃、编磬、大鼓、堂鼓、板鼓、排鼓、手鼓、大锣、小锣、云锣、钹、小钹、木鱼、南梆子、打击乐组 |
| 环境音 | 竹风、细雨、海岸、草原、大漠、山泉、庭院、月夜 |

[乐器试听](https://sizhu.org/zh-hans/instruments/) · [完整索引](https://sizhu.org/catalog/)

</details>

<details>
<summary>网页编曲与文件格式</summary>

在[编曲页](https://sizhu.org/#studio)打开[曲库选段](web/music/SiZhu-Projects.md)，或导入 [MIDI 文件](doc/USAGE.md#play-a-midi-file)、[文本乐谱](doc/SCORE-FORMAT.md)或[工程 JSON](doc/PROJECT-JSON.md)。循环试听，修改音符、技法和音色，再导出工程。在[编曲室](https://sizhu.org/studio/)连接设备后，还能[上传自己的采样](doc/USAGE.md#upload-a-sample-from-your-computer)。

如果手头有简谱或五线谱，可以让 AI 助手按[转写说明](https://sizhu.org/llms.txt)生成可试听的乐谱链接。

</details>

<details>
<summary>在 RemoteFM1 中演奏</summary>

[下载丝竹 SZ53 的 .rfm1 文件](https://github.com/du-song/fm1-sizhu/releases/download/sizhu-0053/sizhu-0053.rfm1)，在 [RemoteFM1](https://github.com/Quixotic7/RemoteFM1) 中选择 **Add firmware…** 导入。可以直接用屏幕键盘演奏，无需刷写 FM-1。在 HOME 页转动 PRESETS 切换乐器，K1–K4 的英文标签随之更新。

</details>

[构建固件](src/BUILDING.md) · [模拟器与网站](web/README.md) · [乐器与技法编号](doc/INSTRUMENT-IDS.md) · [上游版本](src/UPSTREAM.lock)

### 许可与致谢

Copyright (C) 2026–2027 Song Du

[丝竹声音引擎和适配器](src/sizhu-engine/)采用 [MPL-2.0](src/LICENSES/MPL-2.0.txt)。丝竹固件原创代码默认采用 [AGPLv3](LICENSE)。Felucca 及其衍生代码沿用 [GPLv3](src/LICENSE)。各文件另有许可声明的，以该声明为准。详见[上游许可说明](src/LICENSING.md)、[第三方许可](src/LICENSES/)、[署名](src/CREDITS.md)和[SZ48 及更早版本的采样来源](src/LICENSES/ATTRIBUTION-samples-to-SZ48.txt)。

[曲库选段](web/music/SiZhu-Projects.md)的试听音频由丝竹声音引擎合成，用于演示乐器音色和演奏技法。部分曲目和编曲仍受著作权保护，相关权利归各自的权利人所有。本项目的代码许可不授予这些作品的商业使用权。

丝竹声音引擎研发过程中主要参考了 [CCMusic](https://github.com/ccmusic-database) 的中国传统乐器音响数据库。[参考文献](doc/REFERENCES.md)。本项目在研发过程中使用了 AI 工具。

[demo]: https://sizhu.org/s#score=name=THREE&bpm=80&div=1/8&t=2:D5,-,E5,A4,B4,-,-,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0&t=33:0,0,0,0,0,0,0,0,D5,-,E5,A4,B4,-,-,0,0,0,0,0,0,0,0,0&t=97:0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,D5,-,E5,A4,B4,-,-,0
