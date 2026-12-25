<div align="center">
  <br />
    <img src="./docs/loop.svg" alt="turdel in a terminal: its logo rolls up, then a pattern is written line by line, and every line that plays adds a filling to the strudel behind the code" width="672" />
  <h1>turdel</h1>
  <p>A Strudel player and live-coding playground for the terminal.</p>
  <p>
    <a href="https://turdel.dhrv.pw">Website</a>
    ·
    <a href="https://www.npmjs.com/package/turdel-sounds">npm</a>
    ·
    <a href="https://github.com/0xdhrv/turdel/blob/main/docs/guide.md">Guide</a>
  </p>
  <p>
    <a href="https://www.npmjs.com/package/turdel-sounds"><img src="https://shieldcn.dev/npm/v/turdel-sounds.svg?variant=secondary" alt="npm version" /></a>
    <a href="https://github.com/0xdhrv/turdel/stargazers"><img src="https://shieldcn.dev/github/stars/0xdhrv/turdel.svg?variant=secondary" alt="GitHub stars" /></a>
    <a href="https://github.com/0xdhrv/turdel/blob/main/LICENSE"><img src="https://shieldcn.dev/github/license/0xdhrv/turdel.svg?variant=secondary" alt="License: AGPL-3.0" /></a>
    <a href="https://buymeacoffee.com/0xdhrv"><img alt="Buy Me a Coffee" src="https://shieldcn.dev/badge/buymecoffee-FFDD04.svg?size=default&amp;theme=neutral&amp;logo=buymeacoffee" /></a>
  </p>
  <br />
</div>

turdel plays [Strudel](https://strudel.cc) patterns in your terminal and draws them behind your code
as a strudel cut open. One turn is one cycle, and every sound is a filling with its own color. When a
word in the code sounds, it lights up in that color.

- **The real Strudel:** the published `@strudel/*` packages run unmodified in Node. Of the 524
  examples in Strudel's own reference, 504 run.
- **Play with the code:** drag sliders, nudge numbers, mute and solo tracks, tap the tempo, and go
  back to any version you played.
- **Or leave it on:** the radio writes a new song every few minutes, from jazz to drum & bass, and
  fades each into the next, with the picture moving to it. Any key shows the code.
- **Or together:** `turdel radio gmt` plays the same bar of the same song in everyone's terminal, by the
  clock alone, without a network.
- **Find things:** search and hear every sound, and look up 568 functions with examples.
- **Your editor, if you like:** open a file, save it somewhere else, and the music follows. Vim and
  Emacs keys are built in.
- **Looks:** 58 themes, 20 backdrops and 4 pixel styles.
- **Ways out:** export a WAV, or print a strudel.cc link with the code inside.

Try it in the browser at [turdel.dhrv.pw](https://turdel.dhrv.pw).

## Install

You need Node 24 or newer, and a terminal with true color. On Linux the sound also needs ALSA and
PipeWire, which most desktops have; on Ubuntu 24.04 they are `libasound2t64` and
`libpipewire-0.3-0t64`.

```bash
npm install -g turdel-sounds
```

```bash
turdel
```

Or run it once without installing:

```bash
npx turdel-sounds
```

## Keys

| Key        | Does                                          |
| ---------- | --------------------------------------------- |
| `Ctrl+S`   | Save and play, or update what is playing      |
| `Ctrl+T`   | Play or stop                                  |
| `Ctrl+P`   | Every command, searchable                     |
| `Ctrl+O`   | Patterns                                      |
| `Ctrl+B`   | Sounds                                        |
| `Ctrl+G`   | Reference                                     |
| `F7`       | Themes                                        |
| `F10`      | Sliders                                       |
| `Ctrl+Q`   | Quit                                          |

The [guide](docs/guide.md) has all the keys, and what to do when your terminal cannot send one.

## Commands

```bash
turdel "acid rye"                     # open a pattern
turdel play song.str                  # play without the playground
turdel radio                          # play one new song after another
turdel radio lofi                     # the same, all in one style
turdel radio gmt                      # what everyone hears right now, offline
turdel render song.str -o song.wav    # export to a WAV file
turdel link song.str                  # print a strudel.cc link
```

A pattern is a file, a saved name, a strudel.cc link, or `-` for standard input. `turdel --help` has
the rest.

## Development

```bash
npm install
npm start
```

```bash
npm run typecheck
npm test
npm run check:package
```

`npm run check:package` builds the npm package, installs it in an empty folder and tries it there. To
draw a screen to a PNG without a terminal, run `node scripts/shot.ts shot.png "acid rye"`.

| Path        | Purpose                                                                |
| ----------- | ---------------------------------------------------------------------- |
| `src/`      | The app: engine, editor, drawing and panels.                           |
| `data/`     | Themes and Strudel's reference, rebuilt by `npm run data`.             |
| `examples/` | The patterns that come with it.                                        |
| `test/`     | Tests, which need neither a terminal nor a sound card.                 |
| `site/`     | The website, static files on Cloudflare. It draws with `src/`.         |

`npm run loop` in `site` records the animation at the top of this page again, from the app itself.

For the website, run `npm install` here first and then in `site`, where `npm run dev` serves it. It is
set in Berkeley Mono, a paid font that is not in the repository; without it you see JetBrains Mono.
[RELEASING.md](RELEASING.md) has the steps for releasing the package and the website.

## Credits

The music is [Strudel](https://strudel.cc), with Web Audio from
[node-web-audio-api](https://github.com/ircam-ismm/node-web-audio-api) and a canvas from
[@napi-rs/canvas](https://github.com/Brooooooklyn/canvas). The interface is built on
[TUI SDK](https://tui-sdk.dev).

Made by [Dhruv](https://dhrv.pw) ([@0xdhrv](https://x.com/0xdhrv)).

Code is available under the [AGPL-3.0-or-later license](LICENSE), like Strudel.
