// Suggestions while typing: sounds inside `s("…")`, banks, scales, and
// everywhere else the functions Strudel documents.
import type { Editor } from "./editor.ts";
import type { Engine } from "./engine.ts";
import { type Entry, lookup, names } from "./reference.ts";

export interface Suggestion {
  label: string;
  note: string;
  entry?: Entry;
}
export interface Completion {
  from: number;
  to: number;
  items: Suggestion[];
  index: number;
}

const LIMIT = 60;

/** Names that start with the query, then those that merely contain it. */
function matching(all: string[], query: string): string[] {
  const needle = query.toLowerCase();
  const starts = all.filter((name) => name.toLowerCase().startsWith(needle));
  const contains = needle.length > 1 ? all.filter((name) => name.toLowerCase().includes(needle) && !starts.includes(name)) : [];
  return [...starts.sort((a, b) => a.length - b.length || a.localeCompare(b)), ...contains].slice(0, LIMIT);
}

export function complete(editor: Editor, engine: Pick<Engine, "sounds" | "scales">, explicit: boolean): Completion | undefined {
  const { head, empty } = editor.state.selection.main;
  if (!empty) return undefined;
  const line = editor.state.doc.lineAt(head);
  const before = line.text.slice(0, head - line.from);
  const offer = (query: string, items: Suggestion[]): Completion | undefined => {
    if (!items.length || (items.length === 1 && items[0].label === query)) return undefined;
    return { from: head - query.length, to: head, items, index: 0 };
  };

  const string = before.match(/\b(\w+)\(\s*(["'`])((?:(?!\2).)*)$/);
  if (string) {
    const [, call, , text] = string;
    const query = text.match(/[\w#-]*$/)![0];
    if (!query && !explicit && text !== "") return undefined;
    if (call === "s" || call === "sound") {
      if (/:$/.test(text.slice(0, text.length - query.length))) return undefined;
      const sounds = new Map(engine.sounds().map((sound) => [sound.name, sound]));
      return offer(query, matching([...sounds.keys()], query).map((label) => ({ label, note: sounds.get(label)!.group })));
    }
    if (call === "bank") {
      const banks = [...new Set(engine.sounds().filter((sound) => sound.group === "drums" && sound.name.includes("_")).map((sound) => sound.name.slice(0, sound.name.lastIndexOf("_"))))];
      return offer(query, matching(banks, query).map((label) => ({ label, note: "bank" })));
    }
    if (call === "scale") {
      const [, typed] = text.match(/[a-gA-G][#bs]*\d*:([\w:]*)$/) ?? [];
      if (typed === undefined) return undefined;
      return offer(typed, matching(engine.scales, typed).map((label) => ({ label, note: "scale" })));
    }
    return undefined;
  }

  if (/String|Comment/.test(editor.syntaxAt(head))) return undefined;
  const query = before.match(/[A-Za-z_]\w*$/)?.[0] ?? "";
  if (!query && !explicit) return undefined;
  const items = matching(names, query).map((label) => {
    const entry = lookup(label);
    return { label, note: entry && entry.name !== label ? `= ${entry.name}` : "", entry };
  });
  return offer(query, items);
}
