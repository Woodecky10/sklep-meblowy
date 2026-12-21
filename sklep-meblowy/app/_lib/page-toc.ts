// Spis treści podstrony: zbiera nagłówki bloków (pole `heading` oraz h2/h3
// w HTML-u `body`), nadaje każdemu klucz niezależny od języka i czytelną
// kotwicę, wylicza pozycje spisu. Moduł czysty — bez importów serwerowych,
// działa na serwerze i w panelu.
//
// Klucz: `<id bloku>:h` (pole nagłówka) albo `<id bloku>:b<n>` (n-ty h2/h3
// w `body`). Numer `n` liczy WSZYSTKIE znaczniki h2/h3 od 0, także puste —
// pusty nagłówek nie trafia na listę, ale zajmuje numer. Dzięki temu
// `collectHeadings` i `withHeadingIds` (ten sam wzorzec) zawsze numerują tak samo.

import type { LocalizedContentBlock } from "./blocks";
import { slugifyTitle } from "./pages";

export const TOC_KEY_RE = /^[0-9a-f-]{36}:(h|b\d{1,3})$/;

export type TocHeading = {
  key: string;
  text: string;
  level: 2 | 3;
  blockId: string;
  visible: boolean;
  anchor: string | null;
};

// Fabryka, bo wyrażenie z flagą g trzyma lastIndex — każde użycie dostaje świeże.
const headingRe = () => /<(h2|h3)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function blockHeadingAndBody(block: LocalizedContentBlock): { heading: string | null; body: string | null } {
  switch (block.type) {
    case "banner":
      return { heading: block.content.heading, body: block.content.body };
    case "text":
      return { heading: null, body: block.content.body };
    case "gallery":
    case "products":
    case "faq":
    case "reviews":
    case "articles":
      return { heading: block.content.heading, body: null };
    default:
      return { heading: null, body: null };
  }
}

export function collectHeadings(blocks: readonly LocalizedContentBlock[]): TocHeading[] {
  const result: TocHeading[] = [];
  for (const block of blocks) {
    const { heading, body } = blockHeadingAndBody(block);
    const headingText = heading ? htmlToText(heading) : "";
    if (headingText) {
      result.push({
        key: `${block.id}:h`,
        text: headingText,
        level: 2,
        blockId: block.id,
        visible: block.visible,
        anchor: null,
      });
    }
    if (body) {
      let n = 0;
      for (const m of body.matchAll(headingRe())) {
        const text = htmlToText(m[3]);
        if (text) {
          result.push({
            key: `${block.id}:b${n}`,
            text,
            level: m[1].toLowerCase() === "h3" ? 3 : 2,
            blockId: block.id,
            visible: block.visible,
            anchor: null,
          });
        }
        n++;
      }
    }
  }

  // Drugie przejście: kotwice tylko dla widocznych, z licznikiem powtórek.
  const used = new Set<string>();
  return result.map((h) => {
    if (!h.visible) return h;
    const base = slugifyTitle(h.text) || "sekcja";
    let anchor = base;
    for (let i = 2; used.has(anchor); i++) anchor = `${base}-${i}`;
    used.add(anchor);
    return { ...h, anchor };
  });
}

export function blockAnchors(
  headings: readonly TocHeading[],
  blockId: string
): { heading: string | null; body: Record<number, string> } {
  const out: { heading: string | null; body: Record<number, string> } = { heading: null, body: {} };
  for (const h of headings) {
    if (h.blockId !== blockId || !h.anchor) continue;
    const part = h.key.slice(blockId.length + 1);
    if (part === "h") out.heading = h.anchor;
    else out.body[Number(part.slice(1))] = h.anchor;
  }
  return out;
}

export function withHeadingIds(html: string, ids: Record<number, string>): string {
  if (Object.keys(ids).length === 0) return html;
  let n = 0;
  return html.replace(headingRe(), (full, tag: string, attrs: string | undefined, inner: string) => {
    const id = ids[n++];
    // Id wchodzi do HTML-u bez escapowania — bezpieczne tylko dla slugów
    // (`[a-z0-9-]`), które podają wywołujący; cokolwiek innego pomijamy.
    if (!id || !/^[a-z0-9-]+$/.test(id)) return full;
    return `<${tag} id="${id}"${attrs ?? ""}>${inner}</${tag}>`;
  });
}

export function tocEntries(items: readonly string[], headings: readonly TocHeading[]): TocHeading[] {
  const wanted = new Set(items);
  return headings.filter((h) => wanted.has(h.key) && h.visible && h.anchor);
}

export function pruneTocItems(items: readonly string[], headings: readonly TocHeading[]): string[] {
  const wanted = new Set(items);
  return headings.filter((h) => wanted.has(h.key)).map((h) => h.key);
}
