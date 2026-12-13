# 丝竹 SiZhu for FM-1

为 M-VAVE FM-1 制作的中国乐器固件，基于 [Felucca](https://github.com/hugelton/Felucca)。乐器与技法用简体中文显示，设备操作界面保留英文。网页安装器支持中文和英文，可在线试听并在浏览器模拟器里演奏。

<p align="center">
  <img src="doc/media/sz41.gif" width="1020" alt="SZ41 模拟器实录，古筝、二胡、曲笛的演奏动画与中文技法，以及细雨落在水面的环境音动画">
</p>

*SZ41 模拟器实录。从左至右为古筝《出水莲》、二胡《良宵》、曲笛《梅花三弄》和环境音「细雨」。*

在 HOME 页按两次 EDIT 进入 PLAY 页，查看 K1–K4 的中文技法和实时数值。长按 HOME，选择 **AUDIO → AMBIENCE → RAIN**，回到 HOME 页，琴音消退后即可看到雨滴和涟漪。

**当前版本 SZ41** 调整了古筝摇指的拨弦间隔。安装器也包含 SZ40。两版共享 45 个发声模型和 SZP1 工程格式。已完成模拟器和模拟 MIDI 测试，尚未在硬件上验证这两版。

[演奏手册](doc/SIZHU.md) · [248 项乐器索引](https://fm1-sizhu.pages.dev/catalog/) · [148 个曲库选段](doc/SiZhu-Projects.md) · [安装器说明](web/README.md)

## 从哪里开始

| 目录 | 内容 |
|---|---|
| [src/](src/) | [发声与界面](src/firmware/src/)、板级支持、音色资源、生成工具、主机测试和上游版本记录 |
| [doc/](doc/) | [乐器与技法](doc/REGISTRY.md)、[永久编号表](doc/registry/instruments.csv)、[SZP1 格式](doc/SZP1.md)、演奏与曲库文档 |
| [web/](web/) | 双语 Web MIDI 安装器、[乐器索引模板](web/catalog/index.html.in)、浏览器模拟器、[乐谱](web/music/phrases.json)、[SZP1 和合成试听](web/music/library/) |

乐器表也收录古乐器和候选乐器。永久编号用于保存工程，INST 位置用于演奏时选音。例如古筝的 ID 为 2，当前 INST 为 00。每首选段占一个工程槽位。曲库共 137 个曲名，覆盖 42 件乐器。技法来自录音特征推断，详情见[曲库来源](doc/SiZhu-repertoire-zh.md)。

## 构建网页安装器

[打开丝竹网页安装器](https://fm1-sizhu.pages.dev/) · [源码与部署说明](web/README.md#cloudflare-pages)

安装器运行在 Cloudflare Pages。构建时从 GitHub Releases 获取 [SZ41](https://github.com/du-song/fm1-sizhu/releases/tag/v1.8.5-sz41) 和 [SZ40](https://github.com/du-song/fm1-sizhu/releases/tag/v1.8.5-sz40) 并验证 SHA-256。网页按需加载试听、模拟器和固件。每次推送到 `main` 时，[GitHub Actions](https://github.com/du-song/fm1-sizhu/actions/workflows/pages.yml) 会构建网站并测试模拟器。测试通过后，可在该次运行的 **Artifacts** 下下载 `fm1-sizhu-pages` 压缩包，保留 14 天。配置 Cloudflare 凭据后，部署任务会自动发布 `main` 最新提交的构建结果。

构建网站需要支持 libraqm 的 Pillow。自行编译硬件固件时，请另按[固件构建说明](src/BUILDING.md)准备 JieLi 工具链、AC79 SDK 和 C 编译器。依赖版本见 [UPSTREAM.lock](src/UPSTREAM.lock)。浏览器模拟器使用 Zig 0.13.0。请让 `zig` 位于 PATH，或将 `ZIG` 设为可执行文件的绝对路径。在仓库根目录运行以下命令。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r src/requirements.txt
make
```

默认构建生成模拟器所需的头文件，编译模拟器并输出网站目录 `web/build/pages/`。使用本地 HTTP 服务器或已部署的 HTTPS 网站试听。编译和测试不会写入设备。手动切换固件前，请导出仍需使用的工程并核对[格式兼容性](doc/REGISTRY.md#选择文件)。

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

## 许可与来源

仓库根目录保留 [AGPLv3 文本](LICENSE)。Felucca 固件和源自 Felucca 的网页组件保留各自的 [GPL-3.0-only 声明](src/LICENSE)。另见[上游许可说明](src/LICENSING.md)、[第三方许可](src/LICENSES/)、[署名](src/CREDITS.md)和[采样来源](src/assets/samples-cc0/ATTRIBUTION.txt)。曲目、演奏及参考资料的权利需单独核对。
