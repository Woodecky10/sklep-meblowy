import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TocBlock from "@/app/_components/blocks/TocBlock";
import type { TocHeading } from "@/app/_lib/page-toc";

const entry = (anchor: string, level: 2 | 3): TocHeading => ({
  key: `11111111-1111-1111-1111-111111111111:b${anchor}`,
  text: `Nagłówek ${anchor}`,
  level,
  blockId: "11111111-1111-1111-1111-111111111111",
  visible: true,
  anchor,
});

describe("TocBlock", () => {
  it("renderuje nav z linkami w kolejności i wcięciem poziomu 3", () => {
    const html = renderToStaticMarkup(
      createElement(TocBlock, {
        heading: "Spis treści",
        entries: [entry("a", 2), entry("b", 2), entry("c", 3)],
      })
    );
    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Spis treści"');
    const a = html.indexOf('href="#a"');
    const b = html.indexOf('href="#b"');
    const c = html.indexOf('href="#c"');
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(html).toContain('<li class="pl-5">');
    expect(html.match(/pl-5/g)).toHaveLength(1);
  });

  it("bez pozycji nie renderuje nic", () => {
    expect(renderToStaticMarkup(createElement(TocBlock, { heading: "Spis treści", entries: [] }))).toBe("");
  });
});
