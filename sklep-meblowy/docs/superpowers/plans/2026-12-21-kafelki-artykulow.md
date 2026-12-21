# Blok „Kafelki artykułów” — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nowy blok treściowy `articles`, który pokazuje ręcznie wpisane kafelki artykułów w siatce 3/2/1.

**Architecture:** Kolejny typ w rejestrze bloków (`app/_lib/blocks.ts`): lokalizacja i walidacja jak `faq`/`reviews`, render jako komponent serwerowy w `ContentBlock`, formularz w osobnym pliku panelu. Bez migracji — treść w istniejącej kolumnie `content` (jsonb).

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, Vitest (env node), Playwright na buildzie.

**Spec:** `docs/superpowers/specs/2026-12-21-kafelki-artykulow-design.md`

## Global Constraints

- Typ bloku: `articles`; nazwa w „Dodaj sekcję”: `Kafelki artykułów`; opis: `Siatka kafelków z linkami do artykułów: zdjęcie, tytuł i krótki opis.`
- Kafelek: tytuł (PL/DE, wymagany, max 200), krótki opis (PL/DE, zwykły tekst, max 300), zdjęcie (opcjonalne, max 1000), link (wymagany, `/…` albo `https://…`, max 500).
- 1–20 kafelków na blok. Nagłówek bloku opcjonalny (PL/DE, max 200).
- Siatka: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`; zdjęcie `aspect-[4/3]` `object-cover`; brak zdjęcia → neutralne tło `bg-[var(--border)]`.
- Cały kafelek jest linkiem; na dole etykieta „Czytaj dalej →” (DE „Weiterlesen →”) ze słownika `common.readMore`.
- Nagłówek bloku wchodzi do listy nagłówków spisu treści (`page-toc.ts`) i dostaje kotwicę jak nagłówki innych bloków.
- Pliki edytuj tylko Edit/Write (CRLF w kopii roboczej); po commicie `git ls-files --eol` = `i/lf`, bez BOM.
- Testy nigdy nie zapisują do bazy (wspólna z produkcją). Playwright tylko na `npm run build` + `npm start` z `E2E_BASE_URL`.

## Review Focus

1. Kafelek dodany „+ Dodaj kafelek” i zostawiony całkiem pusty → przy zapisie pomijany bez błędu (test w Task 1).
2. Kafelek z tytułem, ale bez linku → błąd wskazujący numer kafelka, nic się nie zapisuje (test w Task 1).
3. Link zewnętrzny `https://…` → zwykły `<a>` bez prefiksu `/de`; link wewnętrzny na `/de` → prefiks `/de` (test w Task 2).
4. Opis z `<`/`&` (zwykły tekst) → wyświetlony jako tekst, nie HTML (test w Task 2).
5. Uszkodzony jsonb (kafelek bez linku zapisany ręcznie SQL-em) → kafelek pominięty przy wyświetlaniu, reszta działa (test w Task 1).

---

### Task 1: Typ bloku — rejestr, lokalizacja, walidacja, spis treści

**Files:**
- Modify: `app/_lib/blocks.ts` (CONTENT_BLOCK_TYPES, CONTENT_BLOCK_DEFS, typy, `localizeBlock`, `validateBlockContent`)
- Modify: `app/_lib/page-toc.ts` (`blockHeadingAndBody`)
- Test: `app/_lib/__tests__/blocks.test.ts` (nowy `describe("blok articles")`), `app/_lib/__tests__/page-toc.test.ts`

**Interfaces:**
- Produces:
  - `export type ArticleTile = { title: string; excerpt: string | null; image_url: string | null; href: string }`
  - `export type LocalizedArticlesContent = { heading: string | null; items: ArticleTile[] }`
  - `LocalizedContentBlock` dostaje wariant `{ type: "articles"; content: LocalizedArticlesContent }`
  - zapisany kształt kafelka: `{ title, title_de?, excerpt?, excerpt_de?, image_url?, href }`

- [ ] **Step 1: Testy (czerwone)** w `blocks.test.ts`:

```ts
describe("blok articles", () => {
  const row = (content: Record<string, unknown>) =>
    ({ id: "a", page_id: "p", block_type: "articles", sort_order: 0, visible: true, content });
  it("rejestr: typ i nazwa w galerii", () => {
    expect(isContentBlockType("articles")).toBe(true);
    expect(CONTENT_BLOCK_DEFS.articles.name).toBe("Kafelki artykułów");
    expect(CONTENT_BLOCK_DEFS.articles.defaultContent()).toEqual({ heading: "", items: [] });
  });
  it("localizeBlock: DE z fallbackiem PL, pomija kafelki bez tytułu, linku albo z niebezpiecznym linkiem", () => {
    const r = row({ heading: "Blog", items: [
      { title: "A", title_de: "A-de", excerpt: "opis", href: "/a", image_url: "https://x/1.jpg" },
      { title: "B", href: "https://zew.pl/b" },
      { title: "bez linku" },
      { href: "/bez-tytulu" },
      { title: "zly", href: "javascript:alert(1)" },
    ] });
    expect(localizeBlock(r, "pl")).toEqual({ id: "a", visible: true, type: "articles", content: { heading: "Blog", items: [
      { title: "A", excerpt: "opis", image_url: "https://x/1.jpg", href: "/a" },
      { title: "B", excerpt: null, image_url: null, href: "https://zew.pl/b" },
    ] } });
    expect((localizeBlock(r, "de") as { content: { items: ArticleTile[] } }).content.items[0].title).toBe("A-de");
  });
  it("validateBlockContent: przycina, pomija całkiem puste kafelki, zapisuje tylko istniejące pola", () => {
    expect(validateBlockContent("articles", { heading: " Blog ", items: [
      { title: " A ", title_de: "", excerpt: " opis ", excerpt_de: "", image_url: "", href: " /a " },
      { title: "", title_de: "", excerpt: "", excerpt_de: "", image_url: "", href: "" },
    ] })).toEqual({ ok: true, content: { heading: "Blog", items: [{ title: "A", excerpt: "opis", href: "/a" }] } });
  });
  it("validateBlockContent: błędy z numerem kafelka", () => {
    expect(validateBlockContent("articles", { items: [{ title: "A", href: "/a" }, { title: "B", href: "" }] }))
      .toEqual({ ok: false, error: "Kafelek 2: brakuje linku" });
    expect(validateBlockContent("articles", { items: [{ title: "", href: "/a" }] }))
      .toEqual({ ok: false, error: "Kafelek 1: brakuje tytułu" });
    expect(validateBlockContent("articles", { items: [{ title: "A", href: "www.x.pl" }] }))
      .toEqual({ ok: false, error: "Kafelek 1: link musi zaczynać się od / albo https://" });
    expect(validateBlockContent("articles", { items: [{ title: "A", href: "/a", image_url: "ftp://x" }] }))
      .toEqual({ ok: false, error: "Kafelek 1: adres zdjęcia musi zaczynać się od / albo https://" });
  });
  it("validateBlockContent: 0 kafelków i ponad 20 → błąd; opis obcięty do 300", () => {
    expect(validateBlockContent("articles", { items: [] })).toEqual({ ok: false, error: "Dodaj przynajmniej jeden kafelek" });
    const many = Array.from({ length: 21 }, (_, i) => ({ title: `T${i}`, href: `/t${i}` }));
    expect(validateBlockContent("articles", { items: many })).toEqual({ ok: false, error: "Maksymalnie 20 kafelków" });
    const r = validateBlockContent("articles", { items: [{ title: "A", href: "/a", excerpt: "x".repeat(400) }] });
    expect(r.ok && (r.content.items as { excerpt: string }[])[0].excerpt.length).toBe(300);
  });
});
```

W `page-toc.test.ts`: blok `articles` z `heading: "Nasze porady"` daje pozycję `{ key: "<id>:h", text: "Nasze porady", level: 2 }`, a bez nagłówka nie daje żadnej.

- [ ] **Step 2:** `npx vitest run app/_lib/__tests__/blocks.test.ts app/_lib/__tests__/page-toc.test.ts` → FAIL (brak typu `articles`).
- [ ] **Step 3: Implementacja.** Dodaj `"articles"` na końcu `CONTENT_BLOCK_TYPES`, wpis w `CONTENT_BLOCK_DEFS` (nazwa i opis z Global Constraints, `defaultContent: () => ({ heading: "", items: [] })`), stałą `MAX_EXCERPT = 300` obok pozostałych limitów. Lokalizacja: `pickLoc` dla `title`/`excerpt`, `s()` dla `image_url`/`href`, odrzuć kafelek bez tytułu, bez linku albo z linkiem, który nie przechodzi `isSafeHref`. Walidacja: kafelek całkiem pusty (wszystkie pola puste po `trim`) pomijany; numer w błędzie = pozycja w liście wejściowej liczona od 1; tytuł `locPair(..., MAX_SHORT)`, opis `locPair(..., MAX_EXCERPT)` (zwykły tekst, `cleanStr`, nie `cleanRich`); błąd limitu `Maksymalnie ${MAX_ITEMS} kafelków`. W `page-toc.ts` dopisz `case "articles"` do grupy zwracającej `{ heading: block.content.heading, body: null }`.
- [ ] **Step 4:** ten sam `vitest run` → PASS; `npx tsc --noEmit` pokaże miejsca z wyczerpującym `switch` (np. `ContentBlock.tsx`) — w tym tasku dopuszczalny jedynie błąd w `ContentBlock.tsx`, który zamyka Task 2.
- [ ] **Step 5: Commit** `feat(bloki): typ „Kafelki artykułów” — rejestr, lokalizacja, walidacja`.

---

### Task 2: Wyświetlanie kafelków

**Files:**
- Create: `app/_components/blocks/ArticlesBlock.tsx`
- Modify: `app/_components/blocks/ContentBlock.tsx` (case `articles`)
- Modify: `app/_lib/dictionaries/pl.ts` (typ i wartość `common.readMore: "Czytaj dalej"`), `app/_lib/dictionaries/de.ts` (`common.readMore: "Weiterlesen"`)
- Test: `app/_lib/__tests__/articles-block.test.ts`

**Interfaces:**
- Consumes: `LocalizedArticlesContent`, `ArticleTile` (Task 1); `localizeHref(href, locale)` z `app/_lib/i18n.ts`; `getDictionary(locale)`.
- Produces: `export default function ArticlesBlock({ content, locale, headingId }: { content: LocalizedArticlesContent; locale: Locale; headingId?: string | null })`

- [ ] **Step 1: Test (czerwony)** przez `renderToStaticMarkup` (wzorzec `toc-block.test.ts`), z `vi.mock("next/image", () => ({ default: (p: { src: string; alt: string }) => createElement("img", { src: p.src, alt: p.alt }) }))`:
  - 2 kafelki → 2 elementy `<a`, nagłówek `<h2 id="nasze-porady">Nasze porady</h2>` przy `headingId: "nasze-porady"`;
  - `locale: "de"`, `href: "/a"` → `href="/de/a"`; `href: "https://zew.pl/b"` → `href="https://zew.pl/b"` i `rel="noopener noreferrer"`;
  - opis `"Wymiary < 2 m & więcej"` → w HTML `Wymiary &lt; 2 m &amp; więcej`;
  - kafelek bez zdjęcia → brak `<img`, jest element z klasą `bg-[var(--border)]`;
  - `"Czytaj dalej"` (PL) i `"Weiterlesen"` (DE) w HTML;
  - `items: []` → pusty string.
- [ ] **Step 2:** `npx vitest run app/_lib/__tests__/articles-block.test.ts` → FAIL.
- [ ] **Step 3: Implementacja.** Komponent serwerowy (bez `"use client"`). `<section className="max-w-7xl mx-auto px-6 py-24">`, nagłówek jak w `ReviewsBlock` (wyśrodkowany `h2` z `id={headingId ?? undefined}`). Kafelek: `<a>` obejmujący całą kartę (`href={localizeHref(href, locale)}`, `rel` tylko dla linków nie zaczynających się od `/`), karta w stylu kart opinii (`bg-[var(--card-bg)] border border-[var(--border)] rounded-2xl overflow-hidden`, hover: obramowanie `--color-gold`), zdjęcie `next/image` `fill` w kontenerze `relative aspect-[4/3]`, `sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"`, `alt` = tytuł; tytuł `font-display text-xl font-bold`, opis `text-[var(--muted)] line-clamp-3`, na dole `{t.common.readMore} →` w kolorze `--color-gold`. W `ContentBlock` dodaj `case "articles": return <ArticlesBlock content={block.content} locale={locale} headingId={anchors.heading} />`.
- [ ] **Step 4:** `vitest run` jak wyżej → PASS; `npx tsc --noEmit` czysty.
- [ ] **Step 5: Commit** `feat(bloki): wyświetlanie kafelków artykułów`.

---

### Task 3: Formularz w panelu

**Files:**
- Create: `app/admin/strona-glowna/ArticlesForm.tsx`
- Modify: `app/admin/podstrony/[id]/PageEditor.tsx` (obok `TocForm`, ok. linii 272), `app/admin/strona-glowna/BlocksEditor.tsx` (obok `TocForm`, ok. linii 356, z warunkiem `contentMeta &&`)
- Test: `e2e/kafelki-artykulow-panel.spec.ts`

**Interfaces:**
- Consumes: `BlockFormProps`, `Field`, `inputCls`, `SaveButton`, `cs` (jak w `BlockForms.tsx`/`TocForm.tsx`), `useImageUpload` z `app/admin/produkty/[id]/useImageUpload`, `updateContentBlock(id, content)`.
- Produces: `export function ArticlesForm({ block, onResult }: BlockFormProps)`

- [ ] **Step 1:** Formularz na wzór `ReviewsForm`: pola `Nagłówek (opcjonalnie)` / `Nagłówek (DE)`; dla każdego kafelka ramka z polami `Tytuł` (required) / `Tytuł (DE)`, `Krótki opis` / `Krótki opis (DE)` (textarea, `maxLength={300}`, `rows={3}`), `Link do artykułu` (required, placeholder `np. /jak-wybrac-naroznik-do-salonu`), `Zdjęcie` (podgląd + „Wybierz zdjęcie”/„Zmień zdjęcie”/„Usuń zdjęcie” + przeciąganie, jak w `BannerForm`). Upload w podkomponencie per kafelek (hook nie może być w pętli). Przyciski z `aria-label`: `Przesuń kafelek ${n} wyżej`, `Przesuń kafelek ${n} niżej` (wyłączone na krańcach), `Usuń kafelek ${n}`; pod listą `+ Dodaj kafelek`. Zapis: `updateContentBlock(block.id, { heading, heading_de, items })` z polami kafelka `title, title_de, excerpt, excerpt_de, image_url, href`.
- [ ] **Step 2:** Podepnij `ArticlesForm` dla `block_type === "articles"` w obu edytorach.
- [ ] **Step 3: e2e (tylko odczyt)** — kopia `e2e/spis-tresci-panel.spec.ts` sprawdzająca w oknie „Dodaj sekcję” tekst `Kafelki artykułów` i opis z Global Constraints, zamknięcie bez dodawania.
- [ ] **Step 4:** `npx tsc --noEmit` i `npx eslint app/admin/strona-glowna/ArticlesForm.tsx` czyste; `npm run build`, `npm start`, potem `E2E_BASE_URL=http://localhost:3000 npx playwright test e2e/kafelki-artykulow-panel.spec.ts --no-deps` (sesja jak w pamięci: ciasteczka `sb-*` przepisane na localhost) → 1 passed.
- [ ] **Step 5: Commit** `feat(panel): formularz bloku „Kafelki artykułów”`.

---

### Task 4: Sprawdzenie i wdrożenie

- [ ] **Step 1:** `npx vitest run` (całość), `npm run lint`, `npx tsc --noEmit`, `npm run build` — wszystko zielone.
- [ ] **Step 2:** Recenzja całej gałęzi.
- [ ] **Step 3 (za zgodą, zapis na produkcji):** próba na szkicu podstrony niewidocznym dla klientów: dodać blok, 3 kafelki (wewnętrzny link, zewnętrzny, bez zdjęcia), zrzut na 1440 px i 390 px, potem usunąć szkic.
- [ ] **Step 4 (za zgodą):** PR do `main` i merge (= wdrożenie), sprawdzenie statusu Vercela.

## STAN WYKONANIA

Stan na 2026-12-21, gałąź `feat/kafelki-artykulow` (subagent-driven).

- **Task 1** — `3850199`, recenzja czysta.
- **Task 2** — `4f1d106`, recenzja czysta.
- **Task 3** — `6f364f4` + poprawka `648cc91` (zdjęcie wgrywane w trakcie przesuwania trafiało do sąsiedniego kafelka; teraz kafelek po stałym kluczu).
- **Recenzja końcowa** — „gotowe po poprawkach”; jedna tura poprawek `fdc85a1`: widoczny „Kafelek N” w panelu (błędy serwera podają numer), ostrzeżenie o niezapisanych zmianach po przesunięciu/usunięciu/dodaniu/wgraniu zdjęcia, `alt=""`, tytuły kafelków `h2` bez nagłówka bloku, `sizes` z limitem 400px, podpowiedź „Na stronie widać ok. 3 linijki.”, strzałka `aria-hidden`, testy dociśnięte. Ponowna recenzja czysta.
- **Task 4 krok 1** — vitest 152 pliki / 2253 testy, `tsc` czysty, lint 0 błędów (4 stare ostrzeżenia), `npm run build` OK. e2e `kafelki-artykulow-panel.spec.ts` na lokalnym buildzie 1/1 (przed `fdc85a1`, który nie dotyka okna dodawania).

**Decyzje (rulings):**
- R1: test nagłówka w Task 2 przez regex zamiast dokładnego stringu — plan wymagał i klas, i gołego `<h2>`.
- R2: wykonawcy i recenzenci na Sonnecie (Haiku psuje polskie cudzysłowy w plikach CRLF).
- R3: do tury poprawek po recenzji końcowej weszły też drobne uwagi (2–9), bo dotyczą tych samych plików i właścicielki.
- R4: linki kafelków to zwykłe `<a>`, nie `next/link` — bez prefetchu do 20 podstron na każdym wejściu na `/blog` (historia limitu transferu Supabase). Koszt: pełne przeładowanie przy kliknięciu.

**Niesprawdzone na żywo:** formularz w panelu w działaniu (dodawanie, przesuwanie, wgrywanie zdjęć, zapis) i wygląd siatki na prawdziwych danych — wymaga zapisu w bazie (próba na szkicu podstrony, Task 4 krok 3, za zgodą).

**Follow-upy (świadomie odłożone):**
- `isSafeHref` przepuszcza `//host` (wszystkie bloki); `localizeBlock` nie sprawdza `image_url` przy odczycie — lokalny `/x.jpg?query` wpisany SQL-em wywali `next/image` na produkcji.
- Wspólny komponent wgrywania zdjęcia dla `BannerForm` i kafelków (dziś prawie kopia).
- Ostrzeżenie o niezapisanych zmianach przy przesuwaniu/wgrywaniu brakuje też w innych formularzach bloków (`ReviewsForm`, `BannerForm`).
- Brak podpowiedzi, czemu „+ Dodaj kafelek” jest wyłączony przy 20.
- Przebudowa `/blog` (4 banery → kafelki) — praca właścicielki albo zapis na produkcji za osobną zgodą.
