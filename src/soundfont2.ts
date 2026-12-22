import { createRequire } from "node:module";

export const { SoundFont2, DEFAULT_GENERATOR_VALUES, GeneratorType } = createRequire(import.meta.url)("soundfont2");
