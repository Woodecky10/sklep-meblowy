import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ArticlesBlock from "@/app/_components/blocks/ArticlesBlock";
import type { ArticleTile } from "@/app/_lib/blocks";

vi.mock("next/image", () => ({
  default: (p: { src: string; alt: string }) => createElement("img", { src: p.src, alt: p.alt }),
}));

const tile = (over: Partial<ArticleTile> = {}): ArticleTile => ({
  title: "Tytuł",
  excerpt: "Opis",
  image_url: "https://x.pl/a.jpg",
  href: "/a",
  cta_label: null,
  ...over,
});

const render = (
  items: ArticleTile[],
  locale: "pl" | "de" = "pl",
  headingId: string | null = null,
  heading: string | null = "Nasze porady"
) =>
  renderToStaticMarkup(
    createElement(ArticlesBlock, { content: { heading, items }, locale, headingId })
  );

describe("ArticlesBlock", () => {
  it("renderuje kafelki jako linki i nagłówek z kotwicą", () => {
    const html = render([tile(), tile({ title: "Drugi", href: "/b" })], "pl", "nasze-porady");
    expect(html.match(/<a /g)).toHaveLength(2);
    expect(html).toMatch(/<h2[^>]*id="nasze-porady"[^>]*>Nasze porady<\/h2>/);
  });

  it("lokalizuje link wewnętrzny, zewnętrzny zostawia z rel", () => {
    const de = render([tile({ href: "/a" })], "de");
    expect(de).toContain('href="/de/a"');
    const aTag = (h: string) => h.match(/<a [^>]*>/)?.[0] ?? "";
    expect(aTag(de)).not.toContain("rel=");
    expect(aTag(render([tile({ href: "/a" })]))).not.toContain("rel=");
    const ext = render([tile({ href: "https://zew.pl/b" })]);
    expect(ext).toContain('href="https://zew.pl/b"');
    expect(aTag(ext)).toContain('rel="noopener noreferrer"');
  });

  it("escapuje opis", () => {
    expect(render([tile({ excerpt: "Wymiary < 2 m & więcej" })])).toContain(
      "Wymiary &lt; 2 m &amp; więcej"
    );
  });

  it("bez zdjęcia: brak img", () => {
    const html = render([tile({ image_url: null })]);
    expect(html).not.toContain("<img");
  });

  it("zdjęcie ma pusty alt (tytuł jest w tym samym linku)", () => {
    expect(render([tile()])).toContain('alt=""');
  });

  it("tytuł kafelka: h2 bez nagłówka bloku, h3 z nagłówkiem", () => {
    const bez = render([tile()], "pl", null, null);
    expect(bez).toContain("<h2");
    expect(bez).not.toContain("<h3");
    const z = render([tile()]);
    expect(z).toContain("<h3");
  });

  it("etykieta Czytaj dalej per język, strzałka ukryta przed czytnikami", () => {
    const pl = render([tile()]);
    expect(pl).toContain("Czytaj dalej");
    expect(pl).toContain('<span aria-hidden="true">→</span>');
    expect(render([tile()], "de")).toContain("Weiterlesen");
  });

  it("własny tekst przycisku zastępuje domyślny", () => {
    const html = render([tile({ cta_label: "Zobacz poradnik" })]);
    expect(html).toContain('Zobacz poradnik <span aria-hidden="true">→</span>');
    expect(html).not.toContain("Czytaj dalej");
  });

  it("bez kafelków nie renderuje nic", () => {
    expect(render([])).toBe("");
  });
});
