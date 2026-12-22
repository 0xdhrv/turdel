// The other end of render.ts: renders one pattern to a WAV file and exits.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { captureConsole, entries, onLog } from "./log.ts";
import type { ExportOptions, RenderMessage } from "./render.ts";

const send = (message: RenderMessage) => new Promise<void>((sent) => process.send!(message, () => sent()));

async function render(options: ExportOptions): Promise<void> {
  const { code, start, end, file, folders } = options;
  // Loaded here, so that a failure to is reported like any other.
  const [{ createEngine }, { renderWav }] = await Promise.all([import("./engine.ts"), import("./offline.ts")]);
  const engine = await createEngine({ silent: true, folders });
  await engine.ready;
  if (!(await engine.evaluate(code, false))) throw engine.state.error ?? new Error("The code did not make a pattern");

  onLog(({ message }) => {
    const cycle = message.match(/preloading cycles ([\d.]+)/)?.[1];
    if (cycle) void send({ progress: (Number(cycle) - start) / (end - start), message: `Rendering cycle ${Math.floor(Number(cycle))} of ${end}` });
  });
  const wav = await renderWav(engine, engine.state.pattern, engine.cps, options);
  const failure = entries.find((entry) => entry.kind === "error" && !entry.message.startsWith("[sounds]"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, wav);
  if (failure) await send({ progress: 1, message: failure.message });
  await send({ done: failure ? `${file} (with errors: ${failure.message})` : file });
}

captureConsole();
process.once("message", (options: ExportOptions) => {
  render(options)
    .catch((error) => send({ failed: error instanceof Error ? error.message : String(error) }))
    .finally(() => process.exit());
});
// Nobody is left to render for.
process.once("disconnect", () => process.exit());
