import { readFileSync } from "node:fs";

export interface Entry {
  name: string;
  synonyms: string[];
  tags: string[];
  description: string;
  params: { name: string; type: string; description: string }[];
  examples: string[];
}

/** Strudel's own function reference, as shipped with its editor. */
export const reference: Entry[] = JSON.parse(readFileSync(new URL("../data/reference.json", import.meta.url), "utf8"));

const byName = new Map<string, Entry>();
for (const entry of reference) for (const name of [entry.name, ...entry.synonyms]) if (!byName.has(name)) byName.set(name, entry);

export const lookup = (name: string): Entry | undefined => byName.get(name);
export const names: string[] = [...byName.keys()].sort((a, b) => a.localeCompare(b));
