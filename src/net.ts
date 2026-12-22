// Keeps downloaded sounds on disk, so a pattern that has played once plays
// again instantly, and offline.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cache } from "./paths.ts";

const sound = /\.(wav|mp3|ogg|flac|aiff?|m4a)(\?|$)/i;
const map = /\.(json|js)(\?|$)/i;

export const network = { active: 0 };

async function read(path: string): Promise<Response | undefined> {
  try {
    return new Response(await readFile(path));
  } catch {
    return undefined;
  }
}

async function store(path: string, bytes: Uint8Array): Promise<void> {
  try {
    await mkdir(cache, { recursive: true });
    // Written beside and moved into place, so a killed process never leaves half a file.
    const partial = `${path}.${process.pid}.part`;
    await writeFile(partial, bytes);
    await rename(partial, path);
  } catch {
    // A read-only or full disk costs only the cache.
  }
}

export function installFetchCache(): void {
  const download = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("file:")) return new Response(await readFile(fileURLToPath(url)));

    const isSound = sound.test(url);
    const cacheable = url.startsWith("http") && !/\/\/(localhost|127\.)/.test(url) && (isSound || map.test(url)) && !init?.method;
    if (!cacheable) return download(input, init);

    const path = join(cache, createHash("sha256").update(url).digest("hex").slice(0, 32));
    if (isSound) {
      const hit = await read(path);
      if (hit) return hit;
    }
    network.active++;
    try {
      const response = await download(input, init);
      if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      void store(path, bytes);
      return new Response(bytes);
    } catch (error) {
      // Sound maps are fetched fresh while online and fall back to the last copy.
      const hit = await read(path);
      if (hit) return hit;
      throw error;
    } finally {
      network.active--;
    }
  };
}
