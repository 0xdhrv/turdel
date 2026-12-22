/** The preview has no room for inline visuals, so the examples come without them. */
export const tidy = (code: string): string => code.replace(/^[ \t]*\._\w+\(.*\)[ \t]*(\n|$)/gm, "").trim();
