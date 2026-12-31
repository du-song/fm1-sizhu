# 丝竹乐器表与工程检查

[查乐器、技法和 INST](https://sizhu.org/catalog/) · [乐器与技法 ID 表（英文）](INSTRUMENT-IDS.md) · [54 种音色的 K1–K4](USAGE.md#playing-techniques) · [SZP1 字节布局](SZP1.md) · [工程清单](../web/music/library/manifest.json)

丝竹有 54 种音色，可用 INST 直接选择。每种音色都有出厂预设，保存该乐器的初始参数。SZP1 工程用 16 位永久编号标识乐器。

主表共收录 250 项。除上述 54 种音色外，梆笛、曲笛、中阮和大阮各有独立编号，分别对应竹笛和阮的 K4 两端，不另占 INST 槽位。主表还收录保留编号、候选乐器和古乐器。

| 乐器 | 永久 ID | 本机 INST | 工程保存的含义 |
|---|---:|---:|---|
| 古琴 | 1 | 04 | 直接保存 1 |
| 古筝 | 2 | 00 | 直接保存 2，K1 控制摇指，K4 控制泛音 |
| 二胡 | 33 | 01 | 直接保存 33 |
| 竹笛 | 97 | 02 | 梆笛和曲笛共用 97，K4 分别为 0 和 127 |
| 阮 | 16 | 06 | 中阮和大阮共用 16，K4 分别为 0 和 127 |
| 打击乐组 | 248 | 03 | 直接保存 248，屏幕简称打击乐 |
| 口弦 | 249 | 52 | K1 拨力、K2 口型、K3 舌位、K4 阻尼 |
| 呼麦 | 250 | 53 | K1 喉压、K2 泛音、K3 口型、K4 低音 |

## 呼麦与口弦

选择 KHOOMEI，按住 D3。K1 喉压从气声过渡到结实的喉音，K2 泛音沿基音的整数倍移动，K3 口型越大哨音越突出，K4 低音渐渐混入低八度及半整数倍频。K2 的原始值 40、50、60、80 分别选择第 8、9、10、12 次谐波。试着在一次长音里转过这几个位置再回到 40。面板按百分比显示时，位置约为 31%、39%、47%、63%。

[声学依据和录音对照](ORAL-ACOUSTICS.md)列出了可复测的参数与局限。

选择 KOUXIAN，K1 拨力设在 70% 左右，K4 阻尼先归零。拨一次 D2 并按住，慢慢转 K2 口型，再转 K3 舌位。前者移动较低的共鸣，后者调节较高的哨音。遇到高音键，合成器会收窄可选的泛音范围。想让低音一直延续，可在另一轨用低音笙保持 D2，口弦在换气的间隙应答。

模型参考了[布拖彝族口弦](https://www.ihchina.cn/project_details/12740.html)用唇、舌和口腔选择泛音的演奏方式。每个键对应一片虚拟金属簧，两个共鸣区都从这片簧的整数倍频中取音。

## 选择文件

丝竹使用同一套永久编号。安装器可导入单工程 JSON 或 3,840 字节的 SZP1 文件。更换固件前请导出仍需使用的工程。遇到 CHECK SZ ID 时请保留原始数据，先核对[工程格式](SZP1.md#兼容边界)。

先在仓库根目录运行 `make music` 生成工程。然后在 `src/` 目录运行以下命令可检查单个 SZP1 工程的校验和、乐器编号、控制版本、自动化和参数锁。工具只读取文件。

```sh
python3 tools/sizhu_index.py ../web/music/library/001.szp1.fun
```

永久编号保证工程选中对应的模型。实际听感还取决于参数、序列和合成算法。

## 数据与代码

| 文件 | 维护内容 |
|---|---|
| [instruments.csv](../src/registry/instruments.csv) | 永久 ID 和稳定 key。名称、民乐分类、八音、合成参考、排序、出处、CTIS、工厂名可独立修订 |
| [initial-ids.csv](../src/registry/initial-ids.csv) | 首批 248 项的草案号与永久编号对照。只用于核对，不从草案号选音色 |
| [engine.json](../src/registry/engine.json) | 本机 slots 的顺序、K4 端点、LCD 简称、引擎号和控制版本 |
| [play.csv](../src/registry/play.csv) | 按永久编号关联英文名、简体中文技法和试听提示。测试逐项比对固件实际 PLAY 标签 |
| [presets.csv](../src/sizhu-engine/registry/presets.csv) | 各音色的出厂参数，包括 K1–K4 的初始值 |
| [ctis.csv](../src/registry/ctis.csv) | 219 个 CTIS 标签对照。一个条目可对应多个标签 |
| [sizhu_registry.py](../src/tools/sizhu_registry.py) | 校验身份、工厂音色与 LCD 顺序，生成固件映射 |
| [szp1.py](../src/tools/szp1.py) | 校验 SZP1 工程、自动化与参数锁，压缩与还原 FM6 |
| [sizhu_index.py](../src/tools/sizhu_index.py) | 单工程检查和生成头文件的命令行入口 |
| [sizhu_catalog.py](../src/tools/sizhu_catalog.py) | 生成演奏手册表格 |
| [乐器索引](../web/catalog/render.py) · [网页模板](../web/catalog/index.html.in) | 构建网站时从当前乐器表生成 /catalog/ |
| [sizhu_project.h](../src/firmware/src/sizhu_project.h) | 固件的本地槽位与永久 ID 转换、版本检查和位打包 |
| [project.c](../src/firmware/src/project.c) · [editor_backup.c](../src/firmware/src/editor_backup.c) | 工程保存、载入、原始字节保留和覆盖保护 |

新增乐器时分配未用编号，保留停用编号和 key。使用 family、subfamily 和 sort 排序，不由编号区间推断分类。bayin 按传统器类类比标注，存疑项为待考。dsp 仅作为选择合成方法的参考。古乐器考证和分类依据见[参考范围](#参考范围)。

接入独立模型时同步更新引擎清单、PLAY 表、DSP、预设、默认分轨、图示和 LCD 字库。固件的本地数组仍按槽位运行。新增符号须用 [gen_sizhu_labels.py](../src/sizhu-engine/adapters/felucca/gen_sizhu_labels.py) 重新生成字库。只调整分类和检索无需改动声音引擎。技法端点在工程中保存为父模型与参数值。

```sh
python3 tools/sizhu_index.py --header firmware/src/sizhu_index.h
python3 tools/sizhu_catalog.py
```

构建入口会检查并生成映射。修改乐器表后在 src 目录运行上面两条命令，回到仓库根目录执行 `make` 重新生成网站与乐器索引，再运行测试。曲库校验读取当前的 SZP1 文件和清单。

## 参考范围

[CCMusic 的 CTIS 原库](https://ccmusic-database.github.io/database/ctis.html)记录 287 种，官网展示部分名称。[公开整理版](https://huggingface.co/datasets/ccmusic-database/CTIS/blob/main/README.md)报告清理后 209 种，区分部分变体后有 219 个标签。[标签对照](../src/registry/ctis.csv)来自 [ModelScope 数据定义](https://www.modelscope.cn/datasets/ccmusic-database/CTIS/resolve/master/data/CTIS.py) 的代码和名称字段，已核对 Hugging Face 标签顺序。保留原始拼写，多个标签可关联一个条目。分类为本项目的检索分组。参考库标明 CC BY-NC-ND 4.0，发布或商用前请单独核对原库授权。无 CTIS 音频、频谱或模型权重进入固件。

古乐器增补的依据包括[故宫中和韶乐器](https://www.dpm.org.cn/collection/music/231878.html)、[河南博物院华夏古乐团](https://www.chnmus.net/ch/orchestra/about/index.html)与[乐器复原记录](https://www.chnmus.net/ch/information/dynamic/details.html?id=510176832842520773)、[洛庄汉墓](https://www.nopss.gov.cn/n1/2021/1103/c373410-32272177.html)、[国家民委的龟兹乐器介绍](https://www.neac.gov.cn/seac/c103391/202305/1164005.shtml)和[凉州乐舞编制](https://www.gswbj.gov.cn/a/2026/01/19/27278.html)。同名异器、地方异名和不同复原形制仍需逐项核实。此表为可扩展的工程目录，未穷尽历代乐器。
