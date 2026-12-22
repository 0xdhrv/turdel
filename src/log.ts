// The console panel's backing store. Strudel, superdough and the audio worklet
// all talk through `console`, which would tear the screen apart, so everything
// they say ends up here instead.
import { format } from "node:util";

export type LogKind = "log" | "warning" | "error" | "highlight";
export interface LogEntry {
  message: string;
  kind: LogKind;
  time: number;
  count: number;
}

const LIMIT = 600;
export const entries: LogEntry[] = [];
const listeners = new Set<(entry: LogEntry) => void>();

/** Chatter that is useful to a Strudel developer but only noise to a player. */
const quiet = /^(@strudel\/core|🌀|\[superdough\] (ready|AudioWorklets loaded)|skip query: too late)|^\[sampler\] load .*\.\.$|was loaded more than once/;

export function log(message: string, kind: LogKind = "log"): void {
  const text = message.trim();
  if (!text || quiet.test(text)) return;
  const last = entries.at(-1);
  // Strudel reports a failed evaluation and then also prints the bare error.
  if (kind === "error" && last?.message.endsWith(` error: ${text}`)) return;
  if (last && last.message === text && last.kind === kind) {
    last.count++;
    last.time = Date.now();
    return;
  }
  const entry = { message: text, kind, time: Date.now(), count: 1 };
  entries.push(entry);
  if (entries.length > LIMIT) entries.splice(0, entries.length - LIMIT);
  for (const listener of listeners) listener(entry);
}

export function onLog(listener: (entry: LogEntry) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearLog(): void {
  entries.length = 0;
}

const original = { log: console.log, info: console.info, debug: console.debug, warn: console.warn, error: console.error };

/** Sends every `console` call to the log. Returns a function that undoes it. */
export function captureConsole(mirror = false): () => void {
  const route =
    (kind: LogKind) =>
    (...args: unknown[]) => {
      // Strudel's logger already reaches us as an event; its console copy is
      // styled for a browser with %c.
      if (typeof args[0] === "string" && args[0].startsWith("%c")) return;
      const text = args.map((arg) => (arg instanceof Error ? arg.message : typeof arg === "string" ? arg : format("%o", arg))).join(" ");
      log(text, kind);
      if (mirror && kind !== "log") process.stderr.write(`${text}\n`);
    };
  console.log = console.info = console.debug = route("log");
  console.warn = route("warning");
  console.error = route("error");
  return () => Object.assign(console, original);
}
