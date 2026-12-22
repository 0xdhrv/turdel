// Runs every example in Strudel's reference through the engine, to see what
// this port cannot do: node scripts/check-reference.ts
import { createEngine } from "../src/engine.ts";
import { captureConsole, clearLog, entries } from "../src/log.ts";
import { reference } from "../src/reference.ts";

const restore = captureConsole();
const engine = await createEngine({ silent: true });
await engine.ready;
const failures = new Map<string, string[]>();
let count = 0;
for (const entry of reference) {
  for (const example of entry.examples) {
    count++;
    clearLog();
    let problem = "";
    const late = new Promise<false>((resolve) => setTimeout(() => ((problem = "took too long"), resolve(false)), 5000).unref());
    if (await Promise.race([engine.evaluate(example, false), late])) {
      try {
        engine.state.pattern.queryArc(0, 2);
      } catch (error) {
        problem = (error as Error).message;
      }
      problem ||= entries.find((each) => each.kind === "error")?.message ?? "";
    } else problem ||= engine.state.error?.message ?? "failed";
    if (problem) failures.set(problem, [...(failures.get(problem) ?? []), entry.name]);
  }
}
restore();
const failed = [...failures.values()].flat().length;
console.log(`${count - failed} of ${count} examples run`);
for (const [problem, names] of failures) console.log(`${problem.slice(0, 160)}: ${names.join(", ")}`);
process.exit();
