# Guide

Everything turdel does. For what it is and how to install it, see the [README](../README.md).

![The playground: code on the left, the playing pattern as a rolled-up strudel behind it](playground.png)

## Keys

| Key | |
| --- | --- |
| Ctrl+S | save and play, or update what is playing |
| Ctrl+Enter, Alt+Enter, Ctrl+R | play without saving to a file you opened |
| Ctrl+T | play or stop |
| Ctrl+C | copy the selection; without one, stop; when stopped, quit |
| Ctrl+. or Alt+. | stop, as on strudel.cc, where the terminal can send it |
| Ctrl+P | every command, searchable |
| Ctrl+O | patterns: open, new, copy, rename, delete |
| Ctrl+B | sounds: search, hear, insert |
| Ctrl+G | reference: 568 functions with examples |
| Ctrl+K | explain the word under the cursor; hovering works too, and so does F1. While the radio is on: change the station |
| F10 | sliders: all of them in one place |
| Alt+T | tracks: mute and solo |
| Alt+G | go to a part of the code |
| Alt+V | versions: go back to one you played |
| Alt+R | radio: play on by itself |
| Alt+J | radio: next song |
| F12 | hide the code, leave the picture |
| Alt+= / Alt+- | nudge the number or slider under the cursor |
| Ctrl+Space | suggestions |
| Ctrl+F | find |
| Ctrl+D | also select the next match |
| Ctrl+/ | comment |
| Ctrl+E | export to WAV |
| F7 | themes: try them with the arrow keys |
| F8, F9 | next backdrop, next pixel style |
| F4, F6 | console, settings |
| Ctrl+Q | quit |

Many terminals cannot send Ctrl+Enter or Ctrl+. at all. Ctrl+S, Ctrl+T and Ctrl+C work in all of them. On a Mac, most Alt keys need the terminal's Option-as-Meta setting. With Emacs keys, Ctrl+T swaps letters, so stop with Ctrl+C.

On a Mac with a US keyboard, Alt+T, Alt+G, Alt+V, Alt+R, Alt+J and Alt+. also work without that setting. Everything here is in Ctrl+P, too.

Sliders in the code can be dragged with the mouse, and so can the scrollbar at the left edge. Vim and Emacs keys are in the settings. In Vim, `:w` plays and `:q` stops, as on strudel.cc.

## Playing with what is there

**Sliders (F10)** lists every `slider()` in the code, named after what it does. The arrow keys move one, with Shift in big steps, `0` puts it back to where it was when you last played, and the mouse drags it.

**Tracks (Alt+T)** lists the labelled lines, such as `bass: note("c2")` or `$: s("bd*4")`, and lights each up as it sounds. `m` or a digit mutes, `s` plays only that one, `a` turns all back on. This writes Strudel's own `_bass:` and `Sbass:` into the code, so it is saved and works on strudel.cc.

**Go to (Alt+G)** lists headings like `// --- DRUMS ---`, labels and declarations. The code follows as you move through the list; Esc goes back.

**Versions (Alt+V)** keeps the last 200 versions you played of every pattern, in `~/.config/turdel/versions`. Going back to one can be undone.

**Tap the tempo**, in Ctrl+P: tap Space to the beat, and Enter writes `setcpm()`.

## Radio

**Alt+R** is for leaving it on. The radio writes songs, each a new one: a key and a tempo, chords for a theme and a bridge, a tune made from a few motifs, a band to play them, and an arrangement from intro to outro. They last two to four minutes. Alt+R again turns it off and leaves the song that plays; so does changing its code. Stopping the music stops the radio.

**Stations** are in **Ctrl+K** while the radio is on: type a part of the name, and Enter goes over to it right away. They are in Ctrl+P and in the settings, too:

| Station | |
| --- | --- |
| Everything | goes round all the styles, in tempos and keys that go together |
| Jazz, Blues, Soul, Gospel, R&B, Funk, Hip-hop, Trip-hop, Trap, Drill, Phonk, Lo-fi, Vaporwave, Rock, Country, Bossa nova, Samba, Salsa, Cumbia, Tango, Afrobeat, Reggae, Ska, Dancehall, Reggaeton, Dub, Disco, Space disco, Italo disco, City pop, Deep house, Classic house, Acid house, Emotional house, Tech house, French house, Progressive house, Afro house, Amapiano, Tropical house, Dance, EDM, Hardstyle, Techno, Melodic techno, Trance, Psytrance, Electro, Breakbeat, UK garage, Jersey club, Footwork, Dubstep, Future bass, Jungle, Drum & bass, Synthwave, Chiptune, Ambient, Space | one style |
| Your patterns | the examples and your own patterns, each once before any comes again, for about two minutes each |
| GMT | the same song for everyone, at the same moment |

**Alt+J** goes on to the next song without waiting for the end. **Keep this song**, in Ctrl+P, saves the one that plays as a pattern of yours; one that you change is saved like any other. The rest are gone once they are over.

The next song is written and its sounds are loaded while the current one still plays. In the last bars the two play together while one gets quieter and the other louder, and the tempo glides from one to the other. Without a network only songs whose sounds have been loaded once can be played. If there is none, the current one goes round again.

**GMT** (`turdel radio gmt`) plays the same bar in every terminal at the same time, and nothing is sent for that. A song begins every three minutes, counted in GMT. The number of those three minutes is what the song is written from, and the time that has passed since is the place at which you join it. Every genre of the radio has its turn, on a timetable that comes round every eight hours, so it is the same every day. The band is made of synths alone, from an upright bass to brushes and a muted horn, so it needs no downloads and no network, not even the first time. The time signature goes by the clock, too: 4/4 on the hour, 3/4 at three past, then 6/8, 5/4 and 7/8, and round again. Alt+J does not skip here, because everyone hears the same.

How closely two terminals agree depends on their clocks. Computers that set theirs from the network are usually within a few hundredths of a second; one that is a minute wrong is a minute wrong here. Bluetooth headphones can add a delay that the system does not report. Both need the same version of turdel, as another one may write other songs.

The songs are mastered: made clearer, wider and as loud as streamed music, without clipping. The line `// @mastered` in the code asks for it, live and in exports. Delete it to hear the plain mix, or add it to a pattern of your own. strudel.cc does not know it, so a song is quieter there.

`turdel radio` begins with the radio on and only the picture, with the name of the song below it. `n` goes on to the next song, `k` keeps this one, Ctrl+K changes the station, F8 changes the picture, any other key shows the code, F12 hides it again, and Ctrl+C quits. `turdel radio lofi` picks a station for this once: `all`, `jazz`, `blues`, `soul`, `gospel`, `rnb`, `funk`, `hiphop`, `triphop`, `trap`, `drill`, `phonk`, `lofi`, `vaporwave`, `rock`, `country`, `bossa`, `samba`, `salsa`, `cumbia`, `tango`, `afrobeat`, `reggae`, `ska`, `dancehall`, `reggaeton`, `dub`, `disco`, `spacedisco`, `italodisco`, `citypop`, `house`, `classichouse`, `acidhouse`, `emotional`, `techhouse`, `frenchhouse`, `progressive`, `afrohouse`, `amapiano`, `tropical`, `dance`, `edm`, `hardstyle`, `techno`, `melodictechno`, `trance`, `psytrance`, `electro`, `breakbeat`, `garage`, `jerseyclub`, `footwork`, `dubstep`, `futurebass`, `jungle`, `dnb`, `synthwave`, `chiptune`, `ambient`, `space`, `patterns` or `gmt`. With `--plain`, or without a terminal, it only names the songs.

**Tab** completes commands and stations, such as `turdel radio ita` + Tab, once your shell knows them. Add one line to its settings:

| Shell | File | Line |
| --- | --- | --- |
| zsh | `~/.zshrc` | `source <(turdel completion zsh)` |
| bash | `~/.bashrc` | `source <(turdel completion bash)` |
| fish | `~/.config/fish/config.fish` | `turdel completion fish \| source` |

## Looks

![The logo in the terminal, with a strudel rolled up behind it](logo.png)

It starts with the logo: a piano roll that is rolled up into a strudel. Any key or click skips it, and what you type meanwhile is not lost. "Logo at the start" in the settings (F6) turns it off, and "Show the logo" in Ctrl+P plays it again.

![Nine looks: layers, sprinkles, oven, biscuits and the roll, in different themes and pixel styles](looks.png)

**Themes.** 58 of them: poppy seed and 16 more of our own, and the 41 from strudel.cc. "Make a theme of your own" in Ctrl+P copies the current one to `~/.config/turdel/themes`. It is a small JSON file with a background, a foreground, a caret and a list of fillings, one per sound. Save it and the screen follows.

**Backdrops.**

- `roll`: the pattern as a strudel, one turn per cycle
- `layers`: the sound as a stack of thin sheets, the newest in front
- `sprinkles`: every note throws a handful in its color, low ones at the left and high ones at the right
- `oven`: the spectrum as fire, low notes at the left
- `biscuits`: a clock face for every sound, good for seeing polyrhythms
- `belt`: the notes ride past the oven door, high ones above low ones
- `dough`: a lump for every sound, which swells when it is played and sticks to its neighbors
- `sugar`: sugar on a plate that the tune shakes into figures, finer ones for higher notes
- `pretzel`: one cycle as a knotted rope that trembles with the sound
- `pie`: a slice for each of the twelve notes, by fifths, so that a chord lifts out slices close to each other. With drums only, a slice for every sound
- `waffle`: the cycle as a grid of steps, a row for every sound, good for seeing drum patterns
- `coffee`: every note is a drop of cream in a cup that is slowly stirred, further out the higher it is
- `candles`: a candle on the cake for every sound, while the icing runs down with the spectrum
- `whisk`: the wave against itself, so that a clean tone is a loop and a chord a tangle
- `honeycomb`: a cell for every note, with fifths beside each other and thirds below, so that a chord is a triangle of honey
- `donuts`: every note floats up through hot oil, larger the longer it is, low ones at the left
- `macarons`: every note lands on the pile of its sound, further right the higher it is. A new cycle clears the plates
- `gingerbread`: a house for every sound, where a note lights a window, higher up the higher it is
- `bundt`: the spectrum bent around a ring, whose ridges move outward as time passes
- `scope`: the wave, large
- `none`

**Pixel styles.** `quadrant` is the sharpest, `half` is chunkier, `dots` uses braille and `shades` uses ░▒▓█.

"Shuffle the look" in Ctrl+P picks all three at random.

## Commands

```
turdel [pattern]            open the playground
turdel play <pattern>       play without the playground
turdel render <pattern>     export to a WAV file
turdel link <pattern>       print a strudel.cc link with the code inside
turdel list                 list saved patterns and examples
turdel import <file.json>   add patterns exported from strudel.cc
turdel backup <file.json>   write all patterns in strudel.cc's format
turdel osc                  run the bridge that .osc() needs for SuperDirt
```

A pattern is a file, a saved name, a strudel.cc link, or `-` for standard input. `--samples <folder>` adds your own sounds. `turdel --help` has the rest.

If you open a file, turdel follows it: save it in another editor and the music updates.

## Compared with strudel.cc

Of the 524 examples in Strudel's own reference, 504 run. `node scripts/check-reference.ts` repeats the count.

**The same:** mini-notation, tonal, xen, edo and mondo; all synths, effects, sample banks and soundfonts; `samples()` from any address; sliders; `.pianoroll()`, `.punchcard()`, `.spiral()`, `.scope()`, `.spectrum()` and `.pitchwheel()`, full screen or inline with `_`; `_print()`; event highlighting; MIDI, OSC, MQTT; `mousex`, `keyDown` and speech; the 41 editor themes; pattern files, links and WAV export.

**Different:**

- Labels in visuals are set in terminal type, and pictures have two by four pixels to a cell.
- Terminals do not report when a key is released, so `keyDown` holds a key for 180 ms.
- Orbits on separate channels need a sound card with that many outputs.

**Missing:**

- Hydra, which needs WebGL
- Csound
- gamepads and serial devices
- motion sensors, 15 of the 20 examples that do not run
- `.dough()`, which is not in the published packages
- the public pattern feed, and strudel.cc links that hold only a short id instead of the code
- playing in sync across several windows

## Where things are kept

Patterns are plain `.str` files in `~/.config/turdel/patterns`. Deleted ones move to `trash` beside it. Downloaded sounds are cached in `~/.cache/turdel`, so what has played once also plays offline. `TURDEL_HOME` moves all of it.

## Speed

Text scrolls by whole rows, because that is all a terminal can do. turdel spreads a long way over many frames, and lets the terminal move the rows by itself where it can. "Smooth scrolling" and "Scroll speed" are in the settings.

The backdrop is most of what there is to send: up to 2 MB per second at 30 frames, against about 0.1 MB for scrolling through code without one. It has a frame rate of its own, "Backdrop frames per second". Over a slow connection, lower that or set the backdrop to `none`. "Show drawing speed" in Ctrl+P shows what your terminal really gets.

Terminals built on xterm.js, such as those inside editors and desktop apps, keep a picture of every character in every pair of colors, and garble text once they have too many. For them turdel draws backdrops in fewer shades, and makes the terminal start over in time. Ghostty, iTerm2, kitty, WezTerm, Alacritty, foot, Windows Terminal and Apple's Terminal get all colors.
