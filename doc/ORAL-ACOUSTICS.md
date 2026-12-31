# 呼麦与口弦的声学对照

按住 D3，让呼麦在一个低音上唱出高音旋律。口弦低一个八度，用短促的拨奏回答。两者都通过口腔改变泛音的强弱。演唱者可以持续供气，簧片则会在每次拨动后衰减。丝竹给两者保留独立的发声和包络，只共用选择相邻谐波的代码。

## 演奏

旋钮原始值从 0 到 127，面板显示为百分比。H1 是基音，H8 是基音频率的 8 倍。

| 模型 | 起点 | K1 | K2 | K3 | K4 |
|---|---|---|---|---|---|
| 呼麦 · ID 250 · INST 53 | D3 | 喉压 78 | 泛音 40 | 口型 83 | 低音 0 |
| 口弦 · ID 249 · INST 52 | D2 | 拨力 88 | 口型 44 | 舌位 64 | 阻尼 0 |

- **呼麦**。先把 K3 调低听喉音。按住一个键，把 K2 从 40 转到 50、60、80，再原路返回。上方依次唱出 H8、H9、H10、H12。升高 K3 收窄突出频带，升高 K4 使相邻声门周期强弱交替，听见低八度。改变 K1 可以在气声和结实的喉音之间过渡。
- **口弦**。同一键按住不放，K2 改变较低的共鸣区，K3 改变较高的共鸣区。用 K1 加重拨击，或用 K4 压短余音。两个共鸣区在常用低音区分别覆盖约 H3–13 和 H14–30。高音键会收窄范围，给邻近的谱线留出带宽。

## 呼麦的对照

[Bergevin 等的研究](https://pmc.ncbi.nlm.nih.gov/articles/PMC7064340/)分析图瓦 Sygyt 的哨音。声道的第二、第三共振峰靠拢，使约 1–2 kHz 的一小段谐波特别突出。这个范围随歌者和音区而变。[联合国教科文组织的蒙古呼麦介绍](https://ich.unesco.org/en/RL/mongolian-traditional-art-of-khoomei-00396)区分高音泛音与低沉唱法。这里用前者指导 K2 和 K3，用后者启发 K4。

对照录音来自 [Steve Sklar 的样本与声谱页](https://khoomei.com/spec.htm)。表中时间以各原始录音开头为零点，数值为本地短时测量。Sygyt 采用 230 ms 窗，其余两种采用 170 ms 窗。

| 文件 | 窗口起点 | 观测结果 |
|---|---|---|
| stevesyg2.aiff | 1.50、6.70、8.10 秒 | 基音约 209–211 Hz，最强谱线从 H12 的 2510.5 Hz 经 H9 的 1890 Hz 降到 H8 的 1677 Hz |
| skhoomei.aiff | 4.28 秒 | 约 134 Hz 的基音上，268、401.5、1339.5 和 2545.5 Hz 附近都有明显能量 |
| skarg.aiff | 2.94 秒 | 479.5、539.5、599.5 Hz 附近的谱线间距约 60 Hz。仅凭间距无法判断发声器官的运动方式 |

[OvertoneFilter 的处理代码](https://github.com/lukemcraig/OvertoneFilter/blob/master/Source/PluginProcessor.cpp)用 MIDI 音符控制滤波频率，[STK 的 VoicForm](https://github.com/thestk/stk/blob/master/src/VoicForm.cpp)把周期激励、噪声和声道共鸣分开处理。丝竹用同一相位生成声源和泛音，以短波表、邻次谐波交叉淡化和呼吸起伏近似声道响应，额外保留约 2.6 kHz 的共鸣。低八度用半速奇次谐波和交替脉冲合成。它能连续混入低音，不能复现真实声带运动的全部细节。

**单音测试**。固定 D3，0.45 秒把 K2 从 40 转到 80，0.90 秒把 K3 从 64 转到 127，1.35 秒把 K4 从 0 转到 110。每次只改动一个旋钮。

| 200 ms 窗口起点 | 测到的变化 |
|---|---|
| 0.15 秒 | 基音约 147 Hz，H8 约 1175.5 Hz |
| 0.61 秒 | 基音约 147 Hz，H12 约 1762.5 Hz，高出基音约 5.7 dB |
| 1.10 秒 | H12 高出基音约 18.2 dB |
| 1.60 秒 | 约 73.5 Hz 的低八度浮现，原基音和高音仍在，高音两侧出现半整数倍频 |

之前的离线合成样本 03NIMBUS D3 与本次固件的明亮设置都可在 D3 上突出 H8。取 0.80–1.04 秒，前者的 H8 比 H1 高约 3.2 dB，后者在 K3 最大时高约 18.2 dB。Sklar 的 Sygyt 在 8.10 秒附近约为 20.8 dB。这里只比较突出程度，三者的音高、演唱条件与音量并不完全一致。

## 口弦的对照

面板参照王檬等的[图 1(b) 和图 2](https://web.tuat.ac.jp/~yatabe/papers/wang_2025_9.pdf#page=1)，画出四川黄铜口弦的四片扇形排列、共用系孔和收尖的簧舌。屏幕将侧视图中的弯曲投影到正面，拨动时簧舌尖端与拨击端反向摆动。为便于辨认，相邻半音从上到下依次点亮四片，循环显示。实心点和空心圈分别跟随 K2 口型和 K3 舌位。这个显示约定不限制可演奏的音高。

[中国非物质文化遗产网的布拖口弦资料](https://www.ihchina.cn/project_details/12740.html)记录了多片簧的演奏方式。每个键对应一片虚拟簧。王檬等的[四川黄铜口弦声学研究，图 5](https://web.tuat.ac.jp/~yatabe/papers/wang_2025_9.pdf#page=2)显示，口腔模型的共鸣峰会增强相邻的整数倍频。论文指出低于 500 Hz 的测试响应可信度有限。下表只选用其上方的峰，按论文相同的拨后 0.30–1.00 秒分析。

| 口腔模型 | 从图中估读的响应峰 | 固件在降 E3 上的峰 | K2 / K3 |
|---|---|---|---|
| 55 mL | 约 0.9、2.8 kHz | H6 约 933.5 Hz，H18 约 2800 Hz | 38 / 32 |
| 35 mL | 约 1.35、4.1 kHz | H9 约 1400 Hz，H26 约 4044.5 Hz | 77 / 96 |

这些旋钮位置按目标频带手动选取，用来检验范围和谐波对齐。模型没有按口腔体积标定，也没有模拟 55 mL 图中的全部高频峰。

[Besnainou 等的口簧实验摘要](https://dael.euracoustics.org/confs/acoustics2008/data/articles/001184.pdf)讨论奇偶谐波随气流的变化。[Arpa de Boca 的模拟器](https://arpadeboca.es/en/virtual-jaw-harp/lab/)与[合成代码](https://arpadeboca.es/virtual-lab/synth.js)将拨弦瞬态与口腔响应分别处理。作为另一种口簧的对照，[Atilio Sánchez 的 trompe 录音](https://freesound.org/people/Atilio_Sanchez/sounds/823156/)在 2.94 秒后的 170 ms 内有约 724、828.5、932 和 1139.5 Hz 的谱线。这个样本只用来检查谐波间距与奇偶分布，不能代替彝族口弦的实录。四川样本的依据是论文图示。

**同参数比较**。基准为本次修改前的本地口弦。降 E3、力度 110、K1–K4 为 88 / 38 / 32 / 0 时，两版都能选中 H6 和 H18。新版在两峰之间补入偏重奇次谐波的簧片声源。前 32 次谐波内，比最高峰低不超过 30 dB 的谱线由 13 条增至 26 条。另在 D2、88 / 44 / 64 / 0 下，比较 H14–32 和 H1–13 的最强峰，拨后 0.09 到 1.60 秒，相对高频由约 −2.1 降到 −8.8 dB，旧版由约 −5.2 降到 −6.8 dB。两个窗口各 200 ms。谱线数量和衰减只说明音色变化，不能用作听感真实性评分。

## 复测

声源由 [gen_sizhu.py](../src/sizhu-engine/tools/gen_sizhu.py) 生成，渲染见 [eng_sizhu.c](../src/firmware/src/eng_sizhu.c)。未将外部录音、代码或研究数据打入固件。[论文所附 Dryad 数据](https://doi.org/10.5061/dryad.cvdncjt14)需要登录，本次未使用。所有录音对照均可与固件构建分开完成。

在仓库根目录运行构建和测试后，进入 src 目录。下列命令重放测试。主机渲染器依次接受槽位、文件、MIDI 音高、K1、K4、K2、K3 和力度，末尾三个可选值依次改变 K2、K3 和 K4。

```sh
cd src
build/sz 53 build/sung.wav 50 78 0 40 64 110 80 127 110
build/sz 53 build/bright.wav 50 78 0 40 127 110
build/sz 52 build/reed55.wav 51 88 0 38 32 110
build/sz 52 build/reed35.wav 51 88 0 77 96 110
python3 tests/oral_spectrum.py build/sung.wav 146.83 0.61 0.20
python3 tests/oral_spectrum.py build/sung.wav 73.416 1.60 0.20
python3 tests/oral_spectrum.py build/bright.wav 146.83 0.80 0.24
python3 tests/oral_spectrum.py build/reed55.wav 155.56 0.30 0.70
python3 tests/oral_spectrum.py build/reed35.wav 155.56 0.30 0.70
python3 tests/sizhu_audio.py
```

[测量脚本](../src/tests/oral_spectrum.py)接受 44.1 kHz、16 位 PCM WAV，将各声道取平均，使用 Hann 窗、补零至 88200 点，在每个预期倍频两侧 0.22 倍基音内查找局部最大值。0.5 Hz 是采样网格间隔，实际分辨率受窗长限制。基音提示来自谱线间距。检查半整数倍频时传入一半频率。外部录音可用以下方式转换。

```sh
ffmpeg -i stevesyg2.aiff -ac 1 -ar 44100 -c:a pcm_s16le build/sygyt.wav
python3 tests/oral_spectrum.py build/sygyt.wav 209.5 8.10 0.23
```
