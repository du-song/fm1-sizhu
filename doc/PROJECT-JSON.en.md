# SiZhu project JSON v1

[中文](PROJECT-JSON.md) · [Compact score format](SCORE-FORMAT.md) · [Instrument IDs](INSTRUMENT-IDS.md) · [Studio](https://sizhu.rollingcode.org/studio/)

A project JSON is the complete text form of one FM-1 project: four tracks, 64 steps for each track, all sound parameters, step events and the chain. [Studio](https://sizhu.rollingcode.org/studio/) writes this file when you click **Save JSON** on a draft, download a sketch, or export a slot of a connected FM-1. **Import file** reads it again. The page checks each value, builds the 3,840-byte [SZP1](SZP1.md) project and calculates the checksum. You do not calculate a checksum when you edit the text. The maximum file size is 1 MiB.

Use this format to change a project that Studio saved: step events, automation, sound parameters. To write new music from a score sheet, use the [compact score format](SCORE-FORMAT.md). It is about 100 times smaller, and Studio changes it into a project with this format.

The root object has `"format": "sizhu-project"` and `"version": 1`. A file is about 56,000 characters without spaces. Do not write one from nothing. Start from a file that Studio saved, and change only the values that you need. The importer refuses an object that has a missing key or an unknown key in `globals`, `parameters`, `body`, `techniques`, `tuning` or a step event.

Studio also imports the older `felucca-project` JSON and the 3,840-byte SZP1 `.fun` file. An SZP1 slot stores references to user samples. A text project can include [audio](#user-samples).

## Structure

```json
{
  "format": "sizhu-project",
  "version": 1,
  "name": "ER QUAN G",
  "selectedTrack": 1,
  "physRevision": 2,
  "globals": { "bpm": 50, "swing": 0, "clock": 0, "tune": 0, "…": 0 },
  "midiChannels": [1, 2, 3, 4],
  "tracks": [
    {
      "engineId": 15,
      "controlRevision": 1,
      "preset": 0,
      "instrumentId": 33,
      "browseId": 33,
      "body": { "position": 82, "tone": 75, "ring": 86 },
      "techniques": { "bowTremolo": 0, "vibrato": 7, "bowPressure": 78, "slide": 0 },
      "parameters": { "level": 97, "attack": 37, "length": 56, "division": 1, "gate": 127, "…": 0 },
      "motionEnabled": true,
      "steps": [
        { "type": "note", "notes": [57], "velocity": 77, "accent": false, "slide": false,
          "nudge": 0, "ratchet": 1, "chance": 100, "drumHits": 0, "drumAccents": 0 }
      ],
      "fm6": { "name": "", "algorithm": 0, "operators": [], "…": 0 }
    }
  ],
  "motion": [
    { "track": 1, "step": 3, "mode": "automation", "techniqueId": "vibrato", "value": 64 }
  ],
  "chain": { "length": 0, "rows": [ { "slots": ["A", "A", "A", "A"], "repeat": 1 } ] },
  "slot": 0,
  "firmware": "SiZhu SZ48",
  "created": "2026-12-15T06:17:25.794Z"
}
```

This example is not a complete file. `"…"` shows where the other keys are. A real file has 27 keys in `globals`, 106 or 114 keys in `parameters`, 4 tracks, 64 steps in each track and 16 rows in `chain`.

## Fields

| Field | Meaning |
|---|---|
| `name` | The project name on the FM-1: a maximum of 12 printable ASCII characters |
| `selectedTrack` | The selected track, 1 to 4 |
| `samples` | Optional array of up to three [user samples](#user-samples) |
| `physRevision` | The revision of the PHYS engine layout. Do not change it |
| `globals` | The project settings as signed numbers: `bpm` (40 to 240), `swing`, `clock`, `tune` in cents (−50 to 50), the delay, reverb and chorus settings, and `midiRoute`. Some keys are there only for compatibility. Keep all of them |
| `tuning` | Not necessary. `temperament` is `"pythagorean"` or `"just"`, and `tonic` is 0 to 11 for C to B. A project in equal temperament has no `tuning`. Firmware SZ48 and earlier cannot load a project with `tuning` |
| `midiChannels` | The MIDI channel of each track: 1 to 16, `"omni"` or `"off"`. `midiRoute` 5 uses these values for each track |
| `tracks` | T1 to T4 in sequence. Refer to [Tracks](#tracks) |
| `motion` | A maximum of 128 [step events](#step-events) for all four tracks together |
| `chain` | The song chain. The first `length` rows are active, and the file always has 16 rows. `slots` has one entry for each track: `"A"` to `"D"`, or `"-"` for silence. `repeat` is 1 to 16 |
| `slot`, `firmware`, `created` | Data about the export. `slot` 0 to 3 is slot A to D. The importer reads the format only from `format` and `version` |

## Tracks

| Field | Meaning |
|---|---|
| `engineId` | The sound engine. SiZhu is 15. A track of a different engine has `instrumentId` 0 and no `body` or `techniques` |
| `controlRevision` | The revision of the control layout. It is 1 |
| `userPreset` | Optional User Bank name link since SZ53. Keep the exported `slot` (1–32) and `tag` (0–255) together. Omit it on new tracks or when sending to older devices. Removing the link preserves the track's stored sound settings. |
| `preset` | The preset position that the FM-1 shows. A Felucca factory name also works on import. Changing this cursor leaves the sound parameters intact |
| `instrumentId` | The permanent ID of the instrument that sounds. Refer to the [instrument table](INSTRUMENT-IDS.md) |
| `browseId` | The position of the instrument browser. Set it to the same value as `instrumentId` |
| `body` | Three sound values, 0 to 127: `position`, `tone` and `ring` |
| `techniques` | The four techniques of the instrument, 0 to 127, with the technique IDs of that instrument as keys |
| `parameters` | 106 named values that all engines have. Refer to the table below. A track of a different engine has eight more, `engine1` to `engine8` |
| `motionEnabled` | `true` when the track plays its step events |
| `steps` | Always 64 [steps](#steps), in time sequence. The track plays the first `parameters.length` steps. The other steps stay in the file |
| `fm6` | The FM6 sound that the track keeps for the FM6 engine. Do not change it for a SiZhu track |

When you change `instrumentId`, also change `browseId`, replace the four keys of `techniques` with the technique IDs of the new instrument, and correct each step event that uses a technique of the old instrument. Studio does this when you select a different instrument: it keeps the knob values and the event positions.

These are the `parameters` that music usually needs. A choice is a number that counts from 0.

| Key | Range | Meaning |
|---|---|---|
| `length` | 1 to 64 | The number of steps that the track plays |
| `division` | 0 to 9 | The length of one step: 0 `1/4`, 1 `1/8`, 2 `1/16`, 3 `1/32`, 4 `8T`, 5 `16T`, 6 `1/2`, 7 `1/1`, 8 `2BAR`, 9 `4BAR` |
| `gate` | 1 to 127 | The sounding part of each step. 127 joins the notes |
| `swing` | 0 to 100 | Swing of the track |
| `level` | 0 to 127 | Track volume |
| `pan` | −64 to 63 | Left to right |
| `mute` | 0 or 1 | 1 is muted |
| `transpose` | −24 to 24 | Semitones |
| `attack`, `decay`, `sustain`, `release` | 0 to 127 | The envelope. `release` sets how fast a note stops after its step |
| `reverb`, `delay`, `chorus`, `distortion` | 0 to 127 | Effect sends |
| `voice` | 0 to 3 | 0 Poly, 1 Mono, 2 Legato, 3 Unison |
| `glide` | 0 to 127 | Glide time for Mono and Legato |

[controls.js](../web/controls.js) has all keys, ranges and choices in file sequence. It is the reference for version 1.

## Steps

| Field | Meaning |
|---|---|
| `type` | `"note"`, `"tie"` or `"rest"`. A tie holds the notes of the step before. A rest stops them |
| `notes` | A maximum of four MIDI note numbers. C4 is 60 |
| `velocity` | 0 to 127. 0 plays as 96 |
| `accent` | `true` plays the step at velocity 127 |
| `slide` | `true` holds the notes until the next step starts, at each `gate` value |
| `nudge` | −8 to 7: moves the step earlier or later |
| `ratchet` | 1 to 4: the number of times that the step plays |
| `chance` | 0 to 100 percent, or a condition such as `"1/3"`, `"fill"` or `"notFill"` |
| `drumHits`, `drumAccents` | Bit masks for the eight drum lanes. The lowest bit is the first lane. A SiZhu track uses 0 |

A step that does not play is `{ "type": "rest", "notes": [], "velocity": 0, "accent": false, "slide": false, "nudge": 0, "ratchet": 1, "chance": 100, "drumHits": 0, "drumAccents": 0 }`. The keys `unusedNotes` and `explicit100` can be in an exported step. They keep data of old projects. Do not add them.

## Step events

`motion` holds the events that change a value at a step. Track and step numbers count from 1. One track and step can have only one event for each parameter. The list keeps the sequence in which the events were recorded.

```json
[
  { "track": 1, "step": 3, "mode": "automation", "techniqueId": "vibrato", "value": 64 },
  { "track": 1, "step": 5, "mode": "lock", "instrumentId": 97 },
  { "track": 1, "step": 5, "mode": "lock", "techniqueId": "flutterTongue", "value": 85 },
  { "track": 1, "step": 6, "mode": "lock", "parameter": "pan", "value": -12 }
]
```

In this example, track 1 is an erhu. Vibrato increases from step 3. Step 5 plays as a dizi with flutter tongue. At step 6 the erhu comes back, and its position is −12 for that step only.

| Kind of event | Keys |
|---|---|
| Change the instrument | `track`, `step`, `mode`, `instrumentId` |
| Change a technique | `track`, `step`, `mode`, `techniqueId`, `value` |
| Change a parameter or a `body` value | `track`, `step`, `mode`, `parameter`, `value` |

- `"automation"` stays until the next change of that value, or until the track starts again.
- `"lock"` applies to its step only, and only when the step passes its `chance`. The next step goes back to the automation value or to the track value.
- An instrument change is read first. A technique event uses the technique IDs of the instrument that plays at its step: the track instrument, an instrument automation at or before that step, or an instrument lock at that step.
- Not all parameters can have events. `motion_param()` in the firmware and `automatable` in [controls.js](../web/controls.js) give the list. Level, envelope, the effect sends, pan, `body` and the techniques are in it.

## Engines

A Felucca track has `instrumentId` and `browseId` set to 0. Its `parameters.engine1` through `engine8` follow the panel order below. Use the same keys in `motion`. Studio exports numeric values. On input, `engineId` also accepts the Felucca name, and choices accept their names. For example, `"engineId": "GRAIN"` and `"engine1": "USR2"` export as 8 and 6. Use **Engine** in Studio to change an existing track's engine and initialize the whole sound.

| ID | Engine | Controls in order |
|---|---|---|
| 0 | ANALOG | WAVE, DTN, MIX, NOIS, CUT, RES, DRV, KTR |
| 2 | PHASE | WAVE, WAVE2, DCW, ENV, DTN, LINE, SUB, FOLD |
| 3 | LOFI | CHIP, WAVE, DUTY, CRSH, SWP, VIB, ARP, TONE |
| 4 | SAMPLE | SET, TUNE, BITS, LOOP, CUT, unused, DRV, unused |
| 5 | VOICE | VOWL, VOWL2, TALK, SHIFT, BUZZ, BRTH, Q, RAND |
| 6 | TRIO | WAVE, INT2, INT3, DTN, MODE, CUT, RES, PW |
| 7 | WHEEL | REG, SUB, BODY, TOP, PERC, CLICK, DRV, ROTR |
| 8 | GRAIN | SRC, POS, SIZE, DENS, PTCH, SPRD, RAND, TONE |
| 9 | PHYS | MODEL, STRC, BRIT, DAMP, POS, ACC, BOW, EXC |
| 10 | DRUM | KIT, TUNE, TONE, DECY, SNAP, ACC, KICK, DRV |
| 11 | NOISE | MODE, COLR, FREQ, RES, TRK, DENS, DRFT, CRSH |
| 12 | FM6 | ALG, FB, MLVL, MRAT, MEG, VMOD, DTUN, SLOT |
| 13 | SLICE | SRC, DIV, START, PTCH, MODE, REV, DCAY, TONE |
| 14 | ADPCM | INST, TUNE, SR, NOISE, ECHO, DELAY, FDBK, FIR |
| 15 | SiZhu | Permanent instrument ID, three body settings and four named techniques |

DIGITAL (1) is retired. Firmware converts old sounds to FM6. FM6 stores the voice in `fm6`, with operators in order 6 through 1, algorithm 0–31 and detune 0–14. The UI shows algorithm 1–32 and detune −7 to +7. Some control names change with the selected model or wave.

## User samples

SAMPLE and GRAIN select PIANO (0), FLUTE (2), SAX (3) or USR1–3 (5–7) with `engine1`. SLICE uses PIANO (4) or USR1–3 (1–3). A slot is shared across engines and tracks. An empty user slot plays a sine tone in preview.

**Samples** attaches local audio or reads a device slot. **Save JSON** includes all attached clips. Exporting a recognized FM-1 project slot includes audio available for its USR references, including step events. Installing a project writes only the project. Use **Upload to FM-1** for each sample to replace a shared slot.

Each entry in `samples` holds `slot` (1–3, unique), `name` (up to eight printable ASCII characters), `zones` (1–16), `ima` (base64 of the low-nibble-first IMA ADPCM stream, up to 81,408 decoded bytes) and `crc32` (unsigned CRC32 of those bytes). Each zone holds the byte `offset`, `frames`, inclusive `loopStart` and `loopEnd`, `rateQ16` relative to 44,100 Hz, `root16` in sixteenths of a MIDI note, loop decoder `predictor` and `index`, MIDI range `low` and `high`, and `loop` (0 or 1). See [sampleio.py](../src/tools/sampleio.py).

## For a different engine or new firmware

1. Select the reader from `version`. Find the instrument from its permanent ID. `browseId` changes only the browser position. The SiZhu engine is 15. A track of a different engine has instrument ID 0, and its own values are in `engine1` to `engine8`: read them with the engine number and the control revision.
2. Read the named parameters and techniques. `techniqueIds` in [controls.js](../web/controls.js) has the technique IDs, and [play.csv](../src/registry/play.csv) has the four techniques of each instrument. Do not calculate an ID from the display sequence.
3. For each track, read the instrument events in step sequence, and then the technique events of the same step.
4. The choice sequences and ranges of version 1 are in [controls.js](../web/controls.js). If new firmware changes the knob sequence, a range or a technique, move the values by their IDs. Tell the user about a version, instrument or technique that the reader does not know. A separate reader can read old files. It is not necessary to keep the old binary layout.

[Web codec](../web/project.js) · [Browser test](../web/test.cjs) · [SZP1 byte layout, in Chinese](SZP1.md)
