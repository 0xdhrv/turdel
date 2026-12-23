// Berkeley Mono is paid for, so git does not have it. The live site does, and hands it on to its next build.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SHA256 = "4fb308ce3f434ef7ceac443fa09fd16352e1158a17d424e0ad8daf2e9b87e710";
const file = fileURLToPath(new URL("../public/fonts/berkeley-mono-regular.woff2", import.meta.url));

if (!existsSync(file)) {
  const answer = await fetch("https://turdel.dhrv.pw/fonts/berkeley-mono-regular.woff2");
  if (!answer.ok) throw new Error(`The live site did not hand over Berkeley Mono: ${answer.status}`);
  const font = Buffer.from(await answer.arrayBuffer());
  if (createHash("sha256").update(font).digest("hex") !== SHA256) throw new Error("The live site handed over another file than Berkeley Mono, see RELEASING.md");
  mkdirSync(fileURLToPath(new URL("../public/fonts", import.meta.url)), { recursive: true });
  writeFileSync(file, font);
}
