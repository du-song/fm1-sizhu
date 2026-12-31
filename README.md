<p align="center"><img src="doc/media/sizhu.png" width="76" height="56" alt="丝竹 SiZhu"></p>

# 丝竹 SiZhu for FM-1

丝竹是为 M-VAVE FM-1 打造的开源演奏与编曲固件，基于 [Felucca](https://github.com/hugelton/Felucca) 开发。丝竹提供 54 种实时合成的音色，与[流觞](https://github.com/du-song/liushang)共用[丝竹声音合成引擎](https://github.com/du-song/sizhu)。

在丝竹里，你可以自己弹奏、编排四轨乐句，也可以在[网页上编曲](https://sizhu.org/s)。HOME 页的四个技法参数（K1–K4）随乐器而变。同一个 K3，在古筝上控制刮奏，在二胡上控制弓压，在竹笛上控制花舌。想让乐器围绕一个主题即兴合奏，可以试试[流觞](https://sizhu.org/l)。

SiZhu is open-source performance and sequencing firmware for the M-VAVE FM-1, built on [Felucca](https://github.com/hugelton/Felucca). SiZhu offers 54 sounds synthesized in real time. It shares the [SiZhu Sound Synthesis Engine](https://github.com/du-song/sizhu) with [LiuShang](https://github.com/du-song/liushang).

Play the keys, arrange a four-track phrase, or edit it in [Studio](https://sizhu.org/s). On HOME, the four knobs change with the instrument. K3 controls a sweep across the strings on guzheng, bow pressure on erhu and flutter tonguing on dizi. To hear an ensemble improvise on a theme, try [LiuShang](https://sizhu.org/l).

[丝竹声音合成引擎 SiZhu Sound Synthesis Engine](https://github.com/du-song/sizhu) · [项目网站 Website](https://sizhu.org/) · [编曲 Studio](https://sizhu.org/s) · [演奏手册 Playing guide](doc/USAGE.md) · [乐器与试听 Instruments](https://sizhu.org/instruments/) · [备份与安装 Backup & install](https://sizhu.org/firmware/)

**[合成器原理说明](https://sizhu.org/zh-hans/sound/) · [How a synthesizer works (English)](https://sizhu.org/sound/)**

**[在编曲室试听同一句旋律 · Hear one phrase three ways](https://sizhu.org/s#score=name=THREE&bpm=80&div=1/8&t=2:D5,-,E5,A4,B4,-,-,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0&t=33:0,0,0,0,0,0,0,0,D5,-,E5,A4,B4,-,-,0,0,0,0,0,0,0,0,0&t=97:0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,D5,-,E5,A4,B4,-,-,0)**

点「试听」，依次听古筝、二胡和竹笛。选中二胡轨，在「技法与更多参数」里选「整轨默认值」，调高弓压再听一遍。无需连接 FM-1。

Press **Play** to hear guzheng, erhu and dizi in turn. Select the erhu track, open **Techniques & more → Track defaults**, raise **K3 (bow pressure)** and play it again. The browser runs the same sound engine as the FM-1. You can try it without the hardware.

![模拟器实录，古筝、二胡、曲笛的演奏动画与中文技法，以及细雨落在水面的环境音动画。 simulator showing guzheng, erhu and qudi with Chinese technique labels, and the Rain scene.](doc/media/sizhu.gif)

*模拟器画面，从左至右为古筝《出水莲》、二胡《良宵》、曲笛《梅花三弄》和环境音「细雨」。 Simulator recordings, left to right: Lotus Emerging from the Water on guzheng, A Beautiful Evening on erhu, Three Variations on Plum Blossoms on qudi, and the Rain soundscape.*

## 演奏技法 Playing techniques

乐器名称和技法以简体中文显示，演奏时屏幕上的乐器也随音符而动。按住古筝的一个音，把 K1 拧到约 70%，就能听到连续的摇指。换成二胡，K1 控制颤弓，K4 控制滑音。换弓时，左手的滑音仍在继续。

The FM-1 shows instrument names and techniques in Simplified Chinese. The drawing follows the notes you play. On guzheng, hold a key and turn K1 to about 70% to hear repeated plucks (摇指). On erhu, K1 controls bow tremolo (颤弓) and K4 controls slides (滑音). The bow can change direction while the left hand continues its slide.

这些细节由[声音引擎](src/firmware/src/eng_sizhu.c)实时计算。比如古琴滑音时，音高变化和手指擦弦声共用同一条时间曲线。可以录下技法参数的变化，也可以只给某一步设定技法。

On a guqin slide, the [synthesis engine](src/firmware/src/eng_sizhu.c) uses the same finger movement to shape both the pitch and the scrape of the finger against the string. You can record changes to the technique controls or set a technique for a single step.

[全部技法与演奏提示 All four controls for each instrument](doc/USAGE.md#playing-techniques) · [乐器索引 Full catalog](https://sizhu.org/catalog/)

## 在 FM-1 上演奏与编曲 Playing and arranging on the FM-1

丝竹保留了 [Felucca](https://github.com/hugelton/Felucca) 的 FM 合成（FM6）、物理建模（PHYS）、采样（SAMPLE）、鼓机（DRUM）、四轨音序器和效果器。每轨可以选用不同的声音引擎。比如，第一轨用古筝弹旋律，第二轨用 FM6 铺和弦，第三轨编鼓点，第四轨用 SAMPLE 演奏自己的录音。

SiZhu retains [Felucca](https://github.com/hugelton/Felucca)’s FM synthesis (FM6), physical modeling (PHYS), sampler (SAMPLE), drum machine (DRUM), four-track sequencer and effects. Each track can use a different sound engine. For example, play a guzheng melody on track 1, add FM6 chords on track 2, program a drum beat on track 3 and play your own recording with SAMPLE on track 4.

| | 中文 | English |
|---|---|---|
| [HOME](doc/USAGE.md#play-from-home) | 27 个琴键可独奏，也可分为两到四区。四轨共享 8 复音。民乐打击乐组每个八度有 12 种声音。 | Play one part across all 27 keys or split them into two, three or four zones. Four tracks share eight voices. The Chinese percussion kit puts 12 sounds in each octave. |
| [SEQ / SONG](doc/USAGE.md#arrange-saved-patterns-in-song) | 每轨最多 64 步。SONG 可编排 16 段，每段的四轨可分别从 A–D 调用音序，沿用当前音色。 | Sequence up to 64 steps per track. Chain up to 16 sections in SONG. Each track can take its pattern from a different slot (A–D) and keep its current sound. |
| [USB DISK · MIDI](doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1) | 从 U 盘播放 MIDI 文件时，使用内部时钟可以让任意一轨在下一拍切换到自己的音序，其他轨继续播放。使用 U 盘需另接电源，详见[连接说明](doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1)。 | Play a MIDI file from a USB drive. With the internal clock, switch any track between FILE and your own pattern on the next beat. To use USB drives on the FM-1, see the [power and connection requirements](doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1). |
| [USB DISK · WAV](doc/USAGE.md#play-a-wav-or-turn-it-into-an-instrument) | 从 U 盘播放整段 WAV，或截取最多 7 秒，存入三个用户采样槽之一。用 SAMPLE 变调演奏、SLICE 切片或 GRAIN 做颗粒合成。 | Stream a WAV from disk or trim up to seven seconds into one of three user slots. Play the clip at different pitches with SAMPLE, trigger slices with SLICE or use it for granular synthesis with GRAIN. |
| [SPACE](doc/USAGE.md#set-the-space) | 调节混响量、空间大小、回声和泛音混响。在 AMBIENCE 里可另选一种立体声环境音，共八种。 | Set reverb, room size, echo and shimmer. In AMBIENCE, add one of eight synthesized stereo soundscapes. |
| [TUNING](doc/USAGE.md#shape-a-sound) | 每个工程可设置主音、微调音高，选择十二平均律、五度相生律或纯律。 | Set the tonic and fine tuning per project. Choose equal temperament, Pythagorean tuning or just intonation. |

丝竹重新实现了钢琴等音色的合成算法，也保留了 Felucca 的琶音器和调制矩阵。可接入 TRS MIDI，或将 USB 端口切到 COMPUTER，用电脑收发 MIDI、录制立体声输出。

SiZhu uses its own synthesis algorithms for piano and several other sounds. Felucca’s arpeggiator and modulation matrix are also available. Play from a TRS MIDI controller or set the USB port to COMPUTER for USB MIDI and stereo audio recording on a computer.

## 浏览器编曲 Studio in the browser

在[编曲室](https://sizhu.org/s)打开[曲库选段](web/music/SiZhu-Projects.md)，或导入 [MIDI 文件](doc/USAGE.md#play-a-midi-file)、[文本乐谱](doc/SCORE-FORMAT.md)或[工程 JSON](doc/PROJECT-JSON.md)。循环试听，修改音符、技法和音色，再导出工程或写入 FM-1。也可以[剪辑并上传自己的采样](doc/USAGE.md#upload-a-sample-from-your-computer)。

如果手头已有简谱、五线谱或其他形式的乐谱，可以用大语言模型（LLM）助手阅读[转写说明](https://sizhu.org/llms.txt)，把乐谱转写成丝竹格式并生成链接。打开链接，乐谱就会自动载入编曲室，供你试听和编辑。

In [Studio](https://sizhu.org/s), start with a [library sketch](web/music/SiZhu-Projects.md) or import a [MIDI file](doc/USAGE.md#play-a-midi-file), a [text score](doc/SCORE-FORMAT.md) or [project JSON](doc/PROJECT-JSON.en.md). Loop a phrase, edit notes and techniques, and save presets. Export the project or send it to the FM-1. You can also [trim and upload your own samples](doc/USAGE.md#upload-a-sample-from-your-computer).

If you have a score in jianpu (numbered notation), staff notation or another format, use an LLM assistant to read the [transcription guide](https://sizhu.org/llms.txt), convert the music to a SiZhu score and give you a link. Open the link to load the score in Studio, where you can play and edit it.

## 在 RemoteFM1 中演奏 Play in RemoteFM1

[下载丝竹 SZ53 的 .rfm1 文件](https://github.com/du-song/fm1-sizhu/releases/download/sizhu-0053/sizhu-0053.rfm1)，在 [RemoteFM1](https://github.com/Quixotic7/RemoteFM1) 中选择 **Add firmware…** 导入。可以直接用屏幕键盘演奏，无需刷写 FM-1。在 HOME 页转动 PRESETS 切换乐器，K1–K4 的英文标签随之更新。

[Download SiZhu SZ53 for RemoteFM1](https://github.com/du-song/fm1-sizhu/releases/download/sizhu-0053/sizhu-0053.rfm1), then choose **Add firmware…** in [RemoteFM1](https://github.com/Quixotic7/RemoteFM1) to import it. You can play the on-screen keyboard without flashing an FM-1. On HOME, turn PRESETS to switch instruments and watch the English labels on K1–K4 change.

## 备份与安装 Backup and installation

**切换固件前，请先完整备份设备。** 实测从丝竹切换到原厂 V15 再切回时，当前工程被重置，D 槽被清空。单个工程文件不含用户采样。请在电脑版 Chrome 或 Edge 中打开[固件页](https://sizhu.org/zh-hans/firmware/)，先备份再安装。恢复原厂固件时，选择「恢复原厂固件」并提供 M-VAVE 官方的 `FM-1.fwsc` 文件。

**Make a full device backup before switching firmware.** In a hardware test, switching from SiZhu to stock V15 and back reset the current project and cleared slot D. Individual project exports omit user samples. Open the [Firmware page](https://sizhu.org/firmware/) in desktop Chrome or Edge to back up and install. To return to stock, choose **Restore stock firmware** and supply M-VAVE’s official `FM-1.fwsc` file.

丝竹使用[自有工程格式 SZP1](doc/SZP1.md)，无法直接载入原厂或其他固件的工程。恢复旧工程可能需要原来的固件。乐器编号跨版本保持不变，音色会随引擎更新略有变化。

SiZhu uses [its own project format, SZP1](doc/SZP1.md). It cannot load stock FM-1 projects or other firmware formats directly. Older projects may need their original firmware to restore. Instrument IDs stay the same across releases, though a project may sound slightly different as the engine evolves.

## 丝竹独有的乐器列表 Instruments exclusive to SiZhu

| 分类 | 乐器 | Instruments |
|---|---|---|
| 弹拨与击弦<br>Plucked & struck | 古琴、古筝、独弦琴、箜篌、琵琶、柳琴、阮（中阮、大阮）、月琴、三弦、民间热瓦普、低音热瓦普、口弦、扬琴 | Guqin, Guzheng, Duxianqin, Konghou, Pipa, Liuqin, Ruan (Zhongruan, Daruan), Yueqin, Sanxian, Folk rawap, Bass rawap, Kouxian (jaw harp), Yangqin |
| 拉弦<br>Bowed strings | 二胡、高胡、中胡、大胡、板胡、京胡、椰胡、二弦、坠胡、马头琴 | Erhu, Gaohu, Zhonghu, Dahu, Banhu, Jinghu, Yehu, Erxian, Zhuihu, Morin khuur |
| 吹管与人声<br>Winds & voice | 竹笛（梆笛、曲笛）、侗笛、洞箫、排箫、埙、笙、中音笙、低音笙、芦笙、葫芦丝、巴乌、唢呐、管子、小筚篥、呼麦 | Dizi (Bangdi, Qudi), Dongdi, Dongxiao, Paixiao, Xun, Sheng, Alto sheng, Bass sheng, Lusheng, Hulusi, Bawu, Suona, Guanzi, Small bili, Khoomei (throat singing) |
| 打击乐<br>Percussion | 编钟、碰铃、编磬、大鼓、堂鼓、板鼓、排鼓、手鼓、大锣、小锣、云锣、钹、小钹、木鱼、南梆子、打击乐组 | Bronze bells, Paired bells, Stone chimes, Large drum, Tanggu, Bangu, Paigu, Hand drum, Large gong, Small gong, Yunluo, Cymbals, Small cymbals, Wooden fish, Nanbangzi, Percussion kit |
| 环境音<br>Soundscapes | 竹风、细雨、海岸、草原、大漠、山泉、庭院、月夜 | Bamboo, Rain, Shore, Steppe, Desert, Spring, Courtyard, Night |

## 源码与构建 Source and builds

```sh
git clone --recurse-submodules https://github.com/du-song/fm1-sizhu.git
```

[构建固件 Build the firmware](src/BUILDING.md) · [模拟器与网站集成 Simulator and website integration](web/README.md) · [乐器与技法编号 Instrument and technique IDs](doc/INSTRUMENT-IDS.md) · [上游版本 Upstream revisions](src/UPSTREAM.lock)

## 许可与披露 Licensing and disclosures

丝竹独立开发的代码默认采用 [AGPLv3](LICENSE)。Felucca 及其衍生代码沿用 [GPLv3](src/LICENSE)。各文件另有许可声明的，以该声明为准。详见[上游许可说明](src/LICENSING.md)、[第三方许可](src/LICENSES/)、[署名](src/CREDITS.md)和[SZ48 及更早版本的采样来源](src/LICENSES/ATTRIBUTION-samples-to-SZ48.txt)。

SiZhu code defaults to [AGPLv3](LICENSE). Felucca and code derived from it remain under [GPLv3](src/LICENSE). File-specific licenses take precedence. See the [upstream licensing notes](src/LICENSING.md), [third-party licenses](src/LICENSES/), [credits](src/CREDITS.md), and [sample sources for SZ48 and earlier](src/LICENSES/ATTRIBUTION-samples-to-SZ48.txt).

[曲库选段](web/music/SiZhu-Projects.md)的试听音频由丝竹声音引擎合成，用于演示乐器音色和演奏技法。部分曲目和编曲仍受著作权保护，相关权利归各自的权利人所有。本项目的代码许可不授予这些作品的商业使用权。

SiZhu synthesizes the audio previews of [library excerpts](web/music/SiZhu-Projects.md) to demonstrate instrument sounds and playing techniques. Copyright in protected compositions and arrangements remains with the respective rights holders. The code licenses do not grant permission to use those works commercially.

本项目在研发过程中使用了 AI 工具。

AI tools were used during development.

## 致谢 Acknowledgements

丝竹声音引擎研发过程中主要参考了 [CCMusic](https://github.com/ccmusic-database) 的中国传统乐器音响数据库。

The main reference for the SiZhu sound engine was [CCMusic](https://github.com/ccmusic-database)’s database of traditional Chinese instrument sounds.

[参考文献 References](doc/REFERENCES.md)
