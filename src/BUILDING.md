# Building SiZhu for the M-VAVE FM-1

Run `make` commands from the repository root and other commands from `src/`.
For the website and simulator, see the [web build guide](../web/README.md#build-the-site).
The Felucca engines and board support package are included as source.
[UPSTREAM.lock](UPSTREAM.lock) lists the revisions. Building does not install firmware.

## Prerequisites

- Python 3.12 with Pillow, fontTools and NumPy. Run `python3 -m pip install -r requirements.txt` in the activated environment. Pillow needs libraqm for the UI font. On macOS install the text libraries with `brew install libraqm fribidi` if necessary.
- Docker Desktop. The JieLi toolchain is Linux x86-64 only; the build runs each tool in a
  `linux/amd64` `debian:bookworm-slim` container (Rosetta on Apple silicon). Keep the source
  tree in a folder Docker can share, e.g. under `/Users`.
- The JieLi Linux toolchain (clang 4.0.1 for pi32v2, from JieLi's package server):

  ```
  tools/get_toolchain.sh            # installs to ~/.jieli/toolchain
  ```

- The JieLi AC79 SDK (Apache-2.0). The package uses three of its files
  (`cpu/wl82/tools/uboot.boot`, `cfg_tool.bin`, `cfg/eq_cfg_hw.bin`); they are not part of this tree.

  ```
  git clone --depth 1 --branch AC79NN_SDK_V1.2.1_2023-12-13 \
      https://gitee.com/Jieli-Tech/fw-AC79_AIoT_SDK.git ~/fw-AC79_AIoT_SDK
  ```

On Linux x86-64 the toolchain runs natively and Docker is not needed.

## Build

Run `make firmware` from the repository root to build SZ40, SZ41 and the SZ42
candidate in order. Each `src/build/release-*/` directory contains the firmware
package, application binary, checksums, licenses and sample credits.

To build only SZ42, run this from `src/`.

```sh
./build.sh --release sz0042
```

`JIELI_TOOLCHAIN` and `AC79_SDK` override the default locations
(`~/.jieli/toolchain`, `~/fw-AC79_AIoT_SDK`).

Starting with SZ42, the app and package use `FM-1_8964` followed by the SZ number
padded to four digits. The command above builds `SiZhu SZ42` with identity
`FM-1_89640042`. Use the GitHub release tag `sz0042` and attach `sizhu-sz0042.fwsc`.
The screen and the 24-byte MIDI editor info field both show `SiZhu SZ42`.
The installer uses the unpadded key `sz42` in `web/target.py` to look up the
release tag, asset filename and product ID.

SZ100 uses `FM-1_89640100`. Increment the SZ number for each
release, even when the upstream version changes. The maximum is SZ9999.
SZ40 and SZ41 retain their published identity `FM-1_918`. The legacy builds
select the frozen engine and waves in `firmware/src/sz41/`. The simulator
and music compiler follow the target in `web/target.py`. Keep that target
on the published version until the new package and library are ready.

For SZ42 and later, edit `firmware/src/eng_sizhu.c` and `tools/gen_sizhu.py`.
Run `python3 tools/gen_sizhu.py` after changing the generator and include
the updated `firmware/src/sizhu_waves.h` with the source changes.

Run `python3 tests/sizhu_package.py` after compiling to check the package against
the linked app and loader. The example writes `build/sizhu-sz0042.fwsc`.
`build/release-sz0042/` contains the package, the app
(`sizhu-sz0042-app.bin`), `SHA256SUMS`, the sample attribution, `LICENSE`, `LICENSING.md` and
`LICENSES/` (the package contains Apache-2.0 SDK files, so the licence texts travel with it).

## Tests and documentation

For the full test suite, install Node.js and the [web build dependencies](../web/README.md#build-the-site).
The host tests use a C compiler with AddressSanitizer and UndefinedBehaviorSanitizer.
From the repository root, build the simulator and music library first, then build
the firmware so the SZ42 candidate is the last linked image.

```sh
make simulator music
make firmware
make test
```

`make test` checks simulator playback and technique changes across all 148 projects,
then runs firmware identity, audio, UI, packaging, SZP1 storage and instruction
budget tests. Run the [browser tests](../web/README.md#browser-tests) separately.

`make docs` regenerates the [playing guide](../doc/USAGE.md) control table from
the instrument registry and the [project index](../web/music/SiZhu-Projects.md)
from the music manifest.

## Build options

Set these environment variables to `0` or `1`. Defaults are defined in
`firmware/src/felucca.c`, `core.h` and `icons.c`.

| Flag | Default | |
| --- | --- | --- |
| `FELUCCA_FLASH` | 1 | settings, presets and projects in flash |
| `FELUCCA_OTA` | 1 | update entry (needs `FELUCCA_FLASH`) |
| `FELUCCA_CDC` | 1 | USB serial console |
| `FELUCCA_CDC_DEFAULT` | 1 | `0`: the console is built in but left out of USB from boot (as MENU > USB SERIAL OFF) |
| `FELUCCA_UAC` | 1 | USB audio input (the master output, stereo, 44.1 or 48 kHz) |
| `FELUCCA_UAC_48K` | 1 | `0`: the USB audio input at 44.1 kHz only, as up to 1.0.5.2 (`firmware/bsp/chip/usb.c`) |
| `FELUCCA_UAC_AS_FIRST` | 1 | the audio control header lists the audio streaming interface before the MIDI one, so the USB audio driver of older macOS (up to 15) finds it; `0`: 1.0 to 1.5's order, byte for byte (`firmware/bsp/chip/usb.c`) |
| `FELUCCA_UAC_MIDI_LAST` | 1 | the audio streaming interface right after audio control, MIDI last (#67: macOS 13 to 15 show no audio device while MIDI is interface 1). It replaces `FELUCCA_UAC_AS_FIRST`; `0`: 1.5.1 to 1.8's layout (`firmware/bsp/chip/usb.c`) |
| `FELUCCA_CPU2` | 1 | the second core is built in (MENU > SYSTEM > 2ND CORE, OFF by default); `0`: none of it, 1.6's one-core code and RAM (`firmware/bsp/chip/fm1_cpu1.h`, `firmware/src/fx.c`) |
| `FELUCCA_UART` | 1 | TRS MIDI IN |
| `FELUCCA_SLICE` | 1 | the SLICE engine |
| `FELUCCA_ICONS` | 1 | parameter icons on the knob cards |
| `FELUCCA_FM4` | 0 | the retired DIGITAL engine (4-operator FM) instead of its FM6 conversion |
| `FELUCCA_ADPCM` | 1 | the ADPCM engine (engine 14, `firmware/src/eng_adpcm.c`): enabled in SiZhu. On the FM-1 one of its voices costs about three ANALOG voices (8 voices on one part: 54 % CPU, against 17 % for ANALOG; on all four parts the audio drops out); the figures are in `eng_adpcm.c` |

`FELUCCA_USB_LAYOUT` (`0` to `3`, default `0`) picks other USB descriptor layouts for testing; see
`firmware/bsp/chip/usb.c`.

## Before publishing

- Check the package against `SHA256SUMS` and include the checksums, license
  files and sample credits from the release directory with the firmware.
- Review the [SiZhu and upstream licenses](../README.md#许可与披露-licensing-and-disclosures)
  and [third-party notices](LICENSING.md) for the code and assets in the build.
- Before publishing the web library, verify redistribution rights for each
  arrangement and audio preview. The [project index](../web/music/SiZhu-Projects.md)
  lists sources. Permissions have yet to be confirmed for every piece.
- Record changes, test results and known limitations in the corresponding
  [GitHub release](https://github.com/du-song/fm1-sizhu/releases).

## Samples

The SAMPLE engine uses 11 CC0 WAV files tracked in `assets/samples-cc0/`
(Versilian Studios, see `ATTRIBUTION.txt` there). `tools/fetch_cc0.py` downloads them
again from the source repositories. Without that folder the build still works, with no
instrument sets in the SAMPLE engine and no PIANO in SLICE (the PIANO set's middle C): they play a plain sine
at the note's pitch instead, and the screen says NO SAMPLE.
