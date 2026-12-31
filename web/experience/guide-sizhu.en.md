## Start playing and choose an instrument

At startup a guzheng plays as the letters of SIZHU light up. Touch a control to take over. MASTER sets the overall volume. On the device, turning ANIM off also disables the welcome sound and lights.

1. Press **HOME**. In SOLO, all 27 keys play the current part.
2. Use **ALGORITHM** to select T1–T4. Hold **EDIT** and turn **K2** to change instruments, or browse with **PRESETS**.
3. Hold a note and turn **K1–K4**. In HOME and EDIT the display follows your selected instrument. Thin dark lines show the other parts.

Bowed instruments default to legato with a short glide. Most winds play one note at a time. For chords, choose **VOICE → VCE → POLY**. Sheng, plucked strings, yangqin and percussion already support multiple notes.

## Four technique knobs and 54 sounds

Turn K1–K4 on HOME or tap EDIT twice from HOME to reach PLAY. Each instrument maps these knobs to a different set of techniques. Select any name below to try it in the simulator.

- **Guzheng** — Hold a note and raise K1 to about 70% for tremolo. Add K4 for harmonics. Raise K3 before the next note for a sweep.
- **Erhu** — Sustain a note. Use K1 for bow tremolo and K2 for vibrato. Play two notes legato and adjust K4 to hear the slide.
- **Dizi** — K3 controls flutter tonguing. Sweep K4 from the bright bangdi to the mellower qudi.

[Watch the seven demonstrations](#sim-demo) to see keys and knobs in action. Pause at any point to try a gesture yourself.

<!-- TECHNIQUES -->

## Keyboard zones, octaves and percussion

Hold **GLO**, tap a white key and release GLO. At the default octave G4 is the ninth white key from the left. The ranges below count **both white and black keys** from the left. OCT− and OCT+ shift the octave.

| Combination | Zones | Keys |
| --- | --- | --- |
| GLO + G4 | Solo | All 27 keys play the part selected with ALGORITHM |
| GLO + A4 | Two | T1 1–14, T2 15–27 |
| GLO + B4 | Three | T1 1–9, T2 10–18, T3 19–27 |
| GLO + C5 | Four | T1 1–7, T2 8–14, T3 15–22, T4 23–27 |

Held notes finish on their original parts. New notes follow the new zones. Eight voices are shared across the parts. Hold GLO and turn K1–K4 for individual levels. Hold GLO and tap one of the first four black keys to mute or unmute a part.

**Percussion** — With the default kit, switch to SOLO and select T4 to reach all twelve sounds. The mapping repeats every octave. In four zones, T4 has only five keys for large gong, cymbals, tanggu, nanbangzi and paigu.

| Key | Sound | Key | Sound |
| --- | --- | --- | --- |
| C | Large drum | F♯ | Nanbangzi |
| C♯ | Bangu | G | Paigu |
| D | Woodblock | G♯ | Small gong |
| D♯ | Large gong | A | Hand drum |
| E | Cymbals | A♯ | Paired bells |
| F | Tanggu | B | Bronze bells |

**Aftertouch** is off initially. On VOICE 3 set AT from 1 (firm) to 10 (sensitive). Only the 20 keys from F3 to C5 sense pressure. The strongest press on the current part controls vibrato on most instruments, mouth resonance on jaw harp, or cutoff on yangqin and percussion.

## Record, play and clear a phrase

The initial project has no notes. Play the keys directly for sound or record a phrase for the sequencer.

1. Press **HOME** and choose a part with ALGORITHM. Tap **REC** once and play after recording begins. Holding REC activates other functions.
2. Tap REC again to end recording. Press **PLAY** to stop, then again to play from the beginning. An external USB or TRS clock needs a clock signal.
3. Choose another part to overdub. **SEQ** shows steps and **ARP** opens the arpeggiator.
4. To clear one track, stop arrangement playback, select the part, hold **REC** and tap the leftmost white key **F3**. This clears the steps and automation immediately. The instrument and other tracks remain. Hold **SAVE** to undo the last clear.

## Projects and arrangement

Stop playback and press **SAVE** for PROJECT. Check the operation and slot A–D before confirming. Loading replaces the current project, so save edits first. To work on a phrase on your computer, open [Compose](#studio).

Tap **GLO** for SONG. Arrange up to 16 sections. Each track can use steps, timing and automation from a different slot while keeping the current instruments.

1. Turn **K1** to + ADD and turn **K3** once. The first section takes all tracks from A. Each new section copies the previous one.
2. **K2** selects T1–T4. **K3** selects A–D or a dash for silence. The white keys A3, B3, C4 and D4 also select slots.
3. Set **K4** for 1–16 repeats. The first active track sets the loop length. A fully muted section lasts one bar of 4/4 per repeat.
4. Press **PLAY** on this page to start at section one. Every section restarts all tracks from step one. Playback stops after the last section or when you press PLAY.

Try repeating track one of A twice, then use A, A and B on the first three tracks for four repeats. Stop any USB MIDI playback with PLAY first.

## Space, tone and tuning

Tap **FX** to open SPACE. The four knobs affect all parts. Press HOME to return with the effects active.

| Knob | Control | Result |
| --- | --- | --- |
| K1 | SPACE | Reverb send on all tracks |
| K2 | SIZE | Longer tails from ROOM to HALL to TEMPLE |
| K3 | ECHO | Delay level and feedback |
| K4 | SHIM | Adds an upper octave with feedback above halfway |

SPACE and ECHO replace individual send amounts. Projects save the first three settings. SHIM starts off. Changing an instrument with PRESETS or EDIT + K2 keeps its effects sends. Choose a scene under MENU → AUDIO → AMBIENCE, then set AMBIENT LVL.

**Tone** — On BODY, POS changes excitation position and harmonic balance. TONE adjusts brightness and RING changes resonance and sustain. ENV controls the envelope, LFO sets periodic modulation and SCL selects the scale.

**Tuning** — Under MENU → TUNING, TUNE adjusts pitch by up to 50 cents either way. TEMPERAMENT selects equal, Pythagorean or just tuning. TONIC sets the reference. Percussion kits, DRUM and SLICE keep their original pitches.

## MIDI, USB playback and samples

**Import MIDI** — Open a format 0 or 1 MIDI file in Compose. Select up to four tracks, the starting measure, number of projects and step duration. Preview the result. Each project has 64 steps and up to four notes per step. An import can create up to four projects. Pitch bend, controllers and later tempo or meter changes are omitted.

**USB disk** — Use a powered USB hub or OTG Y cable and an MBR disk formatted as FAT32 or exFAT. Press SAVE until USB DISK appears. Select PORT with SELECT and switch to DISK with OCT+. Turn SELECT to browse. OCT+ opens a folder or plays a file, OCT− goes up, and PLAY stops. Return PORT to COMPUTER before reconnecting the web tools.

During MIDI playback, ALGORITHM selects a track, PRESETS changes instrument and HOME returns to techniques. The four USB DISK knobs switch between FILE and PATTERN on the next beat. Channel 10 is percussion. Use FILE with an external clock.

**Samples** — Open the device tool under [Install](#install) on a computer. Use the upload control for USR1–USR3 under My FM-1. Import a WAV or a browser-supported M4A, trim to seven seconds or less, set pitch and name, then preview. Files become mono 22.05 kHz IMA ADPCM. Back up first because replacing a slot affects every project that uses it.

On devices that support WAV, use mono or stereo 8–96 kHz integer PCM at 8, 16 or 24 bits. OCT+ previews. Stop the sequencer, choose the target track and press EDIT to trim. SELECT moves the selection. K1 and K2 fine-tune its ends, K3 chooses the slot and K4 chooses SAMPLE, SLICE or GRAIN. EDIT previews, OCT− cancels and OCT+ imports.

## Installation, backup and troubleshooting

[Make a full backup](#install) before updating, switching firmware or overwriting slots. Connect just one FM-1 using desktop Chrome or Edge, stop playback and close other MIDI editors. Allow MIDI and SysEx. Verify the product and version. Keep power and USB connected until the device reconnects.

**Missing project** — Project exports exclude user samples. Projects from other firmware cannot be read directly. For CHECK SZ ID or an unknown format, make a full backup and check the version and slot.

**Keys light up but there is no sound** — Try a white key. Check MASTER, track volume and mute. If the keys sound but PLAY is silent, check for an empty sequence or slot, or a missing external clock.

**MIDI control** — Channels 1–4 address T1–T4 independently of keyboard zones. CC74 changes TONE and CC64 controls sustain. Check that the sending channel matches the part.
