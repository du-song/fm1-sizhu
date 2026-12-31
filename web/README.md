# SiZhu simulator and website integration

The website and Cloudflare Pages workflow live in [du-song/sizhu-web](https://github.com/du-song/sizhu-web). The firmware owns the simulation interface, synthesis probes, instrument registry adapters, score codec and test projects. The [SiZhu engine](https://github.com/du-song/sizhu) revision is pinned at src/sizhu-engine.

Run `make music` and `make test-simulator` from the repository root to test the firmware and project library. After main or a stable release passes CI, Actions requests a new site build. Only that notification uses the repository secret `SIZHU_WEB_DISPATCH_TOKEN`, scoped to Actions write on sizhu-web. The separate website job rebuilds both simulators and refreshes the installer catalogue. The website owns its production credentials.

## MIDI import

To play a MIDI file directly from a USB drive on the FM-1, see [USB DISK playback and live track switching](../doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1). The steps below convert a file into editable projects in Studio.

**Import file** also accepts a Standard MIDI File (`.mid`, format 0 or 1). A dialog shows each track with its General MIDI program, its number of notes and its range. Select a maximum of four tracks, the start bar, the number of projects and the step length. At the start, the four tracks with the most notes are selected.

A project holds 64 steps, so one file becomes a maximum of four projects in sequence, one for each FM-1 slot. A project holds complete bars when the bar fits the step grid. The importer uses the first tempo and the first time signature. It halves or doubles a tempo that is out of the range 40 to 240 BPM. **Auto** selects the longest step (1/4, 1/8, 8T, 1/16, 16T or 1/32) that fits 90% of the note starts.

The [MIDI importer](https://sizhu.org/studio/) selects one of SiZhu’s 54 instrument sounds for each track and loads its factory preset. It applies these rules in sequence.

1. A Chinese instrument name in the track name selects that model. The name can be in Chinese, English or pinyin, for example `二胡`, `Erhu` or `Qu Di`. Names in UTF-8, GBK and Big5 are read. 曲笛, 梆笛, 中阮 and 大阮 also set K4.
2. The General MIDI program selects a model or a family. Close relatives map directly: koto to guzheng, shamisen and banjo to sanxian, shanai to suona, dulcimer and piano to yangqin, harp to konghou, pan flute to paixiao, shakuhachi to dongxiao, ocarina to xun. A track without a program uses a Western name in its track name, for example `Violin` or `Bass`.
3. The median pitch selects the size in a family: dahu, zhonghu, erhu or gaohu for bowed strings, daruan, zhongruan, pipa or liuqin for plucked strings, dongxiao, qudi or bangdi for flutes, and bass sheng, alto sheng or sheng for organs and pads. A string or flute track that plays chords goes to the sheng family.
4. Channel 10 goes to the percussion kit. The General MIDI drum notes map to the kit pads: bass drum to large drum, snare to bangu, toms to tanggu and paigu, hi-hat to wooden fish, crash cymbal to cymbals and ride cymbal to paired bells.
5. A track with no program and no known name gets a model from its chords and its pitch.

You can change each instrument in the dialog, and again in Studio after the import.

A step holds four notes, and a new note stops the notes before it on the same track. For a larger chord, the lowest note and the three highest notes stay. Only notes that start together make a chord. When notes from different times get the same step, the notes nearest to the grid line stay. The dialog shows the number of notes that do not fit, and a shorter step keeps them. A long note becomes a note and ties. A note that continues into the next project starts again there. Pitch bend, controllers, and later changes of tempo or time signature are not imported.

## Scores from a score sheet

Studio opens a [compact score](../doc/SCORE-FORMAT.md): one phrase for one to four instruments, with one token for each step. **Import file** reads it as a `.json` file. A link that ends in `#score=` and the score opens it as a sketch in the **Imported** group. [score.js](score.js) changes the score into a normal project. It starts from the project of a new device and loads the factory sound of each instrument, so the result is the same as a project that you make on the FM-1.

The format is for LLM tools that read staff notation or jianpu. The site publishes [/llms.txt](https://sizhu.org/llms.txt) for them. A tool does not always ask for that file. Frequently it reads only the address that the person gives, so the text of each page must point to the file: a sentence in **About SiZhu** on the first page, a link in the footer of each page, the sentence about scores in Studio, a `<link rel="alternate">` in the head, a `Link` header and a comment in `robots.txt`. The build makes these files in [llm.py](llm.py):

| Site path | Source | Contents |
|---|---|---|
| `/llms.txt` | [llms.txt](llms.txt), with the instrument list from the registry | The short index. It is sufficient for a simple score |
| `/doc/SCORE-FORMAT.md` | [SCORE-FORMAT.md](../doc/SCORE-FORMAT.md) | The full score format |
| `/doc/INSTRUMENT-IDS.md` | [INSTRUMENT-IDS.md](../doc/INSTRUMENT-IDS.md) | Instrument and technique IDs for all 54 instrument sounds. `make docs` generates it |
| `/doc/PROJECT-JSON.en.md` | [PROJECT-JSON.en.md](../doc/PROJECT-JSON.en.md) | The full project JSON |
| `/llms-full.txt` | All of the above | One file for a tool that reads only one address |

The published copies have full addresses in place of relative links. The build stops when a link is broken or when `INSTRUMENT-IDS.md` is not current. `node web/score.cjs` checks the score reader, each example in these documents and the playback in the simulator. It is part of `make test-simulator`.

## Performance data

The [project files](music/editions/) contain the reviewed notes, timing, dynamics and technique changes. The site renders one pass through the WebAssembly simulator for each preview, matches loudness to −20 LUFS with peak headroom and fades the last fraction of a second. Jasmine Flower uses the left channel and a 120 ms fade to match its approved audition. The other files in this directory use the stereo average and a 60 ms fade.

The first entry for each instrument in [published.json](music/published.json) supplies its default preview. For an instrument without a lead project, `previewFor` can point its play button to an ensemble that uses it on a supporting track. *High Mountains, Flowing Water* opens the guzheng selection. *Jasmine Flower* remains available in Studio.

In Studio, **Play all parts** plays the complete excerpt. The play button beside a project previews just that slot. Each project can be edited and installed separately.

When every part is installable, the first entry lists the project stems in playing order under `parts`. For a curated selection, the first featured project lists the complete sequence of source files under `performance`. The build reuses rendered projects and renders the remaining parts as temporary audio. Only featured projects appear in Studio. Both formats join the performance before loudness adjustment.

| Performance | Instruments | Bars in each project |
|---|---|---|
| 彩云追月 · Clouds Chasing the Moon | Gaohu, yangqin, ruan | 1–6, 7–12, 13–20 |
| 百鸟朝凤 · Birds Paying Homage to the Phoenix | Suona with sheng, paigu and woodblock answering in the rests | 1–12, 13–28, 29–37 |
| 春江花月夜 · Moonlit Spring River | Bianzhong, guzheng, xiao | 1–15 |
| 江河水 · River Waters | Solo guanzi following Huang Haihuai’s erhu transcription | 1–7, 8–15, 16–20 |
| 掀起你的盖头来 · Lift Your Veil | Bass rawap and hand drum | 1–12, 1–12 (second pass) |
| 敖包相会 · Meeting at the Oboo | Zhonghu and erhu | 1–6, 7–12 |
| 大鱼 · Big Fish | Xun and guzheng | 1–8, 9–16, 17–24 |
| 世上哪有树缠藤 · The Tree and the Vine | Solo duxianqin | 1–15 |
| 急急风 · Rapid Wind | Bangu, large gong, small gong and cymbals | 1–15, 16–45 (repeats counted) |
| 菊花台 · Chrysanthemum Terrace | Paixiao with guzheng and liuqin sharing the left-hand piano part | 1–4, 5–7, 8–10 |
| 雨夜花 · Rainy Night Flower | Bass sheng and konghou | 1–8, 9–18, 19–24 |
| 月牙五更 · Crescent Moon Before Dawn | Banhu with tanggu on the slow theme, taking the second ending | 1–6, 7–12, 13–20, 21–26 |
| 大浪淘沙 · Waves Washing the Sand | Sanxian playing both voices of the pipa transcription | 1–5, 6–13, 14–20, 21–27 |
| 渔歌 · Fishing Song | Solo bawu from the first entrance in the moderato section | 1–8, 9–24 |
| 痴情冢 · Tomb of Devotion | Small bili with dongxiao and stone chimes | 1–8, 9–16 |
| 小河淌水 · The Flowing Stream | Dongdi with konghou and paired bells | 1–5, 6–12, 13–17, 18–23 |
| 婚誓 · Wedding Vow | Lusheng with zhongruan | 1–6, 7–16, 17–24 |
| 河南小曲 · Henan Melody | Solo zhuihu up to the slow section | 1–12, 13–24, 25–37, 38–51 |
| 凤阳花鼓 · Fengyang Flower Drum | Liuqin with percussion kit and small gong | 1–8, 9–15 |
| 梁祝 · The Butterfly Lovers | Solo konghou playing the love theme | 1–4, 5–7, 8–9 |
| 送别 · Farewell | Zhongruan with daruan and dizi | 1–8, 9–16 |
| 凤凰展翅 · Phoenix Spreads Its Wings | Two sheng voices with yangqin and zhongruan | 22–28, 29–35, 36–41, 42–47 |
| 龙腾虎跃 · Dragon and Tiger | Paigu, large gong and cymbals with an added bass drum | 1–8, 9–15, 16–22 |
| 赛马 · Horse Racing | Erhu, yangqin and woodblock | 1–7, 8–14, 15–16 and 3–7 repeated, 8–14 repeated, 15–16 repeated and 17–20, 21–24, 25–28 |
| 沧海一声笑 · A Laugh at the Vast Sea | Solo stone chimes | 1–4, 5–8, 9–12, 13–16 |
| 喜洋洋 · Joyous Celebration | Banhu, dizi, yangqin and nanbangzi | 1–4, 5–8, 9–12, 13–16, 35–42, 51–54, 55–58, 59–62, 63–66 |
| 男儿当自强 · A Man Should Stand Strong | Suona, bass drum, large gong and cymbals | 1–8, 9–14, 15–20, 21–26, 27–33, 34–39, 40–46, 47–53, 54–58 |
| 青春舞曲 · Dance of Youth | Bass rawap, hand drum and liuqin | 1–5, 6–13, 14–17, 18–21 twice |
| 春节序曲 · Spring Festival Overture | Dizi, banhu, yangqin and percussion | 35–42, 43–46 |
| 青花瓷 · Blue and White Porcelain | Guzheng, dizi and pipa | 1–3, 14–17 |
| 女儿情 · A Maiden’s Love | Xiao, guzheng and erhu | 9–12, 17–20 |
| 上海滩 · The Bund | Erhu, zhongruan, yangqin and drum | 8–11 |
| 步步高 · Stepping High | Gaohu, pipa and yangqin | 1–7 |
| 月亮代表我的心 · The Moon Represents My Heart | Guzheng, xiao and zhongruan | 5–8 |
| 千年等一回 · A Thousand Years of Waiting | Dizi, guzheng, zhongruan and drum | 5–8, 31–34 |
| 铁血丹心 · Iron Blood, Loyal Heart | Erhu and xiao duet with zhongruan and drum | 19–22 |
| 在那遥远的地方 · In That Distant Place | Morin khuur, zhongruan and dizi | 17–20 |
| 紫竹调 · Purple Bamboo Tune | Pipa, dizi and yangqin | 6–9, 13–16 |
| 寒鸦戏水 · Jackdaws Playing in the Water | Erxian an octave above the staff with new yehu, yangqin and sanxian parts | 1–4, 5–8 |
| 双声恨 · Double Sorrow | Yehu on the gaohu part with xiao, yangqin and zhongruan | 1–2 after a three-beat pickup, 3–4 |
| 塔什瓦依 · Tashway | Folk rawap with new hand drum and bass rawap parts | 1–8, 9–16 |
| 嘎达梅林 · Gada Meilin | Dahu with new alto sheng and morin khuur parts | 1–5, 6–10 |
| 丰收锣鼓 · Harvest Gongs and Drums | Alto sheng, yunluo and dahu on the string, dizi or plucked-string, and bass lines with new small cymbals | 21–28, 37–44 |

*Horse Racing* uses two erhu tracks for fast bow strokes and grace notes. The suona in *A Man Should Stand Strong* plays an octave below the flute score. The third part of *Dance of Youth* uses note offsets for the change of tempo. The woodblock, nanbangzi, bass drum and hand drum buttons play these ensembles. The default erhu preview remains *Moon Reflected in the Second Spring*.

*The Butterfly Lovers* spreads one konghou line over four tracks to keep its grace notes and dotted rhythms. *Phoenix Spreads Its Wings* follows the printed bar numbers, including the 3/4 bar at 35. In *Dragon and Tiger*, gong and cymbals carry bars 14–17 while both drums rest.

*The Flowing Stream* and *Henan Melody* use note offsets to follow changes in tempo within each project. The BPM shown in Studio sets the sequencer grid. All four tracks in *Henan Melody* play zhuihu to fit the short bow strokes and grace notes.

*Chrysanthemum Terrace* opens with three beats of rest. *Waves Washing the Sand* switches to 3/4 in bars 15 and 19. *Fishing Song* uses sixteenth-note steps for the first eight bars to fit the two grace notes, then eighth-note steps at the same tempo.

*Lift Your Veil* plays at 100 BPM. The sequencer uses five steps per 2/4 bar on a 125 BPM grid to keep the hand drum pickups in time. *Rapid Wind* uses note offsets on a 160 BPM grid for the opening acceleration, then settles at 156 BPM in the second project.

In *Clouds Chasing the Moon* and *Birds Paying Homage to the Phoenix*, some accompaniment tracks switch to the lead instrument for short notes. Those instrument changes stay in the project when you edit a track’s starting instrument.

*Bamboo in the Moonlight* uses three projects for bars 1–14, 15–35 and 36–49. Each uses quarter-note steps at 135 BPM so the grace notes and faster passages fit the sequencer without overlapping. *Deep Night* combines two jinghu tracks, yueqin and large drum in one project with three steps per beat at 40 BPM.

*Squabbling Ducks* has two independent four-track projects. The slow theme uses eighth-note steps at 64 BPM with repeated hits inside steps. The fast quarrel uses sixteenth-note steps at 116 BPM. Each occupies one slot. A small gong covers the yunluo part in both.

[Bengawan Solo](music/bengawan.json) uses the first eight bars of [Gesang Martohartono’s melody](https://mail.vfmc.org.au/FiresideFiddlers/BengawanSolo.pdf), transposed to C. The dongxiao leads with daruan, zhongruan and konghou. Each note gives its step, length in steps, velocity, nudge and one or two pitches.

The earlier [transcriptions](music/phrases.json) and [reference list](music/SiZhu-repertoire-zh.md) remain available for reworking pieces. The site never discovers new releases by scanning these files. After comparing a new arrangement with its score and approving the audition, add its source file and an entry in [published.json](music/published.json) with a stable three-digit stem, source link and bilingual listening notes. Keep the stem when revising a piece. Regenerate the manifest and index as described below.

## Live editing

Connect the FM-1 in desktop Chrome or Edge and choose **Sync with FM-1**. The editor checks the firmware identity, parameter layout, WATCH capability and instrument order against the simulator. Starting sync stops playback and creates a separate draft from the device’s current project. Other drafts stay in memory. Use **Play** under **Your FM-1** to hear changes on the hardware.

Edits affect the current project immediately and may autosave. Live sync leaves slots A–D alone. Avoid recording on the device unless you intend to capture parameter movements. WATCH notifications cover panel controls, selected track, steps and mixer changes. The editor reads the base sound to exclude temporary playback values. It also checks automation, MIDI channels and song sections once per second. A panel edit clears the draft’s undo history.

Choose **End sync** before switching projects on the device. Changing drafts or leaving Studio also ends sync. The draft remains available for JSON export. Project names and the panel’s preset browsing position have no live write command. Edit names offline. Stop Song playback before syncing. On connection loss or rejected edits, check the device before starting a fresh session. Previously accepted changes can remain on the FM-1.

## Transfer

Stop playback and close other MIDI editors. If you were using USB DISK, set PORT to COMPUTER. Connect one FM-1 with a USB data cable. Click **Connect** and grant MIDI and SysEx permission. The button changes to **Connected**. Click it again to confirm disconnection. Choose **Install** and select one of four slots. Before replacing a saved project, check that the backup downloaded. The installer reads back the written data. **Load** replaces the current music, including unsaved edits, and leaves playback stopped.

Under **Your FM-1**, **Play** and **Stop** control the current project without reloading the slot. Use the PLAY key on the device if these controls are unavailable. An external clock project still needs its USB or TRS clock.

The installer shows these controls when a recognized firmware reports the INFO trailer `58 01 52` (hex). Command 82 accepts one byte, 1 for play or 2 for stop. Its reply echoes the operation and reports the clock source (0 internal, 1 USB, 2 TRS). It acknowledges the request before the audio engine processes it.

- Select an unknown project manually and choose **Back up & review**. Check the downloaded backup, then confirm **Overwrite** for that slot. Restoring the original may require its original firmware. A failed checksum blocks the write.
- SZP1 transfers require a matching MIDI editor name and FM-1 product ID from the installer list. An FM-1 running earlier SiZhu firmware can still connect for backup and firmware updates. Back up before switching firmware. Keep USB and power connected until the update completes. Resume an interrupted update only with the same package.
- The arrow downloads [SiZhu text JSON v1](../doc/PROJECT-JSON.md), with permanent instrument IDs and named technique IDs. **Import file** accepts this format, legacy Felucca project JSON, raw 3,840-byte SZP1 files and [Standard MIDI Files](#midi-import). Re-export imported music to migrate it. Unrecognized slots retain the exact Felucca archive format. Recognized slot exports include available USR audio referenced by track defaults and step events.
- **Back up device** downloads a complete archive. Restore in the [Felucca editor](https://hugelton.github.io/Felucca/webapp/editor/) with compatible firmware.
- **Restore stock firmware** on the Firmware page puts the M-VAVE firmware back. Download the official `FM-1.fwsc` file from the [M-VAVE download page](https://www.m-vave.com/download) (PC Firmware) and select it with **Choose official file**. The site does not supply this file. It accepts only the unmodified V15 and V16 files, which it identifies by size and SHA-256. Only V15 was tested with SiZhu on a device. If the FM-1 runs SiZhu, the installer saves a complete backup first. Stock firmware cannot open SiZhu projects, and the site cannot back up a device that runs it. If the procedure stops, reconnect, select the same official file and click **Restore stock firmware** again. Do not use **Review recovery** for this, because that button continues with the SiZhu package.

## Licensing and credits

Six Studio scenes use [open access](https://www.clevelandart.org/open-access) images from the Cleveland Museum of Art (CC0). The site loads the local copies when you select a scene. The canvas separates and animates the ink, paper and color. Original works and detail numbers follow.

| Scene | Artwork | Credit and source |
|---|---|---|
| Moonrise | Mi Youren, [Cloudy Mountains](https://www.clevelandart.org/art/1933.220), 1130 | Purchase from the J. H. Wade Fund, 1933.220 |
| Wu Gorge | Xie Shichen, [Clouds and Waves at the Wu Gorge](https://www.clevelandart.org/art/1968.213), c. 1547–67 | Leonard C. Hanna Jr. Fund, 1968.213, lower detail |
| Ink Shoal | Bada Shanren, [Fish and Rocks](https://www.clevelandart.org/art/1953.247), mid- to late 1600s | John L. Severance Fund, 1953.247 |
| Snow Bamboo | Hong Fan, [Bamboo in Snow](https://www.clevelandart.org/art/2023.161), 1818 | Severance and Greta Millikin Purchase Fund, 2023.161, upper detail |
| Plum Blossom | Wang Shishen, [Plum Blossoms](https://www.clevelandart.org/art/1985.366), probably 1739 | The Kelvin Smith Collection, given by Mrs. Kelvin Smith, 1985.366, central detail |
| Cursive | Zhu Yunming, [Retreat on an Autumn Day, in Cursive Script](https://www.clevelandart.org/art/2025.192), 1523 | Gift of the Gracious Pine Studio Collection, 2025.192, details 9–11 |


Independent SiZhu code, including the [site builder](https://github.com/du-song/sizhu-web) and [music arrangement tools](music/render.py), defaults to [AGPLv3](../LICENSE). Felucca by Leo Kuroshita, Hügelton Instruments, and its derivatives remain under [GPLv3](../src/LICENSE). Keep the license specified in each file’s SPDX header. See the [vendored libraries](https://github.com/du-song/sizhu-web/tree/main/web/vendor), [emulator sources](../src/web/emu/) and [upstream licensing notes](../src/LICENSING.md).

Three archived transcriptions use [CCOM-HuQin](https://zenodo.org/records/11387046) recordings. The Horse Racing opening uses the dataset’s onset annotations.
