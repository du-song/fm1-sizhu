# Building SiZhu for the M-VAVE FM-1

Run `make` commands from the repository root and other commands from `src/`.
For the website and simulator, see the [simulator guide](../web/README.md#build-the-simulator).
The Felucca engines and board support package are included as source.
[UPSTREAM.lock](UPSTREAM.lock) lists the revisions. Building does not install firmware.

## SiZhu engine

Clone with Git 2.30 or newer and `git clone --recurse-submodules https://github.com/du-song/fm1-sizhu.git`. For an existing SHA-256 clone, run `git submodule update --init --recursive` at the repository root after pulling.

The [engine submodule](sizhu-engine/) supplies the 44.1 kHz renderer and Felucca adapter. The firmware and simulators compile the five exported files in `firmware/src/`. Run `make check-engine` to verify the submodule revision and files against [UPSTREAM.lock](UPSTREAM.lock) offline.

The SiZhu firmware uses the default Full bank (54 instruments). LiuShang selects Core in its own build. Both use the same exported engine files.

The importer combines the adapter profile and bank into `registry/engine.json` for the project codec and Studio. The host maintains its own instrument catalog, CTIS references, menus and legacy SZ40/SZ41 renderer.

To update the engine, start with a clean checkout and substitute a reviewed engine commit for `REVISION`. Run these commands at the repository root. Commit the submodule pointer, lock and generated files together.

```sh
git -C src/sizhu-engine fetch origin
git -C src/sizhu-engine checkout --detach REVISION
python3 src/tools/sizhu_engine.py --sync
make check-engine
make music
make firmware
make test
```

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

Run `make firmware` from the repository root or use the following command from `src/`.

```sh
./build.sh --release sizhu-0053
```

`JIELI_TOOLCHAIN` and `AC79_SDK` override the default locations
(`~/.jieli/toolchain`, `~/fw-AC79_AIoT_SDK`).

The display and MIDI editor report `SiZhu SZ53`. The app and package use
`FM-1_89640053`. Publish `sizhu-sz0053.fwsc` under the GitHub tag `sizhu-0053`.
By default, `make firmware` and the simulator use the source engine recorded in
the [music manifest](../web/music/library/manifest.json). Set `SIZHU_RELEASE`
to a four-digit tag when preparing a new version, for example
`SIZHU_RELEASE=sizhu-0053 make firmware`. Regenerate the music library with
the same setting when updating its engine. The website discovers firmware
and checksums from GitHub Releases at build time.

Make synthesis and wavetable changes in the engine repository and sync the resulting commit. To compare the firmware files with the bundled adapter, run `python3 sizhu-engine/tools/check.py --felucca .` from `src/`.

Run `python3 tests/sizhu_package.py` after compiling to check the package against
the linked app and loader. The example writes `build/sizhu-sz0053.fwsc`.
`build/release-sz0053/` contains the package, the app
(`sizhu-sz0053-app.bin`), `SHA256SUMS`, the sample attribution, `LICENSE`, `LICENSING.md` and
`LICENSES/` (the package contains Apache-2.0 SDK files, so the licence texts travel with it).

## RemoteFM1

Run `make rfm1` from the repository root to build and test a host package. For SZ53 the output is
`src/build/rfm1/sizhu-0053.rfm1`. Import it into RemoteFM1 with **Add firmware…**.
The host stores a separate 1 MiB flash image. Use the usual `.fwsc` file for hardware installation.

This target needs the Python dependencies above, Git, a native C compiler and Zig 0.13.0.
Set `ZIG` to the executable path if needed. It uses the same release selection as the simulator
and needs neither Docker nor the JieLi SDK. The first build fetches the [FM1VST](https://github.com/Quixotic7/FM1VST)
revision in [UPSTREAM.lock](UPSTREAM.lock). For an offline build, set `FM1VST` to a local checkout at that revision.

The build runs the upstream format checker and wasm3 player. It checks audio, LCD updates,
live HOME labels, Studio's MIDI identity requests and a saved track selection across boots.
The virtual MIDI port is named `Felucca`, as on the hardware. Hosts with Web MIDI editor support
can open [Studio](https://sizhu.org/studio/) through the [catalog metadata](../RemoteFM1Metadata.json).
Firmware updates and USB disk access are unavailable inside the module.

The [RemoteFM1 workflow](../.github/workflows/rfm1.yml) builds and tests the image on
pushes to `main`, manual runs and stable `sizhu-NNNN` releases. Download the image and
its SHA-256 checksum from **Artifacts → fm1-sizhu-rfm1** for 14 days after a successful run.

Publishing a stable GitHub release attaches the tested `.rfm1` and `.rfm1.sha256` files
automatically. The tag must match `python3 web/target.py --build` at the tagged commit.
The image embeds the source revision, credits and license texts. Reruns skip matching
assets and fail on a checksum conflict. The hardware package and `SHA256SUMS` stay unchanged.
Catalog inclusion is managed separately by [RemoteFM1FW](https://github.com/Quixotic7/RemoteFM1FW/blob/main/docs/AUTHOR-RFM1.md).

## Tests and documentation

For the full test suite, install Node.js and the [simulator dependencies](../web/README.md#build-the-simulator).
The host tests use a C compiler with AddressSanitizer and UndefinedBehaviorSanitizer.
From the repository root, build the simulator and music library first, then build
the firmware so the target firmware is the last linked image.

```sh
make simulator music
make firmware
make test
```

`make test` checks simulator playback and technique changes across all published projects,
then runs firmware identity, audio, UI, packaging, SZP1 storage and instruction
budget tests. To check just the [simulator interface](../web/README.md#simulator-interface) and library, run `make test-simulator`.

`make docs` regenerates the [playing guide](../doc/USAGE.md) control table from
the [instrument registry](registry/) and the [project index](../web/music/SiZhu-Projects.md)
from the music manifest.

## Build options

Set these environment variables to `0` or `1`. Defaults are defined in
`firmware/src/felucca.c`, `core.h` and `icons.c`.

| Flag | Default | |
| --- | --- | --- |
| `FELUCCA_FLASH` | 1 | settings, presets and projects in flash |
| `FELUCCA_OTA` | 1 | update entry (needs `FELUCCA_FLASH`) |
| `FELUCCA_CDC` | 0 | USB serial console. SiZhu builds without it (the FM-1 shows as USB audio and MIDI only); `1` builds it back, with MENU > SYSTEM > USB SERIAL |
| `FELUCCA_CDC_DEFAULT` | 1 | With `FELUCCA_CDC=1`, `0`: the console is built in but left out of USB from boot (as MENU > USB SERIAL OFF) |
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

`tools/gen_sets.py` synthesizes the SAMPLE sets PIANO, FLUTE and SAX at build time, with no audio input.
SAMPLE plays PIANO live: `piano_tables()` writes the partials of the PIANO model (15 tables, one every
6 semitones, about 2.2 KB) and `eng_sample.c` (`pno_*`) runs them as sine oscillators. Until SZ49 the PIANO
was 5 recorded zones (20,949 B of ADPCM). One recorded zone stays, middle C at 11,025 Hz: GRAIN, the SLICE
engine's PIANO and the waveform view play it. To listen to the zones, write them as WAV files:
`python3 tools/gen_sets.py build/sets`. Releases up to SZ48 used CC0 recordings from Versilian Studios
(`LICENSES/ATTRIBUTION-samples-to-SZ48.txt`).
A PIANO note has 2 or 3 unison strings, 2.5 times the nominal detune (`PIANO_UNISON` in `tools/gen_sets.py`),
chosen by ear against one string and the nominal detune. `PIANO_UNISON_K` gives the strings to the partials
1 to K only (40: all of them; 3 costs less CPU).
To compare the three by ear after the ADPCM encode and decode: `python3 tools/piano_ab.py build/piano-ab`.
To compare them in music, played by the firmware's SAMPLE engine (Bach, Satie and 茉莉花, dry and with the ROOM
reverb): `python3 tools/piano_music.py build/piano-music`.
