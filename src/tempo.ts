// Tapping a tempo, and writing it into the code the way Strudel counts: in
// cycles per minute, with four beats to a cycle.

export function createTap() {
  let taps: number[] = [];
  return {
    tap(now: number): void {
      // After a pause, someone has started over.
      if (now - (taps.at(-1) ?? now) > 2500) taps = [];
      taps = [...taps, now].slice(-9);
    },
    /** Beats per minute, from the middle one of the gaps, so that one bad tap does no harm. */
    get tempo(): number | undefined {
      const gaps = taps.slice(1).map((tap, index) => tap - taps[index]).sort((a, b) => a - b);
      if (gaps.length < 3) return undefined;
      const half = gaps.length >> 1;
      const middle = gaps.length % 2 ? gaps[half] : (gaps[half - 1] + gaps[half]) / 2;
      return Math.round(60_000 / middle);
    },
    get count() {
      return taps.length;
    },
  };
}

/** Where a tempo goes in the code, and what to write there: over the one it has, or on a new first line. */
export function tempoChange(code: string, tempo: number): { from: number; to: number; text: string } {
  // Comments are blanked out, so that a tempo in one of them is not taken for the real one.
  const bare = code.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, (comment) => " ".repeat(comment.length));
  const found = bare.match(/\bset(?:cpm|cps|Cpm|Cps)\(((?:[^()]|\([^()]*\))*)\)/);
  if (!found) return { from: 0, to: 0, text: `setcpm(${tempo}/4)\n` };
  const beats = found[1].match(/^\s*[\d.]+\s*\/\s*([\d.]+)\s*$/)?.[1];
  const divided = beats && /cpm/i.test(found[0]) ? beats : "4";
  return { from: found.index!, to: found.index! + found[0].length, text: `setcpm(${tempo}/${divided})` };
}
