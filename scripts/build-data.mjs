// Extracts the function reference and the editor themes that ship inside
// @strudel/codemirror into plain JSON, so the terminal app never has to load
// a browser editor at runtime. Run with `npm run data`.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parse } from 'acorn';
import { simple } from './walk.mjs';

const root = new URL('../', import.meta.url);
const pkg = new URL('node_modules/@strudel/codemirror/', root);

// --- reference -------------------------------------------------------------

const bundle = readFileSync(new URL('dist/index.mjs', pkg), 'utf8');
let docs;
simple(parse(bundle, { ecmaVersion: 'latest', sourceType: 'module' }), (node) => {
  if (docs || node.type !== 'CallExpression' || node.callee.object?.name !== 'JSON') return;
  const arg = node.arguments[0];
  const text = arg?.type === 'TemplateLiteral' ? arg.quasis[0].value.cooked : arg?.value;
  if (typeof text === 'string' && text.length > 100_000) docs = JSON.parse(text);
});
if (!docs) throw new Error('No embedded reference found in @strudel/codemirror');

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const plain = (html = '') =>
  html
    .replace(/<li>/g, '\n· ')
    .replace(/<\/p>\s*<p>/g, '\n\n')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g, '$2')
    .replace(/<\/?code>/g, '`')
    .replace(/<[^>]+>/g, '')
    .replace(/&([a-z]+|#39);/g, (all, name) => entities[name] ?? all)
    .replace(/[ \t]*\n[ \t]*(?=[a-z(`])/g, ' ')
    .trim();

const seen = new Set();
const reference = [];
for (const doc of docs) {
  const name = doc.name || doc.longname;
  if (!name || name.startsWith('_') || doc.kind === 'package' || seen.has(name)) continue;
  const flags = (doc.tags ?? []).map((tag) => tag.originalTitle ?? tag);
  if (flags.includes('superdirtOnly') || flags.includes('noAutocomplete') || !doc.description) continue;
  seen.add(name);
  reference.push({
    name,
    synonyms: doc.synonyms ?? [],
    tags: flags.filter((tag) => typeof tag === 'string' && tag !== 'tags'),
    description: plain(doc.description),
    params: (doc.params ?? []).map((param) => ({
      name: param.name,
      type: param.type?.names?.join(' | ') ?? '',
      description: plain(param.description),
    })),
    examples: doc.examples ?? [],
  });
}
reference.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
writeFileSync(new URL('data/reference.json', root), JSON.stringify(reference));

// --- themes ----------------------------------------------------------------

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('theme-helper.mjs')) {
      return { url: 'data:text/javascript,export const createTheme = (theme) => theme', shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const names = { 'strudel-theme': 'strudelTheme', 'sonic-pink': 'sonicPink', 'red-text': 'redText', 'green-text': 'greenText', tokioNightStorm: 'tokyoNightStorm' };
const themes = {};
for (const file of readdirSync(new URL('themes/', pkg)).sort()) {
  if (file === 'theme-helper.mjs') continue;
  const id = file.replace('.mjs', '');
  const { default: theme, settings } = await import(new URL(`themes/${file}`, pkg).href);
  themes[names[id] ?? id] = {
    light: theme.theme === 'light' || undefined,
    settings,
    styles: theme.styles.map(({ tag, ...style }) => ({ tags: [tag].flat().map(String), ...style })),
  };
}
writeFileSync(new URL('data/themes.json', root), JSON.stringify(themes));
console.log(`${reference.length} reference entries, ${Object.keys(themes).length} themes`);
