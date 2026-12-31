# SiZhu score format v1

[Studio](https://sizhu.org/studio/) · [Instrument IDs](INSTRUMENT-IDS.md) · [Full project JSON](PROJECT-JSON.en.md) · [Index for LLM tools](https://sizhu.org/llms.txt)

A SiZhu score is a short text that holds one phrase of music for one to four tracks. Studio changes it into a full [SiZhu project](PROJECT-JSON.en.md) and plays it in the browser with the same sound engine as the FM-1. The format is for a person or an LLM tool that reads a score sheet, in staff notation or in jianpu (numbered notation), and writes the notes as text.

The root object has `"format": "sizhu-score"` and `"version": 1`. This is the opening of the folk song 茉莉花 (Mo Li Hua, Jasmine Flower) for guzheng, with a ruan below it.

```json
{
  "format": "sizhu-score",
  "version": 1,
  "name": "MO LI HUA",
  "title": "Mo Li Hua",
  "bpm": 72,
  "division": "1/8",
  "bar": 8,
  "tracks": [
    { "instrument": 2, "notes": "E4 - E4 G4 A4 C5 C5 A4 | G4 - G4 A4 G4 - - - | E4 - E4 G4 A4 C5 C5 A4 | G4 - G4 A4 G4 - - -" },
    { "instrument": 16, "notes": "C3 - G3 - C3 - G3 - | C3 - G3 - C3 - - - | C3 - G3 - C3 - G3 - | C3 - G3 - C3 - - -" }
  ]
}
```

## Open a score in Studio

There are two procedures. The two give the same result.

1. **File.** Save the JSON as a file with the extension `.json`. In [Studio](https://sizhu.org/studio/), click **Import file** and select it.
2. **Link.** Use the public title and instrument IDs followed by the score fragment. Refer to [Link form](#link-form). The link opens a compact player. Select 进入编曲 to open the same draft in Studio.

Studio adds the score to the **Imported** group as a sketch and selects it. Click **Play** to hear it. The browser makes the sound: a tool that writes the score cannot hear it. Studio does not start to play without a click, because browsers do not permit that.

After the import, the sketch is a normal project. You can change notes, instruments and tempo, click **Save JSON** to get the [full project JSON](PROJECT-JSON.en.md), or click **Install on FM-1** to send it to the device. The sketch stays in the page until you reload it. A link opens the same sketch again.

## Score fields

| Field | Necessary | Value |
|---|---|---|
| `format` | Yes | `"sizhu-score"` |
| `version` | Yes | `1` |
| `bpm` | Yes | Tempo in quarter notes for each minute, 40 to 240 |
| `samples` | No | Audio from the [project JSON](PROJECT-JSON.en.md#user-samples). Use a file when including audio |
| `globals` | No | Shared effects, swing, clock or tune from the project JSON |
| `tracks` | Yes | A list of one to four [tracks](#track-fields) |
| `division` | No | The note value of one step: `"1/4"`, `"1/8"`, `"1/16"`, `"1/32"`, `"8T"`, `"16T"`, `"1/2"` or `"1/1"`. The default is `"1/16"` |
| `bar` | No | The number of steps in one bar, 1 to 64. Studio then checks the count between the bar lines |
| `name` | No | The project name on the FM-1: 1 to 12 printable ASCII characters. The default is `SCORE` |
| `title` | No | The title in Studio, in any language. Maximum 200 characters |
| `source` | No | Where the score comes from, for example an address. Studio does not use it. Maximum 200 characters |

Studio refuses a field that is not in these tables. This finds a wrong field name before it changes the music.

## Track fields

The first track is T1 on the FM-1, the second is T2, and so on.

| Field | Necessary | Value |
|---|---|---|
| `engine` | For Felucca | Engine name or number from the [engine table](PROJECT-JSON.en.md#engines) |
| `preset` | No | Felucca factory preset name or stored number. Defaults to the first sound |
| `sample` | No | SAMPLE and GRAIN take PIANO, FLUTE, SAX or USR1–3. SLICE takes PIANO or USR1–3 |
| `parameters` | No | Track settings such as `insert`, `insertMix`, `delay` and `reverb`. Use the dedicated fields for level, pan, gate, notes, division, sample and SiZhu techniques. The FM6 preset supplies its patch |
| `instrument` | For SiZhu | A permanent ID from the [instrument table](INSTRUMENT-IDS.md), for example `33` for the erhu |
| `notes` | Yes | The steps as one text, or as a list of texts, one for each bar. Refer to [Notes](#notes) |
| `velocity` | No | The loudness of the notes that have no `v` value, 1 to 127. The default is 96 |
| `level` | No | The track volume, 0 to 127. The default is 104 |
| `pan` | No | The position between left and right, −64 to 63. The default is 0, the center |
| `gate` | No | The sounding part of each step, 1 to 127. The default is 127: notes join. At 64 a note stops at the middle of its step |
| `techniques` | No | Start values for the playing techniques of the instrument. Refer to [Techniques](#techniques) |

The track gets the factory sound of its instrument. A track without a line in the score has no notes.

## Mixing engines

Give each track either a SiZhu `instrument` or a Felucca `engine`. Named choices such as `"Phaser"` and numeric values such as `6` both work. This phrase combines a plucked instrument, flute sample, bass synth and drum kit.

```json
{
  "format": "sizhu-score", "version": 1, "bpm": 100, "division": "1/8",
  "globals": {"reverbType": "Hall", "delayFeedback": 42},
  "tracks": [
    {"instrument": 2, "notes": "C4 E4 G4 - E4 - D4 -"},
    {"engine": "SAMPLE", "sample": "FLUTE", "notes": "0 0 G5 - A5 - G5 -"},
    {"engine": "ANALOG", "notes": "C2 - 0 G2 C2 - 0 G2", "parameters": {"insert": "Phaser", "insertMix": 48}},
    {"engine": "DRUM", "notes": "C2 F#2 D2 F#2 C2 F#2 D2 F#2"}
  ]
}
```

## Notes

`notes` is a row of tokens. One token is one step. Put spaces or commas between the tokens.

| Token | Meaning |
|---|---|
| `E4` | Start a note. The letter is A to G and the last digit is the octave. C4 is middle C, MIDI note 60. A4 is 440 Hz |
| `F#4`, `Fs4` | F sharp. `#` and `s` are the same |
| `Bb3` | B flat |
| `C4+E4+G4` | Start a chord of two to four notes |
| `-` | Hold the note or chord of the step before for one more step |
| `0` or `.` | Rest. A note that sounds stops |
| `E4v110` | Start a note with velocity 110. The range is 1 to 127 |
| `\|` | Bar line. It is not a step. It only helps you to count |

- A note that is longer than one step is the note and then one `-` for each added step. A quarter note in `"1/16"` steps is `E4 - - -`.
- Each note token starts a new note. To play the same pitch two times, write the note two times: `E4 E4`.
- `-` must come after a note or after another `-`. At the start of a phrase, or after a rest, write the note again or write `0`.
- Octaves go from 0 to 9. `C0` is MIDI note 12 and `G9` is MIDI note 127.

For dynamics, use these velocities as a start: *pp* 35, *p* 50, *mp* 70, *mf* 90, *f* 110, *ff* 125.

## Rhythm

`bpm` counts quarter notes. `division` gives the length of one step. All tracks of a score use the same `division`.

| `division` | One step | Steps in a quarter note | 64 steps hold |
|---|---|---:|---|
| `"1/4"` | Quarter note | 1 | 16 bars of 4/4 |
| `"1/8"` | Eighth note | 2 | 8 bars of 4/4, 16 bars of 2/4 |
| `"1/16"` | Sixteenth note | 4 | 4 bars of 4/4, 8 bars of 2/4 |
| `"1/32"` | Thirty-second note | 8 | 2 bars of 4/4 |
| `"8T"` | Eighth-note triplet | 3 | 5 bars of 4/4 |
| `"16T"` | Sixteenth-note triplet | 6 | 2 bars of 4/4 |
| `"1/2"` | Half note | 0.5 | 32 bars of 4/4 |
| `"1/1"` | Whole note | 0.25 | 64 bars of 4/4 |

Select the longest step that can hold each note of the phrase. A phrase that has no note shorter than an eighth note uses `"1/8"`. Each note then takes this number of steps.

| Note | Steps in `"1/8"` | Steps in `"1/16"` |
|---|---:|---:|
| Whole note | 8 | 16 |
| Dotted half note | 6 | 12 |
| Half note | 4 | 8 |
| Dotted quarter note | 3 | 6 |
| Quarter note | 2 | 4 |
| Dotted eighth note | Not possible | 3 |
| Eighth note | 1 | 2 |
| Sixteenth note | Not possible | 1 |

- **Bars.** Set `bar` to the number of steps in one bar: 8 for 4/4 in `"1/8"` steps, 16 for 4/4 in `"1/16"` steps, 12 for 3/4 in `"1/16"` steps, 6 for 6/8 in `"1/8"` steps. The value is the number of quarter notes in the bar, multiplied by the steps in a quarter note. Put `|` between the bars. Studio then tells you which bar has a wrong count. The first bar can be shorter, for an upbeat. The last bar can be shorter too. Notes without bar lines are not checked.
- **Compound time.** In 6/8 with a dotted quarter note at 60, the eighth notes go at 180 for each minute. Write `"division": "1/8"` and `"bpm": 90`.
- **Triplets.** `"8T"` and `"16T"` make each step a triplet note. A phrase with triplets and normal eighth notes needs `"16T"`: an eighth note is then three steps and a triplet eighth note is two steps.
- **Length.** A track is as long as its number of steps, from 1 to 64. Studio plays until the longest track ends. A shorter track starts again from its first step during that time. Thus a percussion pattern of 8 steps can go below a melody of 32 steps.

## Long scores

One score holds one phrase, because a project on the FM-1 has 64 steps for each track. Divide a longer piece at its phrase ends. The sketches in Studio do this too: each phrase of a long piece is one project.

A file can hold a list of scores. Studio imports each one as a sketch, in the same sequence. Give each phrase its own `name` and `title`.

```json
[
  {
    "format": "sizhu-score", "version": 1, "name": "MO LI HUA 1", "title": "Mo Li Hua · 1",
    "bpm": 72, "division": "1/8", "bar": 8,
    "tracks": [
      { "instrument": 2, "notes": "E4 - E4 G4 A4 C5 C5 A4 | G4 - G4 A4 G4 - - - | E4 - E4 G4 A4 C5 C5 A4 | G4 - G4 A4 G4 - - -" }
    ]
  },
  {
    "format": "sizhu-score", "version": 1, "name": "MO LI HUA 2", "title": "Mo Li Hua · 2",
    "bpm": 72, "division": "1/8", "bar": 8,
    "tracks": [
      { "instrument": 2, "notes": "G4 - G4 - G4 - E4 G4 | A4 - A4 - G4 - - - | E4 - D4 E4 G4 - E4 D4 | C4 - C4 D4 C4 - - -" }
    ]
  }
]
```

Studio plays one sketch at a time. It does not play a list as one continuous piece. A link holds one phrase, so a long piece needs one link for each phrase, or one file with the list.

## Instruments

For a SiZhu track, set `instrument` to one of the permanent IDs in the [instrument table](INSTRUMENT-IDS.md). The 54 instrument sounds include Kouxian (249) and Khoomei throat singing (250). Studio accepts only the IDs in that table. If the score sheet names an instrument that SiZhu does not have, select the nearest one in the same family and tell the person.

The engine plays each MIDI note, but an instrument sounds correct only in the range of the real instrument. If you do not know the range, keep a melody between C4 and C6 and a bass line between C2 and C4. Move a part by an octave when it is too high or too low for its instrument.

The FM-1 sounds eight notes at the same time, for all tracks together. Large chords and long ringing notes use them quickly. When all eight are in use, a new note stops an old one.

### Percussion

The percussion kit, ID 248, has 12 sounds. The note name selects the sound. The octave makes no difference.

| Note | Sound | Note | Sound |
|---|---|---|---|
| C | 大鼓 Large drum | F# | 南梆子 Nanbangzi |
| C# | 板鼓 Bangu | G | 排鼓 Paigu |
| D | 木鱼 Wooden fish | G# | 小锣 Small gong |
| D# | 大锣 Large gong | A | 手鼓 Hand drum |
| E | 钹 Cymbals | A# | 碰铃 Paired bells |
| F | 堂鼓 Tanggu | B | 编钟 Bronze bells |

The other percussion instruments have one sound each, and the note changes its pitch. The sketches in Studio use these ranges: large drum (162) F2 to C3, tanggu (163) C#3, bangu (166) G#4, hand drum (169) C3 to F4, large gong (190) G2 to G3, small gong (191) F#4 to E5, cymbals (210) C4 to B5, small cymbals (211) C5, wooden fish (225) D#4 to F5, nanbangzi (226) C5, paired bells (156) D#5. Paigu (167), yunluo (206), bronze bells (151) and stone chimes (160) are tuned sets that play melodies.

A percussion sound is a hit. Write the note on the step of the hit and `0` on the steps between the hits: `G4 0 0 0 G4 0 0 0`. Use the kit when one track must play two or more percussion sounds.

## Techniques

Each instrument has four playing techniques. `techniques` sets their values for the full phrase, from 0 to 127. Use the technique IDs of that instrument from the [instrument table](INSTRUMENT-IDS.md). A technique that you do not write keeps the value of the factory sound.

This score uses all the fields. The erhu plays with more vibrato and bow pressure than its factory sound. The yangqin plays chords. The ruan uses the large ruan, 大阮. The percussion kit plays the wooden fish on D and the large gong on D#.

```json
{
  "format": "sizhu-score",
  "version": 1,
  "name": "ENSEMBLE",
  "title": "Four parts in D",
  "source": "Written for this document",
  "bpm": 96,
  "division": "1/8",
  "bar": 8,
  "tracks": [
    { "instrument": 33, "notes": "A4v100 - B4 D5 E5v115 - D5 B4 | A4 - F#4 E4 D4 - - 0",
      "velocity": 90, "techniques": { "vibrato": 70, "bowPressure": 90 } },
    { "instrument": 95, "notes": ["D4+A4 0 D4+A4 0 E4+B4 0 E4+B4 0", "D4+F#4 0 D4+F#4 0 D4+A4 - - 0"],
      "level": 90, "pan": 30, "velocity": 80 },
    { "instrument": 16, "notes": "D3 - A2 - E3 - B2 - | D3 - A2 - D3 - - 0",
      "pan": -30, "gate": 100, "techniques": { "ruanType": 127 } },
    { "instrument": 248, "notes": "D4 0 D4 D4 D4 0 D4 D4 | D4 0 D4 D4 D#4v120 0 0 0",
      "level": 80 }
  ]
}
```

A score cannot change a technique for one note only. To do that, open the score in Studio and add step events there, or edit the [full project JSON](PROJECT-JSON.en.md).

## Link form

Use `https://sizhu.org/s?t=TITLE&i=IDS#SCORE` as described in [llms.txt](https://sizhu.org/llms.txt). Before the fragment, `t` is the percent-encoded title and `i` lists the numeric instrument IDs. After `#`, join compact score fields with `&` and use one `t` per track. This example uses the score above.

```
https://sizhu.org/s?t=Mo%20Li%20Hua&i=2,16#name=MO_LI_HUA&bpm=72&div=1/8&t=2:E4,-,E4,G4,A4,C5,C5,A4,G4,-,G4,A4,G4,-,-,-,E4,-,E4,G4,A4,C5,C5,A4,G4,-,G4,A4,G4,-,-,-&t=16:C3,-,G3,-,C3,-,G3,-,C3,-,G3,-,C3,-,-,-,C3,-,G3,-,C3,-,G3,-,C3,-,G3,-,C3,-,-,-
```

| Field | Value |
|---|---|
| `bpm=72` | The tempo. Necessary |
| `t=2:E4,-,G4` | One track: the instrument ID, a colon, then the notes. Use one `t=` for each track, one to four times |
| `div=1/8` | The `division`. The default is `1/16` |
| `name=MO_LI_HUA` | The project name. Write `_` for a space |

Follow these rules, so that the link stays one unbroken text.

- Put commas between the notes, not spaces.
- Write a sharp as `s`: `Fs4`, not `F#4`. A `#` ends the address.
- Write a rest as `0`, not `.`.
- Leave out the bar lines.
- Use only letters, digits and `_` in the device `name` field. Other characters must be percent-encoded.
- Give the link as one Markdown link: a short text such as `[Listen to the score]`, then the full address in parentheses. A chat program can cut a bare address at a comma.

The short form has no `velocity`, `level`, `pan`, `gate` or `techniques` for a track. A note can have its `v` value. For the other fields, put the complete JSON after `#` in the same URL and percent-encode it, as `encodeURIComponent` does in JavaScript. This link holds `{"format":"sizhu-score","version":1,"bpm":90,"tracks":[{"instrument":97,"notes":"D5 E5 F#5 A5 B5 - A5 -","techniques":{"breathVibrato":60}}]}`.

```
https://sizhu.org/s#%7B%22format%22%3A%22sizhu-score%22%2C%22version%22%3A1%2C%22bpm%22%3A90%2C%22tracks%22%3A%5B%7B%22instrument%22%3A97%2C%22notes%22%3A%22D5%20E5%20F%235%20A5%20B5%20-%20A5%20-%22%2C%22techniques%22%3A%7B%22breathVibrato%22%3A60%7D%7D%5D%7D
```

The part after `#` does not go to the server. The browser reads it.

## From a score sheet to a score

1. **Find the phrase.** Read the key, the time signature and the tempo. Select the bars for one phrase that fits in 64 steps.
2. **Select the division.** Find the shortest note. Use the table in [Rhythm](#rhythm). Set `bar`.
3. **Select the instruments.** Use the instrument that the sheet names. For a song sheet without an instrument, select one that fits the piece, for example the dizi (97), the erhu (33) or the guzheng (2).
4. **Write each bar.** Write one token for each step. Count the steps of each bar before you continue.
5. **Set the tempo.** Use the metronome mark. If there is only a tempo word, use about 60 for slow (慢板, adagio), 90 for moderate (中板, moderato) and 132 for fast (快板, allegro).

### Staff notation

- Apply the key signature and the accidentals to each note. An accidental stays to the end of its bar.
- A tied note is one note with more `-` steps. A tie across a bar line continues with `-` in the next bar.
- A slur does not change the tokens. The default `gate` joins the notes.
- Staccato notes: write the note and then `0`, or set a lower `gate` for the track.
- Leave out grace notes and trills, or set a technique such as `trill` or `vibrato` for the track.
- Write repeats in full. A first and second ending need two phrases.

### Jianpu

Jianpu writes the degrees of a major scale as the digits 1 to 7. The line `1=D` at the top gives the pitch of `1`.

| Jianpu | Meaning | Tokens |
|---|---|---|
| `1 2 3 4 5 6 7` | 0, 2, 4, 5, 7, 9 and 11 semitones above the pitch of `1` | With `1=C`: C D E F G A B. With `1=D`: D E F# G A B C# |
| A dot above a digit | One octave higher | `1` with a dot above in `1=C` is C5, if `1` is C4 |
| A dot below a digit | One octave lower | `6` with a dot below in `1=C` is A3, if `1` is C4 |
| `#4`, `b7` | A sharp or a flat before the digit | In `1=C`: F#4, Bb4 |
| `0` | Rest | `0` |
| A digit alone | A quarter note | In `"1/8"` steps: `E4 -` |
| One line below | An eighth note | In `"1/8"` steps: `E4` |
| Two lines below | A sixteenth note | Needs `"1/16"` steps: `E4` |
| `-` after a digit | One more quarter note | In `"1/8"` steps: `- -` |
| A dot after a digit | Half of the note value more | A dotted quarter note in `"1/8"` steps: `E4 - -` |

As a start, write `1` in octave 4, or in the octave below if that is nearer to the real instrument. Then move the full part by an octave if the instrument is higher or lower. A dizi part usually sounds one octave higher than a vocal line.

The example at the top of this page comes from this jianpu line in `1=C`, 4/4: `3 35 61' 1'6 | 5 56 5 - |`. Here each pair of digits without a space has one line below it, and `1'` is `1` with a dot above it.

## What Studio refuses

Studio shows a message that starts with `Invalid score` and names the place, for example `track 1, step 11 (bar 2, step 3): "H4" is not a note` or `track 2, bar 3: 7 steps, expected 8`. The step number counts the tokens of the track from 1, without the bar lines. Correct that place and import the score again.

| Limit | Value |
|---|---|
| Tracks | 1 to 4 |
| Steps in a track | 1 to 64 |
| Notes in one step | 1 to 4 |
| Notes at the same time, all tracks | 8 |
| Tempo | One `bpm` for the phrase, 40 to 240 |
| Phrases in one file | 1 to 64 |
| File size | 1 MiB |

The format has no tempo changes, no swing, no lyrics, no grace notes and no technique changes for one note. It has no mark for a slide between two notes: use the `slide` technique of the instruments that have it.

[Score reader](../web/score.js) · [Tests and examples check](../web/score.cjs) · [Project codec](../web/project.js) · [SZP1 project format, in Chinese](SZP1.md)
