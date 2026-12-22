// The labelled lines of a pattern, such as `$: s("bd*4")` or `bass: note("c2")`.
// An underscore before the label mutes one. That is Strudel's own way, so it
// stays in the code.
export interface Track {
  name: string;
  muted: boolean;
  /** Where its label begins, and where the next one does. */
  from: number;
  to: number;
}

export function tracksOf(code: string): Track[] {
  const labels = [...code.matchAll(/^(_?)([A-Za-z$][\w$]*):/gm)];
  return labels.map((match, index) => {
    const from = match.index;
    const to = labels[index + 1]?.index ?? code.length;
    // Most have no name of their own, so they go by their first sound.
    const sound = code.slice(from, to).match(/\bs\("[^a-z"]*([a-z]\w*)/)?.[1].replace(/^gm_/, "");
    return { name: match[2] === "$" ? (sound ?? `track ${index + 1}`) : match[2], muted: match[1] === "_", from, to };
  });
}

export const toggled = (code: string, { from, muted }: Track): string => (muted ? code.slice(0, from) + code.slice(from + 1) : `${code.slice(0, from)}_${code.slice(from)}`);

const STEPS = 16;

/** Writes what was played on the pads as a line of Strudel: the last two cycles, on a grid of sixteenths. */
export function toLoop(hits: { begin: number; degree: number }[], scale: string, voice: string): string {
  const steps = hits.map(({ begin, degree }) => ({ step: Math.round(begin * STEPS), degree }));
  const last = Math.floor(Math.max(...steps.map(({ step }) => step)) / STEPS);
  const bars = [last - 1, last].filter((cycle) => steps.some(({ step }) => Math.floor(step / STEPS) === cycle));
  // `<a b>` takes its turns from cycle zero, so an even cycle has to come first.
  if (bars.length === 2 && bars[0] % 2) bars.reverse();
  const written = bars.map((cycle) => {
    let grid = Array.from({ length: STEPS }, (_, at) => {
      const degrees = [...new Set(steps.filter(({ step }) => step === cycle * STEPS + at).map(({ degree }) => degree))];
      return degrees.length > 1 ? `[${degrees.join()}]` : (degrees[0]?.toString() ?? "~");
    });
    while (grid.length > 1 && grid.every((note, at) => at % 2 === 0 || note === "~")) grid = grid.filter((_, at) => at % 2 === 0);
    return `[${grid.join(" ")}]`;
  });
  const notes = written.length > 1 ? `<${written.join(" ")}>` : written[0].slice(1, -1);
  return `pads: n("${notes}")\n  .scale("${scale}").s("${voice}").delay(.25)`;
}

/** Puts the loop at the end, in place of the one before it. */
export const withLoop = (code: string, loop: string): string => `${code.replace(/\n*^_?pads:.*(\n[ \t]+\..*)*/m, "").trimEnd()}\n\n${loop}`;
