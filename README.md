<p align="center"><img src="doc/media/sizhu.png" width="76" height="56" alt="丝竹 SiZhu"></p>

# 丝竹 SiZhu for FM-1

丝竹是基于 [Felucca](https://github.com/hugelton/Felucca) 开发的 M-VAVE FM-1 固件，提供 45 种中国乐器的声音模型和 8 种环境音。乐器名称和演奏技法以简体中文显示。你可以[在线安装](https://sizhu.rollingcode.org)固件和示例工程，也可以直接在浏览器模拟器中演奏。

SiZhu is firmware for the M-VAVE FM-1 based on [Felucca](https://github.com/hugelton/Felucca). It models 45 Chinese instruments and includes eight ambient soundscapes. The FM-1 displays instrument names and playing techniques in Simplified Chinese. Use the [web installer](https://sizhu.rollingcode.org) to install the firmware and example projects, or play the simulator directly in your browser.

[在线安装 Web install](https://sizhu.rollingcode.org) · [演奏手册 Playing guide](doc/SIZHU.md) · [乐器索引 Instrument catalog](https://fm1-sizhu.pages.dev/catalog/)

![模拟器实录，古筝、二胡、曲笛的演奏动画与中文技法，以及细雨落在水面的环境音动画。 simulator showing guzheng, erhu and qudi with Chinese technique labels, followed by the Rain scene.](doc/media/sizhu.gif)

*模拟器实录。从左至右为古筝《出水莲》、二胡《良宵》、曲笛《梅花三弄》和环境音「细雨」。 Simulator recording, left to right: Lotus Emerging from the Water on guzheng, A Beautiful Evening on erhu, Three Variations on Plum Blossoms on qudi, and the Rain soundscape.*

## 工程兼容性 | Project compatibility

丝竹使用 [SZP1 工程格式](doc/SZP1.md)。SZ40、SZ41 和 SZ42 共用永久乐器编号，同一工程在不同版本上的音色可能略有差异。切换固件前，请先完整备份设备。丝竹无法直接载入原厂或其他固件的工程。单个工程文件不含用户采样，需另行备份。

SiZhu uses the [SZP1 project format](doc/SZP1.md). SZ40, SZ41 and SZ42 share permanent instrument IDs, though the same project can sound slightly different across versions. Back up the device before switching firmware. SiZhu cannot load stock FM-1 projects or other firmware formats directly. Back up user samples separately from individual project exports.

## 代码

- [src/](src/) - [发声与界面](src/firmware/src/)、板级支持、音色资源、生成工具、主机测试和上游版本记录
- [doc/](doc/) - [乐器与技法](doc/REGISTRY.md)、[永久编号表](doc/registry/instruments.csv)、[SZP1 格式](doc/SZP1.md)、演奏与曲库文档
- [web/](web/) - 双语 Web MIDI 安装器、[乐器索引模板](web/catalog/index.html.in)、浏览器模拟器、[乐谱](web/music/phrases.json)、[工程和试听清单](doc/SiZhu-Projects.md)

## 构建

| 命令 | 用途 |
|---|---|
| `make firmware` | 构建 SZ40、SZ41 和 SZ42 候选版，固件包、校验文件和署名位于 `src/build/release-*/` |
| `make pages` | 从乐谱生成工程和试听，使用已构建的模拟器和 GitHub 发布版固件，生成含乐器索引的 [Cloudflare Pages 部署目录及 ZIP](web/README.md#cloudflare-pages) |
| `make docs` | 从乐器表与曲库清单生成手册表格和工程列表 |
| `make test-simulator` | 核对曲库全部工程的乐器、播放及技法变化。需要 Node.js |
| `make test` | 完成固件和模拟器构建后执行固件、存储、指令预算及 148 首模拟器播放与技法测试。需要 Node.js |
| `make music` 或 `make verify-music` | 生成 148 个 SZP1 工程和 MP3 试听，对照清单校验工程。需要 C 编译器和 FFmpeg |
| `make browser` | 使用 Playwright 和 Chromium 测试安装器，MIDI 端口均为模拟端口 |

[本版校验记录](doc/RELEASE.md)列出固件摘要和已知限制。工作录音、分析缓存、历史构建和设备数据不随源码分发。网页试听为合成输出。

部署时从[乐谱](web/music/phrases.json)生成工程与试听，Git 只保留乐谱、[清单和工程校验值](web/music/library/manifest.json)以及固件需要的 11 个 WAV 采样。首次构建网站请运行 `make simulator pages`。

Each deployment builds the 148 SZP1 projects and MP3 previews from the [scores](web/music/phrases.json). Git retains the scores, [manifest with project hashes](web/music/library/manifest.json) and 11 WAV samples used by the firmware. For a fresh site build, run `make simulator pages`.

## 许可与披露 | Licensing and disclosures

丝竹可免费使用和分发，代码采用 [AGPLv3](LICENSE) 许可。另见 Felucca 固件的 [GPL 3.0 声明](src/LICENSE)、[上游许可说明](src/LICENSING.md)、[第三方许可](src/LICENSES/)、[署名](src/CREDITS.md)和[采样来源](src/assets/samples-cc0/ATTRIBUTION.txt)。
SiZhu is free to use and distribute under the [AGPLv3](LICENSE). See also the [GPL 3.0 license for the Felucca firmware](src/LICENSE), [upstream licensing notes](src/LICENSING.md), [third-party licenses](src/LICENSES/), [credits](src/CREDITS.md), and [sample sources](src/assets/samples-cc0/ATTRIBUTION.txt).

Felucca 的 SAMPLE 引擎使用了 11 个钢琴、长笛和萨克斯采样片段。它们来自 Versilian Studios 的 [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) 和 [VCSL](https://github.com/sgossner/VCSL)，均以 CC0 1.0 发布。

The Felucca SAMPLE engine uses 11 piano, flute and saxophone sample excerpts from Versilian Studios’ [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) and [VCSL](https://github.com/sgossner/VCSL). Both libraries are released under CC0 1.0.

声音引擎研发过程中主要参考了 [CCMusic](https://github.com/ccmusic-database) 的中国传统乐器音响数据库。测试曲目来自互联网。
The main reference for the sound engine was [CCMusic](https://github.com/ccmusic-database)’s database of traditional Chinese instrument sounds. The pieces used for testing came from online sources.

本项目在研发过程中使用了 AI 工具。
AI tools are used during development.
