Return one clickable Markdown link per phrase, in score order. Preserve the written key, meter, tempo and parts. Ask about unreadable passages before transcribing. Check the duration of each part and split at phrase boundaries to fit 1–4 tracks and 64 steps per track.

Use `https://sizhu.org/s?t=TITLE&i=IDS#SCORE`. Replace all three placeholders.

- Before `#`, `t` is the public piece title, up to 48 characters. Percent-encode its UTF-8 bytes once, using `%20` for spaces. Preserve the original script. Leave out `title=` in compact scores.
- `i` lists up to four numeric instrument IDs from the table below, separated by commas. Use track order, lead first, without duplicates. Do not invent IDs for engine tracks.
- After `#`, put the playable score. In compact form, each `t=ID:notes` here is a **track**. Keep its instrument ID even when listed in `i`. The browser uses the fragment for playback. The query alone cannot play a score.
- Only the title and instrument IDs belong in the public query. Keep all notes, tempo, techniques, source information and other score data after `#`. If either preview field is unavailable, too long or private, use `https://sizhu.org/s#SCORE` instead.

For example, here is the compact form of the score above.
