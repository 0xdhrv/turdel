import bakery from "../../../data/bakery.json?raw";
import themes from "../../../data/themes.json?raw";

const files: Record<string, string> = { bakery, themes };

export const existsSync = () => false;
export const readdirSync = () => [];
export const mkdirSync = () => {};
export const writeFileSync = () => {};
export const readFileSync = (name: string) => files[name];
