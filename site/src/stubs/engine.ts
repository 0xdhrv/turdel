// The two helpers that the drawing code takes from src/engine.ts. The rest of
// that file is the Node engine; strudel.ts is the browser's.
export type Hap = any;

const spans = new WeakMap<object, { begin: number; end: number }>();

export function spanOf(hap: Hap): { begin: number; end: number } {
  let span = spans.get(hap);
  if (!span) {
    span = hap.whole ? { begin: Number(hap.whole.begin), end: Number(hap.endClipped) } : { begin: Number.NaN, end: Number.NaN };
    spans.set(hap, span);
  }
  return span;
}

export const isSounding = (hap: Hap, now: number): boolean => spanOf(hap).begin <= now && spanOf(hap).end >= now;
