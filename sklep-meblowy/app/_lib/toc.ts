// Spis treści podstron-wpisów (blok „toc"). Punkty = nagłówki H2 z
// widocznych bloków „Tekst" na tej stronie, w kolejności wyświetlania.
//
// Przepływ: strona (app/[slug]/page.tsx, app/page.tsx) woła RAZ
// buildPageToc() na zlokalizowanych blokach → dostaje punkty spisu (dla
// TocBlock) i listę id dla kolejnych H2 każdego bloku tekstowego (dla
// TextBlock). TextBlock wstrzykuje id przez addHeadingAnchors() PO swojej
// sanityzacji — whitelista sanitizera celowo NIE zna atrybutu `id` (admin
// nie może wstrzykiwać własnych id), więc kotwice pochodzą wyłącznie stąd.
//
// Moduł CZYSTY: bez Reacta i bez next/headers (testy w node).
// ⚠️ Wynik nie nadaje się do unstable_cache (Map) — liczyć przy renderze.

export type TocItem = { id: string; text: string };

export type PageToc = {
  items: TocItem[];
  // id bloku tekstowego → id dla kolejnych jego H2 (null = H2 bez kotwicy,
  // np. pusty nagłówek). Map, nie literał: klucze pochodzą z bazy.
  anchors: Map<string, (string | null)[]>;
};

const FALLBACK_SLUG = "sekcja";
const MAX_SLUG = 80;

// Znaki, których NFD nie rozkłada na literę + ogonek.
const SPECIAL_TRANSLIT = new Map<string, string>([
  ["ł", "l"],
  ["ß", "ss"],
  ["đ", "d"],
  ["ø", "o"],
  ["æ", "ae"],
  ["œ", "oe"],
]);

// Tekst nagłówka → kotwica: małe litery, PL/DE bez ogonków i umlautów
// (ä → a, ß → ss, ł → l), reszta niealfanumeryczna → „-". Pusty → „sekcja".
export function slugifyHeading(text: string): string {
  const lowered = text.toLowerCase();
  let translit = "";
  for (const ch of lowered) translit += SPECIAL_TRANSLIT.get(ch) ?? ch;
  const slug = translit
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG)
    .replace(/-+$/g, "");
  return slug || FALLBACK_SLUG;
}

const NAMED_ENTITIES = new Map<string, string>([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
]);

// Jednoprzebiegowe odkodowanie encji (bez podwójnego: „&amp;lt;" → „&lt;").
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (full, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return full;
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES.get(body.toLowerCase()) ?? full;
  });
}

// Wnętrze nagłówka (HTML) → czysty tekst punktu spisu.
export function headingText(innerHtml: string): string {
  const noTags = innerHtml.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "");
  return decodeEntities(noTags).replace(/\s+/g, " ").trim();
}

// Sanitizer zwraca H2 jako „<h2>" albo „<h2 style=…>" (małe litery) — to
// jedyne formy, które tu dopasowujemy. H3/H4 nie łapią się na \b.
const H2_RE = /<h2\b([^>]*)>([\s\S]*?)<\/h2>/gi;
const H2_OPEN_RE = /<h2\b/gi;
const SAFE_ID_RE = /^[a-z0-9-]+$/;

// Teksty wszystkich H2 w kolejności (puste jako "") — indeksy zgadzają się
// z kolejnością, w jakiej addHeadingAnchors przydziela id.
export function extractH2Texts(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(H2_RE)) out.push(headingText(m[2]));
  return out;
}

// Dokleja id do kolejnych H2 (ids[i] → i-te H2). Istniejące atrybuty
// (style z wyrównaniem) zostają. Wywoływać na HTML-u PO sanityzacji.
export function addHeadingAnchors(html: string, ids: readonly (string | null)[]): string {
  if (ids.length === 0) return html;
  let i = 0;
  return html.replace(H2_OPEN_RE, (open) => {
    const id = ids[i++];
    // Obrona w głąb: id zawsze z slugifyHeading, ale nic spoza [a-z0-9-]
    // nie trafi do atrybutu.
    return id && SAFE_ID_RE.test(id) ? `${open} id="${id}"` : open;
  });
}

type TocSourceBlock = {
  id: string;
  type: string;
  visible?: boolean;
  content?: unknown;
};

function textBody(b: TocSourceBlock): string | null {
  if (b.type !== "text" || b.visible === false) return null;
  const c = b.content;
  if (typeof c !== "object" || c === null) return null;
  const body = (c as { body?: unknown }).body;
  return typeof body === "string" && body.length > 0 ? body : null;
}

// Spis + kotwice dla całej strony. Unikalność id w obrębie CAŁEJ strony:
// kolejne wystąpienia dostają -2, -3… (pętla omija też id zajęte przez
// nagłówek, który sam brzmi np. „Opis 2").
export function buildPageToc(blocks: readonly TocSourceBlock[]): PageToc {
  const items: TocItem[] = [];
  const anchors = new Map<string, (string | null)[]>();
  const used = new Set<string>();

  for (const b of blocks) {
    const body = textBody(b);
    if (body === null) continue;
    const ids = extractH2Texts(body).map((text) => {
      if (!text) return null;
      const base = slugifyHeading(text);
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      items.push({ id, text });
      return id;
    });
    if (ids.length > 0) anchors.set(b.id, ids);
  }
  return { items, anchors };
}
