import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import editor from "@animatorkit/editor/vite";
import { type Plugin, defineConfig } from "vite";
import { toHtml } from "./src/highlight.ts";
import { tidy } from "./src/patterns.ts";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const APP = here("../src/");
const { version } = JSON.parse(readFileSync(here("../package.json"), "utf8"));

/** What turdel's drawing code imports from Node, and what stands in for it in a browser. */
const STUBS: Record<string, string> = {
  "@napi-rs/canvas": here("src/stubs/canvas.ts"),
  "node:fs": here("src/stubs/fs.ts"),
  "node:path": here("src/stubs/path.ts"),
  "./log.ts": here("src/stubs/log.ts"),
  "./paths.ts": here("src/stubs/paths.ts"),
  "./engine.ts": here("src/stubs/engine.ts"),
};

/** Lets the page import `../src/*.ts` as it is, so the preview draws with the app's own code. */
function turdel(): Plugin {
  return {
    name: "turdel",
    enforce: "pre",
    resolveId: (id, importer) => (importer?.startsWith(APP) ? STUBS[id] : undefined),
    transform(code, id) {
      if (id !== `${APP}theme.ts`) return;
      const from = "new URL(`../data/${name}.json`, import.meta.url)";
      if (!code.includes(from)) this.error("src/theme.ts reads its data in a new way: update this and src/stubs/fs.ts");
      return { code: code.replace(from, "name"), map: null };
    },
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        html
          .replaceAll("%VERSION%", version)
          .replace("<!--code-->", () => toHtml(tidy(readFileSync(here("../examples/night bakery.str"), "utf8")))),
    },
  };
}

export default defineConfig({
  plugins: [turdel(), editor({ docked: false })],
  server: { fs: { allow: [here("..")] } },
  build: { target: "esnext", chunkSizeWarningLimit: 2000 },
});
