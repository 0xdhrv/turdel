// The playground: one page of code on top of one moving picture. Everything
// else comes in from the edge when called and leaves again.
import { spawn } from "node:child_process";
import { readFileSync, unwatchFile, watchFile, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { type Frame, type Key, matchesShortcut } from "tui";
import { createBackdrops } from "./backdrops.ts";
import { type Completion, complete } from "./complete.ts";
import { type EditorView, createEditorView, paintMarks } from "./editor-view.ts";
import { type Editor, createEditor } from "./editor.ts";
import type { Airing, Engine } from "./engine.ts";
import { type KeyContext, copySelection, edit } from "./keys.ts";
import { onLog } from "./log.ts";
import { GONE, drawSplash, logoUnit } from "./logo.ts";
import { network } from "./net.ts";
import { type Host, type Panel, createField, wrap } from "./drawer.ts";
import { type Command, type PanelName, createPanels, describe } from "./panels.ts";
import { freeName, fromLink, listExamples, listPatterns, metadata, savePattern, toLink } from "./patterns.ts";
import { SLOT, gmt, isDue } from "./broadcast.ts";
import { type Program, type Station, asStation, createProgram, createRadio, stationName, stations } from "./radio.ts";
import { lookup } from "./reference.ts";
import { startExport } from "./render.ts";
import { createRoll, drawWave } from "./roll.ts";
import { motion } from "./scroll.ts";
import { type Settings, backdrops, changeSetting, pixelStyles, settings } from "./settings.ts";
import { backdrop as strudelCanvas, createCanvasElement, emit, resizePage, runFrames } from "./shim.ts";
import { createStage } from "./stage.ts";
import { type Theme, copyTheme, loadTheme, mix, ownThemeFile, rereadTheme, themeLabel, themeNames } from "./theme.ts";
import { createTap, tempoChange } from "./tempo.ts";
import { rememberVersion, renameVersions } from "./versions.ts";
import { type Vim, createVim } from "./vim.ts";

export interface Page {
  name: string;
  code: string;
  path?: string;
  /** `library` pages are ours to save; a `file` belongs to the player; a `song` is the radio's and gone after it, unless it is kept. */
  kind: "scratch" | "library" | "example" | "file" | "song";
}

export interface AppHooks {
  engine: Engine;
  page: Page;
  folders?: string[];
  /** Leaves the app, once everything is saved. */
  quit: () => void;
  /** Asks for a frame within this many milliseconds. */
  wake?: (soon: number) => void;
  /** The way to the terminal: how long it takes to accept a frame, and what it was sent since last asked. */
  output?: { readonly cost: number; count: () => { frames: number; sent: number } };
  /** Whether pictures should make do with few shades. */
  fewShades?: boolean;
  /** Whether to begin with the logo. */
  splash?: boolean;
  /** Begins as a radio: this station plays, and only the picture shows. */
  tuned?: Station;
}

/** The keys Emacs needs for itself, which the app then leaves alone. */
const EMACS_KEYS = ["a", "b", "d", "e", "f", "k", "n", "p", "t", "w", "y"].map((letter) => `ctrl+${letter}`);

/** Opens an address with whatever the system uses for it. */
function openAddress(address: string): void {
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
  spawn(command, [address], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

export type App = ReturnType<typeof createApp>;

export function createApp({ engine, page: first, folders = [], quit, wake, output, fewShades, splash = false, tuned }: AppHooks) {
  const editor: Editor = createEditor();
  const stage = createStage(fewShades);
  const roll = createRoll();
  const scenes = createBackdrops();
  const code: EditorView = createEditorView(editor, (slider, value) => engine.setSlider(slider.id, value));
  let theme: Theme = loadTheme(settings.theme);
  engine.setTheme(theme);

  function wear(name: string): void {
    theme = loadTheme(name);
    engine.setTheme(theme);
    followTheme(theme.id);
  }

  /** A theme of the player's own changes on screen as its file is saved. */
  let followed: string | undefined;
  function followTheme(name: string): void {
    const file = ownThemeFile(name);
    if (file === followed) return;
    if (followed) unwatchFile(followed);
    followed = file;
    if (file) {
      watchFile(file, { interval: 250, persistent: false }, () => {
        if (rereadTheme(name)) wear(name);
      });
    }
  }
  followTheme(theme.id);

  let frame: Frame | undefined;
  let clock = 0;
  let page: Page = first;
  /** The code as it is on disk. */
  let saved = "";
  let evaluatedAt = -Infinity;
  let message = { text: "", error: false, until: 0 };
  let completion: Completion | undefined;
  let help: { name: string; x: number; y: number; at: number } | undefined;
  let hover = { x: -1, y: -1, since: 0, done: true };
  let prompt: { label: string; field: ReturnType<typeof createField>; enter: (text: string) => void; typed?: (text: string) => void; find?: boolean } | undefined;
  let question: { text: string; answers: Record<string, () => void> } | undefined;
  let drawer: Panel | undefined;
  let leaving: Panel | undefined;
  let slide = 0;
  let drawerX = 0;
  /** The mouse button went down in the drawer, and is still down. */
  let drawerHeld = false;
  /** Where the code was before a drawer showed other places in it. */
  let lookedFrom: number | undefined;
  /** What the picture showed last, and when: it is only drawn anew at its own pace. */
  let pictured = { of: "", at: -Infinity };
  let ran = -Infinity;
  /** Only the picture, without the code. */
  let bare = tuned !== undefined;
  /** The logo is on the screen, for this many milliseconds so far. */
  let intro = splash ? { time: 0 } : undefined;
  const introCanvas = createCanvasElement(2, 4);
  let tap: ReturnType<typeof createTap> | undefined;
  let speed: { at: number; text: string; costs: number[] } | undefined;
  let foot = 0;

  const notify = (text: string, error = false) => {
    message = { text, error, until: performance.now() + (error ? 6000 : 3000) };
  };
  onLog(({ message: text, kind }) => {
    // Failed evaluations are shown until fixed; this is for what goes wrong while playing.
    if (kind === "error" && !text.startsWith("[eval]")) notify(text, true);
  });

  // --- pages -----------------------------------------------------------------

  function load(next: Page): void {
    page = next;
    saved = next.code;
    editor.load(next.code);
    completion = help = undefined;
    vim.reset();
    engine.state.error = undefined;
    if (next.kind !== "file" && next.kind !== "song") changeSetting("lastPattern", next.name);
  }

  /** Writes the code down where it belongs. Work is never dropped, except in a file that is not ours. */
  function save(force = false): void {
    const text = editor.code;
    if (page.kind === "file") {
      if (!force || (text === saved && page.path)) return;
      writeFileSync(page.path!, text);
    } else {
      if (text === saved || !text.trim()) return;
      // An edited example becomes a page of the player's own.
      if (page.kind !== "library") page = { ...page, name: freeName(page.kind === "scratch" ? (metadata(text).title ?? page.name) : page.name), kind: "library" };
      page.path = savePattern(page.name, text);
      changeSetting("lastPattern", page.name);
    }
    saved = text;
  }

  function open(next: { name: string; code: string; path?: string; example?: boolean }): void {
    const go = () => {
      load({ name: next.name, code: next.code, path: next.path, kind: next.example ? "example" : next.path ? "library" : "scratch" });
      if (engine.state.playing) void evaluate();
    };
    if (page.kind === "file" && editor.code !== saved) askToSave(go);
    else {
      save();
      go();
    }
  }

  function askToSave(then: () => void): void {
    question = {
      text: `Save changes to ${page.name}?  y yes  n no  Esc stay`,
      answers: {
        y: () => {
          save(true);
          then();
        },
        n: then,
      },
    };
  }

  function leave(): void {
    if (page.kind === "file" && editor.code !== saved) return askToSave(quit);
    save();
    quit();
  }

  function watch(): void {
    if (page.kind !== "file" || !page.path) return;
    // Lets the code be written in another editor, with this as the player.
    watchFile(page.path, { interval: 250, persistent: false }, () => {
      let text: string;
      try {
        text = readFileSync(page.path!, "utf8");
      } catch {
        return;
      }
      if (text === saved || page.kind !== "file") return;
      if (editor.code !== saved) return notify(`${page.name} changed on disk. Your edits here were kept.`, true);
      const { head } = editor.state.selection.main;
      saved = text;
      editor.load(text);
      editor.select(head);
      if (engine.state.playing) void evaluate();
    });
  }

  // --- playing ---------------------------------------------------------------

  /** With `fadeCycles`, what plays now is crossfaded into the code rather than cut off. */
  async function evaluate(fadeCycles = 0, air?: Airing): Promise<boolean> {
    completion = help = undefined;
    save();
    // What is on the air needs no samples, and does not wait for anyone.
    if (engine.state.loading && !air) {
      notify("Loading sounds…");
      await engine.ready;
    }
    const text = editor.code;
    const good = await engine.evaluate(text, true, fadeCycles, air);
    evaluatedAt = clock;
    if (!good) return false;
    if (page.kind !== "example" && page.kind !== "song") rememberVersion(page.name, text);
    roll.ring(clock);
    editor.adopt(engine.state.evaluation!);
    return true;
  }
  const saveAndPlay = () => {
    save(true);
    return evaluate();
  };
  const toggle = () => (engine.state.playing ? engine.stop() : void evaluate());

  function shuffle(): void {
    const choices = [...listExamples(), ...listPatterns()].filter((pattern) => pattern.name !== page.name);
    const pick = choices[Math.floor(Math.random() * choices.length)];
    if (!pick) return;
    open(pick);
    if (!engine.state.playing) void evaluate();
  }

  const asRadio = tuned !== undefined;
  const station = (): Station => tuned ?? asStation(settings.station) ?? "all";
  const program = createProgram(() => [...listExamples(), ...listPatterns()]);
  /** Plays on by itself, each piece faded into the next. */
  const radio = createRadio<Program>({
    next: (after) => program(station(), after),
    prepare: async (track) => !track.needs?.length || engine.prepare(track.needs),
    position: () => engine.position,
    cps: () => engine.fade?.cps ?? engine.cps,
    async play(track, fadeCycles) {
      const { name, code, airs, cycles } = track;
      if (airs !== undefined && !isDue(airs, Date.now())) return false;
      load(track.style ? { name, code, kind: "song" } : { name, code, path: track.path, kind: track.example ? "example" : "library" });
      const good = await evaluate(fadeCycles, airs === undefined ? undefined : { airs, cycles: cycles! });
      // With the code hidden, the line below the picture names the song all the time.
      if (good && !bare) notify(track.style ? `Radio: ${name}, ${stationName(track.style)}` : `Radio: ${name}`);
      return good;
    },
  });

  function startRadio(): void {
    const go = () => {
      if (!bare) notify("The radio is tuning in…");
      void radio.start({ name: page.name, code: editor.code }).then((good) => {
        if (!good) notify(station() === "patterns" ? "The radio found nothing it could play" : "The radio could not load its sounds. Is there a network?", true);
      });
    };
    if (page.kind === "file" && editor.code !== saved) askToSave(go);
    else {
      save();
      go();
    }
  }

  function radioOff(): void {
    radio.stop();
    engine.release();
  }

  function toggleRadio(): void {
    if (!radio.on) return startRadio();
    radioOff();
    notify("Radio off. This one plays on.");
  }

  function nextSong(): void {
    if (!radio.on) return startRadio();
    if (radio.changing) return;
    const { airs } = radio.playing ?? {};
    if (airs !== undefined && station() === "gmt") return notify(`Same for everyone, next at ${gmt(airs + SLOT * 1000)} GMT`);
    notify("The next one is coming in");
    void radio.skip().then((good) => {
      if (!good && radio.on) notify("The radio could not load its sounds. Is there a network?", true);
    });
  }

  function tuneIn(to: Station): void {
    const same = to === station();
    tuned = undefined;
    changeSetting("station", to);
    radio.reconsider();
    nextSong();
    if (!same) notify(`Tuning in to ${stationName(to)}`);
  }

  /** Puts the song that plays among the player's own patterns. The radio goes on. */
  function keepSong(): void {
    if (page.kind !== "song" || !editor.code) return notify("Only a song of the radio's has to be kept. This one is saved already.");
    const name = freeName(page.name);
    page = { ...page, name, path: savePattern(name, editor.code), kind: "library" };
    saved = editor.code;
    notify(`Kept as ${name}`);
  }

  /** The radio is for leaving alone: it goes off when the music stops or the code is touched. */
  function runRadio(): void {
    if (!radio.on || radio.changing) return;
    if (!engine.state.playing) radioOff();
    else if (editor.code !== saved) {
      radioOff();
      notify("Radio off. This one is yours now.");
    } else void radio.tick();
  }

  function nudge(direction: 1 | -1): void {
    const changed = editor.nudge(direction);
    if (changed && changed !== true) engine.setSlider(changed.id, Number(editor.state.sliceDoc(changed.from, changed.to)));
    else if (changed && engine.state.playing) void evaluate();
  }

  // --- drawers ---------------------------------------------------------------

  /** Changes the code in one place, away from the cursor, and plays the result if anything plays. */
  function change(from: number, to: number, text: string): void {
    editor.amend(from, to, text);
    if (engine.state.playing) void evaluate();
  }

  const copy = (text: string) => frame?.copy(text);
  const host: Host = {
    engine,
    code: () => editor.code,
    open,
    currentName: () => page.name,
    renamed(from, to) {
      renameVersions(from, to);
      if (page.name === from) page = { ...page, name: to, path: listPatterns().find((each) => each.name === to)?.path };
    },
    insert: (text) => editor.insert(text),
    settingsChanged(key: keyof Settings) {
      if (key === "theme") wear(settings.theme);
      else if (key === "audioDevice") engine.setDevice(settings.audioDevice).catch((error: Error) => notify(error.message, true));
      else if (key === "maxPolyphony" || key === "multiChannelOrbits") engine.setPolyphony(settings.maxPolyphony, settings.multiChannelOrbits);
      else if (key === "keybindings") vim.reset();
      else if (key === "station") {
        tuned = undefined;
        radio.reconsider();
      }
    },
    tryTheme: (name = settings.theme) => wear(name),
    station: () => (radio.on ? station() : undefined),
    tuneIn,
    startExport: (options) => startExport({ ...options, folders }),
    copy,
    notify,
    close: () => show(undefined),
    editor,
    slide: (slider, fraction) => engine.setSlider(slider.id, editor.setSlider(slider, fraction)),
    change,
    jump(at) {
      lookedFrom = undefined;
      editor.select(at);
      editor.revealed();
      code.show(at);
    },
    look(at) {
      if (at !== undefined) {
        lookedFrom ??= code.top;
        code.show(at);
      } else if (lookedFrom !== undefined) {
        code.top = lookedFrom;
        lookedFrom = undefined;
      }
    },
    lit: () => code.lit,
  };

  function show(name: PanelName | undefined): void {
    const next = name && panels[name];
    completion = help = undefined;
    if (drawer) {
      leaving = drawer;
      drawer.closed?.(host);
    }
    // The stations go with the picture. All others have to do with the code.
    if (next && name !== "stations") bare = false;
    drawer = next === drawer ? undefined : next;
    drawer?.opened?.(host);
  }

  function ask(label: string, enter: (text: string) => void, options: { typed?: (text: string) => void; find?: boolean; value?: string } = {}): void {
    const field = createField();
    field.value = options.value ?? "";
    prompt = { label, field, enter, typed: options.typed, find: options.find };
  }

  const looks = { backdrop: backdrops, pixels: pixelStyles } as const;
  function nextLook(key: keyof typeof looks): void {
    const all: readonly string[] = looks[key];
    const next = all[(all.indexOf(settings[key]) + 1) % all.length];
    changeSetting(key, next as never);
    notify(`${key === "backdrop" ? "Backdrop" : "Pixels"}: ${next}`);
  }

  function shuffleLook(): void {
    const any = <T>(all: readonly T[], now: T): T => {
      const others = all.filter((each) => each !== now);
      return others[Math.floor(Math.random() * others.length)];
    };
    changeSetting("theme", any(themeNames(), settings.theme));
    changeSetting("backdrop", any(backdrops.filter((name) => name !== "none"), settings.backdrop));
    changeSetting("pixels", any(pixelStyles, settings.pixels));
    wear(settings.theme);
    notify(`${themeLabel(theme.id)}, ${settings.backdrop}, ${settings.pixels}`);
  }

  function makeTheme(): void {
    try {
      const name = copyTheme(theme);
      changeSetting("theme", name);
      wear(name);
      notify(`Edit ${ownThemeFile(name)!.replace(process.env.HOME ?? "\0", "~")}`);
    } catch (error) {
      notify((error as Error).message, true);
    }
  }

  function setTempo(tempo: number): void {
    const { from, to, text } = tempoChange(editor.code, tempo);
    change(from, to, text);
    notify(`${tempo} beats per minute`);
  }

  function hideCode(): void {
    bare = !bare;
    show(undefined);
    if (bare && !radio.on) notify("Any key brings the code back");
  }

  const find = () => {
    const from = editor.state.selection.main.from;
    ask("Find", (text) => editor.find(text, 1), { find: true, value: editor.selected().split("\n")[0], typed: (text) => editor.find(text, 1, from) });
  };

  function explain(): void {
    const { from, text } = editor.wordAt();
    if (!lookup(text)) {
      show("reference");
      return;
    }
    help = { name: text, ...code.anchor(from), at: from };
  }

  const commands: Command[] = [
    { name: "Play", keys: "Ctrl+S", run: () => void saveAndPlay() },
    { name: "Stop", keys: "Ctrl+C", run: () => engine.stop() },
    { name: "Play or stop", keys: "Ctrl+T", run: toggle },
    { name: "Open a pattern", keys: "Ctrl+O", run: () => show("patterns") },
    { name: "New pattern", keys: "Ctrl+N", run: () => open({ name: "untitled", code: "" }) },
    { name: "Surprise me", keys: "", run: shuffle },
    { name: "Radio: play on by itself", keys: "Alt+R", run: toggleRadio },
    { name: "Radio: next song", keys: "Alt+J", run: nextSong },
    { name: "Radio: change the station", keys: "Ctrl+K", run: () => show("stations") },
    { name: "Radio: keep this song", keys: "", run: keepSong },
    ...stations.map((each) => ({ name: `Radio station: ${stationName(each)}`, keys: "", run: () => tuneIn(each) })),
    { name: "Browse sounds", keys: "Ctrl+B", run: () => show("sounds") },
    {
      name: "Add a folder of sounds",
      keys: "",
      run: () =>
        ask("Folder", (path) =>
          engine.addFolder(path.replace(/^~(?=\/|$)/, process.env.HOME ?? "~")).then(
            (count) => {
              folders.push(path);
              notify(`Added ${count} sounds`);
            },
            (error: Error) => notify(error.message, true),
          ),
        ),
    },
    { name: "Reference", keys: "Ctrl+G", run: () => show("reference") },
    { name: "Explain the word under the cursor", keys: "Ctrl+K", run: explain },
    { name: "Find in code", keys: "Ctrl+F", run: find },
    { name: "Sliders", keys: "F10", run: () => show("sliders") },
    { name: "Tracks: mute and solo", keys: "Alt+T", run: () => show("tracks") },
    { name: "Go to a part of the code", keys: "Alt+G", run: () => show("outline") },
    { name: "Versions: go back to one you played", keys: "Alt+V", run: () => show("versions") },
    { name: "Tap the tempo", keys: "", run: () => (tap = createTap()) },
    { name: "Hide the code", keys: "F12", run: hideCode },
    { name: "Export to WAV", keys: "Ctrl+E", run: () => show("export") },
    {
      name: "Copy link to strudel.cc",
      keys: "",
      run: () => {
        copy(toLink(editor.code));
        notify("Link copied. The code is inside the link itself.");
      },
    },
    { name: "Open in the browser on strudel.cc", keys: "", run: () => openAddress(toLink(editor.code)) },
    {
      name: "Open a strudel.cc link",
      keys: "",
      run: () =>
        ask("Link", (link) => {
          const text = fromLink(link.trim());
          if (text === null) notify("That link does not carry its code. Only links with a long #… part do.", true);
          else open({ name: metadata(text).title ?? "from a link", code: text });
        }),
    },
    { name: "Console", keys: "F4", run: () => show("console") },
    { name: "Themes", keys: "F7", run: () => show("themes") },
    { name: "Next backdrop", keys: "F8", run: () => nextLook("backdrop") },
    { name: "Next pixel style", keys: "F9", run: () => nextLook("pixels") },
    { name: "Shuffle the look", keys: "", run: shuffleLook },
    { name: "Make a theme of your own", keys: "", run: makeTheme },
    { name: "Show drawing speed", keys: "", run: () => (speed = speed ? undefined : { at: clock, text: "", costs: [] }) },
    { name: "Show the logo", keys: "", run: () => (intro = { time: 0 }) },
    { name: "Settings", keys: "F6", run: () => show("settings") },
    { name: "Quit", keys: "Ctrl+Q", run: leave },
  ];
  const panels = createPanels(commands);

  const vim: Vim = createVim({ evaluate: () => void saveAndPlay(), stop: () => engine.stop(), quit: leave });

  // --- keys ------------------------------------------------------------------

  const context = (): KeyContext => ({ editor, copy, vertical: code.vertical, page: code.page });

  const shortcuts: [string[], () => void][] = [
    [["ctrl+s"], () => void saveAndPlay()],
    [["ctrl+enter", "alt+enter", "ctrl+r"], () => void evaluate()],
    // Few terminals can send Ctrl+. at all. The last is what Option+. types on a Mac.
    [["ctrl+.", "alt+.", "≥"], () => engine.stop()],
    [["ctrl+t"], toggle],
    [["ctrl+p", "alt+x"], () => show("commands")],
    [["ctrl+o", "f2"], () => show("patterns")],
    [["ctrl+n"], () => open({ name: "untitled", code: "" })],
    [["ctrl+b", "f3"], () => show("sounds")],
    [["ctrl+g"], () => show("reference")],
    [["ctrl+k"], () => (radio.on ? show("stations") : explain())],
    [["f1"], explain],
    [["f4"], () => show("console")],
    [["ctrl+e", "f5"], () => show("export")],
    [["f6", "ctrl+,"], () => show("settings")],
    [["f7"], () => show("themes")],
    [["f8"], () => nextLook("backdrop")],
    [["f9"], () => nextLook("pixels")],
    [["f10"], () => show("sliders")],
    // The second of each is what the key types on a Mac whose terminal keeps Option to itself.
    [["alt+t", "†"], () => show("tracks")],
    [["alt+g", "©"], () => show("outline")],
    [["alt+v", "√"], () => show("versions")],
    [["alt+r", "®"], toggleRadio],
    [["alt+j", "∆"], nextSong],
    [["f12"], hideCode],
    [["ctrl+f"], find],
    [["ctrl+q"], leave],
    [["alt+=", "alt++"], () => nudge(1)],
    [["alt+-"], () => nudge(-1)],
    [["ctrl+space"], () => (completion = complete(editor, engine, true))],
  ];

  /** Whether the editor's own keymap has a better use for this key. */
  function reserved(key: Key): boolean {
    if (settings.keybindings === "emacs") return EMACS_KEYS.some((shortcut) => matchesShortcut(key, shortcut));
    if (settings.keybindings === "vim") return vim.mode !== "insert" && matchesShortcut(key, "ctrl+r");
    return false;
  }

  function shortcut(key: Key): boolean {
    // Ctrl+Enter and Alt+Enter arrive as a newline with a modifier.
    if (key.name === "newline" && (key.ctrl || key.alt)) {
      void evaluate();
      return true;
    }
    const found = shortcuts.find(([names]) => names.some((name) => matchesShortcut(key, name)));
    if (!found || reserved(key)) return false;
    found[1]();
    return true;
  }

  function completionKey(key: Key): boolean {
    if (!completion) return false;
    const { items } = completion;
    const step = key.name === "down" || matchesShortcut(key, "ctrl+n") ? 1 : key.name === "up" || matchesShortcut(key, "ctrl+p") ? -1 : 0;
    if (step) completion.index = (completion.index + step + items.length) % items.length;
    else if (key.name === "tab" || (key.name === "enter" && !key.shift)) {
      editor.replace(completion.from, completion.to, items[completion.index].label);
      completion = undefined;
    } else if (key.name === "escape") completion = undefined;
    else return false;
    return true;
  }

  function promptKey(key: Key): boolean {
    if (!prompt) return false;
    const { field, enter, typed, find: finding } = prompt;
    if (key.name === "escape") prompt = undefined;
    else if (key.name === "enter" || key.name === "newline" || key.name === "down" || key.name === "up") {
      if (finding) {
        const backwards = key.shift || key.name === "up";
        if (backwards) editor.find(field.value, -1);
        else enter(field.value);
      } else if (key.name === "enter") {
        prompt = undefined;
        if (field.value.trim()) enter(field.value);
      }
    } else if (field.key(key)) typed?.(field.value);
    else return !key.ctrl;
    return true;
  }

  function mouse(key: Key): boolean {
    const { x, y, action } = key.mouse!;
    if (intro && action !== "move") {
      intro = undefined;
      return true;
    }
    // Pointers report far more often than there are frames. The next one shows
    // where they got to, so none of these ask for a frame of their own.
    const soon = (taken: boolean) => {
      if (!wake) return taken;
      if (taken) wake(1000 / settings.fps);
      return false;
    };
    if (action === "move" || action === "drag") {
      emit("document", "mousemove", { clientX: x * 2, clientY: y * 4 });
      if (x !== hover.x || y !== hover.y) {
        hover = { x, y, since: performance.now(), done: false };
        if (help && action === "move") help = undefined;
      }
      if (action === "move") return false;
    }
    hover.done = true;
    if (drawerHeld && action === "drag") {
      drawer?.drag?.(y - 3, x - drawerX - 2, host);
      return soon(true);
    }
    if (action === "press" || action === "release") drawerHeld = false;
    if (drawer && x >= drawerX && action !== "drag" && action !== "release") {
      if (action === "press") {
        drawerHeld = true;
        drawer.click?.(y - 3, x - drawerX - 2, host);
        return true;
      }
      drawer.key(key, host);
      return soon(true);
    }
    if (bare) return false;
    if (y >= foot && action === "press") {
      if (x < 14) toggle();
      else if (x > stage.columns - 20) show("commands");
      return true;
    }
    if (action !== "press") return soon(code.mouse(key));
    completion = help = undefined;
    return code.mouse(key);
  }

  function keys(key: Key, from: Frame): boolean {
    frame = from;
    if (key.name === "mouse") return key.mouse ? mouse(key) : false;
    if (intro) {
      intro = undefined;
      // These are what one presses to get on with it. Any other key is meant for the app already.
      if (["escape", "enter", "space"].includes(key.name) || key.text === " ") return true;
    }
    if (key.name === "char" || key.name.startsWith("arrow")) {
      const name = key.text || key.base;
      emit("window", "keydown", { key: name, ctrlKey: key.ctrl, altKey: key.alt });
      // Terminals do not say when a key is let go, so allow it a moment.
      setTimeout(() => emit("window", "keyup", { key: name }), 180).unref();
    }
    hover.done = true;
    const helped = help !== undefined;
    help = undefined;

    if (question) {
      const answer = new Map(Object.entries(question.answers)).get(key.text.toLowerCase());
      if (answer || key.name === "escape") question = undefined;
      answer?.();
      return true;
    }
    if (tap) {
      if (key.name === "escape" || matchesShortcut(key, "ctrl+c")) tap = undefined;
      else if (key.name === "enter") {
        if (tap.tempo) setTempo(tap.tempo);
        tap = undefined;
      } else tap.tap(performance.now());
      return true;
    }
    if (matchesShortcut(key, "ctrl+c")) {
      // What began as a radio ends as one.
      if (asRadio && bare) leave();
      else if (copySelection(context())) notify("Copied");
      else if (engine.state.playing) engine.stop();
      else leave();
      return true;
    }
    if (promptKey(key)) return true;
    if (drawer) {
      if (drawer.key(key, host)) return true;
      if (key.name === "escape") {
        show(undefined);
        return true;
      }
      return shortcut(key);
    }
    if (completionKey(key)) return true;
    if (helped && key.name === "escape") return true;
    if (shortcut(key)) return true;
    if (bare) {
      if (radio.on && key.text === "n") nextSong();
      // Emacs keys have their own use for this one, but only in the code.
      else if (radio.on && matchesShortcut(key, "ctrl+k")) show("stations");
      else if (radio.on && key.text === "k") keepSong();
      else bare = false;
      return true;
    }

    // A pasted strudel.cc link opens as the pattern it carries.
    if (key.name === "paste") {
      const linked = fromLink(key.text.trim());
      if (linked !== null) {
        open({ name: metadata(linked).title ?? "from a link", code: linked });
        return true;
      }
    }

    const { revision } = editor;
    const before = editor.state.selection.main.head;
    const taken = settings.keybindings === "vim" ? vim.handle(key, context()) : edit(key, context());
    const typed = key.name === "char" || (key.name === "backspace" && completion !== undefined);
    if (editor.revision !== revision && typed && settings.autocompletion && !(settings.keybindings === "vim" && vim.mode !== "insert")) completion = complete(editor, engine, false);
    else if (editor.revision !== revision || editor.state.selection.main.head !== before) completion = undefined;
    return taken;
  }

  // --- drawing ---------------------------------------------------------------

  /** Where the last error points, when it says. */
  function errorPosition(): number | undefined {
    const { error } = engine.state;
    const place = error?.message.match(/\((\d+):(\d+)\)/);
    if (!place) return undefined;
    const { doc } = editor.state;
    const line = Math.min(doc.lines, Number(place[1]));
    return Math.min(doc.line(line).from + Number(place[2]), doc.length - 1);
  }

  function paintCompletion(): void {
    if (!completion) return;
    const { items, index, from } = completion;
    const visible = Math.min(8, items.length);
    const top = Math.max(0, Math.min(index - 3, items.length - visible));
    const shown = items.slice(top, top + visible);
    const width = Math.min(stage.columns, Math.max(...items.map((item) => item.label.length + item.note.length + 5)));
    const at = code.anchor(from);
    const x = Math.max(0, Math.min(at.x - 1, stage.columns - width));
    const y = at.y + 1 + visible <= foot ? at.y + 1 : at.y - visible;
    shown.forEach((item, offset) => {
      const current = top + offset === index;
      const bg = current ? mix(theme.bg, theme.accent, 0.32) : mix(theme.bg, theme.fg, 0.09);
      stage.shade(x, y + offset, width, 1, bg);
      stage.text(x + 1, y + offset, item.label, theme.fg, { bg });
      if (item.note) stage.text(x + width - 1 - item.note.length, y + offset, item.note, mix(theme.fg, bg, 0.4), { bg });
    });
    const about = items[index].entry?.description.replaceAll("`", "").split(/(?<=\.)\s|\n/)[0];
    if (about && y > at.y && y + visible < foot) {
      const bg = mix(theme.bg, theme.fg, 0.09);
      const text = ` ${about} `.slice(0, stage.columns - x);
      stage.text(x, y + visible, text, mix(theme.fg, bg, 0.3), { bg, italic: true });
    }
  }

  function paintHelp(): void {
    const entry = help && lookup(help.name);
    if (!help || !entry) return;
    const width = Math.min(58, stage.columns - 2);
    const lines = [{ text: entry.name, color: theme.accent }, ...describe(entry, width - 2, theme)];
    const above = help.y > foot - help.y;
    const room = Math.min(14, above ? help.y : foot - help.y - 1);
    const shown = lines.slice(0, room);
    const x = Math.max(0, Math.min(help.x - 1, stage.columns - width));
    const y = above ? help.y - shown.length : help.y + 1;
    const bg = mix(theme.bg, theme.fg, 0.09);
    shown.forEach((line, index) => {
      stage.shade(x, y + index, width, 1, bg);
      stage.text(x + 1, y + index, line.text, line.color, { bg, right: x + width - 1 });
    });
  }

  function paintDrawer(from: Frame): { x: number; y: number } | undefined {
    const target = drawer ? 1 : 0;
    // A frame after a long rest would otherwise take the whole way at once.
    const step = (Math.min(34, from.delta || 33) / 1000) * 16;
    slide += (target - slide) * Math.min(1, step);
    if (Math.abs(target - slide) < 0.01) slide = target;
    const panel = drawer ?? leaving;
    if (slide === 0 || !panel) {
      leaving = undefined;
      drawerX = stage.columns;
      return undefined;
    }
    const width = stage.columns < 76 ? stage.columns : Math.max(44, Math.min(60, Math.round(stage.columns * 0.42)));
    drawerX = stage.columns - Math.round(width * slide);
    for (let y = 0; y < stage.rows; y++) {
      stage.shade(drawerX, y, width, 0.94);
      // The cut edge catches the light.
      stage.text(drawerX, y, "▏", mix(theme.bg, theme.accent, 0.35));
    }
    stage.text(drawerX + 4, 1, panel.title, theme.accent, { bold: true });
    const keysHelp = `${panel.help}   Esc close`.split("   ");
    const lines = [""];
    for (const item of keysHelp) {
      if (lines.at(-1)!.length + item.length + 3 > width - 6) lines.push("");
      lines[lines.length - 1] += `${item}   `;
    }
    const cursor = panel.paint(stage, theme, { x: drawerX + 2, y: 3, columns: width - 4, rows: stage.rows - 5 - lines.length }, host);
    lines.forEach((line, index) => stage.text(drawerX + 4, stage.rows - 1 - lines.length + index, line, theme.muted));
    return drawer ? cursor : undefined;
  }

  function paintFoot(from: Frame): void {
    const y = stage.rows - 1;
    const { state } = engine;
    const right = stage.columns - 2;
    if (tap) {
      const { tempo, count } = tap;
      const x = stage.text(2, y, "Tap Space to the beat", theme.accent, { right }) + 2;
      const far = stage.text(x, y, tempo ? `${tempo} bpm` : "●".repeat(Math.min(3, count)) + "○".repeat(Math.max(0, 3 - count)), theme.fg, { right }) + 3;
      stage.text(far, y, tempo ? "Enter set   Esc leave it" : "Esc leave it", theme.muted, { right });
      return;
    }
    if (question) {
      stage.text(2, y, question.text, theme.accent, { right });
      return;
    }
    if (prompt) {
      const x = stage.text(2, y, `${prompt.label}  `, theme.accent, { right });
      from.cursor = { ...prompt.field.paint(stage, theme, x, y, right, prompt.find ? "Enter next, Up previous, Esc done" : ""), shape: "bar" };
      return;
    }
    let x = stage.text(2, y, state.playing ? "▶" : "■", state.playing ? theme.accent : theme.muted) + 1;
    if (state.playing) {
      const cycle = engine.time;
      x = stage.text(x, y, `${Math.floor(cycle)}`.padStart(3), theme.fg);
      x = stage.text(x, y, `${(cycle % 1).toFixed(2).slice(1)}  `, theme.muted);
      x = stage.text(x, y, `${Number((engine.cps * 60).toFixed(1))} cpm  `, theme.muted);
    } else x += 1;
    const changed = editor.code !== saved || (state.evaluation && state.playing && state.evaluation.code !== editor.code);
    x = stage.text(x, y, page.name, theme.fg, { right }) + (changed ? 1 : 2);
    if (changed) x = stage.text(x, y, "•", theme.accent) + 2;
    if (radio.on) x = stage.text(x, y, radio.playing?.style ? `radio: ${stationName(radio.playing.style)}` : "radio", theme.accent, { right }) + 2;
    if (settings.keybindings === "vim") x = stage.text(x, y, vim.status, theme.accent, { right }) + 2;
    const loading = state.loading ? "Loading sounds" : network.active ? "Loading" : "";
    if (loading) x = stage.text(x, y, `${"⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"[Math.floor(clock / 80) % 10]} ${loading}`, theme.muted, { right }) + 2;

    if (speed) {
      stage.text(right - speed.text.length, y, speed.text, theme.muted);
      if (x + speed.text.length > right) return;
    }
    const hints = speed ? "" : radio.on ? `${radio.playing?.airs === undefined ? "Alt+J next   " : ""}Alt+R radio off   Ctrl+P all` : state.playing ? `Ctrl+S update   ${settings.keybindings === "emacs" ? "Ctrl+C" : "Ctrl+T"} stop   Ctrl+P all` : "Ctrl+S play   Ctrl+P all";
    const problem = state.error?.message ?? (message.error && message.until > performance.now() ? message.text : "");
    if (problem) {
      const lines = wrap(problem.replace(/\s+/g, " "), Math.max(20, Math.min(stage.columns - 4, 96))).slice(0, 3);
      lines.forEach((line, index) => stage.text(2, y - lines.length + index, line, theme.error));
    } else if (message.until > performance.now()) stage.text(x, y, message.text, theme.fg, { right });
    if ((problem || message.until <= performance.now()) && x + hints.length < right) stage.text(right - hints.length, y, hints, theme.muted);
  }

  /** The line under a picture without code: what the radio plays, and what one can do about it. */
  function paintCaption(y: number): void {
    const right = stage.columns - 2;
    const said = message.until > performance.now() ? message : undefined;
    const color = said?.error ? theme.error : theme.fg;
    if (!radio.on) {
      if (said) stage.text(2, y, said.text, color, { right });
      return;
    }
    // The picture reaches down to here, and would show between the words.
    stage.shade(0, y, stage.columns, 1);
    const { playing } = radio;
    const spinner = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"[Math.floor(clock / 80) % 10];
    let x = stage.text(2, y, engine.state.playing ? "▶ " : `${spinner} `, theme.accent);
    x = stage.text(x, y, engine.state.playing ? page.name : "Tuning in", theme.fg, { right }) + 2;
    if (engine.state.playing && playing?.style) x = stage.text(x, y, playing.style === "gmt" ? `${gmt(Date.now(), true)} GMT  ${playing.genre} in ${playing.meter}` : stationName(playing.style), theme.accent, { right }) + 2;
    if (said) stage.text(x, y, said.text, color, { right });
    else {
      const next = playing?.airs === undefined ? "n next" : `Next at ${gmt(playing.airs + SLOT * 1000)}`;
      const some = `${next}   k keep   Ctrl+K station`;
      const hints = [`${some}   F8 picture   Any other key code`, some, `${next}   k keep`].find((each) => x + each.length < right);
      if (hints) stage.text(right - hints.length, y, hints, theme.muted);
    }
  }

  /** The picture behind the code. It is most of the work of a frame, so it is only redone when it is due. */
  function paintPicture(from: Frame, width: number, height: number): void {
    const anew = stage.begin(from, theme.bg);
    const drawn = strudelCanvas();
    const { playing } = engine.state;
    const theirs = drawn.draws > 0 && playing;
    // With the code hidden there has to be something to see.
    const backdrop = bare && settings.backdrop === "none" ? "roll" : settings.backdrop;
    // Lanes and colors belong to the sounds, whatever picture shows them.
    roll.assign(engine.haps);
    const of = `${theirs || backdrop} ${settings.pixels} ${theme.id} ${playing}`;
    const same = !anew && of === pictured.of;
    if (backdrop === "none" && !theirs) {
      if (same) stage.again();
      else stage.blank();
      pictured = { of, at: clock };
      return;
    }
    // A terminal that is slow to take a frame gets a new picture less often, and the code stays quick.
    const pace = Math.max(900 / settings.pictureFps, (output?.cost ?? 0) * 4);
    if (same && clock >= pictured.at && clock - pictured.at < pace) return stage.again();
    pictured = { of, at: clock };

    const picture = stage.canvas();
    if (theirs) picture.drawImage(drawn, 0, 0);
    else if (backdrop === "roll") {
      const radius = Math.min(height * 0.62, width * 0.34);
      roll.draw(picture, engine, theme, bare ? { x: width / 2, y: height / 2, radius } : { x: width * 0.68, y: height * 0.48, radius }, clock);
    } else scenes[backdrop]?.({ context: picture, engine, theme, roll, width, height, clock });
    // The fire already shows the sound where the wave would be.
    if (backdrop !== "oven" || theirs) {
      const scope = backdrop === "scope" && !theirs;
      drawWave(picture, engine.wave(), theme, { x: 0, y: scope ? height * 0.2 : height - (bare && radio.on ? 17 : 13), width, height: scope ? height * 0.6 : 11 }, playing ? 1 : 0.35);
    }
    stage.finish(settings.pixels);
  }

  /** Keeps the numbers for "Show drawing speed", and sums them up twice a second. */
  function measure(begun: number): void {
    if (!speed) return;
    speed.costs.push(performance.now() - begun);
    const passed = clock - speed.at;
    if (passed < 500) return;
    const { frames, sent } = output?.count() ?? { frames: speed.costs.length, sent: 0 };
    const cost = output?.cost ?? 0;
    const mean = speed.costs.reduce((sum, each) => sum + each, 0) / speed.costs.length;
    speed = { at: clock, costs: [], text: `${Math.round((frames * 1000) / passed)} fps   ${mean.toFixed(1)} ms draw   ${cost.toFixed(1)} ms send   ${Math.round(sent / passed)} KB/s` };
  }

  /** The logo, over what is there from the column that it has not given back yet. False when there is none. */
  function paintIntro(from: Frame, passed: number): boolean {
    const { columns, rows } = from.rect;
    const unit = logoUnit(columns, rows);
    // A frame that took long, as the first ones do, holds the picture up rather than skip a part of it.
    if (intro) intro.time += Math.max(0, Math.min(40, passed));
    if (!intro || !unit || intro.time >= GONE) {
      intro = undefined;
      return false;
    }
    if (introCanvas.width !== columns * 2) introCanvas.width = columns * 2;
    if (introCanvas.height !== rows * 4) introCanvas.height = rows * 4;
    const inks = { dough: theme.fg, fillings: theme.fillings, page: theme.bg, now: theme.accent };
    const reached = Math.floor(drawSplash(introCanvas.getContext("2d"), inks, columns * 2, rows * 4, unit, intro.time) / 2);
    if (reached === 0) {
      stage.begin(from, theme.bg);
      stage.blank();
      pictured = { of: "", at: clock };
    } else {
      paintPage(from);
      if (from.cursor && from.cursor.x >= reached) from.cursor = null;
    }
    // Dots and shades have no room for its colors.
    stage.blit(introCanvas, 0, 0, settings.pixels === "half" ? "half" : "quadrant", true, { ...from.rect, x: reached, columns: columns - reached }, true);
    return true;
  }

  function view(from: Frame): void {
    const passed = from.time - clock;
    frame = from;
    clock = from.time;
    motion.clock = clock;
    motion.moving = false;
    runRadio();
    const begun = performance.now();
    resizePage(from.rect.columns * 2, from.rect.rows * 4);
    if (!intro || !paintIntro(from, passed)) paintPage(from);
    measure(begun);
  }

  function paintPage(from: Frame): void {
    const { columns, rows } = from.rect;
    // Keys draw frames in between; Strudel's own drawing keeps to the beat.
    if (clock - ran > 700 / settings.fps || clock < ran) {
      ran = clock;
      runFrames(performance.now());
    }
    foot = rows - 3;
    paintPicture(from, columns * 2, rows * 4);
    const theirs = strudelCanvas();
    if (theirs.draws > 0 && engine.state.playing) paintMarks(stage, theme, theirs, 0, 0, from.rect);
    if (bare) {
      paintCaption(rows - 1);
      const typed = paintDrawer(from);
      if (typed) from.cursor = { ...typed, shape: "bar" };
      return;
    }

    const typing = !drawer && !prompt && !question;
    const flash = settings.flash ? Math.max(0, 1 - (clock - evaluatedAt) / 260) : 0;
    code.paint(from, stage, theme, { x: 2, y: 1, columns: Math.min(columns - 4, 110), rows: Math.max(1, foot - 1) }, engine, roll, {
      focused: typing,
      flash: engine.state.error ? 0 : flash,
      block: settings.keybindings === "vim" && vim.mode !== "insert",
      error: errorPosition(),
    });
    if (!editor.code && page.kind !== "file") stage.text(code.anchor(0).x, 1, "Write a pattern, or press Ctrl+O to open one", theme.muted);

    if (settings.tooltips && typing && !hover.done && performance.now() - hover.since > 500) {
      hover.done = true;
      const at = code.under(hover.x, hover.y);
      const word = at < 0 ? undefined : editor.wordAt(at);
      if (word && lookup(word.text) && !/String|Comment/.test(editor.syntaxAt(word.to))) help = { name: word.text, ...code.anchor(word.from), at: word.from };
    }
    paintFoot(from);
    if (typing) {
      paintCompletion();
      paintHelp();
    }
    const cursor = paintDrawer(from);
    if (cursor) from.cursor = { ...cursor, shape: "bar" };
  }

  /** Whether the next frame will differ from this one. */
  const moving = () => intro !== undefined || engine.state.playing || motion.moving || slide % 1 !== 0 || (slide === 1) !== (drawer !== undefined) || clock - evaluatedAt < 800;

  load(first);
  watch();
  if (asRadio) startRadio();

  return {
    view,
    keys,
    editor,
    evaluate,
    radio,
    show,
    /** How long the picture can wait for its next frame, in milliseconds. */
    get rest() {
      if (moving()) return 1000 / settings.fps;
      const waiting = engine.state.loading || network.active || settings.backdrop !== "none";
      return waiting ? 90 : 250;
    },
    moving,
    /** What scrolled on the screen since this was last asked. */
    shift: code.shift,
  };
}
