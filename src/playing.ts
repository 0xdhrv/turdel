// The drawers for playing with what is there rather than writing more of it:
// sliders, tracks, the parts of the code, and the versions that came before.
import { type Host, type Panel, createChoice, createField, isText, row } from "./drawer.ts";
import type { SliderSpec } from "./engine.ts";
import type { Rgb } from "./theme.ts";
import { mix } from "./theme.ts";
import { type Version, versionsOf, whatChanged } from "./versions.ts";

// --- sliders ---------------------------------------------------------------

/** What to call a slider: the constant it is, or the method it sets and whose. */
export function sliderName(code: string, at: number): string {
  const line = code.slice(0, at).split("\n").at(-1)!;
  // The innermost call that is still open around the slider is the one it feeds.
  const method = line.match(/([\w$]+)\s*\((?:[^()]|\([^()]*\))*slider\(\s*$/)?.[1];
  const constant = line.match(/(?:const|let|var)\s+([\w$]+)\s*=\s*slider\(\s*$/)?.[1];
  if (constant) return constant;
  const owner = [...code.slice(0, at).matchAll(/^(?:(?:const|let|var)\s+([\w$]+)\s*=|([\w$]+)\s*:)/gm)].at(-1);
  const whose = (owner?.[1] ?? owner?.[2] ?? "").replace(/[$_]/g, "");
  return [whose, method].filter(Boolean).join(" ") || "slider";
}

/** Names for all of them. Those that would be called the same go by the sound they belong to. */
export function sliderNames(code: string, places: number[]): string[] {
  const names = places.map((at) => sliderName(code, at));
  return names.map((name, index) => {
    if (names.indexOf(name) === names.lastIndexOf(name)) return name;
    const sound = [...code.slice(0, places[index]).matchAll(/\bs(?:ound)?\(\s*["'`][^\w"'`]*(\w+)/g)].at(-1)?.[1];
    return sound ? `${sound} ${name.split(" ").at(-1)}` : name;
  });
}

export function slidersPanel(): Panel {
  const choice = createChoice();
  let track = { x: 0, columns: 1 };
  let held: string | undefined;
  const valueOf = (host: Host, slider: SliderSpec) => Number(host.editor.state.sliceDoc(slider.from, slider.to));
  const place = (host: Host, slider: SliderSpec, column: number) => host.slide(slider, (column - track.x) / Math.max(1, track.columns - 1));
  const find = (host: Host) => host.editor.sliders.find((slider) => slider.id === held);

  return {
    title: "Sliders",
    help: "←→ move   0 undo   Enter go there",
    opened: () => choice.set(0),
    paint(stage, theme, area, host) {
      const { sliders, code } = host.editor;
      choice.fit(sliders.length, area.rows);
      if (!sliders.length) {
        const some = /\bslider\(/.test(code);
        stage.text(area.x + 2, area.y, some ? "Play the code once to find its sliders." : "Write slider(.5, 0, 1) in place of a number,", theme.muted);
        if (!some) stage.text(area.x + 2, area.y + 1, "and play it.", theme.muted);
      }
      const names = sliderNames(code, sliders.map((slider) => slider.from));
      const wide = Math.min(Math.floor(area.columns * 0.42), Math.max(0, ...names.map((name) => name.length)));
      track = { x: wide + 4, columns: Math.max(4, area.columns - wide - 13) };
      for (let index = 0; index < area.rows; index++) {
        const slider = sliders[choice.top + index];
        if (!slider) break;
        const current = choice.top + index === choice.index;
        const y = area.y + index;
        const value = valueOf(host, slider);
        row(stage, theme, area, y, names[choice.top + index].slice(0, wide), current, String(value));
        const bg = current ? mix(theme.bg, theme.fg, 0.13) : undefined;
        const knob = Math.round(((value - slider.min) / (slider.max - slider.min || 1)) * (track.columns - 1));
        for (let step = 0; step < track.columns; step++) {
          const color = step === knob ? theme.accent : step < knob ? mix(theme.bg, theme.accent, 0.7) : mix(theme.bg, theme.fg, 0.28);
          stage.text(area.x + track.x + step, y, step === knob ? "●" : "━", color, { bg });
        }
      }
      return undefined;
    },
    click(at, column, host) {
      const slider = host.editor.sliders[choice.top + at];
      held = undefined;
      if (!slider) return;
      choice.set(choice.top + at);
      if (column < track.x - 1 || column > track.x + track.columns) return;
      held = slider.id;
      place(host, slider, column);
    },
    drag(_, column, host) {
      const slider = find(host);
      if (slider) place(host, slider, column);
    },
    key(key, host) {
      const slider = host.editor.sliders[choice.index];
      if (choice.key(key)) return true;
      if (!slider) return false;
      const span = slider.max - slider.min || 1;
      if (key.name === "left" || key.name === "right") {
        // With Shift or Ctrl a tenth of the way, otherwise the smallest useful step.
        const step = key.shift || key.ctrl ? span / 10 : Math.max(slider.step ?? 0, span / 50);
        host.slide(slider, (valueOf(host, slider) - slider.min + (key.name === "left" ? -step : step)) / span);
      } else if (key.name === "enter") {
        host.jump(slider.from);
        host.close();
      } else if (isText(key) && key.text === "0") host.slide(slider, (Number(slider.value) - slider.min) / span);
      else return false;
      return true;
    },
  };
}

// --- tracks ----------------------------------------------------------------

export interface Track {
  /** Where its label is, and where the whole of it ends. */
  from: number;
  to: number;
  end: number;
  label: string;
  /** Its name without the signs for muted and solo. */
  name: string;
  muted: boolean;
  solo: boolean;
}

/** The labelled patterns in the code, read as Strudel reads them: `_` mutes, a leading `S` is solo. */
export function tracksOf(host: Pick<Host, "editor">): Track[] {
  const { editor } = host;
  return editor.labels().map(({ from, to, end }) => {
    const label = editor.state.sliceDoc(from, to);
    const muted = label.startsWith("_") || label.endsWith("_");
    const bare = label.replace(/^_|_$/g, "");
    const solo = bare.length > 1 && bare.startsWith("S");
    return { from, to, end, label, muted, solo, name: solo ? bare.slice(1) : bare };
  });
}

export function labelOf({ name }: Track, muted: boolean, solo: boolean): string {
  return `${muted ? "_" : ""}${solo ? "S" : ""}${name}`;
}

export function tracksPanel(): Panel {
  const choice = createChoice();
  const set = (host: Host, track: Track | undefined, muted: boolean, solo: boolean) => {
    if (track) host.change(track.from, track.to, labelOf(track, muted, solo));
  };
  const mute = (host: Host, track?: Track) => set(host, track, !track?.muted, false);
  /** One change for all, from the end so that no place moves before its turn. */
  const clear = (host: Host) => {
    const tracks = tracksOf(host).filter((track) => track.muted || track.solo);
    if (!tracks.length) return;
    const [first, last] = [tracks[0], tracks.at(-1)!];
    let text = host.editor.state.sliceDoc(first.from, last.to);
    for (const track of tracks.reverse()) text = text.slice(0, track.from - first.from) + track.name + text.slice(track.to - first.from);
    host.change(first.from, last.to, text);
  };

  return {
    title: "Tracks",
    help: "m mute   s solo   a all on   1–9 mute   Enter go there",
    opened: () => choice.set(0),
    paint(stage, theme, area, host) {
      const tracks = tracksOf(host);
      choice.fit(tracks.length, area.rows);
      if (!tracks.length) {
        stage.text(area.x + 2, area.y, "No tracks yet. Start a line with a name and", theme.muted);
        stage.text(area.x + 2, area.y + 1, 'a colon to make one, like  drums: s("bd*4")', theme.muted);
      }
      const lit = host.lit();
      const soloed = tracks.some((track) => track.solo && !track.muted);
      for (let index = 0; index < area.rows; index++) {
        const track = tracks[choice.top + index];
        if (!track) break;
        const at = choice.top + index;
        const current = at === choice.index;
        const silent = track.muted || (soloed && !track.solo);
        const color = silent ? mix(theme.muted, theme.bg, 0.35) : theme.fg;
        row(stage, theme, area, area.y + index, "", current, track.muted ? "muted" : track.solo ? "solo" : "", color);
        const bg = current ? mix(theme.bg, theme.fg, 0.13) : undefined;
        // The light of a track is the brightest of what sounds in it.
        let light: { color: Rgb; strength: number } | undefined;
        for (const glow of lit) if (glow.from >= track.from && glow.to <= track.end && glow.strength > (light?.strength ?? 0)) light = glow;
        const y = area.y + index;
        stage.text(area.x + 2, y, light ? "●" : "○", light ? mix(theme.bg, light.color, light.strength) : mix(theme.bg, theme.fg, 0.28), { bg });
        const x = stage.text(area.x + 4, y, track.name === "$" ? `${at + 1}` : track.name, color, { bg, right: area.x + 16 });
        const code = host.editor.state.sliceDoc(track.to, track.end).replace(/^\s*:\s*/, "").replace(/\s+/g, " ");
        stage.text(Math.max(x + 2, area.x + 10), y, code, mix(theme.muted, theme.bg, silent ? 0.4 : 0), { bg, right: area.x + area.columns - 8 });
      }
      return undefined;
    },
    click(at, column, host) {
      const track = tracksOf(host)[choice.top + at];
      if (!track) return;
      choice.set(choice.top + at);
      if (column < 4) mute(host, track);
    },
    key(key, host) {
      if (choice.key(key)) return true;
      const tracks = tracksOf(host);
      const track = tracks[choice.index];
      if (key.name === "enter" && track) {
        host.jump(track.from);
        host.close();
        return true;
      }
      if (!isText(key)) return false;
      if (key.text === "m" || key.text === " ") mute(host, track);
      else if (key.text === "s") set(host, track, false, !track?.solo);
      else if (key.text === "a") clear(host);
      else if (/[1-9]/.test(key.text)) mute(host, tracks[Number(key.text) - 1]);
      return true;
    },
  };
}

// --- outline ---------------------------------------------------------------

interface Part {
  at: number;
  name: string;
  /** Headings hold the parts after them. */
  heading: boolean;
}

/** The places in a pattern worth jumping to: headings in comments, labels, and what is declared. */
export function outlineOf(code: string): Part[] {
  const parts: Part[] = [];
  let at = 0;
  for (const line of code.split("\n")) {
    const ruled = line.match(/^\s*\/\/+\s*[─━—=\-*#~_]{2,}\s*(.*?[\p{L}\p{N}].*?)\s*[─━—=\-*#~_]*\s*$/u) ?? line.match(/^\s*\/\/+\s*([^\s].*?)\s*[─━—=\-*#~_]{3,}\s*$/u);
    const label = line.match(/^([\w$]+)\s*:(?!:)\s*(.*)$/);
    const declared = line.match(/^(?:const|let|var|function)\s+([\w$]+)/);
    if (ruled) parts.push({ at, name: ruled[1], heading: true });
    else if (label) parts.push({ at, name: label[1].includes("$") ? label[2].slice(0, 40) || label[1] : label[1], heading: false });
    else if (declared) parts.push({ at, name: declared[1], heading: false });
    at += line.length + 1;
  }
  return parts;
}

export function outlinePanel(): Panel {
  const choice = createChoice();
  const field = createField();
  let shown: Part[] = [];
  let looked = "";
  const filter = (host: Host) => {
    const words = field.value.toLowerCase().split(" ");
    shown = outlineOf(host.code()).filter(({ name }) => words.every((word) => name.toLowerCase().includes(word)));
  };
  return {
    title: "Go to",
    help: "↑↓ look   Enter go there",
    opened(host) {
      field.value = "";
      filter(host);
      const { head } = host.editor.state.selection.main;
      choice.set(Math.max(0, shown.findLastIndex((part) => part.at <= head)));
    },
    closed: (host) => host.look(),
    paint(stage, theme, area, host) {
      const cursor = field.paint(stage, theme, area.x + 2, area.y, area.x + area.columns, `Search ${shown.length} places`);
      if (looked !== host.code()) {
        looked = host.code();
        filter(host);
      }
      const list = { ...area, y: area.y + 2, rows: area.rows - 2 };
      choice.fit(shown.length, list.rows);
      if (!shown.length) stage.text(area.x + 2, list.y, field.value ? "Nothing matches" : "Names, labels and // --- headings show up here.", theme.muted);
      for (let index = 0; index < list.rows; index++) {
        const part = shown[choice.top + index];
        if (!part) break;
        const line = String(host.editor.state.doc.lineAt(Math.min(part.at, host.editor.state.doc.length)).number);
        row(stage, theme, list, list.y + index, part.heading ? part.name : `  ${part.name}`, choice.top + index === choice.index, line, part.heading ? theme.accent : theme.fg);
      }
      return cursor;
    },
    click(at, _, host) {
      const part = shown[choice.top + at - 2];
      if (at < 2 || !part) return;
      host.jump(part.at);
      host.close();
    },
    key(key, host) {
      if (key.name === "enter") {
        const part = shown[choice.index];
        if (!part) return true;
        host.jump(part.at);
        host.close();
        return true;
      }
      if (choice.key(key)) {
        if (key.mouse) return true;
      } else if (field.key(key)) {
        filter(host);
        choice.set(0);
      } else return false;
      if (shown[choice.index]) host.look(shown[choice.index].at);
      return true;
    },
  };
}

// --- versions --------------------------------------------------------------

export function versionsPanel(): Panel {
  const choice = createChoice();
  let versions: Version[] = [];
  let changes: string[] = [];
  const time = (at: number) => {
    const date = new Date(at);
    const clock = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    return date.toDateString() === new Date().toDateString() ? clock : `${date.toLocaleDateString([], { day: "numeric", month: "short" })} ${clock}`;
  };
  const back = (host: Host, version: Version | undefined) => {
    if (!version || version.code === host.code()) return;
    host.change(0, host.editor.state.doc.length, version.code);
    host.notify("Went back. Ctrl+Z undoes it.");
  };
  return {
    title: "Versions",
    help: "Enter go back to it",
    opened(host) {
      versions = versionsOf(host.currentName());
      changes = versions.map((version, index) => whatChanged(version, versions[index + 1]));
      choice.set(Math.max(0, versions.findIndex((version) => version.code === host.code())));
    },
    paint(stage, theme, area, host) {
      choice.fit(versions.length, area.rows);
      if (!versions.length) stage.text(area.x + 2, area.y, "Every version you play is kept here.", theme.muted);
      for (let index = 0; index < area.rows; index++) {
        const version = versions[choice.top + index];
        if (!version) break;
        const open = version.code === host.code();
        row(stage, theme, area, area.y + index, changes[choice.top + index], choice.top + index === choice.index, time(version.time), open ? theme.accent : theme.fg);
      }
      return undefined;
    },
    click(at, _, host) {
      if (!versions[choice.top + at]) return;
      choice.set(choice.top + at);
      back(host, versions[choice.index]);
    },
    key(key, host) {
      if (choice.key(key)) return true;
      if (key.name !== "enter") return false;
      back(host, versions[choice.index]);
      return true;
    },
  };
}
