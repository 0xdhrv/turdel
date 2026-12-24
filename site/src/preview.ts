// The small preview: a terminal of 80 by 24 cells with the pattern's code on
// turdel's own backdrops. The picture is drawn two by four pixels to a cell and
// shown two by two, like the app's quadrant blocks.
import { utils } from "animejs";
import { createBackdrops } from "../../src/backdrops.ts";
import type { Engine } from "../../src/engine.ts";
import { type Roll, createRoll, drawWave } from "../../src/roll.ts";
import { type Theme, css } from "../../src/theme.ts";
import type { Player } from "./strudel.ts";
import { type Hap, isSounding } from "./stubs/engine.ts";

const ROWS = 24;
/** The app draws its picture at most this often, too. */
const FRAME = 1000 / 30;

export const BACKDROPS = ["roll", "layers", "sprinkles", "oven", "biscuits", "belt", "dough", "sugar", "pretzel", "pie", "waffle", "coffee", "candles", "whisk", "honeycomb", "donuts", "macarons", "gingerbread", "bundt", "scope", "none"];

export function createPreview(term: HTMLElement) {
  const find = <T extends HTMLElement>(selector: string) => term.querySelector<T>(selector)!;
  const screen = find<HTMLCanvasElement>(".screen");
  const code = find("code");
  const area = find<HTMLTextAreaElement>("textarea");
  const position = find(".position");
  const tempo = find(".tempo");

  const picture = document.createElement("canvas");
  const pen = picture.getContext("2d")!;
  const glass = screen.getContext("2d")!;
  const roll: Roll = createRoll();
  const backdrops = createBackdrops();
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  let player: Player | undefined;
  let theme: Theme;
  let backdrop = "roll";
  let onScreen = true;
  let last = 0;
  /** Told which words sound: where each begins in the code as it stands, and its color. */
  let onLight: (words: { at: number; color: string }[], haps: Hap[]) => void = () => {};

  /** What a hand can hold: the strudel, as an element over the picture. */
  const disc = find(".disc");
  function placeDisc(): void {
    const { x, y } = placement;
    // A little larger than the roll, whose rim is what one reaches for.
    Object.assign(disc.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${((radius() * 2.1) / picture.width) * 100}%` });
  }

  const radius = () => Math.min(picture.height, picture.width * 0.55) * placement.size;
  const placement = { x: 0.68, y: 0.48, size: 0.62, settle: 0.4 };
  utils.set(placement, {
    id: "Roll placement",
    x: { to: 0.68, min: 0, max: 1, step: 0.01 }, // Its middle, as a share of the screen's width.
    y: { to: 0.48, min: 0, max: 1, step: 0.01 }, // Its middle, as a share of the screen's height.
    size: { to: 0.62, min: 0.2, max: 1.2, step: 0.01 }, // Its radius, as a share of the screen's height.
    settle: { to: 0.4, min: 0.05, max: 2, step: 0.05 }, // How long a spin takes to calm down, in seconds.
    onUpdate: () => placeDisc(),
  });

  // --- words that sound --------------------------------------------------------

  /** The pieces of text the code is made of, and where in it each begins. */
  let pieces: { node: Text; from: number }[] = [];
  /** What sliders did to the length of the code since it was last evaluated. */
  let shifts: { after: number; by: number }[] = [];
  let shown = "";
  /** False while the code is not the code that plays. */
  let current = true;

  function index(): void {
    pieces = [];
    const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    for (let from = 0; walker.nextNode(); ) {
      const node = walker.currentNode as Text;
      pieces.push({ node, from });
      from += node.length;
    }
    shown = "";
  }

  /** Where a place in the code that plays is in the code as it stands. */
  const shifted = (offset: number) => offset + shifts.reduce((sum, { after, by }) => (offset >= after ? sum + by : sum), 0);

  function place(offset: number): [Text, number] | undefined {
    const at = shifted(offset);
    const piece = pieces.findLast(({ from }) => from <= at);
    return piece && [piece.node, Math.min(piece.node.length, at - piece.from)];
  }

  function light(haps: Hap[], now: number): void {
    const lit = new Map<string, { start: number; end: number; filling: number }>();
    const sounding: Hap[] = [];
    if (current) {
      for (const hap of haps) {
        if (!isSounding(hap, now)) continue;
        sounding.push(hap);
        const filling = theme.fillings.indexOf(roll.colorOf(hap, theme));
        for (const { start, end } of hap.context?.locations ?? []) lit.set(`${start}:${end}`, { start, end, filling });
      }
    }
    const key = [...lit].map(([where, { filling }]) => `${where}:${filling}`).join() + sounding.map(({ value }) => value?.note).join();
    if (key === shown) return;
    shown = key;
    onLight([...lit.values()].map(({ start, filling }) => ({ at: shifted(start), color: css(theme.fillings[filling] ?? theme.accent) })), sounding);
    if (!("highlights" in CSS)) return;
    theme.fillings.forEach((_, filling) => {
      const ranges: Range[] = [];
      for (const word of lit.values()) {
        const [from, to] = [place(word.start), place(word.end)];
        if (word.filling !== filling || !from || !to) continue;
        const range = document.createRange();
        range.setStart(...from);
        range.setEnd(...to);
        ranges.push(range);
      }
      CSS.highlights.set(`filling-${filling}`, new Highlight(...ranges));
    });
  }

  // --- picture -----------------------------------------------------------------

  function resize(): void {
    const columns = Number(getComputedStyle(term).getPropertyValue("--columns"));
    picture.width = columns * 2;
    picture.height = ROWS * 4;
    screen.width = columns * 2;
    screen.height = ROWS * 2;
    placeDisc();
    draw();
  }

  function draw(): void {
    const clock = performance.now();
    const { width, height } = picture;
    pen.fillStyle = css(theme.bg);
    pen.fillRect(0, 0, width, height);
    if (player) {
      const { haps, time } = player;
      // The drawing code asks an engine only for haps, state, time, wave and spectrum. The player has them, too.
      const engine = player as unknown as Engine;
      roll.assign(haps);
      if (backdrop === "roll") {
        roll.draw(pen, engine, theme, { x: width * placement.x, y: height * placement.y, radius: radius() }, clock);
      } else {
        backdrops[backdrop]?.({ context: pen, engine, theme, roll, width, height, clock });
      }
      if (backdrop !== "none") {
        const large = backdrop === "scope";
        const box = { x: 0, y: large ? height * 0.2 : height - 13, width, height: large ? height * 0.6 : 11 };
        drawWave(pen, player.wave(), theme, box, player.audible || large ? 1 : 0.5);
      }
      light(haps, time);
      position.textContent = time.toFixed(2);
      tempo.textContent = `${+(player.cps * 60).toFixed(1)} cpm`;
    }
    glass.drawImage(picture, 0, 0, screen.width, screen.height);
  }

  function frame(clock: number): void {
    requestAnimationFrame(frame);
    if (!onScreen || !player || clock - last < FRAME - 4) return;
    const passed = Math.min(0.1, (clock - last) / 1000);
    last = clock;
    // Without motion the picture waits until someone asks for music.
    if (still.matches && !player.audible && !player.turning) return;
    player.advance(passed, still.matches ? 0.01 : placement.settle);
    draw();
  }

  new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting)).observe(term);
  matchMedia("(max-width: 560px)").addEventListener("change", resize);
  index();
  requestAnimationFrame(frame);

  return {
    area,
    roll,
    resize,
    draw,
    start(next: Player) {
      player = next;
      draw();
      screen.dataset.ready = "";
    },
    setTheme(next: Theme) {
      theme = next;
      CSS.highlights?.clear();
      shown = "";
      draw();
    },
    set onLight(tell: typeof onLight) {
      onLight = tell;
    },
    /** Where in the code a piece of it on the page begins. */
    offsetOf(element: Element): number {
      return pieces.find(({ node }) => element.contains(node))!.from;
    },
    /** The number on the page that covers a place in the code. */
    numberAt(offset: number): HTMLElement | undefined {
      const touched = pieces.filter(({ node, from }) => from <= offset && offset <= from + node.length);
      return touched.map(({ node }) => node.parentElement!).find((element) => element.classList.contains("num"));
    },
    setBackdrop(name: string) {
      backdrop = name;
      draw();
    },
    /** Shows code that is colored already. `fresh` when it is what plays now. */
    setCode(html: string, fresh: boolean) {
      code.innerHTML = html;
      current = fresh;
      if (fresh) shifts = [];
      index();
      draw();
    },
    /** A slider wrote a longer or shorter number into the code: what plays is still what stands there. */
    shift(html: string, after: number, by: number) {
      code.innerHTML = html;
      shifts.push({ after, by });
      index();
    },
    get current() {
      return current;
    },
  };
}
