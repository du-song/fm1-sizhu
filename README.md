<p align="center"><img src="doc/media/sizhu.png" width="76" height="56" alt="丝竹 SiZhu"></p>

# 丝竹 SiZhu for FM-1

丝竹是基于 [Felucca](https://github.com/hugelton/Felucca) 开发的 M-VAVE FM-1 固件，提供 45 种中国乐器的声音模型和 8 种环境音。乐器名称和演奏技法以简体中文显示。你可以[在线安装](https://sizhu.rollingcode.org)固件和示例，也可以直接在浏览器模拟器中演奏。

SiZhu is firmware for the M-VAVE FM-1 based on [Felucca](https://github.com/hugelton/Felucca). It models 45 Chinese instruments and includes eight ambient soundscapes. The FM-1 displays instrument names and playing techniques in Simplified Chinese. Use the [web installer](https://sizhu.rollingcode.org) to install the firmware and example projects, or play the simulator directly in your browser.

[项目网站 Website](https://sizhu.rollingcode.org/) · [在线安装 Web install](https://sizhu.rollingcode.org/#firmware) · [演奏手册 Playing guide](doc/USAGE.md) · [乐器索引 Instrument catalog](https://sizhu.rollingcode.org/catalog/)

![模拟器实录，古筝、二胡、曲笛的演奏动画与中文技法，以及细雨落在水面的环境音动画。 simulator showing guzheng, erhu and qudi with Chinese technique labels, followed by the Rain scene.](doc/media/sizhu.gif)

*模拟器实录。从左至右为古筝《出水莲》、二胡《良宵》、曲笛《梅花三弄》和环境音「细雨」。 Simulator recording, left to right: Lotus Emerging from the Water on guzheng, A Beautiful Evening on erhu, Three Variations on Plum Blossoms on qudi, and the Rain soundscape.*

## 乐器 Instrument list

| 分类 | 乐器 | Instruments |
|---|---|---|
| 弹拨与击弦<br>Plucked & struck strings | 古琴、古筝、独弦琴、箜篌、琵琶、柳琴、阮（中阮、大阮）、月琴、三弦、低音热瓦普、扬琴 | Guqin, Guzheng, Duxianqin, Konghou, Pipa, Liuqin, Ruan (Zhongruan, Daruan), Yueqin, Sanxian, Bass rawap, Yangqin |
| 拉弦<br>Bowed strings | 二胡、高胡、中胡、板胡、京胡、坠胡、马头琴 | Erhu, Gaohu, Zhonghu, Banhu, Jinghu, Zhuihu, Morin khuur |
| 吹管<br>Winds | 竹笛（梆笛、曲笛）、侗笛、洞箫、排箫、埙、笙、低音笙、芦笙、葫芦丝、巴乌、唢呐、管子、小筚篥 | Dizi (Bangdi, Qudi), Dongdi, Dongxiao, Paixiao, Xun, Sheng, Bass sheng, Lusheng, Hulusi, Bawu, Suona, Guanzi, Small bili |
| 打击乐<br>Percussion | 编钟、碰铃、编磬、大鼓、堂鼓、板鼓、排鼓、手鼓、大锣、小锣、钹、木鱼、南梆子 | Bronze bells, Paired bells, Stone chimes, Large drum, Tanggu, Bangu, Paigu, Hand drum, Large gong, Small gong, Cymbals, Wooden fish, Nanbangzi |
| 环境音<br>Soundscapes | 竹风、细雨、海岸、草原、大漠、山泉、庭院、月夜 | Bamboo, Rain, Shore, Steppe, Desert, Spring, Courtyard, Night |

## 存档兼容性 Saved projects compatibility

**切换固件前，请先完整备份设备。** 实机测试中，从丝竹切换到原厂 V15 再切回丝竹后，当前项目被重置，D槽存档 也被清空。恢复旧格式项目可能需要原先的固件。单个项目文件不含用户采样，需另行备份。丝竹使用 [自有项目格式](doc/SZP1.md)，无法直接载入原厂或其他固件的项目。各版本共用乐器编号，但声音引擎会随版本更新，故同一项目在不同版本上的音色可能略有差异。

**Make a full device backup before switching firmware.** In a hardware test, switching from SIZHU to stock V15 and back reset the current project and cleared slot D. Restoring older projects may require the firmware that saved them. Individual project exports omit user samples, so back those up separately. SiZhu uses the [its own project format](doc/SZP1.md) and cannot load stock FM-1 projects or other firmware formats directly. Instrument IDs stay the same across releases, though a project may sound slightly different as the engine evolves.

## 代码

- [src/](src/) - [发声与界面](src/firmware/src/)、板级支持、音色资源、生成工具、主机测试和上游版本记录
- [doc/](doc/) - [乐器与技法](doc/INSTRUMENTS.md)、[永久编号表](doc/registry/instruments.csv)、[SZP1 格式](doc/SZP1.md)、[演奏手册](doc/USAGE.md)
- [web/](web/) - 项目网站、固件安装器、[乐器索引模板](web/catalog/index.html.in)、浏览器模拟器、[名曲选段](web/music/SiZhu-Projects.md)、[名曲选听](https://sizhu.rollingcode.org/#repertoire)

## 构建 Build

- [固件 Firmware](src/BUILDING.md) · `make firmware` · [GitHub Releases](https://github.com/du-song/fm1-sizhu/releases)
- [网站与模拟器 Website & simulator](web/README.md#build-the-site) · `make simulator pages`

## 许可与披露 Licensing and disclosures

丝竹独立开发的代码默认采用 [AGPLv3](LICENSE)。Felucca 及其衍生代码沿用 [GPLv3](src/LICENSE)。各文件另有许可声明的，以该声明为准。示例曲目和编曲的使用权需另行确认。详见[上游许可说明](src/LICENSING.md)、[第三方许可](src/LICENSES/)、[署名](src/CREDITS.md)和[采样来源](src/assets/samples-cc0/ATTRIBUTION.txt)。

SiZhu code defaults to [AGPLv3](LICENSE). Felucca and code derived from it remain under [GPLv3](src/LICENSE). File-specific licenses take precedence. Check rights separately before reusing the example pieces or arrangements. See the [upstream licensing notes](src/LICENSING.md), [third-party licenses](src/LICENSES/), [credits](src/CREDITS.md), and [sample sources](src/assets/samples-cc0/ATTRIBUTION.txt).

丝竹声音引擎研发过程中主要参考了 [CCMusic](https://github.com/ccmusic-database) 的中国传统乐器音响数据库。
The main reference for the SiZhu sound engine was [CCMusic](https://github.com/ccmusic-database)’s database of traditional Chinese instrument sounds.

本项目在研发过程中使用了 AI 工具。
AI tools are used during development.
