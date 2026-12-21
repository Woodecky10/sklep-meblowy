import { describe, it, expect } from "vitest";
import type { LocalizedContentBlock } from "@/app/_lib/blocks";
import {
  TOC_KEY_RE,
  collectHeadings,
  blockAnchors,
  withHeadingIds,
  tocEntries,
  pruneTocItems,
} from "@/app/_lib/page-toc";

const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
const U3 = "33333333-3333-3333-3333-333333333333";
const U4 = "44444444-4444-4444-4444-444444444444";
const U5 = "55555555-5555-5555-5555-555555555555";

const BLOCKS: LocalizedContentBlock[] = [
  {
    id: U1,
    visible: true,
    type: "banner",
    content: {
      heading: "1. Dopasuj wielkość narożnika do salonu",
      body: "<p>x</p><h3>Pomiar</h3>",
      image_url: null,
      layout: "left",
      cta_label: null,
      cta_href: null,
    },
  },
  {
    id: U2,
    visible: true,
    type: "text",
    content: {
      body: '<h2 style="text-align: center">Narożnik w kształcie <strong>L</strong></h2><p>a</p><h2></h2><h3>Wymiary &amp; miejsce</h3>',
    },
  },
  {
    id: U3,
    visible: true,
    type: "faq",
    content: { heading: "Narożnik L czy U – który kształt wybrać?", items: [] },
  },
  {
    id: U4,
    visible: false,
    type: "gallery",
    content: { heading: "Inspiracje", images: [], caption_align: "left", columns: "2" },
  },
  {
    id: U5,
    visible: true,
    type: "banner",
    content: {
      heading: "Narożnik L czy U – który kształt wybrać?",
      body: null,
      image_url: null,
      layout: "left",
      cta_label: null,
      cta_href: null,
    },
  },
];

describe("collectHeadings", () => {
  it("zbiera oba źródła w kolejności strony, z poziomami i kluczami", () => {
    expect(collectHeadings(BLOCKS).map((h) => [h.key, h.text, h.level, h.visible, h.anchor])).toEqual([
      [`${U1}:h`, "1. Dopasuj wielkość narożnika do salonu", 2, true, "1-dopasuj-wielkosc-naroznika-do-salonu"],
      [`${U1}:b0`, "Pomiar", 3, true, "pomiar"],
      [`${U2}:b0`, "Narożnik w kształcie L", 2, true, "naroznik-w-ksztalcie-l"],
      [`${U2}:b2`, "Wymiary & miejsce", 3, true, "wymiary-miejsce"],
      [`${U3}:h`, "Narożnik L czy U – który kształt wybrać?", 2, true, "naroznik-l-czy-u-ktory-ksztalt-wybrac"],
      [`${U4}:h`, "Inspiracje", 2, false, null],
      [`${U5}:h`, "Narożnik L czy U – który kształt wybrać?", 2, true, "naroznik-l-czy-u-ktory-ksztalt-wybrac-2"],
    ]);
  });
  it("nagłówek bez liter i cyfr dostaje kotwicę 'sekcja', powtórka 'sekcja-2'", () => {
    const blocks: LocalizedContentBlock[] = [U1, U2].map((id) => ({
      id,
      visible: true,
      type: "text",
      content: { body: "<h2>?!</h2>" },
    }));
    expect(collectHeadings(blocks).map((h) => h.anchor)).toEqual(["sekcja", "sekcja-2"]);
  });
  it("blok articles: nagłówek bloku jest pozycją, bez nagłówka brak", () => {
    const mk = (heading: string | null): LocalizedContentBlock => ({
      id: U1, visible: true, type: "articles", content: { heading, items: [] },
    });
    expect(collectHeadings([mk("Nasze porady")]).map((h) => [h.key, h.text, h.level])).toEqual([[`${U1}:h`, "Nasze porady", 2]]);
    expect(collectHeadings([mk(null)])).toEqual([]);
  });
  it("blok toc nie jest źródłem nagłówków", () => {
    const toc: LocalizedContentBlock = { id: U5, visible: true, type: "toc", content: { heading: "Spis treści", items: [] } };
    expect(collectHeadings([toc]).length).toBe(0);
  });
});

describe("blockAnchors", () => {
  it("kotwice treści wg numeru wśród wszystkich h2/h3; ukryty blok — brak", () => {
    const hs = collectHeadings(BLOCKS);
    expect(blockAnchors(hs, U2)).toEqual({ heading: null, body: { 0: "naroznik-w-ksztalcie-l", 2: "wymiary-miejsce" } });
    expect(blockAnchors(hs, U1)).toEqual({ heading: "1-dopasuj-wielkosc-naroznika-do-salonu", body: { 0: "pomiar" } });
    expect(blockAnchors(hs, U4)).toEqual({ heading: null, body: {} });
  });
});

describe("withHeadingIds", () => {
  it("id po nazwie tagu, style zachowany, pusty h2 liczy się do numeracji", () => {
    expect(withHeadingIds('<p>a</p><h2 style="text-align: center">X</h2><h2></h2><h3>Y</h3>', { 0: "x", 2: "y" })).toBe(
      '<p>a</p><h2 id="x" style="text-align: center">X</h2><h2></h2><h3 id="y">Y</h3>'
    );
  });
  it("bez kotwic HTML bez zmian", () => {
    const html = "<h2>A</h2><p>b</p>";
    expect(withHeadingIds(html, {})).toBe(html);
  });
});

describe("tocEntries", () => {
  it("kolejność strony, bez ukrytych i nieistniejących", () => {
    const items = [`${U5}:h`, `${U1}:h`, `${U4}:h`, "deadbeef-dead-beef-dead-beefdeadbeef:h", `${U2}:b0`];
    expect(tocEntries(items, collectHeadings(BLOCKS)).map((h) => h.key)).toEqual([`${U1}:h`, `${U2}:b0`, `${U5}:h`]);
  });
  it("same niedostępne → pusta lista", () => {
    expect(tocEntries([`${U4}:h`], collectHeadings(BLOCKS))).toEqual([]);
  });
});

describe("pruneTocItems", () => {
  it("zostają istniejące (także ukryte), bez duplikatów, w kolejności strony", () => {
    const items = [`${U5}:h`, `${U1}:h`, `${U4}:h`, "deadbeef-dead-beef-dead-beefdeadbeef:h", `${U1}:h`];
    expect(pruneTocItems(items, collectHeadings(BLOCKS))).toEqual([`${U1}:h`, `${U4}:h`, `${U5}:h`]);
  });
});

describe("TOC_KEY_RE", () => {
  it("przyjmuje pole i numer treści, odrzuca resztę", () => {
    expect(TOC_KEY_RE.test(`${U1}:h`)).toBe(true);
    expect(TOC_KEY_RE.test(`${U1}:b12`)).toBe(true);
    expect(TOC_KEY_RE.test(`${U1}:x`)).toBe(false);
    expect(TOC_KEY_RE.test("abc:h")).toBe(false);
  });
});

describe("poprawki końcowe", () => {
  it("<br> w nagłówku staje się spacją w tekście i kotwicy", () => {
    const blocks: LocalizedContentBlock[] = [
      { id: U1, visible: true, type: "text", content: { body: "<h2>Linia1<br>Linia2</h2>" } },
    ];
    const [h] = collectHeadings(blocks);
    expect(h.text).toBe("Linia1 Linia2");
    expect(h.anchor).toBe("linia1-linia2");
  });

  it("withHeadingIds pomija id spoza [a-z0-9-]", () => {
    const html = "<h2>A</h2>";
    expect(withHeadingIds(html, { 0: 'x" onclick="y' })).toBe(html);
  });
});
