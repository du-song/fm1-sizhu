# SMK-37 Elite engineering target

This experimental native application is for board bring-up only. No device has been validated. **Do not flash the raw image or use the FM-1 updater on an Elite.** The default FM-1 application, loader and package targets are separate.

## Build and check

Use the normal [development dependencies](src/BUILDING.md) and set `JIELI_TOOLCHAIN` to the JieLi toolchain root. From the repository root run

```sh
make test-smk37
make smk37-elite
```

The application is `src/build/smk37-elite/sizhu.bin`. This target checks the link, memory budget, register accesses and absence of storage driver functions. It produces no loader, release package or installer. It uses the existing FM-1 application size ceiling as a conservative build check. The stock Elite boot layout is still unverified.

## Controls

| Elite | SiZhu |
| --- | --- |
| Middle 27 keys, F3 through G5 | Existing performance and layer controls with strike velocity |
| Five keys at each end | Extend the pitch map of the nearest split part. Single notes only, suppressed in grids and layers |
| 16 pads | White keys with the low row first. Step grids start on the top row |
| K1, K2, K3, K4 | Master, Select, Algorithm, Presets |
| K5 through K8 | Technique knobs 1 through 4 |
| Faders 1 through 4 | Part levels with pickup at the current value |
| Wheels | Pitch bend and CC1 for the selected part |
| FX, Scale, Chord, Note Repeat, Para, Globe | FX, SCL, ENV, LFO, EDIT, GLO |
| Patch, BT, Arp, Seq, Seq Play, Seq Rec, octave pair | Home, Save, Arp, Seq, Play, Rec, octave pair |

The bank buttons, arrows, pedal, FM-1 aftertouch and TRS input are inactive. PH8 is a key return. The scanner uses default velocity curves and starts at reduced volume. USB device MIDI and audio are compiled in. The application disables flash storage, sample imports, OTA, USB host, serial console and the second core. Treat settings and projects as temporary.

## Before device testing

1. Identify the exact Elite revision and verify a complete backup and independent recovery route. Confirm its boot and flash layout including update metadata, pairing, factory trim, stock mappings and identity. Keep all writes disabled.
2. Validate the screen and RGB pads sharing SPI1, scan timing, dual contacts, wheel polarity, pickup, button assignments and octave-pair recovery on hardware. Check quiet audio start, DMA underruns and USB enumeration.
3. Require separate Elite identities, model checks on install and resume, and tested rollback before releasing an installer. Exercise cross-app storage ownership and interrupted writes before enabling persistence.

The board transport and wheel handling adapt [M. Geisler’s Felucca port](https://github.com/genkigenki/Felucca/tree/b67312cd25bd01b097ed69388b83e86bd8449365). See [credits](src/CREDITS.md) for provenance.
