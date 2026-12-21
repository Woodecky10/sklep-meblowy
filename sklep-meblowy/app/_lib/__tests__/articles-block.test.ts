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
  ...over,
});

const render = (
  items: ArticleTile[],
  locale: "pl" | "de" = "pl",
  headingId: string | null = null
) =>
  renderToStaticMarkup(
    createElement(ArticlesBlock, { content: { heading: "Nasze porady", items }, locale, headingId })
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
    const ext = render([tile({ href: "https://zew.pl/b" })]);
    expect(ext).toContain('href="https://zew.pl/b"');
    expect(ext).toContain('rel="noopener noreferrer"');
  });

  it("escapuje opis", () => {
    expect(render([tile({ excerpt: "Wymiary < 2 m & więcej" })])).toContain(
      "Wymiary &lt; 2 m &amp; więcej"
    );
  });

  it("bez zdjęcia: brak img, neutralne tło", () => {
    const html = render([tile({ image_url: null })]);
    expect(html).not.toContain("<img");
    expect(html).toContain("bg-[var(--border)]");
  });

  it("etykieta Czytaj dalej per język", () => {
    expect(render([tile()])).toContain("Czytaj dalej");
    expect(render([tile()], "de")).toContain("Weiterlesen");
  });

  it("bez kafelków nie renderuje nic", () => {
    expect(render([])).toBe("");
  });
});
