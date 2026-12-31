# 丝竹 SiZhu for the M-VAVE FM-1

[Install firmware](https://sizhu.org/firmware/) · [Studio](https://sizhu.org/studio/) · [Instrument catalog](https://sizhu.org/catalog/)

## Install and transfer projects

1. Stop playback and close other MIDI editors. If you were using a USB disk, set **USB DISK → PORT** to **COMPUTER** (the power-on default). Connect one FM-1 with a USB data cable. Open the installer in desktop Chrome or Edge and allow MIDI and SysEx access. **Save a complete backup before updating.** Single-project exports omit user samples.
2. Choose a firmware version. **Download** saves the selected package. **Install** uses the website copy unless you choose a local file. The installer verifies its size, SHA-256 and product ID. Keep USB and power connected until verification finishes.
3. Check that the device reports the selected version. In Studio, choose **Install** and a slot (A–D). Save any edits before clicking **Load**. Loading replaces the current project and leaves playback stopped.
4. Under **Your FM-1**, click **Play** or **Stop** to control the current project. If those buttons are unavailable, use the PLAY key on the FM-1. Projects set to USB or TRS clock need an external MIDI clock.

**Unknown project format or CHECK SZ ID:** With SZ45 or later, choose the slot yourself and click **Back up & review**. Check that the complete backup downloaded before confirming **Overwrite** for that slot. The original project may require its original firmware to restore. Cancel to keep it. If the checksum fails, refresh the slots before retrying.

[SZP1](SZP1.md) stores a permanent 16-bit [instrument ID](INSTRUMENTS.md) in each project. INST and live MIDI use local instrument slots. Instrument names and playing techniques appear in Simplified Chinese on the FM-1.

### Upload a sample from your computer

1. Stop playback and set **USB DISK → PORT** to **COMPUTER**. Connect by USB in desktop Chrome or Edge and allow MIDI and SysEx access.
2. Open [Studio](https://sizhu.org/studio/) or [Firmware](https://sizhu.org/firmware/). Under **Your FM-1 → User samples**, click the upload arrow beside **1**, **2** or **3**. These correspond to USR1, USR2 and USR3 on the FM-1.
3. Choose or drop a WAV or M4A recording. If the browser cannot decode the file, convert it to PCM WAV. Drag the waveform selection to move it, drag an edge to trim, or enter start and end times in seconds. **Preview** plays the converted clip locally.
4. Enter a name of up to eight printable ASCII characters and set the original pitch. A note in the filename, such as `Flute C5.wav`, sets the initial root. The default is C4.
5. Click **Upload** for an empty slot. For an occupied slot, click **Back up & review** and check the downloaded backup before confirming. The upload replaces every zone in that slot and affects all projects that use it. Keep USB and power connected until verification finishes. An interrupted upload can leave the slot empty.
6. On the FM-1, select the uploaded slot in **SAMPLE**, **SLICE** or **GRAIN**. Uploading leaves the current track assignment unchanged.

Each upload stores one clip of up to seven seconds as mono 22.05 kHz IMA ADPCM. The browser processes the file locally and sends only the converted clip and its settings to the FM-1.

### Play a MIDI file

[Studio](https://sizhu.org/studio/) changes a Standard MIDI File (`.mid`, format 0 or 1) into projects for the FM-1.

1. In Studio, click **Import file** and select the `.mid` file.
2. In the dialog, select a maximum of four tracks. Then set the start bar, the number of projects and the step. Each track gets the nearest SiZhu instrument, and you can change it.
3. Click **Play** to listen. Change the notes if necessary.
4. Connect the FM-1, choose **Install on FM-1** and a slot (A–D).

A project holds 64 steps, so one file gives a maximum of four projects, one for each slot. A step holds four notes. Pitch bend, controllers, and later changes of tempo or time signature are not imported. The [website notes](../web/README.md#midi-import) give the full rules.

### Play from a USB disk on the FM-1

Connect a USB stick, card reader or SSD formatted as FAT32 or exFAT with a Master Boot Record (MBR) partition table. Supply power through an OTG Y cable and charger or a powered hub.

1. Tap **SAVE** until **USB DISK** appears, just after PROJECT. Use **SELECT** to highlight PORT and press **OCT+** to switch to DISK.
2. Turn **SELECT** to browse files and folders. Press **OCT+** to open a folder or play a MIDI file. **OCT−** goes up a folder. Browsing leaves the current file playing. SELECT resumes its configured function when you leave USB DISK.
3. Turn **ALGORITHM** to select a track and **PRESETS** to change its instrument, even during playback. To adjust playing techniques, tap **HOME**. Playback continues when you leave USB DISK.
4. Press **PLAY** to stop, or press **OCT+** on the playing file. Tracks still using the file’s automatic presets return to their original sounds. If you loaded a different preset on a FILE track, that sound stays.

The player uses channel 10 for the percussion kit and assigns the three busiest other channels to instruments using Studio’s selection rules. It plays notes, velocity, sustain and pitch bend. Saves wait until playback stops. Set REPEAT to FILE to repeat the same file or FOLDER to play the next file in that folder.

**Switch between FILE and PATTERN.** On any USB DISK row, use **K1–K4** for tracks 1–4. Turn right for PATTERN or left for FILE. You can set this before playback or change it live.

- **PATTERN** plays the track’s own steps with its own sound. During playback, it starts at step 1 on the next quarter-note beat. The other tracks keep their place.
- **FILE** picks up the MIDI part on the next beat. New notes use the file’s current pitch bend and sustain pedal settings. Each track keeps its assigned channel for the whole file. If the file has fewer parts than tracks, an unassigned FILE track is silent.
- **NEXT BEAT** shows the pending assignments. Restore the previous assignment before the beat to cancel. With an external clock (CLK set to USB or TRS), all tracks stay on FILE. If you started the file with an external clock, restart it after selecting the internal clock to enable live switching.

Set DRUM to OFF before playback to skip channel 10 and let other channels use all the FILE tracks. At power-on all four tracks use FILE, DRUM is ON and REPEAT is OFF.

While any pattern plays with the file, the header shows the file’s tempo and the sequencer follows tempo changes. The project BPM stays unchanged. Tempo controls show `BPM: THE FILE LEADS`. The arpeggiator, delay and LFO sync use the tempo at which the sequencer joined. Recording is disabled while the file leads.

When the file ends, you press PLAY or the disk is removed, the file and patterns stop together. With REPEAT FILE, patterns restart at step 1 on each repeat. Starting or stopping the sequencer elsewhere, such as with GLO + PLAY, the editor or a project load, stops the file.

### Play a WAV or turn it into an instrument

On builds that show **WAV** in the [USB DISK browser](#play-from-a-usb-disk-on-the-fm-1), choose a mono or stereo `.wav` file with **SELECT**. Use 8-, 16- or 24-bit integer PCM at 8–96 kHz. Export floating-point or compressed audio as PCM first.

**Listen to the whole recording.** Press **OCT+** to stream it from the disk. Press **PLAY** or press **OCT+** on the same file to stop. REPEAT FILE plays it again. FOLDER, TRKS and DRUM apply to MIDI files. Starting a WAV stops the current USB MIDI file and vice versa. Listening leaves the sample slots unchanged.

**Import up to seven seconds.** Stop the sequencer, select the destination track with **ALGORITHM**, highlight the WAV and tap **EDIT**. The waveform shows the selected range, initially the first seven seconds or the whole file if shorter.

| Control | On the WAV import screen |
|---|---|
| **SELECT** | Move the selection by one second per step. |
| **K1 / K2** | Adjust the start / end in steps of about 10 ms. Shorten the selection first if it is already seven seconds long. |
| **K3** | Choose USR1, USR2 or USR3. An asterisk marks an occupied slot. |
| **K4** | Choose SAMPLE to play notes, SLICE to trigger detected hits or syllables, or GRAIN to play granular textures. |
| **PRESETS** | Set the recording’s original note for SAMPLE and GRAIN. The default is C4. |
| **EDIT** | Play or stop the selection. |
| **OCT−** | Cancel a replacement or leave the import screen. |
| **OCT+** | Load the clip. For an occupied slot, check the name and press **OCT+** again to replace it. |

**Replacing a slot changes the sound of every project that uses it.** Make a full backup first. Keep power and the disk connected until the screen reports **LOADED**. Import briefly silences the mix and clears the delay tail. The FM-1 stores the selection as mono 22.05 kHz IMA ADPCM and assigns it to the selected track. You can now disconnect the disk and play the keys. Save the project to keep the track assignment.

The three engines share the slots. To reuse the same clip on another track, select the engine and choose its **SET** (SAMPLE) or **SRC** (SLICE and GRAIN). SLICE starts in AUTO. Use the SLICES page to adjust the cuts by hand.

### If a SiZhu project fails to save on SZ48

Keep the FM-1 powered on. On each SiZhu track, check all four **MOD** slots (K1 selects a slot) and **VOICE 3**. If **DST** or **ATDST** shows **INST**, turn K3 to **OFF**. Save the project and retry the backup before updating or powering off. To switch instruments on particular steps, use INST automation or parameter locks.

## Power-on

On the splash screen, a guzheng plays *Huilan* (回澜). Each note lights one letter of SIZHU. A4 and B4 lead up to D5, with a light touch on E5 before D5 rings into HOME. MASTER sets the level. MENU > ANIM OFF turns the sound off together with the LED sweep. After a crash, the sound does not play. Pressing a key or button, turning a control or receiving MIDI input stops it at once. It does not change your project.

## Play from HOME

**SOLO is the default.** All 27 keys play one part. Turn ALGORITHM to select T1–T4. Hold EDIT and turn K2 to change its instrument.

HOME and EDIT keep the selected part’s instrument in view while other parts play. Dim bars in the note strip show the other parts. The percussion kit stays on screen as individual drums light up.

On HOME, K1–K4 are the four playing techniques of the selected part. Their labels change with the instrument. The [technique table](#playing-techniques) lists them.

An instrument from the PRESETS list or from EDIT + K2 arrives ready to play. The parts at power-on and after CLEAR ALL are set the same way.

| Instrument | Voice |
|---|---|
| Bowed strings | LEG, one note at a time, with a short slide between notes (GLIDE 30, TIME) |
| Flutes and reed pipes | LEG, one note at a time |
| Sheng family, plucked strings, yangqin and percussion | POLY |

For chords on a bowed or wind part, set VCE to POLY on the VOICE page. A project and a user preset keep the values saved in them. A MIDI Program Change and the editor load a factory sound as POLY, so written chords stay chords.

### Key pressure

Key pressure is off. The keys sense pressure only coarsely: a held key changes its reading by a small amount, and not in step with the force. Use K2 on HOME for vibrato.

To try it on a part, turn AT on the VOICE 3 page (1 needs the firmest press, 10 the lightest). On most SiZhu instruments, pressing a held key harder adds vibrato (ATDST E6). On the kouxian, the same gesture opens the mouth resonance (K2). On the yangqin and percussion it goes to CUT. Only the 20 keys from F3 to C5 sense pressure, and the hardest held key sets the value for the part. While AT is on for the selected part, the lights of a held key's column can flicker, and the part sends its pressure to MIDI OUT as channel pressure. A new instrument from the list turns it off again.

Hold GLO and tap one of the four keys below. G4 is the ninth white key from the left. The selected key stays lit. Release GLO to save the layout. Positions count all keys, including black keys, from the left. Pitches assume the normal octave and no transposition.

| GLO + | Parts | Key positions and destinations |
|---|---|---|
| G4 | 1 | All 27 play the part selected by ALGORITHM |
| A4 | 2 | 1–14 T1, 15–27 T2 |
| B4 | 3 | 1–9 T1, 10–18 T2, 19–27 T3 |
| C5 | 4 | 1–7 T1 古筝, 8–14 T2 二胡, 15–22 T3 竹笛, 23–27 T4 打击乐 |

The FM-1 recalls the layout at startup even with RESTORE LAST off. Entering SOLO selects the current part. At the next SOLO startup, the last part you selected manually takes precedence over the restored project’s selection. MIDI AUTO SELECT and track changes in split layouts leave that choice alone. Before powering off, stop playback, release the keys and let the sound fade. The device saves the selection once quiet and at least half a second after the last turn of ALGORITHM.

A layout change affects new presses. Key-up uses the original part and chord. Each part keeps its own transpose, scale and voice mode. The normal sequencer page routes to the selected part for editing. Drum grid, name entry, song controls and held layers keep Felucca’s special mappings. All parts share eight sounding voices. When full, released voices are preferred for stealing.

## Clear a track’s sequence

Stop SONG playback before editing. Turn **ALGORITHM** to select the track. Hold **REC** and tap **F3** (the leftmost white key). This immediately clears that track’s steps and automation and releases its latched arpeggio. The instrument and other tracks stay in place. Hold **SAVE** to undo the last clear. To clear several tracks, repeat for each one.

## Arrange saved patterns in SONG

Tap **GLO** to open **SONG**. A song chains up to 16 sections. Each track can play its own pattern from a different saved project slot A–D. The steps, timing and automation come from that slot. The instruments are the ones you have selected now.

1. Turn **K1 (SEC)** to **+ ADD**. Turn **K3** once to create a section. The first starts with all tracks on A. Later sections copy the previous section.
2. Use **K2 (TRACK)** to choose T1–T4 and **K3 (PAT)** to choose A–D or **–** for silence. The white keys A3, B3, C4 and D4 also select slots A–D. Repeat for each track.
3. Set **K4 (REPS)** to 1–16. The first track assigned a pattern sets the loop length. If all four tracks are silent, each repeat lasts one bar of 4/4.
4. Press **PLAY** on SONG to start from the first section. All tracks restart at step 1 when a new section begins. Playback stops after the last section. Press PLAY again to stop early.

For example, start with **A – – –** for two repeats, then **A A B –** for four. T1 keeps using its pattern from A, T2 joins from A and T3 joins from B. T4 stays silent.

If a USB MIDI file is playing, the first press of PLAY stops it. Press PLAY again on SONG to start the arrangement. To play individual patterns alongside the file, use [USB DISK](#play-from-a-usb-disk-on-the-fm-1).

## Play the percussion kit

With the factory sounds, select T4 in SOLO to play all 12 sounds. On another part, choose 打击乐组 (MIN KIT, INST 03, ID 248). Each octave repeats the same fixed-pitch sounds.

| Key | Sound | Key | Sound |
|---|---|---|---|
| C | 大鼓 Large drum | F♯ | 南梆子 Nanbangzi |
| C♯ | 板鼓 Bangu | G | 排鼓 Paigu |
| D | 木鱼 Wooden fish | G♯ | 小锣 Small gong |
| D♯ | 大锣 Large gong | A | 手鼓 Hand drum |
| E | 钹 Cymbals | A♯ | 碰铃 Paired bells |
| F | 堂鼓 Tanggu | B | 编钟 Bronze bells |

In the four-part layout, the last five keys (D♯5–G5) play 大锣, 钹, 堂鼓, 南梆子 and 排鼓 on T4. Transpose and scale snapping can change which sound a key triggers. For a pitched drum line, select an individual drum.

## Set the space

Tap FX for the SPACE page. It is the first page of FX: after power-on, one tap opens it. K1–K4 set the space for all four parts. Tap HOME to go back: K1–K4 are the playing techniques again, and the space stays as you set it.

| Control | Range | Function |
|---|---|---|
| K1 SPACE | OFF to 100 % | The quantity of reverb. It sets the reverb send (REV) of all four parts to the same value. |
| K2 SIZE | ROOM, HALL, TEMPLE | One sweep from a small room to a long, dark hall. The tail becomes longer at each step, from 0.6 s to more than 6 s. |
| K3 ECHO | OFF to 100 % | Repeats of each note. It sets the delay send (DLY) of all four parts to the same value and sets the feedback of the delay. |
| K4 SHIM | OFF to 100 % | SHIMMER, a copy of the sound one octave higher. Up to 50 % the copy becomes louder. Above 50 % the copy also feeds back and climbs higher. |

The picture on the page shows the result. The bar at the left is the note. The hatched tail is the reverb. The solid bars are the echoes. The dots are the shimmer.

- **One value for all parts.** SPACE and ECHO show the highest send of the four parts. One turn replaces a balance that you set on the FX page.
- **Shared with the effect pages.** SIZE sets TYPE, SIZE and DAMP of the REVERB page. ECHO sets FDBK of the DLY page, and TIME, COLR and MIX stay. Edits on those pages update the SPACE controls. A SPRING reverb stays until you turn SIZE.
- **ROOM to HALL.** At the change from ROOM to HALL (25 %), the tail is longer but the reverb is approximately 4 dB quieter.
- **Instrument changes.** An instrument from the PRESETS list or from EDIT + K2 keeps the reverb and delay sends of its part. A MIDI Program Change and the editor load the factory sends (REV 15, DLY 0).
- **Storage.** A project saves SPACE, SIZE and ECHO. SHIMMER is not saved. It is off at power-on and stays as you set it until power-off, also when you load a project.
- **SHIMMER and the FX hold layer.** SHIMMER uses the OCT UP effect of the layer. While SHIMMER is on, the direct sound is as much as 5 dB quieter, and a part with SLICER in STUT mode plays without its repeats. A held REPEAT, REVERSE, TAPE, FREEZE, OCT UP or OCT DN replaces SHIMMER until you release it. The MENU does not stop SHIMMER.
- **Automation.** While AUTOMATION records, the selected part records the moves of SPACE and ECHO. The other parts take the value without a record. At stop, the send of the selected part goes back to its value from before the recording, and the other parts keep the new value. The feedback that ECHO sets is not recorded. A held step on the SEQ page does not lock the SPACE controls.
- **More FX pages.** Tap FX again for FX, SLICER, INSERT, INSERT 2, DLY, REVERB and CHORUS, then SPACE again. If you go to a different button and come back, FX opens the FX page that you used last.

A large space makes tremolo and other fast techniques less clear. For a clear tremolo, turn SPACE or SHIMMER down.

## Shape a sound

1. Turn ALGORITHM to choose T1–T4. Hold EDIT and tap E5 (14th white key) for SIZHU. Its cell on the screen reads SZ. F5 and G5 are INIT and CLEAN dialogs. While holding EDIT, turn K2 to browse the 54 instrument sounds. The PRESETS browser lists their factory presets under the SZ tag. For a SiZhu factory preset, the bottom line of the screen shows the instrument name without the engine name. Use LIST ALL if a category or favourites filter hides it. SiZhu factory favourites have no dedicated storage. Save edited sounds as user presets or projects.
2. Tap EDIT to reach BODY and PLAY. On BODY, K1–K4 control INST, POS, TONE and RING. POS, TONE and RING are on the BODY page only, not on HOME. POS shifts the noise band and harmonic balance or the relative strike weights. TONE sets harmonic brightness. RING lengthens resonances or raises the sustained portion of a wind or bow. ENV release separately controls damping at key-up.
3. See the technique table below for the instrument-specific PLAY controls.
4. GLO + K1–K4 set part levels. The first four black keys with GLO toggle mutes. Use the existing FX, sequencer, motion and modulation pages. Default MIDI IN CH1–4 addresses T1–T4 independently of splits. CC74 moves TONE, CC64 sustains, and pitch bend, CC1 and pressure use Felucca’s expression and modulation paths. Use the matrix to assign expression. MIN KIT has fixed base pitches. The existing DRUM engine retains its own grid and GM kit. ADPCM is enabled and can be costly at high polyphony. DIGITAL remains available via upstream FM6 conversion.

For background sound, select a scene in MENU → AUDIO → AMBIENCE. Set AMBIENT LVL to low, medium or high.

MENU → TUNING holds the tuning of the project. TUNE moves all parts by −50 to +50 cents. TEMPERAMENT selects EQUAL, PYTHAG (五度相生律, pure 3:2 fifths) or JUST (纯律, 5-limit ratios). TONIC selects the note from which the intervals are counted. The percussion set, DRUM and SLICE keep their sounds. SIZHU, FM6, PHYS, TRIO, VOICE and PHASE follow the temperament to 0.25 cent. LOFI, SAMPLE, GRAIN, WHEEL and ADPCM move in steps of about 6 cents, as they do for TUNE, and take the nearest step. The values are saved with the project. Firmware SZ48 and earlier cannot load a project that uses PYTHAG or JUST.

## Playing techniques

K1–K4 on HOME are the four PLAY controls. From HOME, tap EDIT twice for the PLAY page with the same four. The four labels below come from the firmware’s PLAY descriptors. Operational labels stay in English. The MIDI editor uses ASCII names. INST numbers in this table start at 00. The device list starts at 1.

* For 古筝, try holding a note with K1 near 70% for 摇指. Add K4 for 泛音 or raise K3 before a new note for 刮奏.
* On 竹笛, K4 笛型 blends 梆笛 at 0% through to 曲笛 at 100%. On 阮, K4 琴型 blends 中阮 at 0% through to 大阮 at 100%.
* For 巴乌, keep K2 low and raise K4 to hear a trill. Set K3 before a fresh press to hear the slide.
* For 口弦 (jaw harp), pluck D2 with K1 around 70% and K4 near zero. While it rings, sweep K2 for the lower resonance and K3 for a higher whistle. Raise K4 to damp the reed between strokes.
* Changing INST directly selects another instrument while keeping the current control values, voice mode and pressure settings. Load the instrument’s factory preset to restore its starting values.

<!-- PLAY TABLE -->
| ID | INST | Instrument | K1 | K2 | K3 | K4 | Listening cue |
|---|---|---|---|---|---|---|---|
| 2 | 00 | 古筝 Guzheng | 摇指 | 揉弦 | 刮奏 | 泛音 | Compare the pick’s first click, the ringing strings and the pitch bend after a pluck. |
| 33 | 01 | 二胡 Erhu | 颤弓 | 揉弦 | 弓压 | 滑音 | Use the same melody to compare bow pressure, the start of vibrato and slides. |
| 97 | 02 | 竹笛 Dizi | 吐音 | 气震音 | 花舌 | 笛型 | Turn 笛型 from 梆笛 at 0% to 曲笛 at 100%. These links feature dizi playing. Open the 曲笛 control below for more. |
| 248 | 03 | 打击乐组 Percussion kit | 滚奏 | 击点 | 击力 | 止音 | Play C through B in SOLO for all 12 sounds. The same sounds repeat each octave. |
| 1 | 04 | 古琴 Guqin | 滑音 | 吟猱 | 按弦 | 泛音 | Compare a low open string with a stopped note as the finger moves on the string. |
| 12 | 05 | 琵琶 Pipa | 轮指 | 揉弦 | 绞弦 | 扫弦 | Listen for the dry nail attack and how quickly the string quiets between strokes. |
| 16 | 06 | 阮 Ruan | 轮指 | 揉弦 | 闷音 | 琴型 | Turn 琴型 from 中阮 at 0% to 大阮 at 100%. These links feature 中阮. Open 大阮 below for its references. |
| 15 | 07 | 柳琴 Liuqin | 轮指 | 揉弦 | 闷音 | 扫弦 | Check how much of the bright upper register comes from the initial pick stroke. |
| 22 | 08 | 三弦 Sanxian | 滚奏 | 揉弦 | 弹挑 | 滑音 | Compare the sharp pluck, the skin’s resonance and the buzz on sliding notes. |
| 19 | 09 | 月琴 Yueqin | 轮指 | 揉弦 | 拨弦 | 滑音 | Listen to how much space each short, bright stroke leaves before the next. |
| 9 | 10 | 箜篌 Konghou | 滚奏 | 揉弦 | 拨弦 | 泛音 | Trace the overlapping tails of a rolled chord and the weight of the bass strings. |
| 95 | 11 | 扬琴 Yangqin | 轮音 | 颤竹 | 反竹 | 止音 | Separate the bamboo hammer strike from the shimmer of the paired strings. |
| 151 | 12 | 编钟 Bronze bells | 滚奏 | 击点 | 击力 | 止音 | Follow the low ring beneath each metallic strike as upper tones fade. |
| 160 | 13 | 编磬 Stone chimes | 滚奏 | 击点 | 击力 | 止音 | Compare the dry stone impact and the shorter ring with the bronze bells in 12. |
| 34 | 14 | 高胡 Gaohu | 颤弓 | 揉弦 | 弓压 | 滑音 | Compare the high singing tone with the erhu, especially at the start of a bow. |
| 37 | 15 | 中胡 Zhonghu | 颤弓 | 揉弦 | 弓压 | 滑音 | Listen for the lower, grainier bowed tone as a long note grows louder. |
| 39 | 16 | 板胡 Banhu | 颤弓 | 揉弦 | 弓压 | 滑音 | Check the bright edge of each bow change in both high and middle registers. |
| 42 | 17 | 京胡 Jinghu | 颤弓 | 揉弦 | 弓压 | 滑音 | Follow the narrow, penetrating tone through quick opera ornaments. |
| 109 | 18 | 洞箫 Dongxiao | 吐音 | 气震音 | 气声 | 滑音 | Compare the hiss at the lip with the low, steady pitch at the center of a note. |
| 101 | 19 | 侗笛 Dongdi | 吐音 | 气震音 | 花舌 | 滑音 | Listen for a light high note with a pronounced second harmonic. |
| 115 | 20 | 埙 Xun | 吐音 | 气震音 | 气声 | 滑音 | Listen for the hollow pitch that emerges from a soft breath and recedes into air. |
| 110 | 21 | 排箫 Paixiao | 吐音 | 气震音 | 气声 | 震音 | Compare the small burst of air that begins each pipe as the melody changes pitch. |
| 117 | 22 | 笙 Sheng | 吐音 | 气震音 | 气声 | 和音 | Listen for the reed response as individual notes join and leave a sustained chord. |
| 129 | 23 | 唢呐 Suona | 吐音 | 气震音 | 花舌 | 滑音 | Compare the force of the first reed attack and the bright overtones at full volume. |
| 136 | 24 | 管子 Guanzi | 吐音 | 气震音 | 花舌 | 滑音 | Listen for the low reed growl and how the tone opens as the player bends upward. |
| 127 | 25 | 葫芦丝 Hulusi | 吐音 | 气震音 | 副管 | 颤音 | Follow the soft melodic reed and listen separately for any steady drone below it. |
| 128 | 26 | 巴乌 Bawu | 吐音 | 气震音 | 滑音 | 颤音 | Listen for the soft start and the steady nasal reed tone before adding a trill with K4. |
| 162 | 27 | 大鼓 Large drum | 滚奏 | 鼓边 | 击力 | 止音 | Separate the stick impact from the low thump and the pitch drop as it fades. |
| 166 | 28 | 板鼓 Bangu | 滚奏 | 鼓边 | 击力 | 止音 | Check the high, tight crack against the softer strokes in a rapid pattern. |
| 225 | 29 | 木鱼 Wooden fish | 滚奏 | 击点 | 击力 | 止音 | Compare the pitch and length of the hollow knock across several block sizes. |
| 190 | 30 | 大锣 Large gong | 滚奏 | 击点 | 击力 | 止音 | Trace the pitch after the strike. Use the opera patterns to check the decay in context. |
| 210 | 31 | 钹 Cymbals | 滚奏 | 击点 | 击力 | 止音 | Compare the first clash, the spreading metallic wash and the effect of damping. |
| 8 | 32 | 独弦琴 Duxianqin | 滑音 | 揉弦 | 拨弦 | 泛音 | A sustained single string with a prominent second harmonic. Try a pitch bend on a held note. |
| 26 | 33 | 低音热瓦普 Bass rawap | 滚奏 | 揉弦 | 拨弦 | 滑音 | A deep pluck with a bright, short edge. The source is 低音热瓦普. The videos cover the wider rawap family. |
| 138 | 34 | 小筚篥 Small bili | 吐音 | 气震音 | 气声 | 滑音 | A high reed sound with a strong central pitch and a nasal edge. The videos include related bili and guanzi performances. |
| 121 | 35 | 低音笙 Bass sheng | 吐音 | 气震音 | 气声 | 和音 | Compare the slower reed attack and low register with 笙. Turn K4 to add a fifth. |
| 156 | 36 | 碰铃 Paired bells | 滚奏 | 击点 | 击力 | 止音 | A bright metal contact followed by a much thinner, high ring. Try the upper register. |
| 226 | 37 | 南梆子 Nanbangzi | 滚奏 | 击点 | 击力 | 止音 | A short wooden click with a harder edge than 木鱼. The videos cover woodblocks and opera percussion. |
| 167 | 38 | 排鼓 Paigu | 滚奏 | 鼓边 | 击力 | 止音 | Play a run across the keyboard for a line of tuned drums. The source is 五音排鼓. |
| 47 | 39 | 马头琴 Morin khuur | 颤弓 | 揉弦 | 弓压 | 泛音 | Listen to the coarse bow texture over the low, resonant pitch as the bow changes. |
| 43 | 40 | 坠胡 Zhuihu | 颤弓 | 揉弦 | 弓压 | 滑音 | Check the voice-like bends and the rough leading edge of short bowed notes. |
| 123 | 41 | 芦笙 Lusheng | 吐音 | 气震音 | 气声 | 和音 | Compare the reed pulse of a solo with the layered rhythm of the dance recordings. |
| 163 | 42 | 堂鼓 Tanggu | 滚奏 | 鼓边 | 击力 | 止音 | Compare the compact drumhead ring with the lower, longer resonance in slot 27. |
| 191 | 43 | 小锣 Small gong | 滚奏 | 击点 | 击力 | 止音 | Listen for the pitch rising after each light tap. Compare it with the large gong in 30. |
| 169 | 44 | 手鼓 Hand drum | 滚奏 | 鼓边 | 击力 | 止音 | A tight hand strike with a resonant skin. The videos focus on Xinjiang frame drum playing. |
| 206 | 45 | 云锣 Yunluo | 滚奏 | 击点 | 击力 | 止音 | A clear pitch from each small gong, with a short, mellow ring. Play a melody in the upper register. |
| 38 | 46 | 大胡 Dahu | 颤弓 | 揉弦 | 弓压 | 滑音 | Compare the broad low register with 中胡. Listen for the body resonance under long bows. |
| 25 | 47 | 民间热瓦普 Folk rawap | 滚奏 | 揉弦 | 拨弦 | 滑音 | A bright, dry pluck on a skin soundboard. The source is 民间热瓦普. Compare it with the bass rawap in slot 33. |
| 45 | 48 | 椰胡 Yehu | 颤弓 | 揉弦 | 弓压 | 滑音 | A soft, hollow tone from the coconut shell body. Compare the upper notes with 高胡. |
| 91 | 49 | 二弦 Erxian | 颤弓 | 揉弦 | 弓压 | 滑音 | Listen for the bright nasal edge above a weak fundamental. Compare it with 京胡. |
| 211 | 50 | 小钹 Small cymbals | 滚奏 | 击点 | 击力 | 止音 | Compare the higher pitch and thinner wash with the cymbals in slot 31. |
| 120 | 51 | 中音笙 Alto sheng | 吐音 | 气震音 | 气声 | 和音 | Compare the round middle register with 笙 and 低音笙. Turn K4 to add a fifth. |
| 249 | 52 | 口弦 Kouxian | 拨力 | 口型 | 舌位 | 阻尼 | Pluck D2 and hold it. Move K2 and K3 to sing two bands of harmonics above the same reed. Raise K4 to mute the tail. |
| 250 | 53 | 呼麦 Khoomei | 喉压 | 泛音 | 口型 | 低音 | Hold D3 and move K2 slowly to sing a melody over the drone. Raise K3 to focus the whistle and K4 to mix in the octave below. |
<!-- END PLAY TABLE -->

## Build from the included source

Follow the [build instructions](../src/BUILDING.md) to set up the SDK and toolchain. From the repository root, run the following commands.

```sh
make firmware
sh src/tests/sizhu.sh
```

Look for the `.fwsc` package in the release directory under `src/build/`. The tests write one WAV file per INST (`00.wav` to `51.wav`) to `src/build/audio/`. Building and testing leave the connected device unchanged. See the [simulator guide](../web/README.md) to test the firmware in a browser.

## Hardware checks

Simulator, host storage and simulated MIDI tests do not verify physical USB timing, audio output or power-cycle behavior on a real FM-1. SHIMMER on the SPACE page keeps the effects of the FX hold layer in operation all the time: its processor load with eight voices and a long reverb has no test on a real FM-1.
