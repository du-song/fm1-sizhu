<p align="center"><img src="doc/media/sizhu.png" width="76" height="56" alt="丝竹 SiZhu"></p>

# 丝竹 SiZhu for FM-1

丝竹是基于 [Felucca](https://github.com/hugelton/Felucca) 开发的 M-VAVE FM-1 固件，提供 52 种中国乐器的声音模型和 8 种环境音。乐器名称和演奏技法以简体中文显示。你可以[在线安装固件](https://sizhu.rollingcode.org/firmware/)，在[编曲室](https://sizhu.rollingcode.org/studio/)改编选段、循环试听，也可以在浏览器模拟器中演奏。

SiZhu is firmware for the M-VAVE FM-1 based on [Felucca](https://github.com/hugelton/Felucca). It models 52 Chinese instruments and includes eight ambient soundscapes. The FM-1 displays instrument names and playing techniques in Simplified Chinese. Use the [web installer](https://sizhu.rollingcode.org/firmware/) to install the firmware. Open [Studio](https://sizhu.rollingcode.org/studio/) to edit and loop a sketch or play the simulator in your browser.

[项目网站 Website](https://sizhu.rollingcode.org/) · [在线安装 Web install](https://sizhu.rollingcode.org/firmware/) · [演奏手册 Playing guide](doc/USAGE.md) · [乐谱格式 Score format](doc/SCORE-FORMAT.md) · [乐器索引 Instrument catalog](https://sizhu.rollingcode.org/catalog/)

![模拟器实录，古筝、二胡、曲笛的演奏动画与中文技法，以及细雨落在水面的环境音动画。 simulator showing guzheng, erhu and qudi with Chinese technique labels, and the Rain scene.](doc/media/sizhu.gif)

*模拟器画面，从左至右为古筝《出水莲》、二胡《良宵》、曲笛《梅花三弄》和环境音「细雨」。 Simulator recordings, left to right: Lotus Emerging from the Water on guzheng, A Beautiful Evening on erhu, Three Variations on Plum Blossoms on qudi, and the Rain soundscape.*

## 乐器列表 Instrument list

| 分类 | 乐器 | Instruments |
|---|---|---|
| 弹拨与击弦<br>Plucked & struck strings | 古琴、古筝、独弦琴、箜篌、琵琶、柳琴、阮（中阮、大阮）、月琴、三弦、民间热瓦普、低音热瓦普、扬琴 | Guqin, Guzheng, Duxianqin, Konghou, Pipa, Liuqin, Ruan (Zhongruan, Daruan), Yueqin, Sanxian, Folk rawap, Bass rawap, Yangqin |
| 拉弦<br>Bowed strings | 二胡、高胡、中胡、大胡、板胡、京胡、椰胡、二弦、坠胡、马头琴 | Erhu, Gaohu, Zhonghu, Dahu, Banhu, Jinghu, Yehu, Erxian, Zhuihu, Morin khuur |
| 吹管<br>Winds | 竹笛（梆笛、曲笛）、侗笛、洞箫、排箫、埙、笙、中音笙、低音笙、芦笙、葫芦丝、巴乌、唢呐、管子、小筚篥 | Dizi (Bangdi, Qudi), Dongdi, Dongxiao, Paixiao, Xun, Sheng, Alto sheng, Bass sheng, Lusheng, Hulusi, Bawu, Suona, Guanzi, Small bili |
| 打击乐<br>Percussion | 编钟、碰铃、编磬、大鼓、堂鼓、板鼓、排鼓、手鼓、大锣、小锣、云锣、钹、小钹、木鱼、南梆子 | Bronze bells, Paired bells, Stone chimes, Large drum, Tanggu, Bangu, Paigu, Hand drum, Large gong, Small gong, Yunluo, Cymbals, Small cymbals, Wooden fish, Nanbangzi |
| 环境音<br>Soundscapes | 竹风、细雨、海岸、草原、大漠、山泉、庭院、月夜 | Bamboo, Rain, Shore, Steppe, Desert, Spring, Courtyard, Night |

## 存档兼容性 Saved projects compatibility

**切换固件前，请先完整备份设备。** 实机测试丝竹与原厂或其他固件互切可能重置当前工程和存档。丝竹使用 [自有工程格式](doc/SZP1.md)，无法直接载入原厂或其他固件的工程。要换回 M-VAVE 原厂固件，请在[固件页](https://sizhu.rollingcode.org/zh-hans/firmware/)的“恢复原厂固件”中选择 M-VAVE 官方的 `FM-1.fwsc` 文件。各版本共用乐器编号，但声音引擎会随版本更新，故同一工程在不同版本上的音色可能略有差异。单个工程文件不含用户采样，需另行备份。

**Make a full device backup before switching firmware.** In a hardware test, switching from SiZhu to stock V15 and back reset the current project and cleared slot D. Restoring older projects may require the firmware that saved them. Individual project exports omit user samples, so back those up separately. SiZhu uses [its own project format](doc/SZP1.md) and cannot load stock FM-1 projects or other firmware formats directly. To go back to the M-VAVE firmware, use **Restore stock firmware** on the [Firmware page](https://sizhu.rollingcode.org/firmware/) with the official `FM-1.fwsc` file from M-VAVE. Instrument IDs stay the same across releases, though a project may sound slightly different as the engine evolves.

## 许可与披露 Licensing and disclosures

丝竹独立开发的代码默认采用 [AGPLv3](LICENSE)。Felucca 及其衍生代码沿用 [GPLv3](src/LICENSE)。各文件另有许可声明的，以该声明为准。示例曲目和编曲的使用权需另行确认。详见[上游许可说明](src/LICENSING.md)、[第三方许可](src/LICENSES/)、[署名](src/CREDITS.md)和[SZ48 及更早版本的采样来源](src/LICENSES/ATTRIBUTION-samples-to-SZ48.txt)。

SiZhu code defaults to [AGPLv3](LICENSE). Felucca and code derived from it remain under [GPLv3](src/LICENSE). File-specific licenses take precedence. Check rights separately before reusing the example pieces or arrangements. See the [upstream licensing notes](src/LICENSING.md), [third-party licenses](src/LICENSES/), [credits](src/CREDITS.md), and [sample sources for SZ48 and earlier](src/LICENSES/ATTRIBUTION-samples-to-SZ48.txt).

丝竹声音引擎研发过程中主要参考了 [CCMusic](https://github.com/ccmusic-database) 的中国传统乐器音响数据库。

The main reference for the SiZhu sound engine was [CCMusic](https://github.com/ccmusic-database)’s database of traditional Chinese instrument sounds.

本项目在研发过程中使用了 AI 工具。

AI tools were used during development.
