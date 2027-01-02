# SMK-37 Elite engineering target

This experimental native application is for board bring-up only. No device has been validated. **Never flash the raw image or an FM-1 package on an Elite.** The default FM-1 application, loader and package targets are separate.

## Build and check

Use the normal [development dependencies](src/BUILDING.md) and set `JIELI_TOOLCHAIN` to the JieLi toolchain root. From the repository root run

```sh
make test-smk37
make smk37-elite
make test-host
```

Set `AC79_SDK` as for FM-1. The build checks the application and RAM loader, then produces `src/build/smk37-elite/sizhu-smk37-elite.fwsc` and a JSON manifest. The main CI artifact carries both under `web-inputs/elite/`. Only use the .fwsc with the matching Elite identity. The V016 partition map is based on the SMK-37 reference and still needs hardware testing. The application can stage updates in the last five VM sectors only. The loader updates the app at [0x4000, 0x9D000) and invalidates checked update records inside VM.

The standalone scanner test covers the matrix and both pedal polarities. After header generation, `make test-host` also runs [the Elite performance test](src/tests/smk37_play.c) with the SiZhu UI, real sequencer, MIDI queues and simulated hardware.

## 演奏与混音 · Controls

**这是未经实机验证的开发版本。请勿刷入裸镜像，也不要用 FM-1 安装器给 Elite 升级。** 所有设置和项目仅在本次开机期间有效。

| Elite | 丝竹 | SiZhu |
| --- | --- | --- |
| C3–C6 | 全键盘力度、音阶、和弦、琶音。两端各五键随最近的分区演奏，在网格和功能层中停用 | Velocity, scale, chords and arp across 37 keys. The ten outer keys follow the nearest split and stay silent on grids and layers |
| F3–G5 | 保留 FM-1 的快捷键和功能层 | Original FM-1 shortcuts and layers |
| 16 RGB pads | 默认 DRUM 独立演奏 T4 丝竹鼓组。T4 为其他音色时回到 NOTE 白键。鼓机网格从左上开始 | DRUM plays the SiZhu kit on T4 independently. A different T4 sound falls back to NOTE. Drum grids take over from the upper left |
| K1–K4 | 总音量、SELECT、选择声部、选择音色 | Master, Select, part, preset |
| KNOB BANK · K5–K8 | 灯灭时调当前页面的四个参数，HOME 页默认为乐器技法。灯亮时分别调四个声部的声像 | Unlit for page controls, including HOME techniques. Lit for pan of parts 1–4 |
| FADER BANK · F1–F4 | 灯灭时调混响、回声、空间大小、高八度叠加。常亮时调当前声部失真、合唱、明亮、余韵。慢闪时调四轨音量 | Off for reverb, echo, size and shimmer. Steady for selected part drive, chorus, tone and ring. Slow flash for four levels |
| ◀ / ▶ | 单按松开后翻页，同时按切换 DRUM / NOTE | Release one arrow to turn pages, press both together for DRUM / NOTE |
| PITCH / MOD | 当前声部弯音和调制 | Selected part pitch bend and CC1 |
| PEDAL | 开机时松开踏板，自动识别常开或常闭。延音跨分区，跳过丝竹打击乐 | Leave the switch released at startup for polarity detection. Sustain spans splits and skips SiZhu percussion. USB MIDI sends CC64 |
| FX, Scale, Chord, Note Repeat, Para, Globe | 对应 FM-1 的效果、音阶、包络、低频振荡、编辑和全局页 | FX, SCL, ENV, LFO, EDIT, GLO |
| Patch, BT, Arp, Seq, Seq Play, Seq Rec, Octave ± | 主页、临时保存、琶音、音序、播放、录音、八度 | Home, session save, Arp, Seq, Play, Rec, octave pair |

**独立鼓垫 · DRUM**　用 Globe + B4 将旋律分为三段，保留 T4 打击乐。开机默认独奏。鼓垫跟随 T4 的 MIDI 通道和录音开关，不受键盘八度、分区或延音踏板影响。按住重音后敲击，力度为 127。滚奏为三十二分音符，止音截断 T4。

| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 大锣 39 | 小锣 44 | 钹 40 | 碰铃 46 | 编钟 47 | 木鱼 38 | 南梆子 42 | 止音 |
| 大鼓 36 | 堂鼓 41 | 排鼓 43 | 板鼓 37 | 手鼓 45 | 大鼓滚奏 48 | 板鼓滚奏 49 | 重音 |

**Kit.** Numbers are MIDI notes. Globe + B4 gives three melodic zones. The keyboard starts in SOLO. The kit follows T4's MIDI channel and record arm independently of splits, octave and sustain. Hold Accent for velocity 127. Hold either roll for 32nd notes. Stop chokes T4. Neither changing layout nor using another sound on T4 overwrites the preset.

**试奏**　同时按两个方向键切为 NOTE，选二胡，按住打击垫，逐渐加压听揉弦。要调整力度响应，在 PARA 的 VOICE 3 页将 AT 设为 1–10 或 OFF。切回古筝后，可以一手用 K5–K8 调技法，另一手用第一根推子同时调整四轨的混响。若屏幕显示 `UP 2 60`，把第二根推子向上推到 60 即可接管，切换时原值保持不变。

**Pressure.** Press both arrows for NOTE, then try a held erhu pad and lean into it for vibrato. The strongest active pad per part drives channel pressure, including USB MIDI. On VOICE 3, AT 5 gives unity sensitivity. OFF disables pad pressure on that part. Compatible SiZhu panel presets start with vibrato assigned. Project and MIDI program loads keep their own settings. Piano keys sense strike velocity only.

**Mixing.** The banks are independent. SPACE reuses the FX macros. Reverb and echo set all four sends together, echo also adjusts feedback, and shimmer is temporary. PART FX uses the engine’s CC74 and CC71 targets where available, with RING on SiZhu. Missing controls show FX N/A. After a bank switch or external edit, follow the pickup prompt. `UP 2 60` means raise fader 2 to 60. Changes use the same automation path as the mixer. Menus, held layers, step locks and MIDI Learn keep their usual knob controls.

The pedal uses switch thresholds without half-pedalling. Connect the pedal before startup and leave it up through the splash. The jack has no known plug detection. Reboot with the pedal released if changing polarity.

TRS input remains disabled because PH8 is a key return. The scanner uses default velocity curves and starts at reduced volume. USB device MIDI and audio are compiled in. The application disables flash storage, sample imports, USB host, serial console and the second core. Treat settings and projects as temporary.

## Before device testing

1. Identify the exact Elite revision and verify a complete backup and independent recovery route. Confirm its boot and flash layout including update metadata, pairing, factory trim, stock mappings and identity. Back up the full VM before testing OTA.
2. Validate the screen and RGB pads sharing SPI1, scan timing, dual contacts, wheel polarity, pad pressure and release, both pedal polarities, bank pickup, button assignments and octave-pair recovery on hardware. Check quiet audio start, DMA underruns and USB enumeration.
3. Validate model checks on install and resume, and test rollback before a stable release. Exercise cross-app storage ownership and interrupted writes before enabling persistence.

The board transport and wheel handling adapt [M. Geisler’s Felucca port](https://github.com/genkigenki/Felucca/tree/b67312cd25bd01b097ed69388b83e86bd8449365). See [credits](src/CREDITS.md) for provenance.

The [SLOOP mapping guide](https://github.com/genkigenki/fm1-to-smk37/blob/54252ffa2219e3c9cd7eb70f4e99b361eaa048e1/docs/04-controls-mapping.md) informed page navigation and mixer banks. [Erik37](https://github.com/genkigenki/erik37/blob/649aa27c41abdf0be5280e268861fdf6e0ff8154/CONTROLS.md) informed pedal rest detection.
