// What a hand can do to the terminal: drag a number in the code, and turn the
// strudel like a record. A click still lands in the editor.
import type { Player } from "./strudel.ts";

/** How far a pointer moves before it is a drag, and how far for each step of a number. */
const SLACK = 3;
const STRIDE = 6;
const TURN = Math.PI * 2;

/** The number that is `steps` away from the one written there, written the same way. */
export function nudge(text: string, steps: number, before: string): string {
  const decimals = text.split(".")[1]?.length ?? 0;
  const value = Number(text);
  const step = decimals ? 10 ** -decimals : Math.abs(value) >= 1000 ? 100 : Math.abs(value) >= 100 ? 10 : 1;
  // Speeding up or slowing down by nothing is an error, and so is a rhythm of no steps.
  const least = text.startsWith("-") ? Number.NEGATIVE_INFINITY : /[*/,@!]$/.test(before) && !decimals ? 1 : 0;
  const next = Math.max(least, value + steps * step).toFixed(decimals);
  return /^-?\./.test(text) ? next.replace(/^(-?)0\./, "$1.") : next;
}

interface Hands {
  player: () => Player | undefined;
  offsetOf: (number: Element) => number;
  /** Puts another number where one stands. */
  write: (from: number, old: string, next: string) => void;
  /** Leaves the caret there, as the click would have. */
  caret: (offset: number) => void;
  backdrop: () => string;
}

export function giveHands(term: HTMLElement, { player, offsetOf, write, caret, backdrop }: Hands): void {
  const area = term.querySelector("textarea")!;
  const disc = term.querySelector<HTMLElement>(".disc")!;

  /** The editor lies on top of everything, so ask for what is below it. */
  function under({ clientX, clientY }: PointerEvent): { number?: HTMLElement; disc: boolean } {
    const stack = document.elementsFromPoint(clientX, clientY);
    return {
      number: stack.find((element): element is HTMLElement => element.classList.contains("num")),
      disc: stack.includes(disc) && backdrop() === "roll" && !stack.some((element) => element.classList.contains("line")),
    };
  }

  interface Drag {
    move: (event: PointerEvent) => void;
    end: (event: PointerEvent) => void;
  }
  let drag: Drag | undefined;

  function dragNumber(down: PointerEvent, number: HTMLElement): Drag {
    const from = offsetOf(number);
    const first = number.textContent!;
    const before = area.value.slice(0, from);
    let written = first;
    let moved = false;
    return {
      move({ clientX }) {
        const way = clientX - down.clientX;
        moved ||= Math.abs(way) > SLACK;
        if (!moved) return;
        const next = nudge(first, Math.trunc(way / STRIDE), before);
        if (next === written) return;
        write(from, written, next);
        written = next;
      },
      end({ type }) {
        if (moved || type === "pointercancel" || down.pointerType !== "mouse") return;
        const { left, width } = number.getBoundingClientRect();
        caret(from + Math.round(((down.clientX - left) / width) * first.length));
      },
    };
  }

  function dragDisc(down: PointerEvent, strudel: Player): Drag {
    const { left, top, width, height } = disc.getBoundingClientRect();
    const angleOf = ({ clientX, clientY }: PointerEvent) => Math.atan2(clientY - top - height / 2, clientX - left - width / 2);
    let angle = angleOf(down);
    let time = down.timeStamp;
    let speed = 0;
    strudel.grab();
    return {
      move(event) {
        const next = angleOf(event);
        let by = next - angle;
        // The short way round.
        by -= Math.round(by / TURN) * TURN;
        const seconds = Math.max(1, event.timeStamp - time) / 1000;
        speed += (by / TURN / seconds - speed) * 0.5;
        [angle, time] = [next, event.timeStamp];
        strudel.turn(by / TURN);
      },
      // A hand that rested before it let go gives no swing.
      end: (event) => strudel.release(event.timeStamp - time > 80 ? 0 : speed),
    };
  }

  term.addEventListener("pointerdown", (event) => {
    const strudel = player();
    if (event.button !== 0 || drag || !strudel) return;
    const { number, disc } = under(event);
    if (number) drag = dragNumber(event, number);
    else if (disc) drag = dragDisc(event, strudel);
    else return;
    term.setPointerCapture(event.pointerId);
    term.dataset.hand = number ? "number" : "disc";
  });
  // Or the drag would also select text.
  term.addEventListener("mousedown", (event) => drag && event.preventDefault());
  term.addEventListener("pointermove", (event) => {
    if (drag) return drag.move(event);
    if (event.pointerType !== "mouse") return;
    const { number, disc } = under(event);
    term.dataset.over = number ? "number" : disc ? "disc" : "";
  });
  for (const end of ["pointerup", "pointercancel"] as const) {
    term.addEventListener(end, (event) => {
      if (!drag) return;
      drag.end(event);
      drag = undefined;
      delete term.dataset.hand;
    });
  }
}
