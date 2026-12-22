#!/usr/bin/env node
import { existsSync } from "node:fs";

const [major] = process.versions.node.split(".").map(Number);
if (major < 24) {
  console.error(`turdel needs Node 24 or newer; this is ${process.versions.node}.`);
  process.exit(1);
}
// A checkout runs from its source. The npm package has none: Node does not run TypeScript inside node_modules.
const source = new URL("../src/main.ts", import.meta.url);
await import(existsSync(source) ? source.href : "../dist/main.js");
