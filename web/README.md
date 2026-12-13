# SiZhu FM-1 installer

[Open the web installer](https://fm1-sizhu.pages.dev/) in desktop Chrome or Edge for Web MIDI. **EN / 中文** switches languages. Only the language preference is stored. The page loads previews, the SZ41 WebAssembly simulator and firmware on demand.

The [instrument catalog](https://fm1-sizhu.pages.dev/catalog/) lists permanent IDs, current INST positions, K1–K4 techniques and K4 variants. Open it from **Repertoire** or the footer. The site build generates `web/build/pages/catalog/index.html` from the [template](catalog/index.html.in) and [registry](../doc/registry/) and includes it in the Pages ZIP.

## Listen and play

The [project list](../doc/SiZhu-Projects.md) covers 148 one-slot arrangements of 137 titles for 42 instruments in the [repertoire](../doc/SiZhu-repertoire-zh.md). The three presets with only technique demonstrations are omitted. Search by title, instrument, permanent ID, playing technique or FM-1 display name. Try `ID 33`, `bow pressure` or `轮指`. Each row lists the lead instrument ID and programmed technique controls. The index includes supporting parts and motion counts.

The triangle plays the synthesized preview. **Play in simulator** loads the same project bytes into a virtual FM-1. Adjust tempo and volume, play along, stop or restart. Closing the simulator discards adjustments. Imported files are available for transfer only.

## Performance data

Each entry in [phrases.json](music/phrases.json) contains a reference, measurement source, offset, tempo, division and two aligned arrays.

- Each `events` entry stores onset, pitch or percussion register, velocity and duration. The time unit is 1/16 of a step. Tempo, nudges, gates and ties fit the phrase to a maximum of 64 steps.
- Each `expression` entry stores relative brightness, attack strength, upward bend and vibrato depth in cents, pulse rate in tenths of a hertz, level change and relative strengths of the second harmonic and the fifth. [Measurement code](music/measure.py) estimates these from 20 ms spectral frames.
- [Performance mapping](music/performance.py) uses each instrument’s [K1–K4 controls](../doc/registry/play.csv) and firmware preset values. For example, an erhu can increase bow pressure and develop vibrato after the attack. A pipa can strum on strong bright attacks. Fast amplitude pulses on a held note can trigger a roll. Position, tone and decay vary with the performance. Step locks and automation share 128 records per project. Each onset gets priority over secondary gestures.

These are automatic transcriptions and rhythmic reductions. The techniques are inferred. Dense accompaniment, pitch bends and repeated notes can affect the result. Some sources are alternate performances or clips. The excerpts have not all been checked by ear. The installer embeds no source recordings.

## Transfer

Connect one FM-1 with a USB data cable. Close other editors and stop playback. Click **Connect** and grant MIDI and SysEx permission. Choose **Install** and select one of four slots. Before replacing a saved project, check that the backup downloaded. The installer reads back the written data. **Load** replaces the current music, including unsaved edits. Press PLAY on the device.

- Transfers support SZ41 and SZ40. The installer checks the connected firmware before writing a project. Back up before switching firmware. Keep USB and power connected until the update completes. Resume an interrupted update only with the same package.
- The arrow downloads a Felucca project JSON. **Import file** accepts an individual project JSON or raw 3,840-byte SZP1 file for this session. User samples are separate.
- **Back up device** downloads a complete archive. Restore in the [Felucca editor](https://hugelton.github.io/Felucca/webapp/editor/) with compatible firmware.

## GitHub Releases

Use `make pages` after building the simulator to package the published [SZ41](https://github.com/du-song/fm1-sizhu/releases/tag/v1.8.5-sz41) and [SZ40](https://github.com/du-song/fm1-sizhu/releases/tag/v1.8.5-sz40) binaries. The build verifies the SHA-256 digests in [target.py](target.py). The browser checks the selected firmware again before installation. To test locally compiled firmware, run `make simulator music` followed by `python3 web/build.py --local-firmware`.

To use a fresh download, choose **Firmware → Firmware source → Download from GitHub Releases**. Follow the file link, then choose the downloaded `.fwsc`. GitHub's asset server blocked direct JavaScript access in Chromium during testing. The installer reads the chosen file locally and checks its size, pinned SHA-256 and FM-1 model before enabling installation. Switching versions clears the selection. No GitHub token is needed.

For a new release, add the verified asset digest to `release_sha` in [target.py](target.py) and review the release tag, device compatibility, simulator and library against it. Run `TEST_GITHUB_DOWNLOADS=1 make browser` to exercise the public links with simulated MIDI. The default browser test uses the local release packages.

## Cloudflare Pages

Every push to `main` runs [the production workflow](../.github/workflows/pages.yml). It builds the simulator, generates 148 projects and previews from the scores, verifies the project hashes and pinned firmware downloads, and checks playback and technique changes. Each successful build saves `web/build/pages/` as a ZIP for 14 days. Open the [workflow run](https://github.com/du-song/fm1-sizhu/actions/workflows/pages.yml) and select **Artifacts → fm1-sizhu-pages** to download it.

A separate job deploys that same artifact to [fm1-sizhu.pages.dev](https://fm1-sizhu.pages.dev/) if its commit is still at the tip of `main`. Missing Cloudflare credentials produce a warning and skip publication. The build remains downloadable even if deployment fails. Use **Run workflow** on `main` for a manual retry.

GitHub Actions uses the repository variable `CLOUDFLARE_ACCOUNT_ID` and the repository secret `CLOUDFLARE_API_TOKEN`. Restrict the token to **Cloudflare Pages → Edit** for the hosting account. Only the deploy step receives the token. For rotation, replace the GitHub secret and run the workflow again.

### Manual deployment

From the repository root, run `make simulator pages` for a fresh build or `make pages` to reuse a built simulator. Install the [build dependencies](../src/BUILDING.md), Zig 0.13.0, a C compiler and FFmpeg with libmp3lame. The command verifies both GitHub firmware downloads and generates `web/build/pages/` and `web/build/fm1-sizhu-pages.zip`. The site loads MP3s, WebAssembly and firmware on demand from its own origin. Device communication and backups stay in the browser.

For a dashboard deployment, open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), create a Pages project with Direct Upload and upload the ZIP. For an existing project, choose **Create a new deployment**. Upload only the generated site.

The existing [Cloudflare Pages project](https://fm1-sizhu.pages.dev/) uses Direct Upload on the production branch `main`. With a prepared simulator, run these commands from the repository root. Skip login when already authenticated.

```sh
npx wrangler@4 login --scopes account:read user:read pages:write
make pages
npx wrangler@4 pages deploy web/build/pages --project-name sizhu --branch main
```

The generated files and Wrangler state are ignored by Git. See the [Direct Upload guide](https://developers.cloudflare.com/pages/get-started/direct-upload/).

For a local check, run `npx wrangler@4 pages dev web/build/pages --ip 127.0.0.1 --port 8796` in one terminal and `INSTALLER_URL=http://127.0.0.1:8796 make browser` in another. To check production, use the HTTPS URL printed by Wrangler as `INSTALLER_URL`. Browser tests use simulated MIDI.

## Format and verification

The [SZP1 specification](../doc/SZP1.md) defines the direct-ID layout. Each library entry points to `NNN.szp1.fun` and its SHA-256 digest in `szp1Sha`. The [registry](../doc/registry/instruments.csv) resolves names to permanent 16-bit IDs. Each track saves the playing and browse IDs. Dizi uses ID 97 and ruan uses ID 16. Their K4 endpoints select the instrument variant. The renderer uses the firmware serializer and verifies a byte-for-byte import and repack before rendering audio.

Run from the repository root after following the [build guide](../README.md).

- After rendering the library and building the simulator, run `python3 web/build.py` to assemble the installer and catalog. Run `python3 web/music/index.py` to regenerate the project list.
- Run `make music` (also available as `make verify-music`) to render [the scores](music/phrases.json) with the pinned SiZhu engine and FFmpeg. This recreates the ignored `.szp1.fun` and `.mp3` files under `web/music/library/` and verifies the project hashes against the [tracked manifest](music/library/manifest.json). No source recordings are downloaded. The site publishes the generated files under `/music/` for the [project index](../doc/SiZhu-Projects.md).
- When deliberately changing the scores, run `make headers`, `sh web/music/compile.sh`, `python3 web/music/render.py` and `python3 web/music/index.py` to update the manifest and index. Review their changes before committing.
- To rebuild the simulator with Zig 0.13.0, set ZIG to the executable and run `sh web/sim/build.sh`. Web Audio runs the emulator at 44.1 kHz.
- Run `node web/sim/test.cjs` for project playback, instrument IDs and motion checks. Run `node web/sim/compare.cjs` to compare audio with and without the programmed K1–K4 gestures. Run `node web/test.cjs` with Playwright and Chromium for browser tests. CHROME_BIN can specify a Chromium executable. Simulated MIDI ports exercise transfers, cancellation, failed writes, backups and firmware updates. Hardware timing and flash behavior require a physical device.

Based on Felucca by Leo Kuroshita, Hügelton Instruments, GPL-3.0-only. See the [license](../src/LICENSE), [attribution](../src/LICENSING.md) and [emulator sources](../src/web/emu/). Three transcriptions use [CCOM-HuQin](https://zenodo.org/records/11387046) recordings. The Horse Racing opening uses the dataset’s onset annotations.
