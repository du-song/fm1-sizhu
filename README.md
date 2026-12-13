# 丝竹 SiZhu for FM-1

[简体中文](#简体中文) · [English](#english) · [在线安装 / Web installer](https://sizhu.rollingcode.org)

<p align="center">
  <img src="doc/media/sz41.gif" width="1020" alt="SZ41 模拟器实录，古筝、二胡、曲笛的演奏动画与中文技法，以及细雨落在水面的环境音动画。SZ41 simulator showing guzheng, erhu and qudi with Chinese technique labels, followed by the Rain scene.">
</p>

*模拟器实录。从左至右为古筝《出水莲》、二胡《良宵》、曲笛《梅花三弄》和环境音「细雨」。*

*Simulator capture, left to right — Lotus Emerging from the Water on guzheng, A Beautiful Evening on erhu, Three Variations on Plum Blossoms on qudi, and the Rain soundscape.*

## 简体中文

丝竹是基于 [Felucca](https://github.com/hugelton/Felucca) 开发的 M-VAVE FM-1 固件，提供 45 种中国乐器的声音模型和 8 种环境音。乐器名称和演奏技法以简体中文显示。你可以[在线安装](https://sizhu.rollingcode.org)固件和示例工程，也可以直接在浏览器模拟器中演奏。

[在线安装](https://sizhu.rollingcode.org) · [演奏手册](doc/SIZHU.md) · [乐器索引](https://fm1-sizhu.pages.dev/catalog/)

### 代码

- [src/](src/) - [发声与界面](src/firmware/src/)、板级支持、音色资源、生成工具、主机测试和上游版本记录
- [doc/](doc/) - [乐器与技法](doc/REGISTRY.md)、[永久编号表](doc/registry/instruments.csv)、[SZP1 格式](doc/SZP1.md)、演奏与曲库文档
- [web/](web/) - 双语 Web MIDI 安装器、[乐器索引模板](web/catalog/index.html.in)、浏览器模拟器、[乐谱](web/music/phrases.json)、[SZP1 和合成试听](web/music/library/)

### 构建

| 命令 | 用途 |
|---|---|
| `make firmware` | 生成两版固件及各自的校验文件和署名，输出到 `src/build/release-1.8.5-sz*/` |
| `make pages` | 使用已构建的模拟器和 GitHub 发布版固件，生成含乐器索引的 [Cloudflare Pages 部署目录及 ZIP](web/README.md#cloudflare-pages) |
| `make docs` | 从乐器表与曲库清单生成手册表格和工程列表 |
| `make test-simulator` | 核对曲库全部工程的乐器、播放及技法变化。需要 Node.js |
| `make test` | 完成固件和模拟器构建后执行固件、存储、指令预算及 148 首模拟器播放与技法测试。需要 Node.js |
| `make verify-music` | 从乐谱重新渲染到 `web/build/music/check/`，检查工程与清单。需要 FFmpeg |
| `make browser` | 使用 Playwright 和 Chromium 测试安装器，MIDI 端口均为模拟端口 |

[本版校验记录](doc/RELEASE.md)列出固件摘要和已知限制。工作录音、分析缓存、历史构建和设备数据不随源码分发。网页试听为合成输出。

### 许可与披露

丝竹可免费使用和分发，代码采用 [AGPLv3](LICENSE) 许可。另见 Felucca 固件的 [GPL 3.0 声明](src/LICENSE)、[上游许可说明](src/LICENSING.md)、[第三方许可](src/LICENSES/)、[署名](src/CREDITS.md)和[采样来源](src/assets/samples-cc0/ATTRIBUTION.txt)。

声音引擎研发过程中主要参考了 [CCMusic](https://github.com/ccmusic-database) 的中国传统乐器音响数据库。测试曲目来自互联网。

本项目在研发过程中使用了 AI 工具。

## English

SiZhu is firmware for the M-VAVE FM-1 based on [Felucca](https://github.com/hugelton/Felucca). It models 45 Chinese instruments and includes eight ambient soundscapes. The FM-1 displays instrument names and playing techniques in Simplified Chinese. Use the [web installer](https://sizhu.rollingcode.org) to install the firmware and example projects, or play the simulator directly in your browser.

[Web installer](https://sizhu.rollingcode.org) · [Playing guide](doc/SIZHU.md) · [Instrument catalog](https://fm1-sizhu.pages.dev/catalog/)

### Source code

- [src/](src/) — [Sound engine and user interface](src/firmware/src/), board support, sound assets, code generators, host tests, and pinned upstream revisions
- [doc/](doc/) — [Instruments and techniques](doc/REGISTRY.md), [permanent instrument IDs](doc/registry/instruments.csv), [SZP1 format](doc/SZP1.md), playing guide, and repertoire notes
- [web/](web/) — Bilingual Web MIDI installer, [instrument catalog template](web/catalog/index.html.in), browser simulator, [scores](web/music/phrases.json), and [SZP1 projects and synthesized previews](web/music/library/)

### Build and test

| Command | Purpose |
|---|---|
| `make firmware` | Build SZ40 and SZ41 with checksums and credits in `src/build/release-1.8.5-sz*/`. |
| `make pages` | Package the existing simulator, firmware from GitHub Releases, and instrument catalog into a [Cloudflare Pages directory and ZIP](web/README.md#cloudflare-pages). |
| `make docs` | Generate the playing guide’s control table and project list from the instrument registry and library manifest. |
| `make test-simulator` | Check instrument IDs, playback, and technique changes across the entire library. Requires Node.js. |
| `make test` | After building the firmware and simulator, run firmware, storage, and instruction budget tests, plus playback and technique checks for all 148 projects. Requires Node.js. |
| `make verify-music` | Render the scores again in `web/build/music/check/` and verify the projects and manifest. Requires FFmpeg. |
| `make browser` | Test the installer in Chromium with Playwright and simulated MIDI ports. |

The [release notes](doc/RELEASE.md) list firmware checksums and known limitations. The repository excludes working recordings, analysis caches, past builds, and device data. The web previews use synthesized audio.

### Licensing and disclosures

SiZhu is free to use and distribute under the [AGPLv3](LICENSE). See also the [GPL 3.0 license for the Felucca firmware](src/LICENSE), [upstream licensing notes](src/LICENSING.md), [third-party licenses](src/LICENSES/), [credits](src/CREDITS.md), and [sample sources](src/assets/samples-cc0/ATTRIBUTION.txt).

The main reference for the sound engine was [CCMusic](https://github.com/ccmusic-database)’s database of traditional Chinese instrument sounds. The pieces used for testing came from online sources.

The project used AI tools during development.
