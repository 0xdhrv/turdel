# Changelog

Changes to the `turdel-sounds` npm package. The website is released on its own and has no versions.

## Unreleased

- A radio station that everyone hears at the same time: `turdel radio gmt`, or "Radio station: GMT" in Ctrl+P. The song, its time signature and the place in it follow from the time in GMT, so two terminals play the same bar at the same moment. It uses only synths and never needs a network. New songs begin every three minutes, in 4/4, 3/4, 6/8, 5/4 and 7/8 by turns.

## 0.3.0 (2026-12-24)

- Fourteen more backdrops: `belt`, `dough`, `sugar`, `pretzel`, `pie`, `waffle`, `coffee`, `candles`, `whisk`, `honeycomb`, `donuts`, `macarons`, `gingerbread` and `bundt`. F8 goes through them all.
- The `sprinkles` backdrop throws low notes left and high notes right however a pattern names them. It used to do so only for note numbers, not for names such as `c3`.

## 0.2.1 (2026-12-23)

- A soundfont recording that cannot be decoded, such as `gm_vibraphone` from note 86 up, no longer ends turdel. It names the sound and plays the other notes.

## 0.2.0 (2026-12-23)

- Radio: Alt+R in the playground, or `turdel radio`, plays one new song after another until you stop it. It writes them itself, in eight styles: jazz, bossa nova, lo-fi, deep house, disco, dub, synthwave and ambient. Each is crossfaded into the next while the tempo glides from one to the other.
- Radio stations: everything, one style, or the examples and your own patterns. Alt+J goes on to the next song, and any song can be kept as a pattern.
- The radio's songs are mastered: clearer, wider and as loud as streamed music, without clipping. Exports of them are too. A `// @mastered` line in a pattern's comments does the same for your own; without it a pattern sounds as it does on strudel.cc.
- `turdel radio` shows the moving picture with the name of the song. `--plain` only names the songs.
- WAV export: a kick that ducks other sounds on the very first beat no longer reports an error, and that beat is ducked, too.

## 0.1.1 (2026-12-22)

- On Linux without PipeWire or ALSA, turdel says which package to install. The playground used to close without a word.
- Any other failure to start the playground is shown, too.

## 0.1.0 (2026-12-22)

The first version: the playground, `play`, `render`, `link`, `list`, `import`, `backup` and `osc`.
