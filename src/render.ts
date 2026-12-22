// Exports to WAV in a process of its own, so that the music does not stop for it.
import { fork } from "node:child_process";
import { homedir } from "node:os";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface ExportOptions {
  code: string;
  /** The first cycle, and the one to stop before. */
  start: number;
  end: number;
  sampleRate: number;
  maxPolyphony: number;
  multiChannelOrbits: boolean;
  file: string;
  folders?: string[];
}

export interface ExportJob {
  state: "running" | "done" | "failed";
  /** 0 to 1. */
  progress: number;
  /** What is happening, the path of the finished file, or what went wrong. */
  message: string;
  finished: Promise<void>;
  cancel: () => void;
}

export type RenderMessage = { progress: number; message: string } | { done: string } | { failed: string };

export function startExport(options: ExportOptions, onChange: (job: ExportJob) => void = () => {}): ExportJob {
  const named = options.file.trim() || "strudel.wav";
  const file = resolve((/\.wav$/i.test(named) ? named : `${named}.wav`).replace(/^~(?=\/)/, homedir()));
  const child = fork(fileURLToPath(new URL(`./render-process${extname(import.meta.url)}`, import.meta.url)), { stdio: ["ignore", "ignore", "pipe", "ipc"] });
  let complaints = "";
  child.stderr!.on("data", (data) => (complaints = (complaints + data).slice(-2000)));
  let finish!: () => void;
  const job: ExportJob = {
    state: "running",
    progress: 0,
    message: "Loading sounds",
    finished: new Promise((resolveJob) => (finish = resolveJob)),
    cancel: () => child.kill(),
  };
  const change = (next: Partial<ExportJob>) => {
    if (job.state !== "running") return;
    Object.assign(job, next);
    onChange(job);
    if (next.state) finish();
  };
  child.on("message", (message: RenderMessage) => {
    if ("done" in message) change({ state: "done", progress: 1, message: message.done });
    else if ("failed" in message) change({ state: "failed", message: message.failed });
    else change(message);
  });
  child.on("error", (error) => change({ state: "failed", message: error.message }));
  child.on("exit", (code, signal) =>
    change({ state: "failed", message: signal ? "Export cancelled" : complaints.match(/^\S*(?:Error|Exception).*$/m)?.[0] || `The export stopped with code ${code}` }),
  );
  child.send({ ...options, file });
  return job;
}
