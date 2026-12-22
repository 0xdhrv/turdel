import { homedir } from "node:os";
import { join } from "node:path";

const { env } = process;

/** Settings and saved patterns. `TURDEL_HOME` moves everything, for tests and portable setups. */
export const home = env.TURDEL_HOME ?? join(env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "turdel");
export const cache = env.TURDEL_HOME ? join(env.TURDEL_HOME, "cache") : join(env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "turdel");
export const patternsDir = join(home, "patterns");
/** Themes of the player's own, as JSON. */
export const themesDir = join(home, "themes");
/** What was played before, one file per pattern. */
export const versionsDir = join(home, "versions");
export const trashDir = join(home, "trash");
export const settingsFile = join(home, "settings.json");
