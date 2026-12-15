import { describe, it, expect } from "vitest";
import {
  slugifyHeading,
  headingText,
  extractH2Texts,
  buildPageToc,
  addHeadingAnchors,
} from "@/app/_lib/toc";

describe("slugifyHeading", () => {
  it("małe litery, spacje → myślniki", () => {
    expect(slugifyHeading("Jak Dbać O Sofę")).toBe("jak-dbac-o-sofe");
  });
  it("transliteruje polskie znaki (w tym ł/Ł)", () => {
    expect(slugifyHeading("Zażółć gęślą jaźń")).toBe("zazolc-gesla-jazn");
    expect(slugifyHeading("ŁÓŻKO Łódź")).toBe("lozko-lodz");
  });
  it("transliteruje niemieckie znaki (ß → ss, umlauty bez e)", () => {
    expect(slugifyHeading("Größe und Pflege")).toBe("grosse-und-pflege");
    expect(slugifyHeading("Ärger über Öl")).toBe("arger-uber-ol");
  });
  it("niealfanumeryczne → pojedynczy myślnik, bez myślników na brzegach", () => {
    expect(slugifyHeading("  1. Wymiary & materiały!  ")).toBe("1-wymiary-materialy");
    expect(slugifyHeading("a — b / c")).toBe("a-b-c");
  });
  it("pusty wynik → fallback „sekcja”", () => {
    expect(slugifyHeading("")).toBe("sekcja");
    expect(slugifyHeading("!!! ???")).toBe("sekcja");
    expect(slugifyHeading("🛋️")).toBe("sekcja");
  });
  it("obcina bardzo długie teksty, bez myślnika na końcu", () => {
    const s = slugifyHeading("słowo ".repeat(40));
    expect(s.length).toBeLessThanOrEqual(80);
    expect(s.endsWith("-")).toBe(false);
  });
});

describe("headingText", () => {
  it("zdejmuje zagnieżdżone tagi i odkodowuje encje", () => {
    expect(headingText("<strong>Ciepło &amp; wygoda</strong>")).toBe("Ciepło & wygoda");
    expect(headingText("A&nbsp;&lt;B&gt; &quot;C&quot; &#39;D&#39; &#x41;&#66;")).toBe(
      "A <B> \"C\" 'D' AB"
    );
  });
  it("zwija białe znaki i przycina", () => {
    expect(headingText("  <em>Raz</em><br>  dwa \n trzy ")).toBe("Raz dwa trzy");
  });
  it("nie dekoduje podwójnie (&amp;lt; zostaje jako &lt;)", () => {
    expect(headingText("&amp;lt;")).toBe("&lt;");
  });
});

describe("extractH2Texts", () => {
  it("zwraca TYLKO H2 (H3/H4 ignorowane), w kolejności, łącznie z pustymi", () => {
    const html =
      '<h2>Pierwszy</h2><p>x</p><h3>Pod</h3><h2 style="text-align: center"><strong>Drugi</strong></h2><h4>z</h4><h2> </h2>';
    expect(extractH2Texts(html)).toEqual(["Pierwszy", "Drugi", ""]);
  });
  it("brak H2 → pusta lista", () => {
    expect(extractH2Texts("<p>Tylko tekst</p><h3>Tytuł</h3>")).toEqual([]);
    expect(extractH2Texts("")).toEqual([]);
  });
});

describe("addHeadingAnchors", () => {
  it("dodaje id do kolejnych H2, zachowując istniejący style", () => {
    const html =
      '<h2>Raz</h2><h3>Pod</h3><h2 style="text-align: center"><strong>Dwa</strong></h2>';
    expect(addHeadingAnchors(html, ["raz", "dwa"])).toBe(
      '<h2 id="raz">Raz</h2><h3>Pod</h3><h2 id="dwa" style="text-align: center"><strong>Dwa</strong></h2>'
    );
  });
  it("null w liście = H2 bez kotwicy (np. pusty nagłówek)", () => {
    expect(addHeadingAnchors("<h2></h2><h2>B</h2>", [null, "b"])).toBe(
      '<h2></h2><h2 id="b">B</h2>'
    );
  });
  it("więcej H2 niż id → nadmiarowe zostają bez zmian; brak listy → bez zmian", () => {
    expect(addHeadingAnchors("<h2>A</h2><h2>B</h2>", ["a"])).toBe('<h2 id="a">A</h2><h2>B</h2>');
    expect(addHeadingAnchors("<h2>A</h2>", [])).toBe("<h2>A</h2>");
  });
  it("nie rusza H3/H4 ani tagów zaczynających się na h2 w innych kontekstach", () => {
    expect(addHeadingAnchors("<h3>A</h3><h4>B</h4>", ["x"])).toBe("<h3>A</h3><h4>B</h4>");
  });
  it("nie wstawia id, które nie jest bezpiecznym slugiem", () => {
    expect(addHeadingAnchors("<h2>A</h2>", ['x" onclick="alert(1)'])).toBe("<h2>A</h2>");
  });
});

describe("buildPageToc", () => {
  const text = (id: string, body: string | null, visible = true) => ({
    id,
    type: "text",
    visible,
    content: { body },
  });

  it("zbiera H2 ze wszystkich widocznych bloków tekstowych w kolejności strony", () => {
    const toc = buildPageToc([
      text("t1", "<h2>Wstęp</h2><p>a</p><h2>Wymiary</h2>"),
      { id: "f1", type: "faq", visible: true, content: { heading: "Nie H2" } },
      { id: "s1", type: "hero", visible: true },
      text("t2", '<h2 style="text-align: center"><strong>Pielęgnacja &amp; czyszczenie</strong></h2>'),
    ]);
    expect(toc.items).toEqual([
      { id: "wstep", text: "Wstęp" },
      { id: "wymiary", text: "Wymiary" },
      { id: "pielegnacja-czyszczenie", text: "Pielęgnacja & czyszczenie" },
    ]);
    expect(toc.anchors.get("t1")).toEqual(["wstep", "wymiary"]);
    expect(toc.anchors.get("t2")).toEqual(["pielegnacja-czyszczenie"]);
    expect(toc.anchors.has("f1")).toBe(false);
  });

  it("duplikaty w obrębie CAŁEJ strony dostają sufiksy -2, -3", () => {
    const toc = buildPageToc([
      text("t1", "<h2>Opis</h2><h2>Opis</h2>"),
      text("t2", "<h2>OPIS</h2><h2>Opis 2</h2>"),
    ]);
    expect(toc.items.map((i) => i.id)).toEqual(["opis", "opis-2", "opis-3", "opis-2-2"]);
  });

  it("puste nagłówki pomijane w spisie i bez kotwicy", () => {
    const toc = buildPageToc([text("t1", "<h2> </h2><h2>Treść</h2><h2><br></h2>")]);
    expect(toc.items).toEqual([{ id: "tresc", text: "Treść" }]);
    expect(toc.anchors.get("t1")).toEqual([null, "tresc", null]);
  });

  it("nagłówek bez liter dostaje fallback „sekcja” (z sufiksami)", () => {
    const toc = buildPageToc([text("t1", "<h2>!!!</h2><h2>???</h2>")]);
    expect(toc.items).toEqual([
      { id: "sekcja", text: "!!!" },
      { id: "sekcja-2", text: "???" },
    ]);
  });

  it("ukryte bloki i bloki bez treści są pomijane; brak H2 → pusty spis", () => {
    const toc = buildPageToc([
      text("t1", "<h2>Ukryty</h2>", false),
      text("t2", null),
      text("t3", "<h3>Tylko H3</h3><p>x</p>"),
    ]);
    expect(toc.items).toEqual([]);
    expect(toc.anchors.has("t1")).toBe(false);
  });

  it("pusta strona → pusty spis", () => {
    expect(buildPageToc([]).items).toEqual([]);
  });

  it("id są deterministyczne: kotwice w tekście = id w spisie", () => {
    const blocks = [text("t1", "<h2>Raz</h2><h2>Raz</h2>"), text("t2", "<h2>Dwa</h2>")];
    const a = buildPageToc(blocks);
    const b = buildPageToc(blocks);
    expect(a.items).toEqual(b.items);
    const html = addHeadingAnchors("<h2>Raz</h2><h2>Raz</h2>", a.anchors.get("t1")!);
    for (const id of ["raz", "raz-2"]) expect(html).toContain(`id="${id}"`);
  });
});
