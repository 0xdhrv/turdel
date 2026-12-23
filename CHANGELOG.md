# Changelog

Changes to the `turdel-sounds` npm package. The website is released on its own and has no versions.

## Unreleased

- A soundfont recording that cannot be decoded, such as `gm_vibraphone` from note 86 up, no longer ends turdel. It names the sound and plays the other notes.

## 0.1.1 (2026-12-22)

- On Linux without PipeWire or ALSA, turdel says which package to install. The playground used to close without a word.
- Any other failure to start the playground is shown, too.

## 0.1.0 (2026-12-22)

The first version: the playground, `play`, `render`, `link`, `list`, `import`, `backup` and `osc`.
