# SiZhu project website

[SiZhu](https://sizhu.rollingcode.org/) is a bilingual site for the M-VAVE FM-1. Switch between **EN** and **中文** in the header. Only the language preference is stored. Moving between sections keeps the current MIDI connection, imported projects and search filters in memory. Audio previews, WebAssembly and firmware load on demand.

| Section | What you can do |
|---|---|
| [Overview](https://sizhu.rollingcode.org/) | Hear four instrument families, launch the simulator, find releases or visit the source repository. |
| [Firmware](https://sizhu.rollingcode.org/#firmware) | Connect, back up and install firmware over Web MIDI in desktop Chrome or Edge. |
| [Instruments](https://sizhu.rollingcode.org/#instruments) | Browse the 45 playable models, look up K1–K4 controls, listen to examples and see the [eight soundscapes](https://sizhu.rollingcode.org/#instruments/scenes). |
| [Library](https://sizhu.rollingcode.org/#projects) | Play, download and transfer projects. Open [Repertoire](https://sizhu.rollingcode.org/#repertoire) for listening notes and reference performances. |
| [Guide](https://sizhu.rollingcode.org/#guide) | Learn the keyboard layouts, performance controls and backup procedure. |

The [full catalog](https://sizhu.rollingcode.org/catalog/) also includes historical instruments, K4 variants and unmapped IDs. Open it from **Instruments** or **Repertoire**. The site build generates `web/build/pages/catalog/index.html` from the [template](catalog/index.html.in) and [registry](../doc/registry/).

## Listen and play

The [project list](music/SiZhu-Projects.md) covers 149 one-slot arrangements of 138 titles for 42 instruments in the [repertoire](music/SiZhu-repertoire-zh.md). The three presets with only technique demonstrations are omitted. Search by title, instrument, permanent ID, playing technique or FM-1 display name. Try `ID 33`, `bow pressure` or `轮指`. Each row lists the lead instrument ID and programmed technique controls. The index includes supporting parts and motion counts.

The triangle plays the synthesized preview. **Play in simulator** loads the same project bytes into a virtual FM-1. Adjust tempo and volume, play along, stop or restart. Closing the simulator discards adjustments. Imported files are available for transfer only.

## Performance data

Each measured entry in [phrases.json](music/phrases.json) contains a reference, measurement source, offset, tempo, division and two aligned arrays.

- Each `events` entry stores onset, pitch or percussion register, velocity and duration. The time unit is 1/16 of a step. Tempo, nudges, gates and ties fit the phrase to a maximum of 64 steps.
- Each `expression` entry stores relative brightness, attack strength, upward bend and vibrato depth in cents, pulse rate in tenths of a hertz, level change and relative strengths of the second harmonic and the fifth. [Measurement code](music/measure.py) estimates these from 20 ms spectral frames.
- [Performance mapping](music/performance.py) uses each instrument’s [K1–K4 controls](../doc/registry/play.csv) and firmware preset values. For example, an erhu can increase bow pressure and develop vibrato after the attack. A pipa can strum on strong bright attacks. Fast amplitude pulses on a held note can trigger a roll. Position, tone and decay vary with the performance. Step locks and automation share 128 records per project. Each onset gets priority over secondary gestures.

[Four edited solos](music/bowed.py) use one legato part for 二泉映月, 江河水 (erhu), 病中吟 and 河南小曲. A descending slide uses the first half of a beat-synced sine wave to reach the destination pitch over two steps. Ties keep the bow moving and delayed vibrato shapes the longer notes. The same projects drive the previews and simulator.

[Bengawan Solo](music/bengawan.json) uses the first eight bars of [Gesang Martohartono’s melody](https://mail.vfmc.org.au/FiresideFiddlers/BengawanSolo.pdf), transposed to C. The dongxiao leads with daruan, zhongruan and konghou. Each note gives its step, length in steps, velocity, nudge and one or two pitches.

The other arrangements use automatic transcriptions and rhythmic reductions. Their techniques are inferred. Dense accompaniment, pitch bends and repeated notes can affect the result. Some sources are alternate performances or clips. The excerpts have not all been checked by ear. The installer embeds no source recordings.

## Transfer

Connect one FM-1 with a USB data cable. Close other editors and stop playback. Click **Connect** and grant MIDI and SysEx permission. The button changes to **Connected**. Click it again to confirm disconnection. Choose **Install** and select one of four slots. Before replacing a saved project, check that the backup downloaded. The installer reads back the written data. **Load** replaces the current music, including unsaved edits, and leaves playback stopped.

Under **Your FM-1**, **Play** and **Stop** control the current project without reloading the slot. Use the PLAY key on the device if these controls are unavailable. An external clock project still needs its USB or TRS clock.

The installer shows these controls when a recognized firmware reports the INFO trailer `58 01 52` (hex). Command 82 accepts one byte, 1 for play or 2 for stop. Its reply echoes the operation and reports the clock source (0 internal, 1 USB, 2 TRS). It acknowledges the request before the audio engine processes it.

- Select an unknown project manually and choose **Back up & review**. Check the downloaded backup, then confirm **Overwrite** for that slot. Restoring the original may require its original firmware. A failed checksum blocks the write.
- SZP1 transfers require a matching MIDI editor name and FM-1 product ID from the installer list. An FM-1 running earlier SiZhu firmware can still connect for backup and firmware updates. Back up before switching firmware. Keep USB and power connected until the update completes. Resume an interrupted update only with the same package.
- The arrow downloads a Felucca project JSON. **Import file** accepts an individual project JSON or raw 3,840-byte SZP1 file for this session. User samples are separate.
- **Back up device** downloads a complete archive. Restore in the [Felucca editor](https://hugelton.github.io/Felucca/webapp/editor/) with compatible firmware.

## Build the site

Run commands from the repository root. Install Python 3.12, Pillow with libraqm support, Zig 0.13.0, a C compiler (`cc`) and FFmpeg with libmp3lame. The site uses published firmware, so you can build it without the JieLi toolchain or SDK.

```sh
python3 -m pip install -r src/requirements.txt
make simulator pages
```

Set `ZIG` to the Zig executable if it is not on your path. The build writes the project site, instrument catalog, simulator, projects and previews to `web/build/pages/` and packages them as `web/build/fm1-sizhu-pages.zip`.

| Command | Purpose |
|---|---|
| `make simulator` | Compile the 44.1 kHz WebAssembly simulator to `web/sim/fm1.wasm`. |
| `make pages` | Reuse the built simulator, render the music library, verify the firmware downloads and package the site. |
| `make music` or `make verify-music` | Render 149 SZP1 projects and MP3 previews from the [scores](music/phrases.json) and check project hashes against the [manifest](music/library/manifest.json). |
| `make docs` | Refresh the [project index](music/SiZhu-Projects.md) and the [playing guide](../doc/USAGE.md) control table. |
| `make test-simulator` | Use Node.js to check playback, instrument IDs and technique changes for every generated project. |
| `make browser` | Test a running site with Playwright, Chromium and simulated MIDI ports. See [browser tests](#browser-tests). |

Git tracks the scores and manifest. The generated `.szp1.fun` and `.mp3` files in `web/music/library/` are published under `/music/`. The build synthesizes previews locally without downloading source recordings. Working recordings, analysis caches, historical builds and device data are excluded from the repository.

## GitHub Releases

The [site builder](releases.py) queries the [GitHub Releases API](https://api.github.com/repos/du-song/fm1-sizhu/releases) and bundles stable SiZhu firmware in descending version order. The installer requires the protected slot replacement command introduced in SZ45. It skips earlier firmware, drafts, prereleases and unrelated assets. For a new release, upload the matching package (for example, `sizhu-sz0046.fwsc` for `sz0046`) before publishing. No list edit is needed.

The highest numbered stable release with a matching package is selected by default. The build checks each package against GitHub’s SHA-256 digest, the expected size and the FM-1 product ID for that tag. It fails if verification fails or no releases qualify. The browser checks the selected package again before installation.

The simulator and previews use the engine recorded in the [music manifest](music/library/manifest.json). Publishing firmware updates the installer without relabeling those assets. To regenerate the library for a new engine, set `SIZHU_RELEASE` to its four-digit GitHub tag before following the rendering steps below. To test [locally built firmware](../src/BUILDING.md#build), run `make simulator music` followed by `python3 web/build.py --local-firmware`. This bundles only the local target and skips GitHub discovery. To test a different firmware build while retaining the simulator and music library, pass its tag after `--local-firmware`.

Choose a version and click **Download** to save its `.fwsc` file without connecting a device. **Install** uses the site’s verified copy by default. For a separate download from GitHub Releases, open **Package details**. **Choose local file** verifies the file’s size, SHA-256 and FM-1 model against the selected version. Switching versions or choosing **Use website firmware** clears the file selection.

## Cloudflare Pages

Pushing to `main` or publishing a stable release runs [the production workflow](../.github/workflows/pages.yml). Release builds check out the current website on `main`. The workflow builds the simulator, generates 149 projects and previews from the scores, verifies the project hashes and firmware downloads, and checks playback and technique changes. Each successful build saves `web/build/pages/` as a ZIP for 14 days. Open the [workflow run](https://github.com/du-song/fm1-sizhu/actions/workflows/pages.yml) and select **Artifacts → fm1-sizhu-pages** to download it.

A separate job deploys that same artifact to [fm1-sizhu.pages.dev](https://fm1-sizhu.pages.dev/) if its commit is still at the tip of `main`. Missing Cloudflare credentials produce a warning and skip publication. The build remains downloadable even if deployment fails. Use **Run workflow** on `main` for a manual retry.

GitHub Actions uses the repository variable `CLOUDFLARE_ACCOUNT_ID` and the repository secret `CLOUDFLARE_API_TOKEN`. Restrict the token to **Cloudflare Pages → Edit** for the hosting account. Only the deploy step receives the token. For rotation, replace the GitHub secret and run the workflow again.

### Manual deployment

[Build the site](#build-the-site) before deploying. The site loads MP3s, WebAssembly and firmware on demand from its own origin. Device communication and backups stay in the browser.

For a dashboard deployment, open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), create a Pages project with Direct Upload and upload the ZIP. For an existing project, choose **Create a new deployment**. Upload only the generated site.

The existing [Cloudflare Pages project](https://fm1-sizhu.pages.dev/) uses Direct Upload on the production branch `main`. With a prepared simulator, run these commands from the repository root. Skip login when already authenticated.

```sh
npx wrangler@4 login --scopes account:read user:read pages:write
make pages
npx wrangler@4 pages deploy web/build/pages --project-name sizhu --branch main
```

The generated files and Wrangler state are ignored by Git. See the [Direct Upload guide](https://developers.cloudflare.com/pages/get-started/direct-upload/).

## Browser tests

Install Playwright and Chromium. Set `CHROME_BIN` to use a specific Chromium executable. The default test uses the highest numbered package from the generated site. Use `TEST_GITHUB_DOWNLOADS=1 make browser` to download the published package instead.

After [building the site](#build-the-site), run these commands in separate terminals from the repository root.

```sh
npx wrangler@4 pages dev web/build/pages --ip 127.0.0.1 --port 8796
```

```sh
INSTALLER_URL=http://127.0.0.1:8796 make browser
```

To check production, set `INSTALLER_URL` to the deployed HTTPS URL. Simulated MIDI ports exercise transfers, cancellation, failed writes, backups and firmware updates. Hardware timing and flash behavior require a physical device.

## Format and verification

The [SZP1 specification](../doc/SZP1.md) defines the direct-ID layout. Each library entry points to `NNN.szp1.fun` and its SHA-256 digest in `szp1Sha`. The [registry](../doc/registry/instruments.csv) resolves names to permanent 16-bit IDs. Each track saves the playing and browse IDs. Dizi uses ID 97 and ruan uses ID 16. Their K4 endpoints select the instrument variant. The renderer uses the firmware serializer and verifies a byte-for-byte import and repack before rendering audio.

After editing the scores, run the following commands from the repository root to update the manifest and project index. Review both changes before committing.

```sh
make headers
sh web/music/compile.sh
python3 web/music/render.py
python3 web/music/index.py
```

With the library and simulator already built, `python3 web/build.py` repackages the site. Run `make test-simulator` to check each project and compare the audio with and without its programmed K1–K4 gestures.

## Licensing and credits

Independent SiZhu code, including the [site builder](build.py) and [music arrangement tools](music/render.py), defaults to [AGPLv3](../LICENSE). Felucca by Leo Kuroshita, Hügelton Instruments, and its derivatives remain under [GPLv3](../src/LICENSE). Keep the license specified in each file’s SPDX header. See the [vendored libraries](vendor/), [emulator sources](../src/web/emu/) and [upstream licensing notes](../src/LICENSING.md).

Three transcriptions use [CCOM-HuQin](https://zenodo.org/records/11387046) recordings. The Horse Racing opening uses the dataset’s onset annotations.
