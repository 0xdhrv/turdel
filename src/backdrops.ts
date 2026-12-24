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

/** A color for a pixel of an image, where red comes first. In a number it comes last. */
const ink = (color: Rgb): number => (0xff000000 | ((color & 255) << 16) | (color & 0xff00) | (color >> 16)) >>> 0;

const SEMITONES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** The MIDI number of an event, or undefined for a sound without a note. Patterns name notes in several ways. */
export function pitchOf({ value }: Hap): number | undefined {
  const { note, freq } = value ?? {};
  if (typeof note === "number") return note;
  if (freq > 0) return 69 + 12 * Math.log2(freq / 440);
  const [, letter, accidentals, octave = "3"] = /^([a-g])([#sbf]*)(-?\d+)?$/i.exec(String(note)) ?? [];
  if (!letter) return undefined;
  const bent = [...accidentals].reduce((sum, each) => sum + (each === "#" || each === "s" ? 1 : -1), 0);
  return (Number(octave) + 1) * 12 + SEMITONES[letter.toLowerCase()] + bent;
}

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
      const pitch = pitchOf(hap);
      // A sound without a note falls at the place of its layer.
      const across = pitch === undefined ? (roll.layers.indexOf(layerOf(hap)) + 0.5) / Math.max(1, roll.layers.length) : (pitch - 24) / 72;
      const x = width * (0.36 + 0.56 * Math.min(1, Math.max(0, across)));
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

/** Belt: the notes ride past the oven door, high ones above low ones, raw before it and baked behind it. */
function createBelt(): Draw {
  const AHEAD = 0.9;
  let low = 48;
  let high = 72;

  return ({ context, engine, theme, roll, width, height }) => {
    const now = engine.time;
    const left = width * 0.3;
    const door = width * 0.72;
    const cycle = (width - door) / AHEAD;
    // By whole pixels, for the same reason as the roll.
    const moved = Math.floor(now * cycle) / cycle;
    const across = (time: number) => door + (time - moved) * cycle;
    const past = now - (door - left) / cycle;
    const top = height * 0.06;
    const belt = height - 22;

    const pitched: { hap: Hap; pitch: number }[] = [];
    const others: Hap[] = [];
    for (const hap of engine.haps) {
      const { begin, end } = spanOf(hap);
      if (!(end > past && begin < now + AHEAD)) continue;
      const pitch = pitchOf(hap);
      if (pitch === undefined) others.push(hap);
      else pitched.push({ hap, pitch });
    }
    const kinds = roll.layers.filter((layer) => others.some((hap) => layerOf(hap) === layer));
    const row = Math.min(height * 0.07, (belt - top) / (kinds.length + 4));
    const floor = belt - kinds.length * row;

    // At least two octaves, and eased, so that one odd note does not make the others jump.
    if (pitched.length) {
      const lowest = Math.min(...pitched.map(({ pitch }) => pitch));
      const highest = Math.max(...pitched.map(({ pitch }) => pitch));
      const spare = Math.max(0, 24 - (highest - lowest)) / 2;
      low += (lowest - spare - low) * 0.12;
      high += (highest + spare - high) * 0.12;
    }
    const thick = Math.max(3, Math.min(row * 0.8, (floor - top) / Math.max(12, high - low)));

    const loaf = (hap: Hap, y: number, tall: number) => {
      const { begin, end } = spanOf(hap);
      const active = isSounding(hap, now);
      const color = roll.colorOf(hap, theme);
      const from = Math.max(left, across(begin));
      const wide = Math.max(2, Math.min(width, across(end)) - from - 1);
      const size = tall * (0.55 + 0.45 * loudnessOf(hap));
      if (active) {
        const fresh = 1 - (now - begin) / Math.max(0.001, end - begin);
        context.fillStyle = css(color, 0.3 * fresh);
        context.fillRect(from - 2, y - size, wide + 4, size * 2);
        context.fillStyle = css(mix(color, 0xffffff, 0.35 * fresh));
      } else if (begin > now) context.fillStyle = css(mix(theme.bg, color, 0.4));
      else context.fillStyle = css(mix(theme.bg, color, 0.12 + 0.6 * Math.max(0, (across(end) - left) / (door - left))));
      context.fillRect(from, y - size / 2, wide, size);
    };
    for (const { hap, pitch } of pitched) {
      const place = Math.min(1, Math.max(0, (pitch - low) / Math.max(1, high - low)));
      loaf(hap, floor - thick - place * (floor - top - thick * 2), thick);
    }
    for (const hap of others) loaf(hap, floor + (kinds.indexOf(layerOf(hap)) + 0.5) * row, row * 0.7);

    // The belt itself, with a mark on every quarter of a cycle.
    context.fillStyle = css(mix(theme.bg, theme.fg, 0.22));
    context.fillRect(left, belt + 1, width - left, 1.5);
    for (let quarter = Math.ceil(past * 4); quarter / 4 < now + AHEAD; quarter++) {
      context.fillRect(across(quarter / 4), belt + 2, 1.5, quarter % 4 ? 2 : 5);
    }
    context.fillStyle = css(theme.accent, engine.state.playing ? 0.8 : 0.4);
    context.fillRect(door, top, 1.4, belt - top);
  };
}

/** Dough: a lump for every sound. Each swells when it is played, and lumps that touch become one. */
function createDough(): Draw {
  /** Two pixels, as in the oven. */
  const SIZE = 2;
  const swells = new Map<string, number>();

  return ({ context, engine, theme, roll, width, height }) => {
    const { playing } = engine.state;
    const now = engine.time;
    const unit = Math.min(height, width * 0.6);
    const middle = { x: width * 0.67, y: height * 0.45 };
    const raw = mix(theme.bg, theme.fg, 0.3);
    const layers = playing ? roll.layers : [];
    for (const layer of swells.keys()) if (!layers.includes(layer)) swells.delete(layer);

    const lumps = layers.map((layer, index) => {
      let swell = 0;
      let color = raw;
      for (const hap of engine.haps) {
        if (layerOf(hap) !== layer) continue;
        color = roll.colorOf(hap, theme);
        if (!isSounding(hap, now)) continue;
        const { begin, end } = spanOf(hap);
        swell = Math.max(swell, loudnessOf(hap) * (1 - (now - begin) / Math.max(0.001, end - begin)));
      }
      const before = swells.get(layer) ?? 0;
      swell = before + (swell - before) * (swell > before ? 0.6 : 0.2);
      swells.set(layer, swell);
      // They are kneaded around the middle, one turn in sixteen cycles.
      const angle = (index / layers.length + now / 16) * TURN;
      const away = layers.length > 1 ? unit * (0.29 + 0.04 * Math.sin(now * TURN * 0.25 + index * 2)) : 0;
      const radius = (unit * (0.16 + 0.12 * swell)) / Math.max(1, layers.length / 4) ** 0.5;
      return { x: middle.x + Math.cos(angle) * away * 1.25, y: middle.y + Math.sin(angle) * away, reach: radius * radius, color, swell };
    });
    if (!lumps.length) lumps.push({ ...middle, reach: (unit * 0.27) ** 2, color: raw, swell: 0 });

    // Written as one image: painting this many small squares one by one takes far longer.
    const image = context.createImageData(width, height);
    const pixels = new Uint32Array(image.data.buffer);
    pixels.fill(ink(theme.bg));
    for (let y = 0; y < height - 14; y += SIZE) {
      for (let x = 0; x < width; x += SIZE) {
        let field = 0;
        let most = 0;
        let nearest = lumps[0];
        let second = 0;
        let other = lumps[0];
        for (const lump of lumps) {
          // Squared twice, so that a lump only reaches for the ones beside it.
          const pull = (lump.reach / ((x - lump.x) ** 2 + (y - lump.y) ** 2 + 1)) ** 2;
          field += pull;
          if (pull > most) {
            second = most;
            other = nearest;
            most = pull;
            nearest = lump;
          } else if (pull > second) {
            second = pull;
            other = lump;
          }
        }
        if (field < 1) continue;
        // The crust is darker, and where two lumps meet their colors do. In steps, as in the oven.
        const blend = Math.round((second / (most + second)) * 6) / 6;
        const depth = field < 1.22 ? 0.45 : Math.min(1, 0.62 + Math.min(4, Math.round((field - 1.22) * 2)) / 10);
        const color = mix(mix(nearest.color, other.color, blend), 0xffffff, field > 4 ? nearest.swell * 0.25 : 0);
        const painted = ink(mix(theme.bg, color, depth));
        for (let row = y; row < y + SIZE; row++) {
          for (let column = x; column < Math.min(width, x + SIZE); column++) pixels[row * width + column] = painted;
        }
      }
    }
    context.putImageData(image, 0, 0);
  };
}

/** Sugar: sifted on a plate that the tune shakes. It gathers where the plate stands still, in finer figures for higher notes. */
function createSugar(): Draw {
  /** At most. A small plate gets less, or it would be all sugar. */
  const GRAINS = 2400;
  const EVERY = 33;
  /** A figure needs a moment to form, however fast the notes are. */
  const HOLD = 900;
  /** How often the plate bends along each side, from coarse to fine. */
  const FIGURES = [[1, 2], [1, 3], [2, 3], [1, 4], [2, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [2, 6], [3, 6], [4, 6], [5, 6]];
  const xs = new Float32Array(GRAINS);
  const ys = new Float32Array(GRAINS);
  const sift = (grain: number) => {
    const angle = Math.random() * TURN;
    const distance = Math.sqrt(Math.random()) * 0.96;
    xs[grain] = Math.cos(angle) * distance;
    ys[grain] = Math.sin(angle) * distance;
  };
  for (let grain = 0; grain < GRAINS; grain++) sift(grain);
  let figure = FIGURES[2];
  let color: Rgb | undefined;
  let changed = -Infinity;
  let last = -Infinity;

  /** Moves every grain toward the nearest line that does not move. A few are sifted anew, or the lines would get gaps. */
  function shake(strength: number): void {
    const [n, m] = figure.map((bends) => (bends * Math.PI) / 2);
    for (let grain = 0; grain < GRAINS; grain++) {
      if (Math.random() < strength * 0.03) sift(grain);
      let x = xs[grain];
      let y = ys[grain];
      const [nx, my, mx, ny] = [n * (x + 1), m * (y + 1), m * (x + 1), n * (y + 1)];
      const bend = Math.cos(nx) * Math.cos(my) - Math.cos(mx) * Math.cos(ny);
      const alongX = -n * Math.sin(nx) * Math.cos(my) + m * Math.sin(mx) * Math.cos(ny);
      const alongY = -m * Math.cos(nx) * Math.sin(my) + n * Math.cos(mx) * Math.sin(ny);
      const pull = (-0.3 * strength * bend) / (alongX * alongX + alongY * alongY + 0.6);
      const hop = strength * (0.012 + 0.05 * Math.abs(bend));
      x += alongX * pull + (Math.random() - 0.5) * hop;
      y += alongY * pull + (Math.random() - 0.5) * hop;
      const out = Math.max(1, Math.hypot(x, y) / 0.96);
      xs[grain] = x / out;
      ys[grain] = y / out;
    }
  }

  return ({ context, engine, theme, roll, width, height, clock }) => {
    if (clock < last) last = changed = -Infinity;
    if (engine.state.playing && clock - last >= EVERY) {
      last = clock;
      const sounding = engine.haps.filter((hap) => isSounding(hap, engine.time));
      const pitch = (hap: Hap) => pitchOf(hap) ?? 0;
      const highest = sounding.sort((a, b) => pitch(b) - pitch(a))[0];
      if (highest && clock - changed >= HOLD) {
        changed = clock;
        // Without a tune, every sound has a figure of its own.
        const step = pitch(highest) ? (pitch(highest) - 36) / 4 : 2 + roll.layers.indexOf(layerOf(highest)) * 3;
        figure = FIGURES[Math.min(FIGURES.length - 1, Math.max(0, Math.round(step)))];
        color = roll.colorOf(highest, theme);
      }
      let sum = 0;
      for (const sample of engine.wave()) sum += sample * sample;
      shake(Math.min(1, Math.sqrt(sum / 2048) * 5));
    }
    const radius = Math.min(height * 0.43, width * 0.3);
    const x = width * 0.68;
    const y = height * 0.46;
    context.fillStyle = css(mix(theme.bg, theme.fg, 0.05));
    context.beginPath();
    context.arc(x, y, radius * 1.05, 0, TURN);
    context.fill();
    context.lineWidth = Math.max(1.4, radius * 0.025);
    context.strokeStyle = css(mix(theme.bg, theme.fg, 0.25));
    context.stroke();
    const count = Math.min(GRAINS, Math.round(radius * radius * 0.32));
    context.fillStyle = css(color === undefined ? mix(theme.bg, theme.fg, 0.7) : mix(color, theme.fg, 0.35));
    for (let grain = 0; grain < count; grain++) context.fillRect(x + xs[grain] * radius - 0.75, y + ys[grain] * radius - 0.75, 1.5, 1.5);
  };
}

/** Pretzel: one cycle is a rope of dough, knotted, with the sounds side by side in it. It trembles with the output. */
function createPretzel(): Draw {
  const POINTS = 240;
  /** The first half of the rope, from one end to the middle. The other half mirrors it. */
  const HALF = [[0.5, 0.68], [0.28, 0.5], [0, 0.29], [-0.15, 0.08], [0, -0.13], [0.2, -0.42], [0.5, -0.72], [0.86, -0.7], [1.04, -0.3], [0.94, 0.24], [0.56, 0.7], [0, 0.88]];
  const rope = [...HALF, ...HALF.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  /** Evenly spaced along the rope, with the direction across it. */
  const points = (() => {
    const fine: [number, number][] = [];
    for (let piece = 0; piece < rope.length - 1; piece++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map((offset) => rope[Math.min(rope.length - 1, Math.max(0, piece + offset))]);
      const curve = (axis: number, t: number) =>
        b[axis] + 0.5 * t * (c[axis] - a[axis] + t * (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis] + t * (3 * (b[axis] - c[axis]) + d[axis] - a[axis])));
      for (let step = 0; step < 40; step++) fine.push([curve(0, step / 40), curve(1, step / 40)]);
    }
    const lengths = [0];
    for (let at = 1; at < fine.length; at++) lengths.push(lengths[at - 1] + Math.hypot(fine[at][0] - fine[at - 1][0], fine[at][1] - fine[at - 1][1]));
    return Array.from({ length: POINTS + 1 }, (_, point) => {
      const at = Math.max(1, lengths.findIndex((length) => length >= (point / POINTS) * lengths[lengths.length - 1] - 1e-9));
      const [dx, dy] = [fine[at][0] - fine[at - 1][0], fine[at][1] - fine[at - 1][1]];
      const length = Math.hypot(dx, dy);
      return { x: fine[at][0], y: fine[at][1], acrossX: -dy / length, acrossY: dx / length };
    });
  })();

  return ({ context, engine, theme, roll, width, height }) => {
    const { playing } = engine.state;
    const now = engine.time;
    const cycle = Math.floor(now);
    const radius = Math.min(height * 0.46, width * 0.27);
    const middle = { x: width * 0.68, y: height * 0.44 };
    const thick = radius * 0.2;
    const wave = playing ? engine.wave() : undefined;
    const place = (at: number, offset: number): [number, number] => {
      const { x, y, acrossX, acrossY } = points[at];
      // Held at both ends.
      const swing = wave ? wave[at * 4] * Math.sin((at / POINTS) * Math.PI) ** 0.5 * radius * 0.16 : 0;
      return [middle.x + x * radius + acrossX * (offset + swing), middle.y + y * radius + acrossY * (offset + swing)];
    };
    const line = (from: number, to: number, offset: number, wide: number, color: Rgb) => {
      context.beginPath();
      context.moveTo(...place(from, offset));
      for (let at = from + 1; at <= to; at++) context.lineTo(...place(at, offset));
      context.lineWidth = wide;
      context.strokeStyle = css(color);
      context.stroke();
    };

    const lanes = Math.max(1, roll.layers.length);
    const lane = (thick * 0.8) / lanes;
    const notes = playing
      ? engine.haps
          .filter((hap) => spanOf(hap).end > cycle && spanOf(hap).begin < cycle + 1)
          .map((hap) => {
            const { begin, end } = spanOf(hap);
            const from = Math.round(Math.max(0, begin - cycle) * POINTS);
            const active = isSounding(hap, now);
            const color = roll.colorOf(hap, theme);
            return {
              from,
              // A hair of space keeps repeated notes from fusing.
              to: Math.max(from + 1, Math.round(Math.min(1, end - cycle) * POINTS) - 1),
              offset: (roll.layers.indexOf(layerOf(hap)) + 0.5) * lane - thick * 0.4,
              wide: Math.max(1.2, lane * (active ? 1.15 : 0.75)),
              color: active ? mix(color, 0xffffff, 0.3) : mix(theme.bg, color, begin > now ? 0.45 : 0.75),
            };
          })
      : [];
    context.lineCap = "butt";
    // Round joins would take most of the time of a frame.
    context.lineJoin = "bevel";
    // Piece by piece with all that is in it, so that the rope passes over itself where it is knotted.
    const PIECE = 6;
    for (let from = 0; from < POINTS; from += PIECE) {
      const to = Math.min(POINTS, from + PIECE + 1);
      line(from, to, 0, thick + 5, theme.bg);
      line(from, to, 0, thick, mix(theme.bg, theme.fg, 0.2));
      for (const note of notes) {
        if (note.to > from && note.from < to) line(Math.max(from, note.from), Math.min(to, note.to), note.offset, note.wide, note.color);
      }
    }
    if (!playing) return;
    const at = Math.min(POINTS, Math.round((now - cycle) * POINTS));
    context.lineWidth = 1.6;
    context.strokeStyle = css(theme.accent);
    context.beginPath();
    context.moveTo(...place(at, -thick * 0.75));
    context.lineTo(...place(at, thick * 0.75));
    context.stroke();
  };
}

/** Pie: a slice for every note of the octave, side by side when they sound well together. A chord lifts its slices out. */
function createPie(): Draw {
  /** By fifths from C, so that a chord is a few slices close to each other. */
  const slotOf = (pitch: number) => (((Math.round(pitch) * 7) % 12) + 12) % 12;
  let slices: { lift: number; warmth: number; color?: Rgb }[] = [];
  let pulse = 0;

  return ({ context, engine, theme, roll, width, height }) => {
    const { playing } = engine.state;
    const now = engine.time;
    // Without a tune, every sound has a slice of its own.
    const tune = !playing || engine.haps.some((hap) => pitchOf(hap) !== undefined);
    const count = tune ? 12 : Math.max(2, roll.layers.length);
    if (slices.length !== count) slices = Array.from({ length: count }, () => ({ lift: 0, warmth: 0 }));

    const lifts = new Float32Array(count);
    let beat = 0;
    for (const hap of playing ? engine.haps : []) {
      if (!isSounding(hap, now)) continue;
      const { begin, end } = spanOf(hap);
      const fresh = loudnessOf(hap) * (1 - 0.6 * ((now - begin) / Math.max(0.001, end - begin)));
      const pitch = pitchOf(hap);
      if (tune && pitch === undefined) {
        beat = Math.max(beat, fresh);
        continue;
      }
      const slot = pitch === undefined || !tune ? roll.layers.indexOf(layerOf(hap)) % count : slotOf(pitch);
      if (slot < 0 || fresh <= lifts[slot]) continue;
      lifts[slot] = fresh;
      slices[slot].color = roll.colorOf(hap, theme);
    }
    pulse += (beat - pulse) * (beat > pulse ? 0.6 : 0.2);

    const radius = Math.min(height * 0.38, width * 0.25);
    const middle = { x: width * 0.68, y: height * 0.46 };
    const crust = mix(theme.bg, theme.fg, 0.32);
    context.lineWidth = Math.max(1.4, radius * 0.03);
    context.strokeStyle = css(mix(theme.bg, theme.fg, 0.16));
    context.beginPath();
    context.arc(middle.x, middle.y, radius * 1.2, 0, TURN);
    context.stroke();
    context.lineCap = "butt";
    slices.forEach((slice, index) => {
      slice.lift += (lifts[index] - slice.lift) * (lifts[index] > slice.lift ? 0.5 : 0.14);
      // What was played stays warm for a while, so that the key of a tune shows.
      slice.warmth = Math.max(slice.lift, slice.warmth * 0.988);
      const angle = (index / count - 0.25) * TURN;
      const half = TURN / count / 2;
      const away = radius * (0.05 + 0.2 * slice.lift);
      const x = middle.x + Math.cos(angle) * away;
      const y = middle.y + Math.sin(angle) * away;
      const filling = mix(theme.bg, slice.color ?? theme.fg, 0.12 + 0.68 * slice.warmth);
      // A gap as wide at the crust as at the tip.
      const gap = Math.min(half * 0.4, 1.6 / radius);
      context.fillStyle = css(mix(filling, 0xffffff, slice.lift * 0.25));
      context.beginPath();
      context.moveTo(x, y);
      context.arc(x, y, radius * 0.86, angle - half + gap, angle + half - gap);
      context.fill();
      context.lineWidth = radius * 0.13;
      context.strokeStyle = css(mix(crust, slice.color ?? crust, slice.lift * 0.6));
      context.beginPath();
      context.arc(x, y, radius * 0.93, angle - half + gap, angle + half - gap);
      context.stroke();
    });
    // The drums, in the hole that lets the steam out.
    context.fillStyle = css(theme.bg);
    context.beginPath();
    context.arc(middle.x, middle.y, radius * (0.15 + 0.1 * pulse), 0, TURN);
    context.fill();
    context.fillStyle = css(mix(theme.bg, theme.accent, playing ? 0.35 + 0.65 * pulse : 0.3));
    context.beginPath();
    context.arc(middle.x, middle.y, radius * (0.07 + 0.11 * pulse), 0, TURN);
    context.fill();
  };
}

/** Waffle: the cycle as a grid, a row for every sound and a column for every step. A note fills its pockets with syrup. */
function createWaffle(): Draw {
  const STEPS = [8, 12, 16, 24, 32];
  /** The coarsest grid that every note begins on, or sixteenths when there is none. */
  const stepsOf = (begins: number[]) => STEPS.find((steps) => begins.every((begin) => Math.abs(begin * steps - Math.round(begin * steps)) < 0.02)) ?? 16;

  return ({ context, engine, theme, roll, width, height }) => {
    const { playing } = engine.state;
    const now = engine.time;
    const cycle = Math.floor(now);
    const layers = playing ? roll.layers : [];
    const haps = playing ? engine.haps.filter((hap) => spanOf(hap).end > cycle && spanOf(hap).begin < cycle + 1) : [];
    const steps = stepsOf(haps.map((hap) => spanOf(hap).begin - cycle).filter((begin) => begin >= 0));
    // Never so few rows that it would be a wafer.
    const rows = Math.max(5, layers.length);
    const wide = Math.min((width * 0.6) / steps, height * 0.13);
    const tall = Math.min((height * 0.8) / rows, wide * 2.2);
    const left = width * 0.67 - (wide * steps) / 2;
    const top = height * 0.45 - (tall * rows) / 2;
    const wall = Math.max(1, Math.min(wide, tall) * 0.14);
    const batter = mix(theme.bg, theme.fg, 0.22);

    context.fillStyle = css(batter);
    context.beginPath();
    context.roundRect(left - wall * 2, top - wall * 2, wide * steps + wall * 4, tall * rows + wall * 4, Math.min(wide, tall) * 0.7);
    context.fill();
    if (playing) {
      context.fillStyle = css(mix(batter, theme.accent, 0.45));
      context.fillRect(left + Math.floor((now - cycle) * steps) * wide, top - wall * 2, wide, tall * rows + wall * 4);
    }
    const pocket = (row: number, step: number, color: Rgb, full = 1) => {
      const high = (tall - wall * 2) * full;
      context.fillStyle = css(color);
      context.fillRect(left + step * wide + wall, top + (row + 1) * tall - wall - high, Math.max(1, wide - wall * 2), high);
    };
    const empty = mix(theme.bg, theme.fg, 0.06);
    for (let row = 0; row < rows; row++) for (let step = 0; step < steps; step++) pocket(row, step, empty);
    const first = Math.floor((rows - layers.length) / 2);
    for (const hap of haps) {
      const begin = spanOf(hap).begin - cycle;
      const end = Math.min(1, spanOf(hap).end - cycle);
      const color = roll.colorOf(hap, theme);
      const active = isSounding(hap, now);
      const fresh = active ? 1 - (now - cycle - begin) / Math.max(0.001, end - begin) : 0;
      const row = first + layers.indexOf(layerOf(hap));
      const from = Math.max(0, Math.round(begin * steps));
      const to = Math.max(from + 1, Math.round(end * steps));
      for (let step = from; step < Math.min(steps, to); step++) {
        // The first pocket is where the note is played, the others are where it rings on.
        const rich = active ? 1 : begin + cycle > now ? 0.4 : 0.75;
        const syrup = mix(theme.bg, color, rich * (step === from && begin >= 0 ? 1 : 0.55));
        pocket(row, step, mix(syrup, 0xffffff, 0.4 * fresh), 0.45 + 0.55 * loudnessOf(hap));
      }
    }
  };
}

/** Coffee: every note is a drop of cream in a cup that is slowly stirred. Its rings run into each other. */
function createCoffee(): Draw {
  /** Two pixels, as in the oven. */
  const SIZE = 2;
  const EVERY = 33;
  let side = 0;
  let level = new Float32Array(0);
  let before = new Float32Array(0);
  /** Red, green, blue and how much cream there is, for every cell. */
  let cream = new Float32Array(0);
  let mixed = new Float32Array(0);
  let heard = 0;
  let last = -Infinity;

  function drip(x: number, y: number, size: number, color: Rgb): void {
    const reach = Math.ceil(size * 1.5);
    for (let row = Math.max(1, Math.floor(y - reach)); row < Math.min(side - 1, y + reach); row++) {
      for (let column = Math.max(1, Math.floor(x - reach)); column < Math.min(side - 1, x + reach); column++) {
        const near = Math.exp(-((column - x) ** 2 + (row - y) ** 2) / (size * size * 0.4));
        const at = row * side + column;
        level[at] -= near * 0.8;
        const amount = Math.min(1, near * 2);
        [color >> 16, (color >> 8) & 255, color & 255, 1].forEach((value, channel) => {
          cream[at * 4 + channel] += (value - cream[at * 4 + channel]) * amount;
        });
      }
    }
  }

  function stir(): void {
    const middle = (side - 1) / 2;
    const edge = middle * middle;
    for (let y = 1; y < side - 1; y++) {
      for (let x = 1; x < side - 1; x++) {
        const [dx, dy] = [x - middle, y - middle];
        const away = dx * dx + dy * dy;
        if (away >= edge) continue;
        const at = y * side + x;
        // The rings: each cell follows the four around it. The edge of the cup throws them back.
        before[at] = ((level[at - 1] + level[at + 1] + level[at - side] + level[at + side]) / 2 - before[at]) * 0.955;
        // The cream comes from where the spoon brings it from, faster toward the middle.
        const turn = 0.034 * (1.15 - away / edge);
        const fromX = x + dy * turn;
        const fromY = y - dx * turn;
        const [column, row] = [Math.floor(fromX), Math.floor(fromY)];
        const [right, down] = [fromX - column, fromY - row];
        const from = (row * side + column) * 4;
        for (let channel = 0; channel < 4; channel++) {
          const upper = cream[from + channel] * (1 - right) + cream[from + channel + 4] * right;
          const lower = cream[from + channel + side * 4] * (1 - right) + cream[from + channel + side * 4 + 4] * right;
          mixed[at * 4 + channel] = (upper * (1 - down) + lower * down) * (channel === 3 ? 0.996 : 1);
        }
      }
    }
    [level, before] = [before, level];
    [cream, mixed] = [mixed, cream];
  }

  return ({ context, engine, theme, roll, width, height, clock }) => {
    const now = engine.time;
    const radius = Math.min(height * 0.4, width * 0.24);
    const cells = Math.max(3, Math.floor((radius * 2) / SIZE));
    if (cells !== side) {
      side = cells;
      level = new Float32Array(side * side);
      before = new Float32Array(side * side);
      cream = new Float32Array(side * side * 4);
      mixed = new Float32Array(side * side * 4);
    }
    if (!engine.state.playing || now < heard || now - heard > 1) heard = now;
    for (const hap of engine.haps) {
      const { begin } = spanOf(hap);
      if (!(begin > heard && begin <= now)) continue;
      // Around the cup by the sound, and further out the higher the note is.
      const pitch = pitchOf(hap);
      const angle = ((roll.layers.indexOf(layerOf(hap)) + 0.5) / Math.max(1, roll.layers.length) + begin / 8) * TURN;
      const away = side * 0.5 * (pitch === undefined ? 0.5 : Math.min(0.8, Math.max(0.12, (pitch - 30) / 66)));
      drip(side / 2 + Math.cos(angle) * away, side / 2 + Math.sin(angle) * away, side * (0.04 + 0.06 * loudnessOf(hap)), roll.colorOf(hap, theme));
    }
    heard = now;
    if (clock < last) last = -Infinity;
    if (clock - last >= EVERY - 4) {
      last = clock;
      stir();
    }

    const x = Math.round(width * 0.65 - side);
    const y = Math.round(height * 0.45 - side);
    const middle = { x: x + side, y: y + side };
    const cup = mix(theme.bg, theme.fg, 0.3);
    context.lineWidth = Math.max(2, radius * 0.07);
    context.strokeStyle = css(cup);
    context.beginPath();
    context.arc(middle.x + radius * 1.04, middle.y, radius * 0.24, -0.25 * TURN, 0.25 * TURN);
    context.stroke();
    const coffee = mix(theme.bg, theme.fg, 0.1);
    const image = context.createImageData(side * SIZE, side * SIZE);
    const pixels = new Uint32Array(image.data.buffer);
    pixels.fill(ink(theme.bg));
    for (let row = 1; row < side - 1; row++) {
      for (let column = 1; column < side - 1; column++) {
        if ((column - side / 2 + 0.5) ** 2 + (row - side / 2 + 0.5) ** 2 > (side / 2) ** 2) continue;
        const at = row * side + column;
        // In steps, so that calm coffee is not sent to the terminal again and again.
        const share = Math.min(1, Math.round(cream[at * 4 + 3] * 16) / 12);
        const color = share ? (Math.round(cream[at * 4]) << 16) | (Math.round(cream[at * 4 + 1]) << 8) | Math.round(cream[at * 4 + 2]) : coffee;
        // Lit from the upper left.
        const slope = Math.round(Math.max(-1, Math.min(1, (level[at + 1] - level[at - 1] + level[at + side] - level[at - side]) * 2.2)) * 5) / 5;
        const flat = mix(coffee, color, share * 0.85);
        const painted = ink(slope > 0 ? mix(flat, theme.fg, slope * 0.35) : mix(flat, theme.bg, -slope * 0.45));
        for (let line = row * SIZE; line < (row + 1) * SIZE; line++) {
          for (let place = column * SIZE; place < (column + 1) * SIZE; place++) pixels[line * side * SIZE + place] = painted;
        }
      }
    }
    context.putImageData(image, x, y);
    // Over the ragged edge of the cells.
    context.beginPath();
    context.arc(middle.x, middle.y, radius * 1.02, 0, TURN);
    context.stroke();
  };
}

/** Candles: one on the cake for every sound. The flame leaps when it is played, and the icing runs down with the spectrum. */
function createCandles(): Draw {
  const DRIPS = 14;
  const flames = new Map<string, number>();
  const icing = new Float32Array(DRIPS);

  return ({ context, engine, theme, roll, width, height, clock }) => {
    const { playing } = engine.state;
    const now = engine.time;
    const layers = playing ? roll.layers : [];
    for (const layer of flames.keys()) if (!layers.includes(layer)) flames.delete(layer);
    const count = playing ? Math.max(1, layers.length) : 5;
    const middle = width * 0.68;
    const wide = Math.min(width * 0.52, height * 1.25);
    const left = middle - wide / 2;
    const top = height * 0.56;
    const foot = height * 0.86;

    const space = (wide * 0.9) / count;
    const thick = Math.max(2.4, Math.min(space * 0.34, wide * 0.045));
    const tall = height * 0.17;
    for (let index = 0; index < count; index++) {
      let color = mix(theme.bg, theme.fg, 0.4);
      let level = 0;
      for (const hap of playing ? engine.haps : []) {
        if (layerOf(hap) !== layers[index]) continue;
        color = roll.colorOf(hap, theme);
        if (!isSounding(hap, now)) continue;
        const { begin, end } = spanOf(hap);
        level = Math.max(level, loudnessOf(hap) * (1 - 0.8 * ((now - begin) / Math.max(0.001, end - begin))));
      }
      const x = left + wide * 0.05 + (index + 0.5) * space;
      // Those at the back stand a little higher.
      const base = top + (index % 2 ? 0 : height * 0.035);
      const tip = base - tall;
      context.fillStyle = css(mix(theme.bg, color, 0.75));
      context.fillRect(x - thick / 2, tip, thick, tall + height * 0.02);
      context.fillStyle = css(mix(theme.bg, theme.fg, 0.75));
      for (let stripe = 0.12; stripe < 1; stripe += 0.3) context.fillRect(x - thick / 2, tip + tall * stripe, thick, tall * 0.09);
      context.fillRect(x - 0.6, tip - height * 0.022, 1.2, height * 0.022);
      if (!playing) continue;

      const old = flames.get(layers[index]) ?? 0;
      const flame = old + (level - old) * (level > old ? 0.6 : 0.16);
      flames.set(layers[index], flame);
      const high = height * (0.05 + 0.24 * flame);
      const half = Math.min(space * 0.42, height * (0.016 + 0.032 * flame));
      const sway = Math.sin(clock / 210 + index * 2.1) * half * 0.6 + Math.sin(clock / 87 + index) * half * 0.25;
      const burn = (size: number, paint: string) => {
        const from = tip - height * 0.012;
        context.fillStyle = paint;
        context.beginPath();
        context.moveTo(x + sway * size, from - high * size);
        context.quadraticCurveTo(x + half * size * 1.5, from - high * size * 0.35, x, from);
        context.quadraticCurveTo(x - half * size * 1.5, from - high * size * 0.35, x + sway * size, from - high * size);
        context.fill();
      };
      burn(1.25, css(color, 0.25));
      burn(1, css(mix(color, theme.fg, 0.15)));
      burn(0.55, css(mix(color, 0xffffff, 0.65)));
    }

    const sponge = mix(theme.bg, theme.fg, 0.18);
    context.fillStyle = css(sponge);
    context.beginPath();
    context.roundRect(left, top + height * 0.03, wide, foot - top - height * 0.03, height * 0.03);
    context.fill();
    // Two layers of jam.
    [0.52, 0.76].forEach((place, index) => {
      context.fillStyle = css(mix(theme.bg, theme.fillings[index % theme.fillings.length], 0.5));
      context.fillRect(left, top + (foot - top) * place, wide, Math.max(1.4, height * 0.018));
    });
    const spectrum = playing ? engine.spectrum() : undefined;
    const each = wide / DRIPS;
    const reach = (foot - top) * 0.72;
    context.fillStyle = css(mix(theme.bg, theme.fg, 0.62));
    context.beginPath();
    context.roundRect(left - 1, top, wide + 2, height * 0.07, height * 0.03);
    context.fill();
    for (let drip = 0; drip < DRIPS; drip++) {
      let level = 0.12 + 0.1 * Math.sin(drip * 2.4);
      if (spectrum) {
        const from = Math.floor(2 * 160 ** (drip / DRIPS));
        const to = Math.max(from + 1, Math.floor(2 * 160 ** ((drip + 1) / DRIPS)));
        level = 0;
        for (let bin = from; bin < to; bin++) level = Math.max(level, spectrum[bin] / 255);
        level = level ** 2.6 * 0.9;
      }
      // Icing is thick: it runs quickly and draws back slowly.
      icing[drip] += (level - icing[drip]) * (level > icing[drip] ? 0.3 : 0.05);
      context.beginPath();
      context.roundRect(left + drip * each + each * 0.12, top + height * 0.02, each * 0.76, height * 0.05 + reach * icing[drip], each * 0.38);
      context.fill();
    }
    context.fillStyle = css(mix(theme.bg, theme.fg, 0.3));
    context.fillRect(left - wide * 0.07, foot, wide * 1.14, Math.max(1.6, height * 0.016));
  };
}

/** Whisk: the wave against itself a moment earlier. A clean tone is a loop, and a chord a tangle. */
function createWhisk(): Draw {
  /** In samples: a quarter turn of a note around A2. */
  const LAG = 100;
  const STEP = 4;
  /** About sixteen milliseconds: long enough for a low note to close its loop, short enough to stay legible. */
  const SPAN = 720;
  /** Averaged over this many, which leaves out the hiss that would only scribble. */
  const SMOOTH = 28;
  const TRAILS = 4;
  const EVERY = 33;
  let trails: { points: Float32Array; color: Rgb }[] = [];
  let size = 0.2;
  let last = -Infinity;

  return ({ context, engine, theme, roll, width, height, clock }) => {
    const radius = Math.min(height * 0.42, width * 0.28);
    const middle = { x: width * 0.68, y: height * 0.46 };
    const { playing } = engine.state;
    if (clock < last) last = -Infinity;
    if (!playing) trails = [];
    else if (clock - last >= EVERY - 4) {
      last = clock;
      const wave = engine.wave();
      const smooth = new Float32Array(SPAN + LAG);
      let sum = 0;
      for (let at = 0; at < smooth.length + SMOOTH; at++) {
        sum += wave[at] - (at >= SMOOTH ? wave[at - SMOOTH] : 0);
        if (at >= SMOOTH) smooth[at - SMOOTH] = sum / SMOOTH;
      }
      let peak = 0;
      for (const sample of smooth) peak = Math.max(peak, Math.abs(sample));
      // Quiet music is drawn larger, but silence is not.
      size += (Math.max(0.05, peak) - size) * (peak > size ? 0.5 : 0.05);
      const points = new Float32Array((SPAN / STEP) * 2);
      for (let at = 0; at < points.length; at += 2) {
        const from = (at / 2) * STEP;
        // Turned by an eighth, so that slow waves stand upright like a whisk.
        points[at] = (smooth[from] - smooth[from + LAG]) / size / 1.5;
        points[at + 1] = (smooth[from] + smooth[from + LAG]) / size / 1.7;
      }
      const loudest = engine.haps.filter((hap) => isSounding(hap, engine.time)).sort((a, b) => loudnessOf(b) - loudnessOf(a))[0];
      trails.unshift({ points, color: loudest ? roll.colorOf(loudest, theme) : (trails[0]?.color ?? theme.fg) });
      trails.length = Math.min(trails.length, TRAILS);
    }

    context.lineWidth = Math.max(1.6, radius * 0.045);
    context.strokeStyle = css(mix(theme.bg, theme.fg, 0.25));
    context.beginPath();
    context.arc(middle.x, middle.y, radius * 1.08, 0, TURN);
    context.stroke();
    context.lineJoin = "bevel";
    if (!playing) {
      // The whisk itself, at rest in the bowl.
      context.lineWidth = 1.4;
      context.strokeStyle = css(mix(theme.bg, theme.fg, 0.45));
      for (const wide of [0.12, 0.3, 0.48]) {
        context.beginPath();
        context.ellipse(middle.x, middle.y, radius * wide, radius * 0.8, 0, 0, TURN);
        context.stroke();
      }
      return;
    }
    for (let trail = trails.length - 1; trail >= 0; trail--) {
      const { points, color } = trails[trail];
      const fresh = 1 - trail / TRAILS;
      context.lineWidth = 1 + fresh * 0.8;
      context.strokeStyle = css(trail ? mix(theme.bg, color, fresh * 0.6) : mix(color, theme.fg, 0.25));
      context.beginPath();
      for (let at = 0; at < points.length; at += 2) {
        // Held inside the bowl.
        const out = Math.max(1, Math.hypot(points[at], points[at + 1]));
        const x = middle.x + (points[at] / out) * radius;
        const y = middle.y - (points[at + 1] / out) * radius;
        if (at) context.lineTo(x, y);
        else context.moveTo(x, y);
      }
      context.stroke();
    }
  };
}

/** Honeycomb: a cell for every note, with fifths beside each other and thirds below, so that a chord is a triangle of honey. */
function createHoneycomb(): Draw {
  const RINGS = 3;
  const cells: { q: number; r: number; pitch: number }[] = [];
  for (let q = -RINGS; q <= RINGS; q++) {
    for (let r = Math.max(-RINGS, -q - RINGS); r <= Math.min(RINGS, RINGS - q); r++) cells.push({ q, r, pitch: (((7 * q + 4 * r) % 12) + 12) % 12 });
  }
  const levels = new Float32Array(12);
  const warmths = new Float32Array(12);
  const colors: (Rgb | undefined)[] = [];
  let pulse = 0;

  return ({ context, engine, theme, roll, width, height }) => {
    const { playing } = engine.state;
    const now = engine.time;
    const played = new Float32Array(12);
    let beat = 0;
    const tune = engine.haps.some((hap) => pitchOf(hap) !== undefined);
    for (const hap of playing ? engine.haps : []) {
      if (!isSounding(hap, now)) continue;
      const { begin, end } = spanOf(hap);
      const fresh = loudnessOf(hap) * (1 - 0.6 * ((now - begin) / Math.max(0.001, end - begin)));
      const pitch = pitchOf(hap);
      if (pitch === undefined) beat = Math.max(beat, fresh);
      // Without a tune, every sound has cells of its own.
      if (pitch === undefined && tune) continue;
      const cell = pitch === undefined ? (roll.layers.indexOf(layerOf(hap)) * 7 + 12) % 12 : ((Math.round(pitch) % 12) + 12) % 12;
      if (fresh <= played[cell]) continue;
      played[cell] = fresh;
      colors[cell] = roll.colorOf(hap, theme);
    }
    pulse += (beat - pulse) * (beat > pulse ? 0.6 : 0.2);
    for (let cell = 0; cell < 12; cell++) {
      levels[cell] += (played[cell] - levels[cell]) * (played[cell] > levels[cell] ? 0.5 : 0.14);
      warmths[cell] = playing ? Math.max(levels[cell], warmths[cell] * 0.985) : 0;
    }

    const size = Math.min((height * 0.84) / (RINGS * 3 + 2), (width * 0.6) / ((RINGS * 2 + 1) * Math.sqrt(3)));
    const middle = { x: width * 0.68, y: height * 0.46 };
    const hexagon = (x: number, y: number, radius: number) => {
      context.beginPath();
      for (let corner = 0; corner < 6; corner++) {
        const angle = (corner / 6 + 1 / 12) * TURN;
        if (corner) context.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
        else context.moveTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
      }
      context.closePath();
      context.fill();
    };
    // The wax shivers with the drums.
    const wax = css(mix(mix(theme.bg, theme.fg, 0.2), theme.accent, pulse * 0.45));
    const empty = css(mix(theme.bg, theme.fg, 0.05));
    for (const { q, r, pitch } of cells) {
      const x = middle.x + size * Math.sqrt(3) * (q + r / 2);
      const y = middle.y + size * 1.5 * r;
      context.fillStyle = wax;
      hexagon(x, y, size * 1.02);
      context.fillStyle = empty;
      hexagon(x, y, size * 0.84);
      const color = colors[pitch];
      if (color === undefined || warmths[pitch] < 0.03) continue;
      context.fillStyle = css(mix(mix(theme.bg, color, 0.2 + 0.7 * warmths[pitch]), 0xffffff, levels[pitch] * 0.25));
      hexagon(x, y, size * (0.3 + 0.54 * Math.min(1, warmths[pitch] * 1.4)));
    }
  };
}

/** Donuts: every note is dropped into hot oil and floats up, larger the longer it is, low ones at the left. */
function createDonuts(): Draw {
  const LIFE = 3600;
  interface Donut {
    x: number;
    size: number;
    sway: number;
    color: Rgb;
    born: number;
  }
  let floating: Donut[] = [];
  let heard = 0;

  return ({ context, engine, theme, roll, width, height, clock }) => {
    const now = engine.time;
    const { playing } = engine.state;
    const unit = Math.min(height, width * 0.6);
    if (!playing || now < heard || now - heard > 1) heard = now;
    for (const hap of engine.haps) {
      const { begin, end } = spanOf(hap);
      if (!(begin > heard && begin <= now)) continue;
      const pitch = pitchOf(hap);
      const across = pitch === undefined ? (roll.layers.indexOf(layerOf(hap)) + 0.5) / Math.max(1, roll.layers.length) : (pitch - 24) / 72;
      floating.push({
        x: 0.4 + 0.54 * Math.min(1, Math.max(0, across)) + (Math.random() - 0.5) * 0.05,
        size: unit * (0.03 + 0.085 * Math.min(1, Math.sqrt(Math.max(0, end - begin)))) * (0.6 + 0.4 * loudnessOf(hap)),
        sway: Math.random() * TURN,
        color: roll.colorOf(hap, theme),
        born: clock,
      });
    }
    heard = now;
    floating = floating.filter(({ born }) => clock >= born && clock - born < LIFE).slice(-70);

    const top = height * 0.1;
    const floor = height * 0.88;
    const dough = mix(theme.bg, theme.fg, 0.4);
    const ring = (x: number, y: number, size: number, wide: number, color: Rgb) => {
      context.lineWidth = wide;
      context.strokeStyle = css(color);
      context.beginPath();
      context.arc(x, y, size, 0, TURN);
      context.stroke();
    };
    const donut = (x: number, y: number, size: number, color: Rgb, there: number) => {
      ring(x, y, size * 0.68, size * 0.68, mix(theme.bg, dough, there));
      ring(x, y - size * 0.05, size * 0.68, size * 0.42, mix(theme.bg, color, there));
    };
    if (!playing && !floating.length) for (const [x, size] of [[0.5, 0.1], [0.67, 0.13], [0.84, 0.09]]) donut(width * x, floor - unit * size, unit * size, mix(theme.bg, theme.fg, 0.25), 1);
    for (const { x, size, sway, color, born } of floating) {
      const age = (clock - born) / LIFE;
      // Quick at first, and slower the closer it gets to the top.
      const risen = 1 - (1 - age) ** 1.7;
      const place = width * x + Math.sin(sway + age * 9) * unit * 0.02;
      const y = floor - size - risen * (floor - top - size * 2);
      const fresh = Math.max(0, 1 - age * 5);
      donut(place, y, size * (0.7 + 0.3 * Math.min(1, age * 10)), mix(color, 0xffffff, fresh * 0.4), Math.min(1, (1 - age) * 3));
    }
    // The oil, which ripples with the sound.
    const wave = playing ? engine.wave() : undefined;
    context.lineWidth = Math.max(1.4, height * 0.012);
    context.strokeStyle = css(mix(theme.bg, theme.accent, 0.55));
    context.beginPath();
    for (let x = width * 0.36; x <= width; x += 4) {
      const y = top - (wave ? wave[Math.floor((x / width) * 1000)] * height * 0.07 : 0);
      if (x === width * 0.36) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
  };
}

/** Macarons: every note lands on the pile of its sound, further right the higher it is. A new cycle takes the piles away. */
function createMacarons(): Draw {
  let most = 8;

  return ({ context, engine, theme, roll, width, height }) => {
    const { playing } = engine.state;
    const now = engine.time;
    const cycle = Math.floor(now);
    const layers = playing ? roll.layers : ["", "", ""];
    const count = Math.max(1, layers.length);
    const box = { left: width * 0.4, wide: width * 0.56, top: height * 0.06, floor: height * 0.84 };
    const space = box.wide / Math.max(3, count);
    const left = box.left + (box.wide - space * count) / 2;
    const size = Math.min(space * 0.78, height * 0.36);

    const piles = layers.map((layer, index) => {
      if (!playing) return { old: 0, notes: [], full: 3 - index };
      const own = engine.haps.filter((hap) => layerOf(hap) === layer && spanOf(hap).begin >= cycle - 1 && spanOf(hap).begin < cycle + 1);
      // A long note stays for as long as it rings.
      const notes = own.filter((hap) => spanOf(hap).begin >= cycle || spanOf(hap).end > cycle + 0.001).sort((a, b) => spanOf(a).begin - spanOf(b).begin);
      return { old: own.length - notes.length, notes, full: notes.length };
    });
    most += (Math.max(6, ...piles.map(({ full }) => full)) - most) * 0.15;
    const thick = Math.min(size * 0.5, (box.floor - box.top) / (most + 1));

    const macaron = (x: number, y: number, wide: number, color: Rgb) => {
      const shell = Math.max(1, thick * 0.38);
      context.fillStyle = css(color);
      for (const from of [y - thick * 0.96, y - shell]) {
        context.beginPath();
        context.roundRect(x - wide / 2, from, wide, shell, Math.min(shell / 2, thick * 0.3));
        context.fill();
      }
      context.fillStyle = css(mix(color, theme.fg, 0.55));
      context.fillRect(x - wide * 0.44, y - thick * 0.6, wide * 0.88, Math.max(0.8, thick * 0.22));
    };
    piles.forEach(({ old, notes, full }, index) => {
      const x = left + (index + 0.5) * space;
      context.fillStyle = css(mix(theme.bg, theme.fg, 0.14));
      context.fillRect(x - size * 0.58, box.floor, size * 1.16, Math.max(1.6, height * 0.014));
      if (!playing) {
        for (let each = 0; each < full; each++) macaron(x, box.floor - each * thick, size * 0.8, mix(theme.bg, theme.fg, 0.3));
        return;
      }
      const pitches = notes.map(pitchOf).filter((pitch) => pitch !== undefined);
      const middle = (Math.min(...pitches) + Math.max(...pitches)) / 2;
      const reach = Math.max(6, (Math.max(...pitches) - Math.min(...pitches)) / 2);
      // What is left of the last cycle sinks out of sight, and the new notes with it.
      const sinking = old * Math.max(0, 1 - (now - cycle) * 6) ** 2;
      for (let each = 0; each < Math.ceil(sinking); each++) {
        const color = notes[0] ? roll.colorOf(notes[0], theme) : theme.fg;
        const up = sinking - each;
        if (up >= 1) macaron(x, box.floor - (up - 1) * thick, size * 0.8, mix(theme.bg, color, 0.3));
      }
      notes.forEach((hap, each) => {
        const { begin, end } = spanOf(hap);
        if (begin > now) return;
        const pitch = pitchOf(hap);
        const color = roll.colorOf(hap, theme);
        const active = isSounding(hap, now);
        const fresh = active ? 1 - (now - begin) / Math.max(0.001, end - begin) : 0;
        const fall = Math.max(0, 1 - (now - begin) * 14) ** 2;
        const aside = pitch === undefined ? 0 : ((pitch - middle) / reach) * size * 0.2;
        const y = box.floor - (sinking + each) * thick;
        macaron(x + aside, y - fall * (y - thick - box.top), size * (0.5 + 0.4 * loudnessOf(hap)), active ? mix(color, 0xffffff, 0.4 * fresh) : mix(theme.bg, color, 0.7));
      });
    });
  };
}

/** Gingerbread: a house for every sound, where a note lights a window, higher up the higher it is. */
function createGingerbread(): Draw {
  const FLAKES = 46;
  const HEIGHTS = [0.3, 0.42, 0.34, 0.47, 0.28, 0.38];
  const lights = new Map<string, Float32Array>();

  return ({ context, engine, theme, roll, width, height, clock }) => {
    const { playing } = engine.state;
    const now = engine.time;
    const layers = playing && roll.layers.length ? roll.layers : ["", " ", "  "];
    for (const layer of lights.keys()) if (!layers.includes(layer)) lights.delete(layer);
    const floor = height * 0.86;
    const left = width * 0.38;
    const space = (width * 0.6) / Math.max(3, layers.length);
    const start = left + (width * 0.6 - space * layers.length) / 2;
    const icing = mix(theme.bg, theme.fg, 0.72);

    // Powdered sugar comes down on it all.
    context.fillStyle = css(mix(theme.bg, theme.fg, 0.38));
    for (let flake = 0; flake < FLAKES; flake++) {
      const fall = playing ? clock / (9000 + (flake % 7) * 1300) : 0;
      const y = ((flake * 0.7549 + fall) % 1) * floor;
      const x = left + (((flake * 0.5698) % 1) + Math.sin(fall * 9 + flake) * 0.012) * (width - left);
      context.fillRect(x, y, 1.6, 1.6);
    }

    layers.forEach((layer, index) => {
      const own = playing ? engine.haps.filter((hap) => layerOf(hap) === layer) : [];
      const pitches = own.map(pitchOf).filter((pitch) => pitch !== undefined);
      const [low, high] = [Math.min(...pitches), Math.max(...pitches)];
      const wide = Math.min(space * 0.8, height * 0.34);
      const tall = height * HEIGHTS[index % HEIGHTS.length];
      const x = start + (index + 0.5) * space;
      const top = floor - tall;
      const roof = Math.min(wide * 0.62, height * 0.17);
      const rows = Math.max(2, Math.floor(tall / (height * 0.105)));
      const panes = rows * 2;
      let glow = lights.get(layer);
      if (glow?.length !== panes) lights.set(layer, (glow = new Float32Array(panes)));

      let color = mix(theme.bg, theme.fg, 0.5);
      const lit = new Float32Array(panes);
      for (const hap of own) {
        color = roll.colorOf(hap, theme);
        if (!isSounding(hap, now)) continue;
        const { begin, end } = spanOf(hap);
        const fresh = loudnessOf(hap) * (1 - 0.7 * ((now - begin) / Math.max(0.001, end - begin)));
        const pitch = pitchOf(hap);
        // A drum lights the whole house.
        if (pitch === undefined || high === low) lit.fill(fresh);
        else {
          const pane = Math.round(((pitch - low) / (high - low)) * (panes - 1));
          lit[pane] = Math.max(lit[pane], fresh);
        }
      }

      context.fillStyle = css(mix(theme.bg, color, 0.26));
      context.fillRect(x - wide / 2, top, wide, tall);
      context.fillStyle = css(mix(theme.bg, color, 0.42));
      context.fillRect(x + wide * 0.2, top - roof * 0.95, wide * 0.14, roof * 0.7);
      context.beginPath();
      context.moveTo(x - wide * 0.6, top + 1);
      context.lineTo(x, top - roof);
      context.lineTo(x + wide * 0.6, top + 1);
      context.closePath();
      context.fill();
      context.lineWidth = Math.max(1.6, height * 0.014);
      context.lineJoin = "round";
      context.lineCap = "round";
      context.strokeStyle = css(icing);
      context.beginPath();
      context.moveTo(x - wide * 0.6, top + 1);
      context.lineTo(x, top - roof);
      context.lineTo(x + wide * 0.6, top + 1);
      context.stroke();

      const pane = Math.min(wide * 0.26, (tall / rows) * 0.62);
      for (let each = 0; each < panes; each++) {
        glow[each] += (lit[each] - glow[each]) * (lit[each] > glow[each] ? 0.6 : 0.15);
        const paneX = x + (each % 2 ? 0.22 : -0.22) * wide;
        const paneY = floor - (Math.floor(each / 2) + 0.5) * (tall / rows);
        context.fillStyle = css(mix(theme.bg, color, 0.3 * glow[each] + 0.26));
        context.fillRect(paneX - pane * 0.72, paneY - pane * 0.72, pane * 1.44, pane * 1.44);
        context.fillStyle = css(mix(mix(theme.bg, theme.fg, 0.08), mix(color, 0xffffff, 0.35 * glow[each]), Math.min(1, glow[each] * 1.3)));
        context.fillRect(paneX - pane / 2, paneY - pane / 2, pane, pane);
      }
    });
    context.fillStyle = css(mix(theme.bg, icing, 0.6));
    context.fillRect(left, floor, width - left, Math.max(1.8, height * 0.018));
  };
}

/** Bundt: the spectrum bent around a ring, low notes at the foot. Every moment is a ridge that moves outward. */
function createBundt(): Draw {
  const POINTS = 40;
  const RIDGES = 6;
  const EVERY = 170;
  let ridges: { levels: Float32Array; color: Rgb }[] = [];
  let last = -Infinity;
  let turn = 0;

  return ({ context, engine, theme, roll, width, height, clock }) => {
    const { playing } = engine.state;
    if (clock < last) last = -Infinity;
    if (!playing) ridges = [];
    else if (clock - last >= EVERY) {
      // In step with the clock, so that the ridges move evenly.
      last = clock - last < EVERY * 2 ? last + EVERY : clock;
      const spectrum = engine.spectrum();
      const levels = new Float32Array(POINTS + 1);
      for (let point = 0; point <= POINTS; point++) {
        const from = Math.floor(2 * 200 ** (point / (POINTS + 1)));
        const to = Math.max(from + 1, Math.floor(2 * 200 ** ((point + 1) / (POINTS + 1))));
        for (let bin = from; bin < to; bin++) levels[point] = Math.max(levels[point], (spectrum[bin] / 255) ** 2.2);
      }
      // The color of the sound that came in last. Of several at once, the next in turn.
      const sounding = engine.haps.filter((hap) => isSounding(hap, engine.time));
      const latest = Math.max(...sounding.map((hap) => spanOf(hap).begin));
      const colors = [...new Set(sounding.filter((hap) => spanOf(hap).begin === latest).map((hap) => roll.colorOf(hap, theme)))];
      ridges.unshift({ levels, color: colors[turn++ % Math.max(1, colors.length)] ?? ridges[0]?.color ?? theme.fg });
      ridges.length = Math.min(ridges.length, RIDGES + 1);
    }
    const radius = Math.min(height * 0.44, width * 0.29);
    const middle = { x: width * 0.68, y: height * 0.46 };
    const moved = playing ? Math.min(1, (clock - last) / EVERY) : 0;
    const crumb = mix(theme.bg, theme.fg, 0.22);
    // From the outside in, each ridge in front of the one before it.
    for (let index = RIDGES; index >= 0; index--) {
      const ridge = ridges[index];
      if (playing && !ridge) continue;
      const age = Math.min(1, (index + moved) / RIDGES);
      const base = radius * (0.24 + 0.62 * age);
      context.beginPath();
      for (let step = 0; step < POINTS * 2; step++) {
        const point = step <= POINTS ? step : POINTS * 2 - step;
        const angle = (step / (POINTS * 2) + 0.25) * TURN;
        // Fluted like the tin.
        const flute = Math.cos(angle * 10) * 0.03 * (0.4 + age);
        const distance = Math.min(radius * 1.04, base + radius * (flute + (ridge?.levels[point] ?? 0) * 0.3 * (1 - age * 0.5)));
        if (step) context.lineTo(middle.x + Math.cos(angle) * distance, middle.y + Math.sin(angle) * distance);
        else context.moveTo(middle.x + Math.cos(angle) * distance, middle.y + Math.sin(angle) * distance);
      }
      context.closePath();
      const color = ridge?.color ?? crumb;
      context.fillStyle = css(mix(theme.bg, color, ridge ? 0.1 + 0.32 * (1 - age) : 0.25));
      context.fill();
      context.lineWidth = 1.6 + (1 - age);
      context.strokeStyle = css(ridge ? mix(theme.bg, color, 0.25 + 0.75 * (1 - age)) : mix(theme.bg, theme.fg, 0.3));
      context.lineJoin = "bevel";
      context.stroke();
    }
    context.fillStyle = css(theme.bg);
    context.beginPath();
    context.arc(middle.x, middle.y, radius * 0.2, 0, TURN);
    context.fill();
  };
}

export const createBackdrops = (): Record<string, Draw> => ({
  layers: createLayers(),
  sprinkles: createSprinkles(),
  oven: createOven(),
  biscuits: createBiscuits(),
  belt: createBelt(),
  dough: createDough(),
  sugar: createSugar(),
  pretzel: createPretzel(),
  pie: createPie(),
  waffle: createWaffle(),
  coffee: createCoffee(),
  candles: createCandles(),
  whisk: createWhisk(),
  honeycomb: createHoneycomb(),
  donuts: createDonuts(),
  macarons: createMacarons(),
  gingerbread: createGingerbread(),
  bundt: createBundt(),
});
