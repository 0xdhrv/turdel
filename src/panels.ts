// The drawers: everything that is not the code or the sound. One is open at a
// time, sliding in from the right over the picture.
import { type Key, matchesShortcut } from "tui";
import { type Host, type Panel, createChoice, createField, isText, row, wheelRows, wrap } from "./drawer.ts";
import type { Sound, SoundGroup } from "./engine.ts";
import { outlinePanel, slidersPanel, tracksPanel, versionsPanel } from "./playing.ts";
import { clearLog, entries } from "./log.ts";
import { type SavedPattern, freeName, listExamples, listPatterns, metadata, renamePattern, savePattern, trashPattern } from "./patterns.ts";
import { type Entry, reference } from "./reference.ts";
import type { ExportJob } from "./render.ts";
import { type Station, stationName, stations } from "./radio.ts";
import { createScroll } from "./scroll.ts";
import { type Settings, backdrops, changeSetting, pixelStyles, settings } from "./settings.ts";
import { type Rgb, type Theme, loadTheme, mix, themeLabel, themeNames } from "./theme.ts";

// --- patterns --------------------------------------------------------------

function patternsPanel(): Panel {
  const choice = createChoice();
  const field = createField();
  let mine: SavedPattern[] = [];
  let examples: SavedPattern[] = [];
  let asking: "rename" | "delete" | undefined;
  const all = () => [...mine, ...examples];
  const refresh = () => {
    mine = listPatterns();
    examples = listExamples();
  };
  const current = () => all()[choice.index];
  const open = (host: Host, pattern: SavedPattern) => host.open(pattern);

  return {
    title: "Patterns",
    help: "Enter open   n new   d copy   r rename   x delete",
    opened: refresh,
    paint(stage, theme, area, host) {
      const items = all();
      // Two headings and the gap between them share the space with the items.
      const heading = (index: number) => (index < mine.length ? 1 : 3) + (mine.length ? 0 : 1);
      choice.fit(items.length, area.rows - 6);
      let y = area.y;
      const line = (index: number) => area.y + index - choice.top + heading(index);
      if (choice.top === 0) {
        stage.text(area.x + 2, y++, "Yours", theme.muted);
        if (!mine.length) stage.text(area.x + 2, y, "None yet. Press n to start one.", theme.muted);
      }
      if (mine.length >= choice.top) stage.text(area.x + 2, line(mine.length) - 1, "Examples", theme.muted);
      let cursor: { x: number; y: number } | undefined;
      items.forEach((pattern, index) => {
        const at = line(index);
        if (index < choice.top || at >= area.y + area.rows - 1) return;
        const { by } = metadata(pattern.code);
        const selected = index === choice.index;
        if (selected && asking === "rename") {
          row(stage, theme, area, at, "", true);
          cursor = field.paint(stage, theme, area.x + 2, at, area.x + area.columns, "Name");
          return;
        }
        const playing = pattern.name === host.currentName();
        row(stage, theme, area, at, pattern.name, selected, by && !pattern.example ? `by ${by}` : playing ? "open" : "", playing ? theme.accent : theme.fg);
      });
      if (asking === "delete" && current()) stage.text(area.x + 2, area.y + area.rows - 1, `Move "${current().name}" to the trash? y / n`, theme.error);
      return cursor;
    },
    click(at, _, host) {
      const items = all();
      for (let index = 0; index < items.length; index++) {
        const offset = index - choice.top + (index < mine.length ? 1 : 3) + (mine.length ? 0 : 1);
        if (offset !== at) continue;
        choice.set(index);
        open(host, items[index]);
      }
    },
    key(key, host) {
      const pattern = current();
      if (asking === "delete") {
        if (isText(key) && key.text === "y" && pattern) {
          trashPattern(pattern);
          host.notify(`Moved "${pattern.name}" to the trash`);
          refresh();
        }
        asking = undefined;
        return true;
      }
      if (asking === "rename") {
        if (key.name === "enter" && field.value.trim() && pattern) {
          const name = renamePattern(pattern, field.value);
          host.renamed(pattern.name, name);
          asking = undefined;
          refresh();
          choice.set(mine.findIndex((each) => each.name === name));
        } else if (key.name === "escape") asking = undefined;
        else field.key(key);
        return true;
      }
      if (choice.key(key)) return true;
      if (key.name === "enter" && pattern) {
        open(host, pattern);
        return true;
      }
      if (!isText(key)) return false;
      if (key.text === "n") {
        const name = freeName("untitled");
        host.open({ name, code: "", path: savePattern(name, "") });
        host.close();
      } else if (key.text === "d" && pattern) {
        savePattern(freeName(pattern.name), pattern.code);
        refresh();
        choice.set(0);
      } else if ((key.text === "r" || key.text === "x") && pattern) {
        if (pattern.example) host.notify("Examples stay as they are. Press d to make a copy.");
        else {
          asking = key.text === "r" ? "rename" : "delete";
          field.value = pattern.name;
        }
      }
      return true;
    },
  };
}

// --- sounds ----------------------------------------------------------------

function soundsPanel(): Panel {
  const choice = createChoice();
  const field = createField();
  const groups: (SoundGroup | "all")[] = ["all", "samples", "drums", "synths", "soundfonts", "user"];
  /** What the kinds are called on screen, short enough for one line. */
  const labels = groups.map((name) => (name === "soundfonts" ? "fonts" : name === "user" ? "yours" : name));
  let group = 0;
  let variation = 0;
  let sounds: Sound[] = [];
  let shown: Sound[] = [];
  let made = "";
  const refresh = (host: Host) => {
    sounds = host.engine.sounds();
    made = "";
  };
  const filter = () => {
    const key = `${sounds.length} ${group} ${field.value}`;
    if (key === made) return;
    made = key;
    const words = field.value.toLowerCase().split(" ").filter(Boolean);
    shown = sounds.filter((sound) => (group === 0 || sound.group === groups[group]) && words.every((word) => sound.name.includes(word)));
    choice.set(0);
    variation = 0;
  };
  const move = (key: Key) => {
    const before = choice.index;
    if (!choice.key(key)) return false;
    if (choice.index !== before) variation = 0;
    return true;
  };

  return {
    title: "Sounds",
    help: "Enter hear   Tab insert   ←→ variation   Ctrl+←→ kind",
    opened: refresh,
    paint(stage, theme, area, host) {
      if (host.engine.state.loading) refresh(host);
      filter();
      const cursor = field.paint(stage, theme, area.x + 2, area.y, area.x + area.columns, `Search ${sounds.length} sounds`);
      let x = area.x + 2;
      labels.forEach((name, index) => {
        x = stage.text(x, area.y + 2, name, index === group ? theme.accent : theme.muted, { underline: index === group }) + 2;
      });
      const list = { ...area, y: area.y + 4, rows: area.rows - 4 };
      choice.fit(shown.length, list.rows);
      if (!shown.length) stage.text(area.x + 2, list.y, host.engine.state.loading ? "Loading sounds…" : "No sounds match", theme.muted);
      for (let index = 0; index < list.rows; index++) {
        const sound = shown[choice.top + index];
        if (!sound) break;
        const selected = choice.top + index === choice.index;
        const note = selected && sound.count > 1 ? `‹ :${variation} of ${sound.count} ›` : sound.count > 1 ? String(sound.count) : "";
        row(stage, theme, list, list.y + index, sound.name, selected, note);
      }
      return cursor;
    },
    click(at, column, host) {
      if (at === 2) {
        let x = 2;
        labels.forEach((name, index) => {
          if (column >= x && column < x + name.length) group = index;
          x += name.length + 2;
        });
      }
      const sound = shown[choice.top + at - 4];
      if (at < 4 || !sound) return;
      if (choice.index !== choice.top + at - 4) variation = 0;
      choice.set(choice.top + at - 4);
      void host.engine.preview(sound, variation);
    },
    key(key, host) {
      const sound = shown[choice.index];
      if ((key.ctrl || key.alt) && (key.name === "left" || key.name === "right")) {
        group = (group + (key.name === "left" ? groups.length - 1 : 1)) % groups.length;
        return true;
      }
      if (move(key)) return true;
      if (key.name === "enter" && sound) void host.engine.preview(sound, variation);
      else if ((key.name === "left" || key.name === "right") && sound) {
        variation = (variation + (key.name === "left" ? sound.count - 1 : 1)) % sound.count;
        void host.engine.preview(sound, variation);
      } else if (key.name === "tab" && sound) {
        host.insert(variation ? `${sound.name}:${variation}` : sound.name);
        host.close();
      } else return field.key(key);
      return true;
    },
  };
}

// --- reference -------------------------------------------------------------

/** Lays out one entry of the reference, for the panel and for tooltips. */
export function describe(entry: Entry, columns: number, theme: Theme): { text: string; color: Rgb; example?: string }[] {
  const lines: { text: string; color: Rgb; example?: string }[] = [];
  const add = (text: string, color: Rgb, example?: string) => lines.push(...wrap(text, columns).map((line) => ({ text: line, color, example })));
  if (entry.synonyms.length) add(`also ${entry.synonyms.join(", ")}`, theme.muted);
  const plain = (text: string) => text.replaceAll("`", "").replace(/\{@link (?:\w+#)?([^}]+)\}/g, "$1");
  add(plain(entry.description), theme.fg);
  for (const { name, type, description } of entry.params) {
    lines.push({ text: "", color: theme.fg });
    add(`${name}${type ? `  ${type}` : ""}`, theme.accent);
    if (description) add(plain(description), theme.muted);
  }
  for (const example of entry.examples) {
    lines.push({ text: "", color: theme.fg });
    add(example, mix(theme.fg, theme.fillings[0], 0.6), example);
  }
  return lines;
}

function referencePanel(): Panel & { show: (name: string) => void } {
  const choice = createChoice();
  const field = createField();
  let shown = reference;
  let made = "";
  let reading = false;
  const scroll = createScroll();
  /** The first row of the text, below the list it was picked from. */
  let below = 0;
  const filter = () => {
    if (field.value === made) return;
    made = field.value;
    const query = field.value.toLowerCase().trim();
    const rank = ({ name, synonyms, tags, description }: Entry) => {
      const names = [name, ...synonyms].map((each) => each.toLowerCase());
      if (names.includes(query)) return 0;
      if (names.some((each) => each.startsWith(query))) return 1;
      if (names.some((each) => each.includes(query))) return 2;
      if (tags.some((tag) => tag.includes(query))) return 3;
      return description.toLowerCase().includes(query) ? 4 : 9;
    };
    shown = query
      ? reference
          .map((entry) => ({ entry, rank: rank(entry) }))
          .filter((each) => each.rank < 9)
          .sort((a, b) => a.rank - b.rank)
          .map((each) => each.entry)
      : reference;
    choice.set(0);
    scroll.to(0, false);
  };

  return {
    title: "Reference",
    help: "Enter read   Tab insert   Ctrl+T try the example",
    show(name) {
      field.value = name;
      reading = true;
    },
    paint(stage, theme, area) {
      filter();
      const cursor = field.paint(stage, theme, area.x + 2, area.y, area.x + area.columns, `Search ${reference.length} functions`);
      const entry = shown[choice.index];
      const listed = reading ? Math.min(5, shown.length) : area.rows - 2;
      const list = { ...area, y: area.y + 2, rows: listed };
      choice.fit(shown.length, listed);
      if (!shown.length) stage.text(area.x + 2, list.y, "Nothing matches", theme.muted);
      for (let index = 0; index < listed; index++) {
        const item = shown[choice.top + index];
        if (!item) break;
        row(stage, theme, list, list.y + index, item.name, choice.top + index === choice.index, item.tags.filter((tag) => tag !== "superdough")[0]?.replaceAll("_", " ") ?? "");
      }
      if (reading && entry) {
        const lines = describe(entry, area.columns - 3, theme);
        const rows = area.rows - listed - 3;
        scroll.fit(lines.length - rows);
        below = list.y + listed;
        const top = scroll.step(rows);
        lines.slice(top, top + rows).forEach((line, index) => stage.text(area.x + 2, list.y + listed + 1 + index, line.text, line.color));
      }
      return cursor;
    },
    click(at) {
      if (at < 2) return;
      choice.set(choice.top + at - 2);
      reading = true;
      scroll.to(0, false);
    },
    key(key, host) {
      const entry = shown[choice.index];
      if (matchesShortcut(key, "ctrl+t") && entry?.examples.length) {
        host.open({ name: entry.name, code: entry.examples[0] });
        return true;
      }
      if (reading && (key.name === "pageup" || key.name === "pagedown")) {
        scroll.by(key.name === "pageup" ? -8 : 8, settings.smoothScrolling);
        return true;
      }
      if (reading && key.mouse && key.mouse.y > below) {
        scroll.by(wheelRows(key), settings.smoothScrolling);
        return true;
      }
      if (reading && key.name === "escape") {
        reading = false;
        return true;
      }
      if (choice.key(key)) {
        if (!key.mouse) scroll.to(0, false);
        return true;
      }
      if (key.name === "enter") reading = !reading;
      else if (key.name === "tab" && entry) {
        host.insert(entry.name);
        host.close();
      } else return field.key(key);
      return true;
    },
  };
}

// --- console ---------------------------------------------------------------

function consolePanel(): Panel {
  const scroll = createScroll();
  /** Laid out once per change: a long log is a lot to wrap in every frame. */
  let laid = { key: "", lines: [] as { line: string; color: Rgb }[] };
  const layout = (theme: Theme, columns: number) =>
    entries.flatMap((entry) => {
      const color = entry.kind === "error" ? theme.error : entry.kind === "warning" ? theme.fillings[0] : entry.kind === "highlight" ? theme.accent : theme.fg;
      const text = entry.count > 1 ? `${entry.message} ×${entry.count}` : entry.message;
      return wrap(text, columns - 3).map((line, index) => ({ line, color: index || entry.kind !== "log" ? color : mix(color, theme.bg, 0.15) }));
    });
  return {
    title: "Console",
    help: "↑↓ scroll  x clear",
    paint(stage, theme, area) {
      const last = entries.at(-1);
      const key = `${theme.id} ${area.columns} ${entries.length} ${last?.time} ${last?.count}`;
      if (laid.key !== key) laid = { key, lines: layout(theme, area.columns) };
      const { lines } = laid;
      if (!lines.length) stage.text(area.x + 2, area.y, "Nothing logged yet", theme.muted);
      // Counted from the end, so that what is new comes into view by itself.
      scroll.fit(lines.length - area.rows);
      const end = lines.length - scroll.step(area.rows);
      lines.slice(Math.max(0, end - area.rows), end).forEach(({ line, color }, index) => stage.text(area.x + 2, area.y + index, line, color));
      return undefined;
    },
    key(key) {
      const glide = settings.smoothScrolling;
      if (key.mouse) scroll.by(-wheelRows(key), glide);
      else if (key.name === "up" || key.name === "down") scroll.by(key.name === "up" ? 1 : -1, false);
      else if (key.name === "pageup" || key.name === "pagedown") scroll.by(key.name === "pageup" ? 15 : -15, glide);
      else if (isText(key) && key.text === "x") clearLog();
      else return false;
      return true;
    },
  };
}

// --- settings --------------------------------------------------------------

interface Choice {
  key: keyof Settings;
  label: string;
  section: string;
  options: { value: any; label: string }[];
}

const onOff = [
  { value: true, label: "on" },
  { value: false, label: "off" },
];
const plainOptions = (...values: (string | number)[]) => values.map((value) => ({ value, label: String(value) }));

function settingsPanel(): Panel {
  const choice = createChoice();
  let devices = [{ value: "", label: "system default" }];
  const items = (): Choice[] => [
    { section: "Look", key: "theme", label: "Theme", options: themeNames().map((value) => ({ value, label: themeLabel(value) })) },
    { section: "Look", key: "backdrop", label: "Backdrop", options: plainOptions(...backdrops) },
    { section: "Look", key: "pixels", label: "Pixels", options: plainOptions(...pixelStyles) },
    { section: "Look", key: "fps", label: "Frames per second", options: plainOptions(15, 30, 60) },
    { section: "Look", key: "pictureFps", label: "Backdrop frames per second", options: plainOptions(10, 15, 30, 60) },
    { section: "Look", key: "splash", label: "Logo at the start", options: onOff },
    { section: "Editor", key: "keybindings", label: "Keys", options: plainOptions("default", "vim", "emacs") },
    { section: "Editor", key: "smoothScrolling", label: "Smooth scrolling", options: onOff },
    {
      section: "Editor",
      key: "scrollSpeed",
      label: "Scroll speed",
      options: [
        { value: 0.5, label: "slow" },
        { value: 1, label: "normal" },
        { value: 2, label: "fast" },
      ],
    },
    { section: "Editor", key: "lineNumbers", label: "Line numbers", options: onOff },
    { section: "Editor", key: "lineWrapping", label: "Wrap long lines", options: onOff },
    { section: "Editor", key: "activeLine", label: "Highlight current line", options: onOff },
    { section: "Editor", key: "bracketMatching", label: "Match brackets", options: onOff },
    { section: "Editor", key: "bracketClosing", label: "Close brackets", options: onOff },
    { section: "Editor", key: "tabIndentation", label: "Tab indents", options: onOff },
    { section: "Editor", key: "multiCursor", label: "Several cursors", options: onOff },
    { section: "Editor", key: "autocompletion", label: "Suggest while typing", options: onOff },
    { section: "Editor", key: "tooltips", label: "Explain on hover", options: onOff },
    { section: "Editor", key: "patternHighlighting", label: "Light up events", options: onOff },
    { section: "Editor", key: "flash", label: "Flash on evaluate", options: onOff },
    { section: "Radio", key: "station", label: "Plays", options: stations.map((value) => ({ value, label: stationName(value) })) },
    { section: "Audio", key: "audioDevice", label: "Output", options: devices },
    { section: "Audio", key: "maxPolyphony", label: "Voices at once", options: plainOptions(16, 32, 64, 128, 256, 512) },
    { section: "Audio", key: "multiChannelOrbits", label: "Orbits to own channels", options: onOff },
  ];
  /** Rows including the section headings. */
  const lines = () => {
    const all: (Choice | string)[] = [];
    items().forEach((item, index, list) => {
      if (item.section !== list[index - 1]?.section) all.push(...(index ? ["", item.section] : [item.section]));
      all.push(item);
    });
    return all;
  };
  const step = (item: Choice, direction: number, host: Host) => {
    const at = item.options.findIndex((option) => option.value === settings[item.key]);
    const next = item.options[(at + direction + item.options.length) % item.options.length];
    changeSetting(item.key, next.value as never);
    host.settingsChanged(item.key);
  };
  const scroll = createScroll();
  let top = 0;
  let loose = false;

  return {
    title: "Settings",
    help: "←→ change",
    opened(host) {
      host.engine.devices().then(
        (found) => (devices = [devices[0], ...found.filter((device) => device.id && device.id !== "default").map((device) => ({ value: device.id, label: device.label }))]),
        () => {},
      );
    },
    paint(stage, theme, area) {
      const list = items();
      choice.fit(list.length, list.length);
      const all = lines();
      const at = all.indexOf(all.find((line) => typeof line !== "string" && line.key === list[choice.index].key)!);
      scroll.fit(all.length - area.rows);
      if (!loose) scroll.to(Math.max(at - area.rows + 2, Math.min(scroll.goal, Math.max(0, at - 1))), settings.smoothScrolling && Math.abs(at - top) > area.rows);
      top = scroll.step(area.rows);
      all.slice(top, top + area.rows).forEach((line, index) => {
        if (typeof line === "string") {
          stage.text(area.x + 2, area.y + index, line, theme.muted);
          return;
        }
        const label = line.options.find((option) => option.value === settings[line.key])?.label ?? String(settings[line.key]);
        const selected = top + index === at;
        row(stage, theme, area, area.y + index, line.label, selected, selected ? `‹ ${label.slice(0, 26)} ›` : label.slice(0, 26));
      });
      return undefined;
    },
    click(at, _, host) {
      const line = lines()[top + at];
      if (!line || typeof line === "string") return;
      choice.set(items().findIndex((item) => item.key === line.key));
      loose = true;
      step(line, 1, host);
    },
    key(key, host) {
      loose = key.mouse !== undefined;
      if (key.mouse) {
        scroll.by(wheelRows(key), settings.smoothScrolling);
        return true;
      }
      if (choice.key(key)) return true;
      const item = items()[choice.index];
      const space = isText(key) && key.text === " ";
      if (key.name === "left" || key.name === "right" || key.name === "enter" || space) step(item, key.name === "left" ? -1 : 1, host);
      else return false;
      return true;
    },
  };
}

// --- themes ----------------------------------------------------------------

function themesPanel(): Panel {
  const choice = createChoice();
  const field = createField();
  let shown: string[] = [];
  const keep = (name: string | undefined, host: Host) => {
    if (!name) return;
    changeSetting("theme", name);
    host.close();
  };
  return {
    title: "Themes",
    help: "↑↓ try   Enter keep",
    opened() {
      field.value = "";
      shown = themeNames();
      choice.set(Math.max(0, shown.indexOf(settings.theme)));
    },
    // Whatever was only tried goes; what was kept is the setting by now.
    closed: (host) => host.tryTheme(),
    paint(stage, theme, area) {
      const cursor = field.paint(stage, theme, area.x + 2, area.y, area.x + area.columns, `Search ${themeNames().length} themes`);
      const list = { ...area, y: area.y + 2, rows: area.rows - 2 };
      choice.fit(shown.length, list.rows);
      if (!shown.length) stage.text(area.x + 2, list.y, "Nothing matches", theme.muted);
      for (let index = 0; index < list.rows; index++) {
        const name = shown[choice.top + index];
        if (!name) break;
        const y = list.y + index;
        row(stage, theme, list, y, themeLabel(name), choice.top + index === choice.index);
        // Its own colors on its own page, so that the list can be judged at a glance.
        const { bg, fg, fillings } = loadTheme(name);
        let x = area.x + area.columns - 15;
        x = stage.text(x, y, " a ", fg, { bg });
        for (let filling = 0; filling < 6; filling++) x = stage.text(x, y, filling < fillings.length ? "■ " : "  ", fillings[filling] ?? bg, { bg });
      }
      return cursor;
    },
    click: (at, _, host) => keep(at >= 2 ? shown[choice.top + at - 2] : undefined, host),
    key(key, host) {
      if (key.name === "enter") keep(shown[choice.index], host);
      else if (choice.key(key)) {
        if (!key.mouse) host.tryTheme(shown[choice.index]);
      }
      else if (field.key(key)) {
        const words = field.value.toLowerCase().split(" ");
        shown = themeNames().filter((name) => words.every((word) => themeLabel(name).toLowerCase().includes(word)));
        choice.set(0);
        host.tryTheme(shown[0]);
      } else return false;
      return true;
    },
  };
}

// --- export ----------------------------------------------------------------

function exportPanel(): Panel {
  const choice = createChoice();
  const options = { start: "0", end: "8", rate: "48000", polyphony: "128", file: "" };
  const fields = [
    ["start", "From cycle"],
    ["end", "To cycle"],
    ["rate", "Sample rate"],
    ["polyphony", "Voices at once"],
    ["file", "File"],
  ] as const;
  let fresh = true;
  let job: ExportJob | undefined;
  const begin = (host: Host) => {
    const [start, end, sampleRate, maxPolyphony] = [options.start, options.end, options.rate, options.polyphony].map(Number);
    if (!(end > start) || start < 0) return host.notify("The last cycle has to come after the first");
    if (!(sampleRate >= 8000 && sampleRate <= 96000)) return host.notify("The sample rate has to be between 8000 and 96000");
    job = host.startExport({ code: host.code(), start, end, sampleRate, maxPolyphony: maxPolyphony || 128, multiChannelOrbits: settings.multiChannelOrbits, file: options.file });
  };
  return {
    title: "Export",
    help: "↑↓ field  Enter export",
    opened(host) {
      options.file = `${host.currentName() || "strudel"}.wav`;
      if (job?.state !== "running") job = undefined;
      fresh = true;
    },
    paint(stage, theme, area) {
      choice.fit(fields.length, fields.length);
      let cursor: { x: number; y: number } | undefined;
      fields.forEach(([key, label], index) => {
        const y = area.y + index * 2;
        stage.text(area.x + 2, y, label, theme.muted);
        const x = area.x + 19;
        const selected = index === choice.index;
        if (selected) stage.text(area.x, y, "▌", theme.accent);
        const end = stage.text(x, y, options[key], theme.fg, { bg: selected && fresh ? theme.selection : undefined });
        if (selected) cursor = { x: Math.min(end, area.x + area.columns - 1), y };
      });
      const y = area.y + fields.length * 2 + 1;
      const cells = area.columns - 4;
      if (!job) stage.text(area.x + 2, y, "Press Enter to render the code to a WAV file.", theme.fg);
      else if (job.state === "failed") wrap(job.message, cells).forEach((line, index) => stage.text(area.x + 2, y + index, line, theme.error));
      else {
        const done = Math.round(job.progress * cells);
        stage.text(area.x + 2, y, "━".repeat(done), theme.accent);
        stage.text(area.x + 2 + done, y, "━".repeat(cells - done), mix(theme.bg, theme.fg, 0.25));
        wrap(job.state === "done" ? `Saved ${job.message}` : job.message, cells).forEach((line, index) => stage.text(area.x + 2, y + 1 + index, line, theme.fg));
      }
      return cursor;
    },
    click(at) {
      if (at % 2 === 0 && fields[at / 2]) choice.set(at / 2);
      fresh = true;
    },
    key(key, host) {
      if (choice.key(key) || key.name === "tab") {
        if (key.name === "tab") choice.set((choice.index + (key.shift ? fields.length - 1 : 1)) % fields.length);
        fresh = true;
        return true;
      }
      const [field] = fields[choice.index];
      if (key.name === "enter") {
        if (job?.state !== "running") begin(host);
      } else if (key.name === "backspace") options[field] = fresh ? "" : options[field].slice(0, -1);
      else if (isText(key)) {
        if (field !== "file" && !/[\d.]/.test(key.text)) return true;
        options[field] = (fresh ? "" : options[field]) + key.text;
      } else return false;
      fresh = false;
      return true;
    },
  };
}

// --- commands --------------------------------------------------------------

export interface Command {
  name: string;
  keys: string;
  run: () => void;
}

function commandsPanel(commands: Command[]): Panel {
  const choice = createChoice();
  const field = createField();
  let shown = commands;
  const run = (command: Command | undefined, host: Host) => {
    if (!command) return;
    host.close();
    command.run();
  };
  return {
    title: "Commands",
    help: "Enter run",
    opened() {
      field.value = "";
      shown = commands;
      choice.set(0);
    },
    paint(stage, theme, area) {
      const cursor = field.paint(stage, theme, area.x + 2, area.y, area.x + area.columns, "What do you want to do?");
      const list = { ...area, y: area.y + 2, rows: area.rows - 2 };
      choice.fit(shown.length, list.rows);
      if (!shown.length) stage.text(area.x + 2, list.y, "Nothing matches", theme.muted);
      for (let index = 0; index < list.rows; index++) {
        const command = shown[choice.top + index];
        if (command) row(stage, theme, list, list.y + index, command.name, choice.top + index === choice.index, command.keys);
      }
      return cursor;
    },
    click: (at, _, host) => run(at >= 2 ? shown[choice.top + at - 2] : undefined, host),
    key(key, host) {
      if (choice.key(key)) return true;
      if (key.name === "enter") run(shown[choice.index], host);
      else if (field.key(key)) {
        const words = field.value.toLowerCase().split(" ");
        shown = commands.filter(({ name }) => words.every((word) => name.toLowerCase().includes(word)));
        choice.set(0);
      } else return false;
      return true;
    },
  };
}

// --- stations --------------------------------------------------------------

function stationsPanel(): Panel {
  const choice = createChoice();
  const field = createField();
  let shown = stations;
  const pick = (station: Station | undefined, host: Host) => {
    if (!station) return;
    host.close();
    if (station !== host.station()) host.tuneIn(station);
  };
  return {
    title: "Radio stations",
    help: "Enter tune in",
    opened(host) {
      field.value = "";
      shown = stations;
      choice.set(Math.max(0, stations.indexOf(host.station() ?? "all")));
    },
    paint(stage, theme, area, host) {
      const cursor = field.paint(stage, theme, area.x + 2, area.y, area.x + area.columns, `Search ${stations.length} stations`);
      const list = { ...area, y: area.y + 2, rows: area.rows - 2 };
      const now = host.station();
      choice.fit(shown.length, list.rows);
      if (!shown.length) stage.text(area.x + 2, list.y, "Nothing matches", theme.muted);
      for (let index = 0; index < list.rows; index++) {
        const station = shown[choice.top + index];
        if (station) row(stage, theme, list, list.y + index, stationName(station), choice.top + index === choice.index, station === now ? "on" : "", station === now ? theme.accent : theme.fg);
      }
      return cursor;
    },
    click: (at, _, host) => pick(at >= 2 ? shown[choice.top + at - 2] : undefined, host),
    key(key, host) {
      if (choice.key(key)) return true;
      if (key.name === "enter") pick(shown[choice.index], host);
      else if (field.key(key)) {
        const query = field.value.toLowerCase().trim();
        const names = (station: Station) => [station, stationName(station).toLowerCase()];
        const matches = stations.filter((station) => query.split(" ").every((word) => names(station).some((name) => name.includes(word))));
        // "dance" is Dance first, and only then Dancehall.
        const exact = matches.filter((station) => names(station).includes(query));
        shown = [...exact, ...matches.filter((station) => !exact.includes(station))];
        choice.set(0);
      } else return false;
      return true;
    },
  };
}

export type PanelName = "stations" | "commands" | "patterns" | "sounds" | "reference" | "console" | "export" | "settings" | "themes" | "sliders" | "tracks" | "outline" | "versions";

export const createPanels = (commands: Command[]) => ({
  stations: stationsPanel(),
  commands: commandsPanel(commands),
  patterns: patternsPanel(),
  sounds: soundsPanel(),
  reference: referencePanel(),
  console: consolePanel(),
  export: exportPanel(),
  settings: settingsPanel(),
  themes: themesPanel(),
  sliders: slidersPanel(),
  tracks: tracksPanel(),
  outline: outlinePanel(),
  versions: versionsPanel(),
});

