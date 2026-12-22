// The signature visual: the pattern as a strudel, cut open. Time is a sheet of
// dough rolled up so that one cycle is one turn. Every sound is a filling with
// a lane of its own. Now is a radius; what has played winds in toward the
// middle and bakes, what is coming waits on the outside, still raw.
import { type Engine, type Hap, isSounding, spanOf } from "./engine.ts";
import { type Rgb, type Theme, css, mix, parseColor } from "./theme.ts";

const TURN = Math.PI * 2;

export type Roll = ReturnType<typeof createRoll>;

/** Names the sound an event belongs to, so it keeps one color and lane. */
export function layerOf(hap: Hap): string {
  const value = hap.value;
  if (value === null || typeof value !== "object") return String(value);
  return value.bank ? `${value.bank}_${value.s}` : String(value.s ?? "triangle");
}

export function createRoll() {
  let layers: string[] = [];
  let level = 0;
  /** Rings sent out by each evaluation: when they started. */
  let rings: number[] = [];

  /** Keeps lanes stable while a pattern plays: new sounds join at the end, gone ones leave. */
  function assign(haps: Hap[]): void {
    const present = new Set(haps.map(layerOf));
    layers = layers.filter((layer) => present.delete(layer));
    layers.push(...present);
  }

  function colorOf(hap: Hap, theme: Theme): Rgb {
    const own = hap.value?.color;
    if (own) return parseColor(String(own)).rgb;
    const lane = Math.max(0, layers.indexOf(layerOf(hap)));
    return theme.fillings[lane % theme.fillings.length];
  }

  function draw(
    context: any,
    engine: Pick<Engine, "haps" | "time" | "wave" | "state">,
    theme: Theme,
    place: { x: number; y: number; radius: number },
    clock: number,
  ): void {
    const { x, y, radius } = place;
    const { playing } = engine.state;
    const now = playing ? engine.time : clock / 60_000;
    const pitch = radius * 0.27;
    const present = radius * 0.68;

    // The sheet winds in by whole pixels. Any less would only shimmer, and every
    // edge on the screen would have to be sent to the terminal again.
    const wound = Math.floor(now * pitch) / pitch;
    /** Where a moment sits: its angle is its place in the cycle, its radius its age. */
    const point = (time: number, offset: number): [number, number] => {
      const angle = (time - 0.25) * TURN;
      const distance = Math.max(0, present - (wound - time) * pitch + offset);
      return [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance];
    };
    const wind = (from: number, to: number, offset: number) => {
      context.beginPath();
      context.moveTo(...point(from, offset));
      const step = 1 / 72;
      for (let time = from + step; time < to; time += step) context.lineTo(...point(time, offset));
      context.lineTo(...point(to, offset));
      context.stroke();
    };

    context.lineCap = "butt";
    context.lineJoin = "round";

    // The dough: one continuous sheet, thinning out ahead of now.
    const start = now - present / pitch;
    context.lineWidth = Math.max(1, radius * 0.012);
    for (let turn = start; turn < now + 1; turn += 0.125) {
      const ahead = Math.max(0, turn - now);
      const inward = Math.min(1, (turn - start) / 0.8);
      context.strokeStyle = css(mix(theme.bg, theme.fg, 0.2), inward * (1 - ahead) * (playing ? 0.9 : 0.6));
      wind(turn, turn + 0.135, pitch / 2);
    }

    // The filling.
    const lanes = Math.max(1, layers.length);
    const lane = (pitch * 0.82) / lanes;
    const drawn = engine.haps.filter((hap) => spanOf(hap).end > start && spanOf(hap).begin < now + 1);
    for (const hap of drawn) {
      const begin = Math.max(start, spanOf(hap).begin);
      const end = Math.min(now + 1, spanOf(hap).end);
      const active = isSounding(hap, now);
      const color = colorOf(hap, theme);
      const { gain = 1, velocity = 1 } = hap.value ?? {};
      const loud = Math.min(1, Math.max(0.35, gain * velocity));
      const offset = (layers.indexOf(layerOf(hap)) + 0.5) * lane - (pitch * 0.82) / 2;
      // A hair of space keeps repeated notes from fusing.
      const until = Math.max(begin + 0.004, end - 0.008);
      if (active) {
        const age = Math.min(1, (now - begin) / Math.max(0.001, end - begin));
        context.lineWidth = lane * (2.4 - age);
        context.strokeStyle = css(color, 0.28 * (1 - age));
        wind(begin, until, offset);
        context.lineWidth = Math.max(1.6, lane * 0.92);
        context.strokeStyle = css(mix(color, 0xffffff, 0.35 * (1 - age)));
      } else if (begin > now) {
        context.lineWidth = Math.max(1, lane * 0.4);
        context.strokeStyle = css(color, 0.5 * (1 - (begin - now)));
      } else {
        const baked = Math.min(1, (now - end) / 2.2);
        context.lineWidth = Math.max(1, lane * 0.74 * loud);
        context.strokeStyle = css(mix(color, theme.bg, 0.25 + baked * 0.62));
      }
      wind(begin, until, offset);
    }

    // The middle breathes with the loudness of the output.
    let sum = 0;
    if (playing) for (const sample of engine.wave()) sum += sample * sample;
    const loudness = Math.min(1, Math.sqrt(sum / 2048) * 4);
    level += (loudness - level) * (loudness > level ? 0.6 : 0.15);
    if (playing) {
      context.fillStyle = css(theme.accent, 0.2 + level * 0.6);
      context.beginPath();
      context.arc(x, y, radius * (0.02 + level * 0.07), 0, TURN);
      context.fill();
      // Now: a cut through the outer turns.
      const angle = (now - 0.25) * TURN;
      const reach = (from: number, to: number) => {
        context.beginPath();
        context.moveTo(x + Math.cos(angle) * from, y + Math.sin(angle) * from);
        context.lineTo(x + Math.cos(angle) * to, y + Math.sin(angle) * to);
        context.stroke();
      };
      context.lineWidth = 1.4;
      context.strokeStyle = css(theme.accent);
      reach(present - pitch * 0.52, present + pitch * 0.52);
      context.strokeStyle = css(theme.accent, 0.25);
      reach(present + pitch * 0.52, present + pitch * 1.5);
    }

    rings = rings.filter((begun) => clock - begun < 700);
    for (const begun of rings) {
      const progress = (clock - begun) / 700;
      const eased = 1 - (1 - progress) ** 3;
      context.lineWidth = Math.max(1, radius * 0.05 * (1 - progress));
      context.strokeStyle = css(theme.accent, 0.7 * (1 - progress));
      context.beginPath();
      context.arc(x, y, radius * 1.5 * eased, 0, TURN);
      context.stroke();
    }
  }

  return {
    draw,
    assign,
    colorOf,
    ring: (clock: number) => rings.push(clock),
    /** The sounds that play, in the order of their lanes. */
    get layers() {
      return layers;
    },
  };
}

/** The master output along the foot of the screen, as one line. */
export function drawWave(context: any, wave: Float32Array, theme: Theme, box: { x: number; y: number; width: number; height: number }, strength = 1): void {
  // Start at a rising zero crossing so a steady tone stands still.
  let start = 1;
  while (start < wave.length / 2 && !(wave[start - 1] <= 0 && wave[start] > 0)) start++;
  if (start >= wave.length / 2) start = 0;
  const span = wave.length / 2;
  context.beginPath();
  for (let step = 0; step <= box.width; step++) {
    const sample = wave[start + Math.floor((step / box.width) * (span - 1))] ?? 0;
    const taper = Math.min(1, step / 24, (box.width - step) / 24);
    const y = box.y + box.height / 2 - Math.max(-1, Math.min(1, sample * 1.6 * taper)) * (box.height / 2);
    if (step === 0) context.moveTo(box.x, y);
    else context.lineTo(box.x + step, y);
  }
  context.lineWidth = 1.3;
  context.lineJoin = "round";
  context.strokeStyle = css(mix(theme.bg, theme.accent, 0.75 * strength));
  context.stroke();
}
