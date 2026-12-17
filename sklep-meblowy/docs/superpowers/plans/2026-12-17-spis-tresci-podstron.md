# Spis treści na podstronach — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nowy blok treściowy „Spis treści": właścicielka zaznacza w panelu nagłówki strony, a na stronie blok pokazuje je jako odnośniki przewijające do nagłówków.

**Architecture:** Czysty moduł `app/_lib/page-toc.ts` zbiera nagłówki z bloków strony (pole `heading` + `h2`/`h3` w `body`), nadaje im klucze niezależne od tekstu i czytelne kotwice. Strona liczy listę raz i przekazuje ją przez `ContentBlock`: bloki dostają `id` na nagłówkach (w HTML — wstrzyknięte po `sanitizeRichHtml`), blok `toc` — swoje pozycje. Edytor bloku spisu w panelu liczy tę samą listę z bieżących bloków strony. Bez migracji (`page_blocks.block_type` nie ma ograniczenia).

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Supabase, Tailwind v4, Vitest (`environment: "node"`, testy w `app/**/__tests__/**/*.test.ts`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-17-spis-tresci-podstron-design.md`

Wszystkie komendy z katalogu `sklep-meblowy/` (tam jest `package.json`; korzeń repo jest piętro wyżej). Gałąź: `feat/spis-tresci`.

## Global Constraints

- Klucz nagłówka: `<id bloku>:h` — pole nagłówka bloku; `<id bloku>:b<n>` — nagłówek w `body`, gdzie `n` to numer (od 0) wśród **wszystkich** znaczników `h2`/`h3` tego `body`, **także pustych** (pusty nie trafia na listę, ale zajmuje numer). Format: `TOC_KEY_RE = /^[0-9a-f-]{36}:(h|b\d{1,3})$/`.
- Źródła nagłówków: pole `heading` bloków `banner`, `gallery`, `products`, `faq`, `reviews` (poziom 2) oraz `h2`/`h3` w `body` bloków `text` i `banner` (poziom z tagu). W banerze najpierw pole, potem treść. Bloki `toc` i bloki systemowe nigdy nie są źródłem.
- Tekst nagłówka z HTML: znaczniki usunięte, encje (`&amp; &lt; &gt; &quot; &#39; &apos; &nbsp;` i numeryczne `&#NNN;`/`&#xHH;`) zamienione na znaki, białe znaki zwinięte do jednej spacji, obcięte. Pusty → pomijany.
- Kotwica: `slugifyTitle(tekst)` z `app/_lib/pages.ts`; pusty wynik → `sekcja`; unikalna na stronie (`-2`, `-3`… w kolejności strony); nadawana wyłącznie nagłówkom **widocznych** bloków (ukryte: `anchor: null`); liczona przy każdym renderze.
- `sanitizeRichHtml` (`app/_lib/product-html.ts`) się NIE zmienia; `id` w HTML wstawiane **po** nim.
- Pozycje spisu w kolejności strony (nie zaznaczania); pomijane te, których nagłówek jest w ukrytym bloku albo nie istnieje; zero pozycji → blok nic nie renderuje.
- Rejestr: nazwa bloku „Spis treści", domyślna treść `{ heading: "Spis treści", items: [] }`.
- Płynnego przewijania NIE włączamy (spec dopuszcza zwykły skok; `scroll-padding-top: 9rem` w `globals.css` już chroni przed menu sticky).
- Grupa pól wyboru w panelu w `Field` z `composite`.
- Next.js 16 — przed użyciem API Next przeczytaj odpowiedni plik w `node_modules/next/dist/docs/`.
- Pliki w repo mają CRLF w kopii roboczej (`core.autocrlf=true`, indeks LF): edytuj narzędziem Edit/Write; nigdy `sed -i`/`perl -pi`/PowerShell `Set-Content`. Po commicie: `git ls-files --eol <plik>` = `i/lf`, brak BOM, brak całoplikowych zmian w `git diff --stat`.
- Każdy commit kończy się pustą linią i `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Baza wspólna z produkcją: testy nie zapisują w panelu. Playwright zawsze z `E2E_BASE_URL=http://localhost:3000` na buildzie (`npm run build` + `npm start` w tle), nigdy `next dev`. Zapis na produkcji (strona testowa, merge) tylko po „tak" właściciela.

## Review Focus

1. Nagłówek w treści z formatowaniem i encjami (`<strong>`, `&amp;`, `&nbsp;`, `style="text-align"`) → czysty podpis w spisie, poprawna kotwica, `style` zachowany. Test: Task 1 krok 1 (`collectHeadings`, `withHeadingIds`).
2. Dwa nagłówki o tym samym tekście (prawdziwy przypadek z poradnika) → różne kotwice, każdy odnośnik prowadzi do swojego. Test: Task 1 krok 1, Task 3 krok 6 (e2e na poradniku).
3. Pusty nagłówek w treści (`<h2></h2>` z edytora) przed zaznaczonym → numeracja zbierania i wstawiania `id` zgodna, odnośnik trafia we właściwy nagłówek. Test: Task 1 krok 1 (`b2` po pustym `b1`).
4. Zaznaczony nagłówek w ukrytym bloku albo usunięty → niewidoczny w spisie, kotwice kolejnych nie przesunięte; przy zapisie spisu usunięty klucz znika, ukryty zostaje. Test: Task 1 krok 1 (`tocEntries`, `pruneTocItems`).
5. Blok spisu bez zaznaczeń albo z samymi niedostępnymi → nic nie renderuje (bez pustej ramki). Test: Task 1 krok 1 (`tocEntries` → `[]`) + Task 3 krok 3 (komponent zwraca `null` przy pustej liście).

---

### Task 1: Moduł `page-toc.ts` — zbieranie nagłówków, kotwice, pozycje spisu

**Files:**
- Create: `app/_lib/page-toc.ts`
- Test: `app/_lib/__tests__/page-toc.test.ts`

**Interfaces:**
- Consumes: `type LocalizedContentBlock` z `app/_lib/blocks.ts` (import type); `slugifyTitle(title: string): string` z `app/_lib/pages.ts`.
- Produces (`app/_lib/page-toc.ts`, bez importów serwerowych):
  - `TOC_KEY_RE: RegExp`
  - `type TocHeading = { key: string; text: string; level: 2 | 3; blockId: string; visible: boolean; anchor: string | null }`
  - `collectHeadings(blocks: readonly LocalizedContentBlock[]): TocHeading[]` — kolejność strony; nieznane typy bloków pomijane (`default`).
  - `blockAnchors(headings: readonly TocHeading[], blockId: string): { heading: string | null; body: Record<number, string> }` — kotwica pola nagłówka i kotwice nagłówków `body` wg numeru `n`.
  - `withHeadingIds(html: string, ids: Record<number, string>): string` — `n`-ty znacznik `h2`/`h3` (licząc wszystkie, od 0) dostaje ` id="…"` zaraz po nazwie tagu: `<h2 id="x" style="…">`; reszta HTML bez zmian.
  - `tocEntries(items: readonly string[], headings: readonly TocHeading[]): TocHeading[]` — zaznaczone, widoczne, z kotwicą, w kolejności strony.
  - `pruneTocItems(items: readonly string[], headings: readonly TocHeading[]): string[]` — klucze istniejących nagłówków (także z ukrytych bloków), bez duplikatów, w kolejności strony.

- [ ] **Step 1: Write the failing test**

Utwórz `app/_lib/__tests__/page-toc.test.ts`. Stałe id (format UUID): `U1 = "11111111-1111-1111-1111-111111111111"` … `U5 = "55555555-5555-5555-5555-555555555555"`. Bloki (typ `LocalizedContentBlock[]`, w tej kolejności):

- `U1` baner widoczny: `heading: "1. Dopasuj wielkość narożnika do salonu"`, `body: "<p>x</p><h3>Pomiar</h3>"`, reszta pól banera `null`/`"left"`;
- `U2` tekst widoczny: `body: '<h2 style="text-align: center">Narożnik w kształcie <strong>L</strong></h2><p>a</p><h2></h2><h3>Wymiary &amp; miejsce</h3>'`;
- `U3` FAQ widoczne: `heading: "Narożnik L czy U – który kształt wybrać?"`, `items: []`;
- `U4` galeria **ukryta** (`visible: false`): `heading: "Inspiracje"`;
- `U5` baner widoczny: `heading: "Narożnik L czy U – który kształt wybrać?"`, `body: null`.

Testy (`describe("collectHeadings")`, `describe("blockAnchors")`, `describe("withHeadingIds")`, `describe("tocEntries")`, `describe("pruneTocItems")`, `describe("TOC_KEY_RE")`):

```ts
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
  const blocks: LocalizedContentBlock[] = [U1, U2].map((id) => ({ id, visible: true, type: "text", content: { body: "<h2>?!</h2>" } }));
  expect(collectHeadings(blocks).map((h) => h.anchor)).toEqual(["sekcja", "sekcja-2"]);
});
it("blockAnchors: kotwice treści wg numeru wśród wszystkich h2/h3; ukryty blok — brak", () => {
  const hs = collectHeadings(BLOCKS);
  expect(blockAnchors(hs, U2)).toEqual({ heading: null, body: { 0: "naroznik-w-ksztalcie-l", 2: "wymiary-miejsce" } });
  expect(blockAnchors(hs, U1)).toEqual({ heading: "1-dopasuj-wielkosc-naroznika-do-salonu", body: { 0: "pomiar" } });
  expect(blockAnchors(hs, U4)).toEqual({ heading: null, body: {} });
});
it("withHeadingIds: id po nazwie tagu, style zachowany, pusty h2 liczy się do numeracji", () => {
  expect(withHeadingIds('<p>a</p><h2 style="text-align: center">X</h2><h2></h2><h3>Y</h3>', { 0: "x", 2: "y" }))
    .toBe('<p>a</p><h2 id="x" style="text-align: center">X</h2><h2></h2><h3 id="y">Y</h3>');
});
it("withHeadingIds: bez kotwic HTML bez zmian", () => {
  const html = "<h2>A</h2><p>b</p>";
  expect(withHeadingIds(html, {})).toBe(html);
});
it("tocEntries: kolejność strony, bez ukrytych i nieistniejących", () => {
  const items = [`${U5}:h`, `${U1}:h`, `${U4}:h`, "deadbeef-dead-beef-dead-beefdeadbeef:h", `${U2}:b0`];
  expect(tocEntries(items, collectHeadings(BLOCKS)).map((h) => h.key)).toEqual([`${U1}:h`, `${U2}:b0`, `${U5}:h`]);
});
it("tocEntries: same niedostępne → pusta lista", () => {
  expect(tocEntries([`${U4}:h`], collectHeadings(BLOCKS))).toEqual([]);
});
it("pruneTocItems: zostają istniejące (także ukryte), bez duplikatów, w kolejności strony", () => {
  const items = [`${U5}:h`, `${U1}:h`, `${U4}:h`, "deadbeef-dead-beef-dead-beefdeadbeef:h", `${U1}:h`];
  expect(pruneTocItems(items, collectHeadings(BLOCKS))).toEqual([`${U1}:h`, `${U4}:h`, `${U5}:h`]);
});
it("TOC_KEY_RE przyjmuje pole i numer treści, odrzuca resztę", () => {
  expect(TOC_KEY_RE.test(`${U1}:h`)).toBe(true);
  expect(TOC_KEY_RE.test(`${U1}:b12`)).toBe(true);
  expect(TOC_KEY_RE.test(`${U1}:x`)).toBe(false);
  expect(TOC_KEY_RE.test("abc:h")).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run app/_lib/__tests__/page-toc.test.ts`
Expected: FAIL — nie można rozwiązać `@/app/_lib/page-toc`.

- [ ] **Step 3: Implement `app/_lib/page-toc.ts`**

Funkcje i typy z bloku Interfaces. Nagłówki w treści: jedno przejście wyrażeniem `/<(h2|h3)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi` po HTML (ten sam wzorzec liczy numery w `collectHeadings` i w `withHeadingIds` — wydziel go, żeby nie mogły się rozjechać). Kotwice nadawane w drugim przejściu po zebranej liście (tylko `visible`), z licznikiem powtórek. Komentarz nagłówkowy pliku: po co moduł i reguła numeracji pustych nagłówków.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run app/_lib/__tests__/page-toc.test.ts`
Expected: PASS.

- [ ] **Step 5: Lint, typy, commit**

Run: `npm run lint && npx tsc --noEmit` → 0 błędów.

```bash
git add app/_lib/page-toc.ts app/_lib/__tests__/page-toc.test.ts
git commit -m "feat(podstrony): moduł spisu treści — nagłówki, kotwice, pozycje

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Typ bloku `toc` — rejestr, lokalizacja, walidacja

**Files:**
- Modify: `app/_lib/blocks.ts` (`CONTENT_BLOCK_TYPES`, `CONTENT_BLOCK_DEFS`, typy `Localized*`, `localizeBlock`, `validateBlockContent`)
- Modify: `app/_components/blocks/ContentBlock.tsx` (gałąź `case "toc"`)
- Test: `app/_lib/__tests__/blocks.test.ts`, `app/_lib/__tests__/page-toc.test.ts`

**Interfaces:**
- Consumes: `TOC_KEY_RE`, `collectHeadings` z Task 1.
- Produces (`app/_lib/blocks.ts`):
  - `"toc"` w `CONTENT_BLOCK_TYPES` i wpis w `CONTENT_BLOCK_DEFS`: `name: "Spis treści"`, `description: "Lista odnośników do wybranych nagłówków tej strony — klik przewija do sekcji."`, `defaultContent: () => ({ heading: "Spis treści", items: [] })`.
  - `type LocalizedTocContent = { heading: string | null; items: string[] }` i człon `{ type: "toc"; content: LocalizedTocContent }` w `LocalizedContentBlock`.
  - `localizeBlock` dla `toc`: `heading` przez `pickLoc`, `items` = tylko stringi pasujące do `TOC_KEY_RE`.
  - `validateBlockContent("toc", …)`: `{ ...locPair(o, "heading", MAX_SHORT), items }`, `items` = stringi pasujące do `TOC_KEY_RE`, bez duplikatów, w kolejności wejścia; więcej niż 100 → błąd `"Maksymalnie 100 pozycji w spisie"`; pusta lista dozwolona.
- `ContentBlock.tsx`: `case "toc": return null;` z komentarzem, że wyświetlanie dochodzi w Task 3 (gałąź potrzebna, bo switch po unii musi być wyczerpujący).

- [ ] **Step 1: Write the failing tests**

W `blocks.test.ts` (obok testów „blok text"), z `K1 = "11111111-1111-1111-1111-111111111111:h"`, `K2 = "22222222-2222-2222-2222-222222222222:b0"`:

```ts
describe("blok toc", () => {
  it("localizeBlock: tytuł per język, tylko poprawne klucze", () => {
    const row = { id: "t", page_id: "p", block_type: "toc", sort_order: 0, visible: true,
      content: { heading: "Spis treści", heading_de: "Inhalt", items: [K1, "zly", 7, K2] } };
    expect(localizeBlock(row, "pl")).toEqual({ id: "t", visible: true, type: "toc", content: { heading: "Spis treści", items: [K1, K2] } });
    expect((localizeBlock(row, "de") as { content: { heading: string } }).content.heading).toBe("Inhalt");
  });
  it("validateBlockContent: przycina tytuł, odrzuca złe klucze i duplikaty", () => {
    expect(validateBlockContent("toc", { heading: " Spis ", items: [K1, K1, "x", K2] }))
      .toEqual({ ok: true, content: { heading: "Spis", items: [K1, K2] } });
  });
  it("validateBlockContent: pusta lista dozwolona", () => {
    expect(validateBlockContent("toc", { heading: "Spis treści", items: [] }))
      .toEqual({ ok: true, content: { heading: "Spis treści", items: [] } });
  });
  it("validateBlockContent: ponad 100 pozycji → błąd", () => {
    const many = Array.from({ length: 101 }, (_, i) => `11111111-1111-1111-1111-111111111111:b${i}`);
    expect(validateBlockContent("toc", { heading: "S", items: many })).toEqual({ ok: false, error: "Maksymalnie 100 pozycji w spisie" });
  });
});
```

W `page-toc.test.ts`:

```ts
it("blok toc nie jest źródłem nagłówków", () => {
  const toc: LocalizedContentBlock = { id: U5, visible: true, type: "toc", content: { heading: "Spis treści", items: [] } };
  expect(collectHeadings([toc]).length).toBe(0);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run app/_lib/__tests__/blocks.test.ts app/_lib/__tests__/page-toc.test.ts`
Expected: FAIL — `toc` nieznany (localize zwraca `null`, brak typu w unii / błąd typu w `validateBlockContent`).

- [ ] **Step 3: Implement the registry, types, localize and validate branches in `app/_lib/blocks.ts`, plus `case "toc"` in `ContentBlock.tsx`**

Wartości dokładnie z bloku Interfaces. Import `TOC_KEY_RE` z `./page-toc` (cykl importów: `page-toc` importuje z `blocks` wyłącznie typ — `import type` — więc w runtime cyklu nie ma).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run app/_lib/__tests__/blocks.test.ts app/_lib/__tests__/page-toc.test.ts`
Expected: PASS (w tym istniejący test rejestru „ma wpis dla każdego typu").

- [ ] **Step 5: Pełne testy, lint, typy, commit**

Run: `npm test && npm run lint && npx tsc --noEmit` → wszystko zielone.

```bash
git add app/_lib/blocks.ts app/_components/blocks/ContentBlock.tsx app/_lib/__tests__/blocks.test.ts app/_lib/__tests__/page-toc.test.ts
git commit -m "feat(podstrony): typ bloku „Spis treści” — rejestr, lokalizacja, walidacja

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Wyświetlanie — kotwice na nagłówkach i blok spisu na stronie

**Files:**
- Create: `app/_components/blocks/TocBlock.tsx`
- Modify: `app/_components/blocks/ContentBlock.tsx` (prop `headings`, `case "toc"`, przekazanie kotwic)
- Modify: `app/_components/blocks/BannerBlock.tsx`, `GalleryBlock.tsx`, `ProductsBlock.tsx`, `FaqBlock.tsx`, `ReviewsBlock.tsx`, `TextBlock.tsx` (opcjonalne propsy kotwic)
- Modify: `app/[slug]/page.tsx`, `app/page.tsx` (policzenie `collectHeadings` raz i przekazanie)
- Create: `e2e/spis-tresci-kotwice.spec.ts`

**Interfaces:**
- Consumes: `TocHeading`, `collectHeadings`, `blockAnchors`, `withHeadingIds`, `tocEntries` (Task 1); `LocalizedTocContent` (Task 2).
- Produces:
  - `ContentBlock` przyjmuje `headings?: readonly TocHeading[]` (domyślnie `[]` — inne miejsca wywołania działają bez zmian).
  - Bloki z polem nagłówka: prop `headingId?: string | null` → `id` na ich `<h2>`. `TextBlock` i `BannerBlock`: prop `bodyHeadingIds?: Record<number, string>` → `withHeadingIds(sanitizeRichHtml(body), bodyHeadingIds)`.
  - `TocBlock({ heading, entries }: { heading: string | null; entries: readonly TocHeading[] })` — `null` przy pustym `entries`; `<nav aria-label={heading ?? "Spis treści"}>`, tytuł (jeśli jest), lista `<a href={"#" + anchor}>` z tekstem nagłówka; `level === 3` z wcięciem. Kolumna i odstępy jak `TextBlock` (`max-w-3xl mx-auto px-6`), ramka i kolory z istniejących zmiennych (`--border`, `--fg`, `--muted`, `--color-gold` dla hover); dobrze na telefonie.

- [ ] **Step 1: Napisz e2e (bez zapisu) na poradniku**

`e2e/spis-tresci-kotwice.spec.ts`, na `/jak-wybrac-naroznik-do-salonu-kompletny-poradnik-przed-zakupem`:

```ts
test("nagłówki poradnika mają kotwice, powtórka dostaje -2", async ({ page }) => {
  await page.goto("/jak-wybrac-naroznik-do-salonu-kompletny-poradnik-przed-zakupem");
  // Selektor atrybutu, nie `h2#1-…`: id zaczynające się od cyfry to niepoprawny selektor CSS.
  await expect(page.locator('h2[id="1-dopasuj-wielkosc-naroznika-do-salonu"]')).toHaveText("1. Dopasuj wielkość narożnika do salonu");
  await expect(page.locator('h2[id="naroznik-w-ksztalcie-l"]')).toHaveCount(1);          // nagłówek z treści bloku tekstowego
  await expect(page.locator('h2[id="naroznik-l-czy-u-ktory-ksztalt-wybrac-2"]')).toHaveCount(1); // powtórzony tekst
});
test("adres z kotwicą przewija do nagłówka pod menu", async ({ page }) => {
  await page.goto("/jak-wybrac-naroznik-do-salonu-kompletny-poradnik-przed-zakupem#naroznik-w-ksztalcie-l");
  const h = page.locator('h2[id="naroznik-w-ksztalcie-l"]');
  await expect(h).toBeInViewport();
  const header = await page.locator("[data-sticky-header]").boundingBox();
  const box = await h.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
});
```

Uwaga dla wykonawcy: kotwice wynikają z dzisiejszej treści poradnika na produkcji (pomiar 2026-12-17). Jeśli treść się zmieniła, dobierz istniejące nagłówki tego artykułu i zapisz to w raporcie.

- [ ] **Step 2: Uruchom e2e na buildzie i zobacz, że pada**

`npm run build`, `npm start` w tle (Bash `run_in_background`), gdy `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/sklep` = `200`:
Run: `E2E_BASE_URL=http://localhost:3000 npx playwright test e2e/spis-tresci-kotwice.spec.ts`
Expected: FAIL — brak `h2#…`. Zatrzymaj serwer.

- [ ] **Step 3: Zaimplementuj `TocBlock`, propsy kotwic w blokach, `ContentBlock` i wyliczenie w obu stronach**

`app/[slug]/page.tsx`: `collectHeadings(blocks)` na już przefiltrowanych (widocznych, treściowych) blokach, wynik do każdego `ContentBlock`. `app/page.tsx`: to samo dla widocznych bloków treściowych z listy (`!isSystemBlockType(b.type)`). W `ContentBlock` dla każdego bloku `blockAnchors(headings, block.id)`; dla `toc` — `tocEntries(block.content.items, headings)`. Usuń zastępczy `return null` z Task 2.

- [ ] **Step 4: Testy, lint, typy**

Run: `npm test && npm run lint && npx tsc --noEmit` → zielone.

- [ ] **Step 5: e2e zielone na buildzie + zrzut**

`npm run build`, `npm start` w tle, potem:
Run: `E2E_BASE_URL=http://localhost:3000 npx playwright test e2e/spis-tresci-kotwice.spec.ts`
Expected: `2 passed` (+ `setup`). Zrób zrzut poradnika (komputer i 390 px szerokości) do katalogu scratchpad i obejrzyj: wygląd bez zmian względem produkcji (bloku spisu jeszcze nie ma). Zatrzymaj serwer, port 3000 wolny.

- [ ] **Step 6: Commit**

```bash
git add app/_components/blocks app/[slug]/page.tsx app/page.tsx e2e/spis-tresci-kotwice.spec.ts
git commit -m "feat(podstrony): kotwice na nagłówkach i blok spisu treści na stronie

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Panel — formularz bloku „Spis treści"

**Files:**
- Create: `app/admin/strona-glowna/TocForm.tsx`
- Modify: `app/admin/podstrony/[id]/PageEditor.tsx` (linia obok `b.block_type === "text"`, ok. 270)
- Modify: `app/admin/strona-glowna/BlocksEditor.tsx` (linia obok `contentMeta && b.block_type === "text"`, ok. 352)
- Create: `e2e/spis-tresci-panel.spec.ts`

**Interfaces:**
- Consumes: `collectHeadings`, `pruneTocItems`, `TocHeading` (Task 1); `localizeBlock`, `isSystemBlockType`, `PageBlockRow` (`app/_lib/blocks.ts`); `BlockFormProps`, `cs`, `SaveButton` (`BlockForms.tsx`); `updateContentBlock` (`./actions`); `Field`, `inputCls` (`@/app/admin/_shared`).
- Produces: `TocForm({ block, onResult, siblings }: BlockFormProps & { siblings: readonly PageBlockRow[] })`.

- [ ] **Step 1: Zaimplementuj `TocForm`**

- Nagłówki: `collectHeadings(siblings.map((r) => localizeBlock(r, "pl")).filter(treściowe))` — ukryte bloki zostają (`visible: false`).
- Pola: „Tytuł" (`heading`) i „Tytuł (DE)" (`heading_de`) jak w innych formularzach; lista nagłówków w kolejności strony z polami wyboru, `level 3` z wcięciem, ukryte z dopiskiem „(blok ukryty)"; całość w `<Field label="Nagłówki w spisie" composite>`.
- Brak nagłówków na stronie → tekst „Na tej stronie nie ma jeszcze nagłówków."
- Notka pod listą: „Nowe nagłówki pojawią się tutaj po zapisaniu sekcji, w której je dopisano. Nowy nagłówek nie wchodzi do spisu sam — trzeba go zaznaczyć."
- Zapis: `updateContentBlock(block.id, { heading, heading_de, items: pruneTocItems([...zaznaczone], nagłówki) })`, wynik do `onResult`; przycisk `SaveButton`.

- [ ] **Step 2: Wepnij formularz w oba edytory**

`PageEditor.tsx`: `{b.block_type === "toc" && <TocForm block={b} onResult={handleResult} siblings={blocks} />}`; `BlocksEditor.tsx`: analogicznie z `contentMeta &&` i jego listą bloków.

- [ ] **Step 3: Lint, typy, testy**

Run: `npm test && npm run lint && npx tsc --noEmit` → zielone.

- [ ] **Step 4: e2e bez zapisu — blok widoczny w menu dodawania**

`e2e/spis-tresci-panel.spec.ts`: wejdź na `/admin/podstrony`, otwórz edytor podstrony poradnika, otwórz okno dodawania bloku, sprawdź, że jest pozycja „Spis treści" z opisem z rejestru, zamknij okno **bez dodawania** (niczego nie klikaj w środku poza zamknięciem). Selektory dobierz do istniejącego `AddBlockModal.tsx`.

`npm run build`, `npm start` w tle, potem:
Run: `E2E_BASE_URL=http://localhost:3000 npx playwright test e2e/spis-tresci-panel.spec.ts`
Expected: `1 passed` (+ `setup`). Zatrzymaj serwer.

- [ ] **Step 5: Commit**

```bash
git add app/admin/strona-glowna/TocForm.tsx "app/admin/podstrony/[id]/PageEditor.tsx" app/admin/strona-glowna/BlocksEditor.tsx e2e/spis-tresci-panel.spec.ts
git commit -m "feat(panel): formularz bloku „Spis treści”

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Sprawdzenie całości, recenzja, wdrożenie, próba na żywo

**Files:**
- Modify: `docs/superpowers/plans/2026-12-17-spis-tresci-podstron.md` (STAN WYKONANIA)

**Interfaces:**
- Consumes: wszystko z Tasków 1–4.

- [ ] **Step 1: Pełny zestaw**

Run: `npm test && npm run lint && npm run build` → zielone.

- [ ] **Step 2: Recenzja całej gałęzi**

Zgodnie z wybraną metodą wykonania; poprawki osobnymi commitami; zapis w STAN WYKONANIA.

- [ ] **Step 3 (opcjonalny, za zgodą właściciela): pełna próba na szkicu**

Szkic podstrony jest niewidoczny dla klientów (`published = false`). Za „tak" właściciela: w panelu utworzyć szkic „Test spisu treści" z blokiem tekstowym (dwa `h2`, jeden `h3`), banerem z nagłówkiem i blokiem „Spis treści"; zaznaczyć dwa nagłówki, włączyć blok; na podglądzie szkicu sprawdzić odnośniki (komputer + telefon); usunąć szkic. Wynik w STAN WYKONANIA.

- [ ] **Step 4: PR i merge (za zgodą właściciela)**

Push na konto `Woodecky10`, PR do `main` (opis kończy linia `🤖 Generated with [Claude Code](https://claude.com/claude-code)`). Przed merge'em `git fetch origin feat/spis-tresci` i `git log --oneline FETCH_HEAD..feat/spis-tresci` = pusto. Merge = wdrożenie; potem status Vercela „success" i jeden `curl -sL -o /dev/null -w "%{http_code}"` na poradnik → `200`.

- [ ] **Step 5: Zapis stanu i commit**

STAN WYKONANIA: wyniki, rozstrzygnięcia, follow-upy; dla właścicielki instrukcja: blok dodaje się ukryty → zaznaczyć nagłówki → zapisać → włączyć widoczność.

```bash
git add docs/superpowers/plans/2026-12-17-spis-tresci-podstron.md
git commit -m "docs(plan): spis treści — stan wykonania

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## STAN WYKONANIA

(uzupełniane w trakcie — jedyny trwały nośnik stanu, `.superpowers/sdd/` jest gitignorowany)

- [x] Task 1 — `2b21973`, recenzja czysta
- [x] Task 2 — `e30eda7`, recenzja czysta (przy okazji `TOC_KEY_RE` wyrównany do dokładnej wartości z planu)
- [x] Task 3 — `851331e`, recenzja czysta; e2e kotwic na buildzie 2/2
- [x] Task 4 — `1439c49`, recenzja czysta; e2e panelu na buildzie 1/1 (po odświeżeniu sesji admina testem logowania)
- [ ] Task 5 — krok 1 (testy 2239, lint 0 błędów, build OK) i krok 2 (recenzja całej gałęzi, Opus: „With fixes") WYKONANE; tura poprawek `30092e7`. Kroki 3–4 (próba na szkicu, PR/merge) czekają na zgodę właściciela.

**Rozstrzygnięcia (z dziennika wykonania):**

- (z planowania) Bez płynnego przewijania — globalne `scroll-behavior: smooth` zmieniłoby też inne przewijania w sklepie; spec dopuszcza zwykły skok. Follow-up, jeśli właścicielka zechce.
- Task 3: plan oczekiwał kotwicy `…-wybrac-2` dla „powtórzonego" nagłówka poradnika, ale oba teksty różnią się przedrostkiem „2.", więc kotwice są różne bez `-2`; e2e poprawiony, odróżnianie identycznych tekstów pilnują testy jednostkowe.
- Recenzja całości: notka w formularzu spisu mówiła „nowy nagłówek nie wchodzi do spisu sam", co przeczyło znanemu kosztowi kluczy pozycyjnych — notka ostrzega teraz, że dopisanie/usunięcie nagłówka powyżej zaznaczonego w sekcji tekstowej przesuwa zaznaczenie.
- Tura poprawek dołożyła: `<br>` w nagłówku → spacja; `withHeadingIds` pomija id spoza `[a-z0-9-]`; test renderu `TocBlock` (nikt wcześniej nie widział go z danymi).
- Blok „Spis treści" jest dostępny także w edytorze strony głównej (spec: „dostępny także na stronie głównej").

**Otwarte:**

- [ ] Task 5 krok 3 (opcjonalny, za zgodą): pełna próba na niewidocznym szkicu podstrony.
- [ ] Task 5 krok 4: PR i merge (= wdrożenie) za zgodą właściciela.
- [ ] Na żywo: właścicielka dodaje blok w poradniku (dodaje się ukryty → zaznaczyć nagłówki → „Zapisz sekcję" → włączyć widoczność); sprawdzić odnośniki na komputerze i telefonie oraz „Wstecz" po kliknięciu pozycji spisu i przejściu na inną stronę.

**Odroczone (follow-upy):**

- Blok produktów, który przy wyświetlaniu nie ma żadnego produktu (wszystkie ukryte, pusta kolekcja/kategoria albo chwilowy błąd zapytania), nie renderuje się, a jego nagłówek dalej może być w spisie — martwy odnośnik. Projekt naprawy z recenzji: `getBlockProducts` w `cache()` per request, przy obecnym bloku spisu najpierw rozwiązać produkty i wyrzucić puste bloki z wejścia `collectHeadings`.
- Klucze pozycyjne (`:b<n>`): mocniejsza ochrona niż notka — zapisywać przy kluczu tekst nagłówka i oznaczać w formularzu „nagłówek się zmienił".
- `e2e/spis-tresci-kotwice.spec.ts` jest przypięty do dzisiejszej treści poradnika (m.in. do zdublowanego nagłówka „Narożnik L czy U…") — zmieni się, gdy właścicielka uporządkuje artykuł.
- Nazwane encje spoza listy (np. `&ndash;`) pokazałyby się dosłownie — TipTap ich nie wstawia, więc tylko przy treści wklejonej skryptem.
