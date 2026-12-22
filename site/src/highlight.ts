// Syntax colors. Runs at build time for the first pattern, and in the page for the rest.
import { highlightCode, tagHighlighter, tags as t } from "@lezer/highlight";
import { parser } from "@lezer/javascript";

const highlighter = tagHighlighter([
  { tag: t.comment, class: "comment" },
  { tag: [t.string, t.special(t.string)], class: "string" },
  { tag: [t.number, t.bool, t.atom], class: "number" },
  { tag: t.labelName, class: "label" },
  { tag: [t.keyword, t.operator], class: "keyword" },
  { tag: t.propertyName, class: "property" },
  { tag: t.variableName, class: "variable" },
  { tag: [t.punctuation, t.bracket], class: "punctuation" },
]);

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Numbers that stand on their own, not those in names such as `c2` and `tr909`. */
const NUMBER = /(?<=^|[\s("'<\[{,;])-(?=[.\d])\d*\.?\d+(?!\w)|(?<![\w#.])\d*\.?\d+(?!\w)/g;
const handled = (text: string) => escape(text).replace(NUMBER, (number) => `<span class="num">${number}</span>`);

/** One span per line, with the line breaks between them, so that the text of it all is the code itself. */
export function toHtml(code: string): string {
  let html = '<span class="line">';
  highlightCode(
    code,
    parser.parse(code),
    highlighter,
    (text, classes) => {
      const inner = classes === "comment" ? escape(text) : handled(text);
      html += classes ? `<span class="${classes}">${inner}</span>` : inner;
    },
    () => (html += '</span>\n<span class="line">'),
  );
  return `${html}</span>`;
}
