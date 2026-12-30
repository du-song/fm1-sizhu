# SiZhu project website

[SiZhu](https://sizhu.rollingcode.org/) is a site for the M-VAVE FM-1 in English, Simplified Chinese and Traditional Chinese. Switch between **EN**, **简** and **繁** in the header. Until you choose, the site uses the first of your browser languages that it supports. Taiwan, Hong Kong and Macau locales get Traditional Chinese with Taiwan wording. The browser stores your language choice and any sounds you explicitly save in its preset library. Moving between sections keeps the current MIDI connection, imported projects and search filters in memory. Audio previews, WebAssembly and firmware load on demand.

| Section | What you can do |
|---|---|
| [Overview](https://sizhu.rollingcode.org/) | Hear four instrument families, switch between guzheng, erhu and qudi on the illustrated FM-1 to see how the first knob works, or launch the simulator. |
| [Firmware](https://sizhu.rollingcode.org/firmware/) | Connect, back up and install firmware over Web MIDI in desktop Chrome or Edge. |
| [Instruments](https://sizhu.rollingcode.org/instruments/) | Browse the 54 playable models, look up K1–K4 controls, listen to examples and see the [eight soundscapes](https://sizhu.rollingcode.org/instruments/#scenes). |
| [Studio](https://sizhu.rollingcode.org/studio/) | Edit a sketch, listen once or on repeat, and save your version. Each source sketch links to a reference score. |
| [Guide](https://sizhu.rollingcode.org/guide/) | Learn the keyboard layouts, performance controls and backup procedure. |
| [How a synthesizer works](https://sizhu.rollingcode.org/sound/) · [合成器原理说明](https://sizhu.rollingcode.org/zh-hans/sound/) | This interactive tutorial follows a note from the keyboard to the speaker. Compare guzheng, erhu, dizi and piano. Mix partials, detune piano strings and adjust envelopes and filters. |

The [full catalog](https://sizhu.rollingcode.org/catalog/) also includes historical instruments, K4 variants and unmapped IDs. Open it from **Instruments**. The site build generates `web/build/pages/catalog/index.html` from the [template](catalog/index.html.in) and [registry](../src/registry/).

## Addresses

The site is one application with one file for each address.

| Address | Page |
|---|---|
| `/` | Introduction |
| `/firmware/` | Install firmware, back up, device slots |
| `/instruments/` | The instrument list. `#strings`, `#bowed`, `#winds`, `#percussion` and `#scenes` select a family. |
| `/instruments/<name>/` | One instrument, for example `/instruments/erhu/`. The name comes from the English name in the [registry](../src/registry/instruments.csv). |
| `/studio/` | Studio. `#instrument=<ID>` shows the sketches for one instrument. `#score=…` opens a [score](../doc/SCORE-FORMAT.md). |
| `/guide/` | Playing guide |
| `/sound/` | Interactive sound guide, also available at `/zh-hans/sound/` and `/zh-hant/sound/` |

Each address also exists below `/zh-hans/` and `/zh-hant/`. The address gives the language. The first visit to an address without a language part changes to the saved language of the visitor, or to the browser language. Links from the earlier one-page site, such as `/#projects` and `/#instruments/strings`, go to the new addresses. A score link in the form `/#score=…` continues to open in Studio.

[`views.js`](views.js) holds the text and the markup of the page parts. The browser uses it, and the build runs it in Node through [`pages.cjs`](pages.cjs). [`pages.py`](pages.py) puts the result into the template [`page.html`](page.html), one file for each address and language: the title and description, the heading, the visible text, the links between the language versions, and `schema.org` data. Sections that a page does not show are in `<template>` elements, so the file of a page contains only the text of that page. When the script starts, it finds the text that it would write itself. A link to another page changes the address without a new load, so a connected FM-1, the drafts and the imports stay.

The build also writes `sitemap.xml`, `robots.txt` and `404.html`. It stops when a page file does not have exactly one `<h1>`, when two pages of one language have the same title or description, when a link in a page has no file, when the text of a page has no link to `/llms.txt`, or when the sitemap and the pages do not agree. To add a section, add it to `viewPaths` and `viewText` in `views.js`.

The [catalog](catalog/index.html.in) and [sound guide](sound/) share the site's navigation, credits and footer through [readers.py](readers.py). The catalog keeps its search when changing languages. The sound guide uses a separate page per language and preserves chapter links. Its WebAssembly engine loads only on those pages. `make simulator` builds the module from the firmware with [compile.py](sound/compile.py). The guide's Traditional Chinese vocabulary lives in [traditional.tsv](sound/traditional.tsv).

## Traditional Chinese

Traditional Chinese text uses Taiwan characters and wording, for example 韌體, 專案, 取樣, 儲存 and 「」 quotation marks. Page text carries its own Traditional version: `local(en, zh, hant)` in scripts and `data-zh-hant` in HTML. Names from site data stay Simplified in the source. [hant.tsv](hant.tsv) maps each run of Han characters in instrument names, techniques, controls, catalog labels and project titles to its reviewed Traditional form. The build stops when a name has no entry. The FM-1 display and the simulator screen show Simplified Chinese, as does the brush-style 丝竹 wordmark.

## User samples

On **Studio** and **Firmware**, connect a supported SiZhu device and use the upload arrows under **Your FM-1 → User samples**. See [Upload a sample from your computer](../doc/USAGE.md#upload-a-sample-from-your-computer) for trimming, preview and slot replacement.

[`samples.js`](samples.js) decodes audio locally, encodes one full-keyboard zone and uses the same USB MIDI connection as the project tools. It checks the slot against the backup manifest before starting, writes the header last and compares the stored header and audio with the upload. The browser tests use simulated MIDI ports and a reference clip encoded with [`sampleio.py`](../src/tools/sampleio.py).

## Edit and listen

The [project list](music/SiZhu-Projects.md) contains the starting sketches listed in [published.json](music/published.json). Search by title, instrument, permanent ID, playing technique or FM-1 display name. Try `ID 33`, `bow pressure` or `摇指`.

Click **New** for a blank four-track draft, choose a sketch or import a project, score or [MIDI file](#midi-import). Select a cell to change its pitch or velocity, add a note, or choose a rest or tie. For a chord, choose the voice first. Change the selected track’s instrument, mute it or adjust the project tempo. Switching instruments keeps the existing automation, so a gesture may sound different on the new instrument.

Choose **Engine** for each track. SiZhu uses the instrument registry. The other 14 engines offer 79 factory sounds, including ANALOG, FM6, DRUM, SAMPLE, GRAIN, SLICE and ADPCM. Changing engines keeps the notes, timing, mixer and shared parameter events. It removes events specific to the previous engine, including instrument switches. **Undo** restores them. **Redo** reapplies the change. Loading a preset within one engine keeps all events.

Expand **Sound, FX & more** for detailed editing. Dots mark steps with programmed events. On **Techniques**, adjust the four instrument-specific controls and three body controls. Choose **Track defaults** for the starting sound. On a step, changing a slider creates a lock. **From here** carries a value through subsequent steps until the next change or loop. **Inherit** removes that event. Instrument changes update the technique names for that step. All tracks share 128 events.

**Sound** shows the active engine’s controls. **FM6** edits the embedded patch and six operators. **FX** groups the track insert, distortion and sends. Choose **Track defaults** to set the shared chorus, delay and reverb or **Step** to automate track effects.

**Step** can copy, paste or clear a step with its events. Cross-engine paste skips incompatible events. Tap pads on the DRUM grid to cycle through hit, accent and off. The same tab edits chord membership, nudge, ratchets, chance, loop conditions, accents, slides and drum lanes. **Track** groups timing, pitch, mix, envelopes, effects and modulation. **Project** includes the device name, temperament, tonic, MIDI routing and song sections. MIDI routing and chains take effect on the FM-1. Changes to length or division restart preview. Shortening a track keeps the hidden steps.

**Presets** offers factory and browser banks for all engines. **Factory** restores a sound from the selected engine. SiZhu has 54 factory sounds, including Kouxian and Khoomei. **Browser** saves named sounds on this site, with favorites, overwrite and delete. On SiZhu tracks, **FM-1** reads 32 user slots on a compatible device. You can apply, save, favorite or erase SiZhu sounds. Other engines are read-only. Saving to the FM-1 includes a simplified 16-step phrase and stops playback. Erasing also stops playback. The editor checks the slot again before writing and reads it back afterward.

Applying a sound keeps your notes, timing, arpeggiator, scale, slicer, chord settings, level, pan, mute and recorded events. Parameter locks can still override the new defaults. Factory values, retained parameters, event choices and displayed units come from the same firmware build as the simulator. The number next to a slider is the stored value. The adjacent label shows its panel value, including tempo divisions and effect-specific units.

**Play** runs the virtual FM-1 once. Turn **Loop** on or off during playback without restarting. Edits take effect as the sequencer reaches each step. **This page only** limits playback to the visible steps when the four tracks have matching lengths and divisions. It works with or without **Loop**. An opening tie can be silent when the preceding note falls outside the page. **Hear original** switches to the source. Changes to the engine, sample bank or pattern timing restart playback.

Click the waveform icon next to **Download** to open the visualizer. You can switch scenes or close the panel while the music plays. The paintings follow the pitch and strength of individual notes, including simultaneous notes on different tracks. The Studio mix shapes the movement between attacks. No microphone is needed. The preview and the downloaded video both carry the 丝竹 SIZHU wordmark.

| Scene | What to watch |
|---|---|
| Moonrise | A lamp-lit skiff trails a broken wake across the river. Bass lifts the moon above Mi Youren’s hills and high notes lift the birds. |
| Wu Gorge | Low notes send a swell from bow to stern. Strong attacks throw spray where the boat meets the rapids. |
| Ink Shoal | Two painted fish and a smaller red companion quicken with each pluck. Watch a turn travel from head to tail. |
| Snow Bamboo | The melody steers the snowfall, and stronger accents send gusts across the grove. Pale stems sway behind the darker branches as they shake snow from their leaves. |
| Plum Blossom | A breeze follows the melody through Wang Shishen’s plum tree. Accents bend the flowering twigs and lift loose petals, which turn and drift as the wind changes. |
| Seven Strings | Pitch chooses which silk strings vibrate on the guqin. The thirteen inlays mark the harmonics. |
| Cursive | The music sets the pace of the brush along paths traced from Zhu Yunming’s scroll. Accents deepen the fresh ink. The paper eases right as each column ends, and silence holds the brush still. |
| Waveform | The gold line shows 25 milliseconds of the mix with automatic vertical scaling. Delayed samples fan out behind it in fine threads that spread on each attack. The RMS reading gives the level in dBFS. |
| Spectrum | The red line shows the live spectrum from 55 Hz to 16 kHz. Earlier measurements form ridges against a scrolling spectrogram. The peak label gives the strongest frequency and its nearest note, which can be an overtone. |

Use **Download** next to **Play** to export one pass of the draft, even if **Loop** is on. **This page only** limits the export to the selected page. MIDI (.mid) carries sequenced notes, velocities and tempo. Stereo audio (M4A/AAC) includes instruments, attached samples and effects. For a 720p video with sound (MP4), choose a visualizer. Keep the tab visible while audio or video records in real time. Browsers without the corresponding encoder can use WebM when supported. All three formats are generated locally.

Each source has a separate draft in memory until you reload or close the page. **Save JSON** downloads the whole draft, including steps outside the loop. Reimport it to continue editing. **Install on FM-1** sends the draft through the usual slot selection and backup process. In the list below the editor, preview, download, simulator and installation actions use the original files.

In **Samples**, attach a WAV or M4A file or read a sample from a connected FM-1. Choose **Use on T1** (or the corresponding track) to assign the slot to SAMPLE, GRAIN or SLICE. The three USR slots are shared within a draft. An empty slot plays a sine tone. **Save JSON** includes all attached audio. Installing the project writes its slot references only. Use **Upload to FM-1** separately for each clip. Replacing a device sample affects every project that uses it.

Preview uses the internal clock and preserves the saved clock source. End live sync to change engines, load Felucca presets, edit embedded FM6 patches, attach audio or change temperament.

Studio checks the instrument names and order reported by the connected FM-1. Live sync offers only sounds on that device. For example, SZ51 supports the first 52 SiZhu sounds. You can preview Kouxian and Khoomei in the browser, but sending them to the FM-1 requires firmware with those sounds. Studio checks track defaults and step changes before writing a project.

## MIDI import

To play a MIDI file directly from a USB drive on the FM-1, see [USB DISK playback and live track switching](../doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1). The steps below convert a file into editable projects in Studio.

**Import file** also accepts a Standard MIDI File (`.mid`, format 0 or 1). A dialog shows each track with its General MIDI program, its number of notes and its range. Select a maximum of four tracks, the start bar, the number of projects and the step length. At the start, the four tracks with the most notes are selected.

A project holds 64 steps, so one file becomes a maximum of four projects in sequence, one for each FM-1 slot. A project holds complete bars when the bar fits the step grid. The importer uses the first tempo and the first time signature. It halves or doubles a tempo that is out of the range 40 to 240 BPM. **Auto** selects the longest step (1/4, 1/8, 8T, 1/16, 16T or 1/32) that fits 90% of the note starts.

Each track gets one of the 54 SiZhu models and its factory sound. No track goes to a different engine. The [importer](midi.js) applies these rules in sequence.

1. A Chinese instrument name in the track name selects that model. The name can be in Chinese, English or pinyin, for example `二胡`, `Erhu` or `Qu Di`. Names in UTF-8, GBK and Big5 are read. 曲笛, 梆笛, 中阮 and 大阮 also set K4.
2. The General MIDI program selects a model or a family. Close relatives map directly: koto to guzheng, shamisen and banjo to sanxian, shanai to suona, dulcimer and piano to yangqin, harp to konghou, pan flute to paixiao, shakuhachi to dongxiao, ocarina to xun. A track without a program uses a Western name in its track name, for example `Violin` or `Bass`.
3. The median pitch selects the size in a family: dahu, zhonghu, erhu or gaohu for bowed strings, daruan, zhongruan, pipa or liuqin for plucked strings, dongxiao, qudi or bangdi for flutes, and bass sheng, alto sheng or sheng for organs and pads. A string or flute track that plays chords goes to the sheng family.
4. Channel 10 goes to the percussion kit. The General MIDI drum notes map to the kit pads: bass drum to large drum, snare to bangu, toms to tanggu and paigu, hi-hat to wooden fish, crash cymbal to cymbals and ride cymbal to paired bells.
5. A track with no program and no known name gets a model from its chords and its pitch.

You can change each instrument in the dialog, and again in Studio after the import.

A step holds four notes, and a new note stops the notes before it on the same track. For a larger chord, the lowest note and the three highest notes stay. Only notes that start together make a chord. When notes from different times get the same step, the notes nearest to the grid line stay. The dialog shows the number of notes that do not fit, and a shorter step keeps them. A long note becomes a note and ties. A note that continues into the next project starts again there. Pitch bend, controllers, and later changes of tempo or time signature are not imported.

## Scores from a score sheet

Studio opens a [compact score](../doc/SCORE-FORMAT.md): one phrase for one to four instruments, with one token for each step. **Import file** reads it as a `.json` file. A link that ends in `#score=` and the score opens it as a sketch in the **Imported** group. [score.js](score.js) changes the score into a normal project. It starts from the project of a new device and loads the factory sound of each instrument, so the result is the same as a project that you make on the FM-1.

The format is for LLM tools that read staff notation or jianpu. The site publishes [/llms.txt](https://sizhu.rollingcode.org/llms.txt) for them. A tool does not always ask for that file. Frequently it reads only the address that the person gives, so the text of each page must point to the file: a sentence in **About SiZhu** on the first page, a link in the footer of each page, the sentence about scores in Studio, a `<link rel="alternate">` in the head, a `Link` header and a comment in `robots.txt`. The build makes these files in [llm.py](llm.py):

| Site path | Source | Contents |
|---|---|---|
| `/llms.txt` | [llms.txt](llms.txt), with the instrument list from the registry | The short index. It is sufficient for a simple score |
| `/doc/SCORE-FORMAT.md` | [SCORE-FORMAT.md](../doc/SCORE-FORMAT.md) | The full score format |
| `/doc/INSTRUMENT-IDS.md` | [INSTRUMENT-IDS.md](../doc/INSTRUMENT-IDS.md) | The 54 instruments and their technique IDs. `make docs` generates it |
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

## Build the site

Run commands from the repository root. Install Python 3.12, Pillow with libraqm support, Zig 0.13.0, Node.js, a C compiler (`cc`) and FFmpeg with libmp3lame. The site uses published firmware, so you can build it without the JieLi toolchain or SDK.

```sh
python3 -m pip install -r src/requirements.txt
make simulator pages
```

Set `ZIG` to the Zig executable if it is not on your path. The build runs Node.js to write the text of each page. The build writes the project site, instrument catalog, simulator, projects and previews to `web/build/pages/` and packages them as `web/build/fm1-sizhu-pages.zip`.

| Command | Purpose |
|---|---|
| `make simulator` | Compile the 44.1 kHz WebAssembly simulator to `web/sim/fm1.wasm`. |
| `make pages` | Build the simulator, render the music library, verify the firmware downloads and package the site. |
| `make music` or `make verify-music` | Build the simulator, render the [published projects](music/published.json) and MP3 previews and check project hashes against the [manifest](music/library/manifest.json). |
| `make docs` | Refresh the [project index](music/SiZhu-Projects.md) and the [playing guide](../doc/USAGE.md) control table. |
| `make test-simulator` | Use Node.js to check playback, instrument IDs and technique changes for every generated project. |
| `make browser` | Test a running site with Playwright, Chromium and simulated MIDI ports. See [browser tests](#browser-tests). |

Git tracks the scores and manifest. The generated `.szp1.fun` and `.mp3` files in `web/music/library/` are published under `/music/`. The build synthesizes previews locally without downloading source recordings. Working recordings, analysis caches, historical builds and device data are excluded from the repository.

## GitHub Releases

The [site builder](releases.py) queries the [GitHub Releases API](https://api.github.com/repos/du-song/fm1-sizhu/releases) and bundles stable SiZhu firmware in descending version order. The installer requires the protected slot replacement command introduced in SZ45. It skips earlier firmware, drafts, prereleases and unrelated assets. For a new release, upload the matching package (for example, `sizhu-sz0053.fwsc` for `sizhu-0053`) before publishing. Older `szNNNN` tags remain supported. When both tags exist for a version, their firmware checksums must match and the installer shows a single entry.

The highest numbered stable release with a matching package is selected by default. The build checks each package against GitHub’s SHA-256 digest, the expected size and the FM-1 product ID for that tag. It fails if verification fails or no releases qualify. The browser checks the selected package again before installation.

On the published site, choose **Latest main build** under **Firmware version** to try the experimental firmware compiled from the same commit as the site. The FM-1 displays the source engine version, which can match a stable release. Use the commit shown in the installer and the SHA-256 under **Package details** to identify the build. Save the download before installing so you have the exact package if you need to resume an interrupted update.

The simulator and previews use the engine recorded in the [music manifest](music/library/manifest.json). Publishing firmware updates the installer without relabeling those assets. To regenerate the library for a new engine, set `SIZHU_RELEASE` to its four-digit GitHub tag before following the rendering steps below. To test [locally built firmware](../src/BUILDING.md#build), run `make simulator music` followed by `python3 web/build.py --local-firmware`. This bundles only the local target and skips GitHub discovery. To test a different firmware build while retaining the simulator and music library, pass its tag after `--local-firmware`.

Choose a version and click **Download** to save its `.fwsc` file without connecting a device. **Install** uses the site’s verified copy by default. For a separate download from GitHub Releases, open **Package details**. **Choose local file** verifies the file’s size, SHA-256 and FM-1 model against the selected version. Switching versions or choosing **Use website firmware** clears the file selection.

## Cloudflare Pages

Cloudflare Pages serves [Liushang](liushang/l.html) at `/l` on every hostname. The player detects Chinese or English from browser preferences. A manual switch leaves playback and the link unchanged. Only the browser reads the rendition after `#`. The static player and [corresponding source](liushang/Liushang-source.zip) ship together, with no account or network requests required to play a take. To refresh the pair, extract the source in a clean directory, run `make test`, compare `.build/l.html` with the packaged player, and update both digests in [liushang.py](liushang.py).

Pushing to `main` or publishing a stable release runs [the site build workflow](../.github/workflows/pages.yml). Release builds check out the current website on `main`. The workflow verifies the JieLi toolchain and SDK downloads, compiles the development firmware and checks the package against the linked app and loader. It builds the simulator, renders the published projects and previews, verifies the project hashes and firmware downloads, and checks playback and technique changes. Each successful build saves `web/build/pages/` as a ZIP for 14 days. Open the [workflow run](https://github.com/du-song/fm1-sizhu/actions/workflows/pages.yml) and select **Artifacts → fm1-sizhu-pages** to download it.

To include the development option locally, use a clean checkout of `main` with the [firmware prerequisites](../src/BUILDING.md#prerequisites). Run `make firmware`, `make music` and `python3 web/build.py --main-commit "$(git rev-parse HEAD)"` in that checkout. The ordinary `make pages` build still requires only the web tools and bundles stable releases.

After the checks pass, a separate job deploys the same artifact to [Cloudflare Pages](https://fm1-sizhu.pages.dev/) for [sizhu.rollingcode.org](https://sizhu.rollingcode.org/). It skips publication if `main` has advanced. The ZIP stays available if deployment fails. To rebuild and publish manually, select **Run workflow** on `main`.

Set the repository variable `CLOUDFLARE_ACCOUNT_ID` and the repository secret `CLOUDFLARE_API_TOKEN` in GitHub Actions. Use **Cloudflare Pages → Edit** on the hosting account. On first binding of `sizhu.org`, the workflow can also add a proxied apex CNAME when the token already has zone read and DNS edit access for that zone. It checks the project, the zone owner and existing routing records first. With a Pages-only token, verify the apex DNS record separately. Later deployments leave DNS untouched. Only the deploy step receives these credentials. Missing credentials fail the deployment job.

Each page names its address on `sizhu.rollingcode.org` as the canonical address. The `_headers` file adds `X-Robots-Tag: noindex` to responses from the `pages.dev` addresses, so only the project domain is listed.

### Manual deployment

[Build the site](#build-the-site) before deploying. The site loads MP3s, WebAssembly and firmware on demand from its own origin. Device communication and backups stay in the browser.

For a dashboard deployment, open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), create a Pages project with Direct Upload and upload the ZIP. For an existing project, choose **Create a new deployment**. Upload only the generated site.

For manual upload to a Direct Upload project, run these commands from the repository root with a prepared simulator. Substitute your project name and production branch as needed. Skip login when already authenticated.

```sh
npx wrangler@4 login --scopes account:read user:read pages:write
make pages
npx wrangler@4 pages deploy web/build/pages --project-name sizhu --branch main
```

The generated files and Wrangler state are ignored by Git. See the [Direct Upload guide](https://developers.cloudflare.com/pages/get-started/direct-upload/).

## Browser tests

Install Playwright and Chromium. Set `CHROME_BIN` to use a specific Chromium executable. The default test uses the highest numbered package from the generated site. Use `TEST_GITHUB_DOWNLOADS=1 make browser` to download the published package instead. The test of the return to stock firmware always checks that incorrect files are refused. Set `SIZHU_STOCK_FWSC` to the path of the official `FM-1.fwsc` file to run the complete simulated procedure. Do not add that file to the repository.

After [building the site](#build-the-site), run these commands in separate terminals from the repository root.

```sh
npx wrangler@4 pages dev web/build/pages --ip 127.0.0.1 --port 8796
```

```sh
INSTALLER_URL=http://127.0.0.1:8796 make browser
```

To check production, set `INSTALLER_URL` to the deployed HTTPS URL. Simulated MIDI ports exercise transfers, cancellation, failed writes, backups and firmware updates. Hardware timing and flash behavior require a physical device.

## Format and verification

The [SZP1 specification](../doc/SZP1.md) defines the direct-ID layout. Each library entry points to `NNN.szp1.fun` and its SHA-256 digest in `szp1Sha`. The [registry](../src/registry/instruments.csv) resolves names to permanent 16-bit IDs. Each track saves the playing and browse IDs. Dizi uses ID 97 and ruan uses ID 16. Their K4 endpoints select the instrument variant. The simulator imports the reviewed project files directly. The score compiler verifies a byte-for-byte import and repack of *Bengawan Solo*.

After editing the scores, run the following commands from the repository root to update the manifest and project index. Review both changes before committing.

```sh
make simulator
sh web/music/compile.sh
python3 web/music/render.py
python3 web/music/index.py
```

With the library and simulator already built, `python3 web/build.py` repackages the site. Run `make test-simulator` to check each project and compare the audio with and without its programmed K1–K4 gestures.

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


Independent SiZhu code, including the [site builder](build.py) and [music arrangement tools](music/render.py), defaults to [AGPLv3](../LICENSE). Felucca by Leo Kuroshita, Hügelton Instruments, and its derivatives remain under [GPLv3](../src/LICENSE). Keep the license specified in each file’s SPDX header. See the [vendored libraries](vendor/), [emulator sources](../src/web/emu/) and [upstream licensing notes](../src/LICENSING.md).

Three archived transcriptions use [CCOM-HuQin](https://zenodo.org/records/11387046) recordings. The Horse Racing opening uses the dataset’s onset annotations.
