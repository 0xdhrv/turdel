import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { inspect, parseArgs } from "node:util";
import { Complaint } from "./complaint.ts";
import { onLog, captureConsole } from "./log.ts";
import { freeName, fromLink, listExamples, listPatterns, metadata, savePattern, toLink } from "./patterns.ts";
import { createPace } from "./pace.ts";
import { createScreen, indexed, keepsColors } from "./screen.ts";
import { settings } from "./settings.ts";

const usage = `Strudel in your terminal.

Usage
  turdel [pattern]            open the playground
  turdel play <pattern>       play without the playground, until Ctrl+C
  turdel radio [station]      play and draw one new song after another, until Ctrl+C
  turdel render <pattern>     export to a WAV file
  turdel link <pattern>       print a strudel.cc link with the code inside
  turdel list                 list saved patterns and examples
  turdel import <file.json>   add patterns exported from strudel.cc
  turdel backup <file.json>   write all patterns in strudel.cc's format
  turdel osc                  run the bridge that .osc() needs for SuperDirt
  turdel completion <shell>   print what zsh, bash or fish needs to complete commands
                              and stations with Tab

A pattern is a file, the name of a saved pattern or example, a strudel.cc link,
or - to read the code from standard input. A station is all, jazz, blues, soul,
gospel, rnb, funk, hiphop, triphop, trap, drill, phonk, lofi, vaporwave, rock,
country, bossa, samba, salsa, cumbia, tango, afrobeat, reggae, ska, dancehall,
reggaeton, dub, disco, spacedisco, italodisco, citypop, house, classichouse,
acidhouse, emotional, techhouse, frenchhouse, progressive, afrohouse, amapiano,
tropical, dance, edm, hardstyle, techno, melodictechno, trance, psytrance,
electro, breakbeat, garage, jerseyclub, footwork, dubstep, futurebass, jungle,
dnb, synthwave, chiptune, ambient, space, patterns: the examples and your own,
or gmt: what everyone hears at the same time, by the clock and without a
network.

Options
  -s, --samples <folder>      add a folder of sounds; repeat for more
      --silent                play without a sound card
      --plain                 radio: only name the songs, without the picture
  -o, --out <file>            render: where to write (default: <pattern>.wav)
      --from <cycle>          render: first cycle (default: 0)
      --to <cycle>            render: cycle to stop before (default: 8)
      --rate <hertz>          render: sample rate (default: 48000)
  -h, --help
  -v, --version
`;

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function options() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        samples: { type: "string", short: "s", multiple: true, default: [] },
        silent: { type: "boolean", default: false },
        plain: { type: "boolean", default: false },
        out: { type: "string", short: "o" },
        from: { type: "string", default: "0" },
        to: { type: "string", default: "8" },
        rate: { type: "string", default: "48000" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    throw new Complaint((error as Error).message);
  }
}

type Page = import("./app.ts").Page;

/** Finds the pattern an argument names. */
function find(argument: string, create = false): Page {
  if (argument === "-") return { name: "stdin", code: readFileSync(0, "utf8"), kind: "scratch" };
  if (/^https?:/.test(argument)) {
    const code = fromLink(argument);
    if (code === null) throw new Complaint("That link does not carry its code. Only links with a long #… part do.");
    return { name: metadata(code).title ?? "from a link", code, kind: "scratch" };
  }
  const path = resolve(argument);
  if (existsSync(path)) return { name: basename(path), code: readFileSync(path, "utf8"), path, kind: "file" };
  const saved = listPatterns().find((each) => each.name === argument);
  if (saved) return { ...saved, kind: "library" };
  const example = listExamples().find((each) => each.name === argument);
  if (example) return { ...example, kind: "example" };
  if (create && /\.\w+$/.test(argument)) return { name: basename(path), code: "", path, kind: "file" };
  throw new Complaint(`No file, saved pattern or example called "${argument}"`);
}

function whole(value: string, name: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Complaint(`--${name} takes a number, not "${value}"`);
  return number;
}

async function playground(page: Page, folders: string[], silent: boolean, tuned?: import("./radio.ts").Station): Promise<void> {
  if (!process.stdout.isTTY || !process.stdin.isTTY) throw new Complaint("The playground needs a terminal. Try `turdel play` or `turdel render`.");
  const restore = captureConsole();
  const [{ createEngine }, { createApp }, { colorDepthOf, runApp }] = await Promise.all([import("./engine.ts"), import("./app.ts"), import("tui")]);
  const engine = await createEngine({
    folders,
    silent,
    maxPolyphony: settings.maxPolyphony,
    multiChannelOrbits: settings.multiChannelOrbits,
    audioDevice: settings.audioDevice,
  });

  // Only frames may reach the terminal: anything else written to it would tear the picture.
  const { stdout, stderr } = process;
  const write = stdout.write.bind(stdout);
  const writeError = stderr.write.bind(stderr);
  const screen = createScreen(stdout, write, colorDepthOf(process.env), keepsColors(process.env));
  stdout.write = stderr.write = ((chunk: unknown) => {
    console.log(String(chunk));
    return true;
  }) as typeof stdout.write;

  const app = createApp({ engine, page, folders, quit: () => running.stop(), wake: (soon) => pace.wake(soon), output: screen, fewShades: keepsColors(process.env), splash: settings.splash, tuned });
  const running = runApp({ view: app.view, keys: app.keys, mouse: true, output: screen.output, onFocusChange: (focused) => focused && screen.repaint() });
  screen.attach({ frame: running.frame, shift: app.shift, busy: app.moving });
  const pace = createPace(running.redraw, () => app.rest);
  const code = await running.done();
  pace.stop();
  screen.end();
  await Promise.race([engine.close(), new Promise((resolveWait) => setTimeout(resolveWait, 500))]);
  stdout.write = write as typeof stdout.write;
  stderr.write = writeError as typeof stderr.write;
  restore();
  process.exit(code);
}

async function play(page: Page, folders: string[], silent: boolean): Promise<void> {
  const say = (text: string) => process.stderr.write(`${text}\n`);
  onLog(({ message, kind }) => kind !== "log" && say(message));
  captureConsole();
  const { createEngine } = await import("./engine.ts");
  const engine = await createEngine({ folders, silent, maxPolyphony: settings.maxPolyphony, audioDevice: settings.audioDevice });
  say("Loading sounds");
  await engine.ready;
  if (!(await engine.evaluate(page.code))) process.exit(1);
  say(`Playing ${page.name}. Ctrl+C stops.`);
  // The scheduler lives in timers that do not hold the process open by themselves.
  setInterval(() => {}, 1 << 30);
  process.once("SIGINT", () => process.exit(0));
}

async function radio(wanted: string | undefined, folders: string[], silent: boolean, plain: boolean): Promise<void> {
  const { gmt, isDue } = await import("./broadcast.ts");
  const { asStation, createProgram, createRadio, stationName, stations } = await import("./radio.ts");
  const station = asStation(wanted ?? settings.station) ?? (wanted ? undefined : "all");
  if (!station) throw new Complaint(`There is no station called ${wanted}. There are ${stations.join(", ")}.`);
  // The picture is for eyes: a pipe or a service gets the names alone.
  if (!plain && process.stdout.isTTY && process.stdin.isTTY) return playground({ name: "radio", code: "", kind: "song" }, folders, silent, station);
  const say = (text: string) => process.stderr.write(`${text}\n`);
  onLog(({ message, kind }) => kind !== "log" && say(message));
  captureConsole();
  const { createEngine } = await import("./engine.ts");
  // What everyone hears needs no samples, and so no network.
  const engine = await createEngine({ folders, silent, bare: station === "gmt", maxPolyphony: settings.maxPolyphony, audioDevice: settings.audioDevice });
  if (station !== "gmt") say("Loading sounds");
  await engine.ready;
  const program = createProgram(() => [...listExamples(), ...listPatterns()]);
  const player = createRadio<import("./radio.ts").Program>({
    next: (after) => program(station, after),
    prepare: async (track) => !track.needs?.length || engine.prepare(track.needs),
    position: () => engine.position,
    cps: () => engine.fade?.cps ?? engine.cps,
    async play(track, fadeCycles) {
      const { airs, cycles } = track;
      if (airs !== undefined && !isDue(airs, Date.now())) return false;
      const good = await engine.evaluate(track.code, true, fadeCycles, airs === undefined ? undefined : { airs, cycles: cycles! });
      if (good && track.style === "gmt") say(`${gmt(track.airs!)} GMT  ${track.name}, ${track.genre} in ${track.meter}`);
      else if (good) say(track.style ? `Playing ${track.name}, ${stationName(track.style)}` : `Playing ${track.name}`);
      return good;
    },
  });
  if (!(await player.start())) throw new Complaint(station === "patterns" ? "The radio found nothing it could play" : "The radio could not load its sounds. Is there a network?");
  say("Ctrl+C stops.");
  // This also holds the process open, as the scheduler's own timers do not.
  setInterval(() => void player.tick(), 200);
  process.once("SIGINT", () => process.exit(0));
}

async function render(page: Page, values: ReturnType<typeof options>["values"]): Promise<void> {
  const start = whole(values.from, "from");
  const end = whole(values.to, "to");
  const sampleRate = whole(values.rate, "rate");
  if (end <= start) throw new Complaint("--to has to come after --from");
  if (sampleRate < 8000 || sampleRate > 96_000) throw new Complaint("--rate has to be between 8000 and 96000");
  const { startExport } = await import("./render.ts");
  const job = startExport({
    code: page.code,
    start,
    end,
    sampleRate,
    maxPolyphony: settings.maxPolyphony,
    multiChannelOrbits: settings.multiChannelOrbits,
    file: values.out ?? `${basename(page.name).replace(/\.\w+$/, "")}.wav`,
    folders: values.samples,
  });
  await job.finished;
  if (job.state === "failed") throw new Complaint(job.message);
  console.log(job.message);
}

/** Reads the file strudel.cc's "export" button makes: patterns by id. */
function importPatterns(file: string): void {
  let all: Record<string, { code?: string; id?: string }>;
  try {
    all = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Complaint(`Could not read ${file}: ${(error as Error).message}`);
  }
  let count = 0;
  for (const [id, { code }] of Object.entries(all)) {
    if (typeof code !== "string") continue;
    savePattern(freeName(metadata(code).title ?? id), code);
    count++;
  }
  console.log(`Imported ${count} ${count === 1 ? "pattern" : "patterns"}`);
}

function backup(file: string): void {
  const all = Object.fromEntries(
    listPatterns().map(({ name, code, modified }) => [name, { id: name, code, collection: "user", created_at: new Date(modified).toISOString() }]),
  );
  writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`, { flag: "wx" });
  console.log(`Wrote ${Object.keys(all).length} patterns to ${file}`);
}

/** The logo to go above other text, or nothing when that text is not for a person's eyes. */
async function logo(): Promise<string> {
  if (!process.stdout.isTTY || (process.stdout.columns ?? 0) < 40 || process.env.TERM === "dumb") return "";
  const [{ printLogo }, { loadTheme }, { colorDepthOf }] = await Promise.all([import("./logo.ts"), import("./theme.ts"), import("tui")]);
  const depth = colorDepthOf(process.env);
  const paint = depth === "truecolor" ? (color: number) => `2;${color >> 16};${(color >> 8) & 255};${color & 255}` : depth === "256" ? (color: number) => `5;${indexed(color)}` : null;
  return `\n${printLogo(loadTheme(settings.theme).fillings, paint)}\n`;
}

async function main(): Promise<void> {
  const { values, positionals } = options();
  if (values.help) return void process.stdout.write(`${await logo()}${usage}`);
  if (values.version) return console.log(`${await logo()}${version}`);
  const [command, argument] = positionals;
  const needed = (what: string): string => {
    if (!argument) throw new Complaint(`turdel ${command} needs ${what}`);
    return argument;
  };
  switch (command) {
    case "play":
      return play(find(needed("a pattern")), values.samples, values.silent);
    case "radio":
      return radio(argument, values.samples, values.silent, values.plain);
    case "render":
      return render(find(needed("a pattern")), values);
    case "link":
      return console.log(toLink(find(needed("a pattern")).code));
    case "list":
      for (const { name, example } of [...listPatterns(), ...listExamples()]) console.log(example ? `${name}  (example)` : name);
      return;
    case "import":
      return importPatterns(needed("a file"));
    case "backup":
      return backup(needed("a file"));
    case "osc":
      process.argv.length = 2;
      return void (await import("@strudel/osc/server.js" as string));
    case "completion": {
      const { completionScript, shells } = await import("./shell.ts");
      const script = completionScript(needed(`a shell: ${shells.join(", ")}`));
      if (!script) throw new Complaint(`There is no completion for ${argument}, only for ${shells.join(", ")}`);
      return void process.stdout.write(script);
    }
    default: {
      const last = settings.lastPattern;
      const known = [...listPatterns(), ...listExamples()];
      const page = command ? find(command, true) : known.some((each) => each.name === last) ? find(last) : find("night bakery");
      return playground(page, values.samples, values.silent);
    }
  }
}

main().catch((error) => {
  // Not through the console, which may be captured by now.
  process.stderr.write(`${error instanceof Complaint ? error.message : inspect(error)}\n`);
  process.exit(1);
});
