# 丝竹乐器表与工程迁移

[查乐器、技法和旧槽位](乐器索引.html) · [45 件乐器的 K1–K4](SIZHU.md#playing-techniques) · [SZP1 字节布局](SZP1.md) · [工程清单](../web/music/library/manifest.json)

SZ40 和 SZ41 采用直接保存 16 位永久编号的 SZP1。主表收录 248 项，其中 45 个独立发声模型、4 个 K4 端点。目录还收录历史身份、候选乐器和古乐器。录入主表不会自动生成音色。

| 乐器 | 永久 ID | SZ41 本机 INST | 工程保存的含义 |
|---|---:|---:|---|
| 古琴 | 1 | 04 | 直接保存 1 |
| 古筝 | 2 | 00 | 直接保存 2，摇指和泛音由各自旋钮控制 |
| 二胡 | 33 | 01 | 直接保存 33 |
| 竹笛 | 97 | 02 | 梆笛和曲笛共用 97，K4 分别为 0 和 127 |
| 阮 | 16 | 06 | 中阮和大阮共用 16，K4 分别为 0 和 127 |
| 打击乐组 | 248 | 03 | 直接保存 248，屏幕简称打击乐 |

## 选择文件

| 来源 | 判断方法 | 操作 |
|---|---|---|
| SZ39–41 | SZP1，第 65、67 字节都为零 | 直接使用，迁移工具可检查编号 |
| SZI、SZI31 实验版 | SZP1，第 65、67 字节分别为 1、0 | 主机转换，不传版本号 |
| 丝竹 SZ1–38 | FUN10，文件开头为 ANUF | 确认最后保存它的丝竹版本，指定 --from |
| 来源未知或其他固件 | 相同的魔数和引擎号可能另有含义 | 保留原件，先核实写入来源 |

**切换前请导出仍需使用的工程。** SZ40 和 SZ41 不会自动改写旧槽位。看到 CHECK SZ ID 时可导出原始数据，核实版本并在电脑上转换，再写入另一个空槽位。旧版固件可能把新版槽位显示为空，回退时避免覆盖。此处的转换器处理单个原始 .fun 文件。安装器还支持单工程 JSON，完整备份应通过相应备份工具处理。

在 src 目录执行以下命令。省略 -o 只报告结果，提供 -o 时只创建新文件。

```sh
python3 tools/sizhu_index.py ../web/music/library/001.szp1.fun
python3 tools/sizhu_index.py --from 5 old.fun -o migrated.szp1.fun
```

- SZ1–4 的旧笛子需加 `--dizi 梆笛` 或 `--dizi 曲笛`。旧独立技法、共享预设以及与固定 K4 端点冲突的自动化会报告需人工处理。不会擅自换成相近乐器。
- 旧 INST 19 在 SZ4 是曲笛，SZ5 起为侗笛。35 在 SZ3 是琵琶扫弦，SZ4 是大阮，SZ5 起为低音笙。旧文件按实际 P_E0 解析，浏览游标独立处理。
- 声音由发声 ID、参数和序列决定。编号稳定保证选中正确的模型，后续 DSP 改进仍可能改变听感。

## 数据与代码

| 文件 | 维护内容 |
|---|---|
| [instruments.csv](registry/instruments.csv) | 永久 ID 和稳定 key。名称、民乐分类、八音、合成参考、排序、出处、CTIS、工厂名可独立修订 |
| [initial-ids.csv](registry/initial-ids.csv) | 首批 248 项的草案号与永久编号对照。只用于核对，不从草案号选音色 |
| [engine.json](registry/engine.json) | 本机 slots 的顺序、K4 端点、LCD 简称、引擎号和控制版本 |
| [play.csv](registry/play.csv) | 按永久编号关联英文名、简体中文技法和试听提示。测试逐项比对固件实际 PLAY 标签 |
| [ctis.csv](registry/ctis.csv) | 219 个 CTIS 标签对照。一个条目可对应多个标签 |
| [legacy](registry/legacy/) | 旧丝竹各版本槽位、实验版短码，只供主机兼容查询与转换 |
| [sizhu_registry.py](../src/tools/sizhu_registry.py) | 校验身份、工厂音色与 LCD 顺序，生成固件映射 |
| [szp1.py](../src/tools/szp1.py) | 识别格式、压缩与还原 FM6、转换自动化和锁 |
| [sizhu_index.py](../src/tools/sizhu_index.py) | 单工程检查、迁移和生成头文件的命令行入口 |
| [sizhu_catalog.py](../src/tools/sizhu_catalog.py) | 同时生成查阅页和演奏手册表格 |
| [sizhu_project.h](../src/firmware/src/sizhu_project.h) | 固件的本地槽位与永久 ID 转换、版本检查和位打包 |
| [project.c](../src/firmware/src/project.c) · [editor_backup.c](../src/firmware/src/editor_backup.c) | 工程保存、载入、原始字节保留和覆盖保护 |

新增乐器时分配未用编号，保留停用编号和 key。使用 family、subfamily 和 sort 排序，不由编号区间推断分类。bayin 按传统器类类比标注，存疑项为待考。dsp 仅作为选择合成方法的参考。古乐器考证和分类依据见[参考范围](#参考范围)。

接入独立模型时同步更新引擎清单、PLAY 表、DSP、预设、默认分轨、图示和 LCD 字库。固件的本地数组仍按槽位运行。新增符号须按[字库生成说明](SIZHU.md#build-from-the-included-source)重新生成。只调整分类和检索无需改动声音引擎。技法端点在工程中保存为父模型与参数值。

```sh
python3 tools/sizhu_index.py --header firmware/src/sizhu_index.h
python3 tools/sizhu_catalog.py
```

构建入口会检查并生成映射。修改乐器表后运行上面两条命令，然后执行固件和网页测试。曲库校验读取当前的 SZP1 文件和清单。

## 参考范围

[CCMusic 的 CTIS 原库](https://ccmusic-database.github.io/database/ctis.html)记录 287 种，官网展示部分名称。[公开整理版](https://huggingface.co/datasets/ccmusic-database/CTIS/blob/main/README.md)报告清理后 209 种，区分部分变体后有 219 个标签。[标签对照](registry/ctis.csv)来自 [ModelScope 数据定义](https://www.modelscope.cn/datasets/ccmusic-database/CTIS/resolve/master/data/CTIS.py) 的代码和名称字段，已核对 Hugging Face 标签顺序。保留原始拼写，多个标签可关联一个条目。分类为本项目的检索分组。参考库标明 CC BY-NC-ND 4.0，发布或商用前请单独核对原库授权。无 CTIS 音频、频谱或模型权重进入固件。

古乐器增补的依据包括[故宫中和韶乐器](https://www.dpm.org.cn/collection/music/231878.html)、[河南博物院华夏古乐团](https://www.chnmus.net/ch/orchestra/about/index.html)与[乐器复原记录](https://www.chnmus.net/ch/information/dynamic/details.html?id=510176832842520773)、[洛庄汉墓](https://www.nopss.gov.cn/n1/2021/1103/c373410-32272177.html)、[国家民委的龟兹乐器介绍](https://www.neac.gov.cn/seac/c103391/202305/1164005.shtml)和[凉州乐舞编制](https://www.gswbj.gov.cn/a/2026/01/19/27278.html)。同名异器、地方异名和不同复原形制仍需逐项核实。此表为可扩展的工程目录，未穷尽历代乐器。
