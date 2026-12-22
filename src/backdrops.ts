// The other pictures the page can lie on. Each draws the playing pattern in its
// own way, in canvas pixels, two by four to a terminal cell.
import { type Engine, type Hap, isSounding, spanOf } from "./engine.ts";
import { type Roll, layerOf } from "./roll.ts";
import { type Rgb, type Theme, css, mix } from "./theme.ts";

const TURN = Math.PI * 2;

type Player = Pick<Engine, "haps" | "time" | "wave" | "spectrum" | "state">;
export interface Scene {
  context: any;
  engine: Player;
  theme: Theme;
  roll: Roll;
  width: number;
  height: number;
  clock: number;
}
export type Draw = (scene: Scene) => void;

const loudnessOf = ({ value }: Hap): number => Math.min(1, Math.max(0.3, (value?.gain ?? 1) * (value?.velocity ?? 1)));

/** Mille-feuille: the sound of each moment is a sheet, stacked on the ones before it. */
function createLayers(): Draw {
  const POINTS = 72;
  const MOST = 22;
  const EVERY = 110;
  let sheets: { heights: Float32Array; color: Rgb }[] = [];
  let last = -Infinity;

  return ({ context, engine, theme, roll, width, height, clock }) => {
    if (clock < last) last = -Infinity;
    if (engine.state.playing && clock - last >= EVERY) {
      last = clock;
      const wave = engine.wave();
      const heights = new Float32Array(POINTS);
      const each = Math.floor(wave.length / POINTS);
      for (let point = 0; point < POINTS; point++) {
        let peak = 0;
        for (let at = point * each; at < (point + 1) * each; at++) peak = Math.max(peak, Math.abs(wave[at]));
        // Tapered, so that every sheet lies flat at its edges.
        heights[point] = Math.min(1, peak * 1.7) * Math.sin((point / (POINTS - 1)) * Math.PI) ** 1.5;
      }
      const loudest = engine.haps.filter((hap) => isSounding(hap, engine.time)).sort((a, b) => loudnessOf(b) - loudnessOf(a))[0];
      sheets.unshift({ heights, color: loudest ? roll.colorOf(loudest, theme) : theme.fg });
      sheets.length = Math.min(sheets.length, MOST);
    }
    const rest = mix(theme.bg, theme.fg, 0.22);
    for (let depth = MOST - 1; depth >= 0; depth--) {
      const sheet = sheets[depth];
      const near = 1 - depth / MOST;
      const wide = width * (0.34 + near * 0.26);
      const left = width * 0.64 - wide / 2;
      const floor = height * (0.2 + 0.66 * near ** 1.25);
      const tall = height * (0.08 + near * 0.16);
      context.beginPath();
      for (let point = 0; point < POINTS; point++) {
        const y = floor - (sheet?.heights[point] ?? 0) * tall;
        const x = left + (point / (POINTS - 1)) * wide;
        if (point) context.lineTo(x, y);
        else context.moveTo(x, y);
      }
      // Filled with the page, each sheet hides what lies behind it.
      context.fillStyle = css(theme.bg);
      context.fill();
      context.lineWidth = 1.2 + near;
      context.strokeStyle = css(sheet ? mix(theme.bg, sheet.color, 0.25 + near * 0.75) : rest);
      context.stroke();
    }
  };
}

/** Sprinkles: every note throws a handful, from the left for low notes to the right for high ones. */
function createSprinkles(): Draw {
  const LIFE = 2400;
  interface Sprinkle {
    x: number;
    y: number;
    dx: number;
    dy: number;
    angle: number;
    spin: number;
    color: Rgb;
    born: number;
  }
  let falling: Sprinkle[] = [];
  let heard = 0;

  return ({ context, engine, theme, roll, width, height, clock }) => {
    const now = engine.time;
    if (!engine.state.playing || now < heard || now - heard > 1) heard = now;
    for (const hap of engine.haps) {
      const begin = spanOf(hap).begin;
      if (!(begin > heard && begin <= now)) continue;
      const lane = roll.layers.indexOf(layerOf(hap));
      const note = typeof hap.value?.note === "number" ? (hap.value.note - 24) / 72 : (lane + 0.5) / Math.max(1, roll.layers.length);
      const x = width * (0.36 + 0.56 * Math.min(1, Math.max(0, note)));
      const color = roll.colorOf(hap, theme);
      const count = Math.round(4 + loudnessOf(hap) * 7);
      for (let each = 0; each < count; each++) {
        falling.push({
          x,
          y: height * 0.55,
          dx: (Math.random() - 0.5) * width * 0.34,
          dy: -height * (0.5 + Math.random() * 0.65),
          angle: Math.random() * TURN,
          spin: (Math.random() - 0.5) * 9,
          color: mix(color, theme.fg, Math.random() * 0.3),
          born: clock,
        });
      }
    }
    heard = now;
    falling = falling.filter(({ born }) => clock >= born && clock - born < LIFE).slice(-400);
    context.lineCap = "round";
    context.lineWidth = Math.max(2.4, height * 0.016);
    const long = Math.max(3, height * 0.028);
    for (const sprinkle of falling) {
      const age = (clock - sprinkle.born) / 1000;
      const x = sprinkle.x + sprinkle.dx * age;
      const y = sprinkle.y + sprinkle.dy * age + height * 0.62 * age * age;
      const angle = sprinkle.angle + sprinkle.spin * age;
      context.strokeStyle = css(mix(sprinkle.color, theme.bg, ((age * 1000) / LIFE) ** 3));
      context.beginPath();
      context.moveTo(x - Math.cos(angle) * long, y - Math.sin(angle) * long);
      context.lineTo(x + Math.cos(angle) * long, y + Math.sin(angle) * long);
      context.stroke();
    }
  };
}

/** Oven: the spectrum burns along the floor, low notes at the left. */
function createOven(): Draw {
  const EVERY = 66;
  /** Two pixels, so that a cell holds four flames in the finest style. */
  const SIZE = 2;
  let columns = 0;
  let rows = 0;
  let heat = new Float32Array(0);
  let last = -Infinity;

  return ({ context, engine, theme, width, height, clock }) => {
    // The fire stands on the foot of the page, which has to stay readable.
    const floor = height - 4;
    const tall = Math.max(3, Math.ceil((height * 0.62) / SIZE));
    if (columns !== Math.ceil(width / SIZE) || rows !== tall) {
      columns = Math.ceil(width / SIZE);
      rows = tall;
      heat = new Float32Array(columns * rows);
    }
    if (clock < last) last = -Infinity;
    if (clock - last >= EVERY) {
      last = clock;
      const spectrum = engine.spectrum();
      for (let x = 0; x < columns; x++) {
        const from = Math.floor(2 * 220 ** (x / columns));
        const to = Math.max(from + 1, Math.floor(2 * 220 ** ((x + 1) / columns)));
        let level = 0;
        for (let bin = from; bin < to; bin++) level = Math.max(level, spectrum[bin] / 255);
        const fire = engine.state.playing ? level ** 2.2 * 1.3 : 0.34;
        heat[(rows - 1) * columns + x] = fire * (0.75 + Math.random() * 0.4);
      }
      const cooling = 2.6 / rows;
      for (let y = 0; y < rows - 1; y++) {
        for (let x = 0; x < columns; x++) {
          const below = (y + 1) * columns;
          const drift = Math.floor(Math.random() * 3) - 1;
          const at = (offset: number) => heat[below + Math.max(0, Math.min(columns - 1, x + drift + offset))];
          heat[y * columns + x] = Math.max(0, (at(-1) + at(0) * 2 + at(1)) / 4 - cooling * Math.random());
        }
      }
    }
    const [flame, ember] = theme.fillings;
    const colors = [theme.bg, mix(theme.bg, ember, 0.45), ember, flame, mix(flame, theme.fg, 0.7)];
    const top = floor - rows * SIZE;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        // In steps, so that a flickering cell is only sent when it visibly changes.
        const level = Math.min(0.999, Math.round(heat[y * columns + x] * 12) / 12);
        if (level <= 0.09) continue;
        const place = level * (colors.length - 1);
        context.fillStyle = css(mix(colors[Math.floor(place)], colors[Math.floor(place) + 1], place % 1));
        context.fillRect(x * SIZE, top + y * SIZE, SIZE, SIZE);
      }
    }
  };
}

/** Biscuits: a tin with one for every sound, each a clock face of the current cycle. */
function createBiscuits(): Draw {
  return ({ context, engine, theme, roll, width, height }) => {
    const { playing } = engine.state;
    const now = engine.time;
    const cycle = Math.floor(now);
    const { layers } = roll;
    const count = playing ? Math.max(1, layers.length) : 6;
    const box = { x: width * 0.4, y: height * 0.05, width: width * 0.57, height: height * 0.8 };
    let across = 1;
    let size = 0;
    for (let columns = 1; columns <= count; columns++) {
      const fits = Math.min(box.width / columns, box.height / Math.ceil(count / columns));
      if (fits > size) [across, size] = [columns, fits];
    }
    const down = Math.ceil(count / across);
    const radius = size * 0.36;
    const dough = mix(theme.bg, theme.fg, 0.22);
    context.lineCap = "butt";
    for (let index = 0; index < count; index++) {
      const row = Math.floor(index / across);
      // A short last row sits in the middle.
      const inRow = row === down - 1 ? count - row * across : across;
      const x = box.x + box.width / 2 + ((index % across) - (inRow - 1) / 2) * size;
      const y = box.y + box.height / 2 + (row - (down - 1) / 2) * size;
      const arc = (from: number, to: number, distance: number) => {
        context.beginPath();
        context.arc(x, y, distance, (from - 0.25) * TURN, (to - 0.25) * TURN);
        context.stroke();
      };
      context.lineWidth = Math.max(1.2, radius * 0.07);
      context.strokeStyle = css(dough);
      arc(0, 1, radius * 1.16);
      if (!playing) continue;

      let swell = 0;
      let color = theme.fg;
      for (const hap of engine.haps) {
        if (!hap.whole || layerOf(hap) !== layers[index]) continue;
        const begin = Math.max(0, spanOf(hap).begin - cycle);
        const end = Math.min(1, spanOf(hap).end - cycle);
        if (end <= begin) continue;
        color = roll.colorOf(hap, theme);
        const active = isSounding(hap, now);
        if (active) swell = Math.max(swell, loudnessOf(hap) * (1 - (now - cycle - begin) / (end - begin)));
        context.lineWidth = radius * (active ? 0.52 : 0.34);
        context.strokeStyle = css(active ? mix(color, 0xffffff, 0.2) : mix(theme.bg, color, begin + cycle > now ? 0.4 : 0.7));
        arc(begin, Math.max(begin + 0.012, end - 0.012), radius * 0.8);
      }
      context.fillStyle = css(mix(theme.bg, color, 0.3 + swell * 0.7));
      context.beginPath();
      context.arc(x, y, radius * (0.16 + swell * 0.3), 0, TURN);
      context.fill();
      context.lineWidth = 1.4;
      context.strokeStyle = css(theme.accent);
      const angle = (now - 0.25) * TURN;
      context.beginPath();
      context.moveTo(x + Math.cos(angle) * radius * 0.5, y + Math.sin(angle) * radius * 0.5);
      context.lineTo(x + Math.cos(angle) * radius * 1.24, y + Math.sin(angle) * radius * 1.24);
      context.stroke();
    }
  };
}

export const createBackdrops = (): Record<string, Draw> => ({
  layers: createLayers(),
  sprinkles: createSprinkles(),
  oven: createOven(),
  biscuits: createBiscuits(),
});
