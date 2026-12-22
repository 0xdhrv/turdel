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
| Ctrl+K | explain the word under the cursor; hovering works too |
| F10 | sliders: all of them in one place |
| Alt+T | tracks: mute and solo |
| Alt+G | go to a part of the code |
| Alt+V | versions: go back to one you played |
| Alt+R | radio: play on by itself |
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

On a Mac with a US keyboard, Alt+T, Alt+G, Alt+V, Alt+R and Alt+. also work without that setting. Everything here is in Ctrl+P, too.

Sliders in the code can be dragged with the mouse, and so can the scrollbar at the left edge. Vim and Emacs keys are in the settings. In Vim, `:w` plays and `:q` stops, as on strudel.cc.

## Playing with what is there

**Sliders (F10)** lists every `slider()` in the code, named after what it does. The arrow keys move one, with Shift in big steps, `0` puts it back to where it was when you last played, and the mouse drags it.

**Tracks (Alt+T)** lists the labelled lines, such as `bass: note("c2")` or `$: s("bd*4")`, and lights each up as it sounds. `m` or a digit mutes, `s` plays only that one, `a` turns all back on. This writes Strudel's own `_bass:` and `Sbass:` into the code, so it is saved and works on strudel.cc.

**Go to (Alt+G)** lists headings like `// --- DRUMS ---`, labels and declarations. The code follows as you move through the list; Esc goes back.

**Versions (Alt+V)** keeps the last 200 versions you played of every pattern, in `~/.config/turdel/versions`. Going back to one can be undone.

**Radio (Alt+R)** is for leaving it on. It plays the examples and your own patterns one after another, each once before any comes again, for about two minutes each. A change begins on a fourth cycle and takes four: the two play together while one gets quieter and the other louder, and the tempo glides from one to the other. A pattern with an error is passed over. Alt+R again keeps the one that plays; so does changing its code, and stopping the music stops the radio. `turdel radio` does the same without the playground.

**Tap the tempo**, in Ctrl+P: tap Space to the beat, and Enter writes `setcpm()`.

## Looks

![The logo in the terminal, with a strudel rolled up behind it](logo.png)

It starts with the logo: a piano roll that is rolled up into a strudel. Any key or click skips it, and what you type meanwhile is not lost. "Logo at the start" in the settings (F6) turns it off, and "Show the logo" in Ctrl+P plays it again.

![Nine looks: layers, sprinkles, oven, biscuits and the roll, in different themes and pixel styles](looks.png)

**Themes.** 58 of them: poppy seed and 16 more of our own, and the 41 from strudel.cc. "Make a theme of your own" in Ctrl+P copies the current one to `~/.config/turdel/themes`. It is a small JSON file with a background, a foreground, a caret and a list of fillings, one per sound. Save it and the screen follows.

**Backdrops.**

- `roll`: the pattern as a strudel, one turn per cycle
- `layers`: the sound as a stack of thin sheets, the newest in front
- `sprinkles`: every note throws a handful in its color
- `oven`: the spectrum as fire, low notes at the left
- `biscuits`: a clock face for every sound, good for seeing polyrhythms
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
