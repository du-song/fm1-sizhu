# SiZhu simulator and score tools

This directory contains the FM-1 simulator interface, project library, score codec, MIDI importer and instrument tables used by [sizhu.org](https://sizhu.org). The site imports these files from the tested firmware revision.

## Build the simulator

Run `make music` followed by `make test-simulator` in the repository root to build and check the simulator, lesson module and project library. Dependencies are listed in the [firmware build guide](../src/BUILDING.md#prerequisites). Run `make docs` after changing the instrument registry.

The website and Cloudflare Pages deployment live in sizhu-web. After a successful main build, Actions publishes the verified outputs on the web-assets branch and requests a site build with `SIZHU_WEB_DISPATCH_TOKEN`. No Cloudflare credentials are needed here.

## Simulator interface

`web/sim/core.js` exposes `instantiateFM1` and `createSiZhuTransport({loadModule,samplesFor})`. The transport supplies `startEngine` and `closeEngine`. The caller supplies the WebAssembly module and sample data. Website dialogs and editor controls belong to the website repository.

## MIDI import

To play a MIDI file directly from a USB drive on the FM-1, see [USB DISK playback and live track switching](../doc/USAGE.md#play-from-a-usb-disk-on-the-fm-1). The steps below convert a file into editable projects in Studio.

**Import file** also accepts a Standard MIDI File (`.mid`, format 0 or 1). A dialog shows each track with its General MIDI program, its number of notes and its range. Select a maximum of four tracks, the start bar, the number of projects and the step length. At the start, the four tracks with the most notes are selected.

A project holds 64 steps, so one file becomes a maximum of four projects in sequence, one for each FM-1 slot. A project holds complete bars when the bar fits the step grid. The importer uses the first tempo and the first time signature. It halves or doubles a tempo that is out of the range 40 to 240 BPM. **Auto** selects the longest step (1/4, 1/8, 8T, 1/16, 16T or 1/32) that fits 90% of the note starts.

The [MIDI importer](https://sizhu.org/#studio) selects one of SiZhu’s 54 instrument sounds for each track and loads its factory preset. It applies these rules in sequence.

1. A Chinese instrument name in the track name selects that model. The name can be in Chinese, English or pinyin, for example `二胡`, `Erhu` or `Qu Di`. Names in UTF-8, GBK and Big5 are read. 曲笛, 梆笛, 中阮 and 大阮 also set K4.
2. The General MIDI program selects a model or a family. Close relatives map directly: koto to guzheng, shamisen and banjo to sanxian, shanai to suona, dulcimer and piano to yangqin, harp to konghou, pan flute to paixiao, shakuhachi to dongxiao, ocarina to xun. A track without a program uses a Western name in its track name, for example `Violin` or `Bass`.
3. The median pitch selects the size in a family: dahu, zhonghu, erhu or gaohu for bowed strings, daruan, zhongruan, pipa or liuqin for plucked strings, dongxiao, qudi or bangdi for flutes, and bass sheng, alto sheng or sheng for organs and pads. A string or flute track that plays chords goes to the sheng family.
4. Channel 10 goes to the percussion kit. The General MIDI drum notes map to the kit pads: bass drum to large drum, snare to bangu, toms to tanggu and paigu, hi-hat to wooden fish, crash cymbal to cymbals and ride cymbal to paired bells.
5. A track with no program and no known name gets a model from its chords and its pitch.

You can change each instrument in the dialog, and again in Studio after the import.

A step holds four notes, and a new note stops the notes before it on the same track. For a larger chord, the lowest note and the three highest notes stay. Only notes that start together make a chord. When notes from different times get the same step, the notes nearest to the grid line stay. The dialog shows the number of notes that do not fit, and a shorter step keeps them. A long note becomes a note and ties. A note that continues into the next project starts again there. Pitch bend, controllers, and later changes of tempo or time signature are not imported.

## Score reference

See the [score format](../doc/SCORE-FORMAT.md), [instrument IDs](../doc/INSTRUMENT-IDS.md), [project JSON](../doc/PROJECT-JSON.en.md) and [transcription guide](https://sizhu.org/llms.txt). The source template is [llms.txt](llms.txt).

## Credits

See [music credits](music/SiZhu-repertoire-zh.md) and [firmware licensing](../src/LICENSING.md).
