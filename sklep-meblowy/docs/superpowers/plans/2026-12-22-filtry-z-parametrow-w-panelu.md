# Filtry z parametrów produktu — wybór w panelu: plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin sam wybiera w `/admin/filtry`, które parametry produktu są filtrami na `/sklep` i w jakiej kolejności. Dziś decyduje o tym stała w kodzie.

**Architecture:**
- Lista trafia do nowej kolumny `store_settings.filterable_feature_keys text[]` (migracja 89, wartość startowa to obecne 5 kluczy).
- Sklep czyta ją w tym samym wpisie cache co facety (`getFacetSource`).
- Panel zapisuje ją server action i czyści cache facetów.
- Logika (normalizacja, walidacja, zbieranie facetów, statystyki) to czyste funkcje w `app/_lib/feature-filter.ts`.

**Tech Stack:** Next.js 16 (App Router, server actions), Supabase (PostgREST), TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-filtry-z-parametrow-w-panelu-design.md`

## Global Constraints

- **Ścieżki:** katalog aplikacji to `sklep-meblowy/` (korzeń gita jest piętro wyżej). Wszystkie ścieżki w planie są względem katalogu aplikacji.
- **Pliki:** robocze mają CRLF, a index LF. Edytuj narzędziami Edit/Write, bez `sed -i`. Po commicie sprawdź `git ls-files --eol <plik>` = `i/lf` i brak BOM.
- **Baza wspólna z produkcją:** testy nigdy nie zapisują do bazy. Playwright bez `E2E_BASE_URL` celuje w PRODUKCJĘ, więc e2e uruchamiaj tylko z `E2E_BASE_URL=http://localhost:3000` na `npm run build && npm start` i z `--no-deps`.
- **Migracja 89:** stosuje się ręcznie na produkcji, wyłącznie za zgodą Mikołaja i PRZED wdrożeniem kodu. Robi to kontroler, nigdy podagent.
- **Limity:** najwyżej **30** filtrów (`MAX_FILTERABLE_FEATURE_KEYS = 30`). Nazwa klucza jest przycinana i obcinana do **100** znaków. Dopasowanie kluczy bez rozróżniania wielkości liter, po `trim`, przez `normalizeOptionName`.
- **Ostrzeżenie „⚠ długa lista”:** gdy parametr ma więcej niż **15** różnych wartości.
- **Kolejność startowa** (migracja i `DEFAULT_FILTERABLE_FEATURE_KEYS`): `Powierzchnia spania`, `Pojemnik na pościel`, `Tył mebla tapicerowany`, `Wysokość nóżek`, `Producent`.
- **Bez zmian:** filtry z opcji wariantów, `productMatchesFeatureFilters`, `parseFeatureFilterParams` i `localizeFeatureFacets`.
- **DE:** `/de` jest zamrożone, a etykiety DE nadal pochodzą z `FEATURE_KEY_DE`.
- **Panel tylko po polsku.** Teksty w UI dokładnie jak w zadaniach, z polskimi cudzysłowami „”.
- **Błąd odczytu bazy:** loader w `unstable_cache` RZUCA, a zapas daje `withFallback` (zasada z `app/_lib/cache-fallback.ts`). Nigdy nie cache'ować wartości awaryjnej.

## Review Focus

1. **Wartość w bazie jest pusta, `null` albo nie jest tablicą** (np. po ręcznym SQL). Sklep pokazuje 5 filtrów domyślnych zamiast się wysypać. Test: `resolveFilterableKeys` w Task 1.
2. **Admin próbuje zapisać pustą listę.** Dostaje komunikat zamiast cichego powrotu do domyślnych. Test: `validateFilterableKeys` w Task 1.
3. **Zapisany klucz różni się wielkością liter albo spacją od kluczy w produktach** („producent ” zamiast „Producent”). Filtr i tak łapie produkty, a sekcja ma pisownię z listy. Test: `collectFeatureFacets` w Task 1.
4. **Odczyt `store_settings` zawiedzie.** `/sklep` renderuje się bez filtrów tylko dla tego żądania, a awaryjny wynik nie zostaje w cache. Test: przypadek w `cache-bledy-bazy.test.ts` w Task 2.
5. **Wybrany klucz nie ma żadnego produktu, albo ten sam klucz występuje w innej pisowni.**
   - Klucz bez produktów zostaje na liście „Pokazywane w sklepie” z „0 prod.” i nie znika po zapisie.
   - Nie da się go dodać drugi raz z „Pozostałych” w innej pisowni.
   - Logika jest w komponencie (bez testów komponentów w repo): sprawdza recenzent w Task 3, a Task 4 sprawdza ekran na buildzie.

---

### Task 1: Logika listy filtrów i migracja 89

**Files:**
- Modify: `app/_lib/feature-filter.ts`
- Create: `supabase/migrations/89_store_settings_filterable_feature_keys.sql`
- Test: `app/_lib/__tests__/feature-filter.test.ts`

**Interfaces:**
- Produces (eksport z `app/_lib/feature-filter.ts`):
  - `DEFAULT_FILTERABLE_FEATURE_KEYS: readonly string[]`, czyli dotychczasowa stała `FILTERABLE_FEATURE_KEYS` pod nową nazwą. Starej nazwy nie zostawiać.
  - `MAX_FILTERABLE_FEATURE_KEYS = 30`
  - `collectFeatureFacets(rows: { features: unknown }[], keys: readonly string[]): FeatureFacetGroup[]`, z nowym drugim parametrem.
  - `normalizeFilterableKeys(raw: unknown): string[]`:
    - przycina spacje i obcina do 100 znaków;
    - odrzuca puste pozycje i wartości niebędące stringiem;
    - usuwa duplikaty po `normalizeOptionName` (wygrywa pierwsza pisownia);
    - zwraca najwyżej 30 pozycji;
    - dla wartości niebędącej tablicą zwraca `[]`.
  - `resolveFilterableKeys(raw: unknown): string[]` zwraca `normalizeFilterableKeys(raw)`, a gdy wynik jest pusty, kopię `DEFAULT_FILTERABLE_FEATURE_KEYS`.
  - `validateFilterableKeys(raw: unknown): { ok: true; keys: string[] } | { ok: false; error: string }`. Sprawdza po usunięciu duplikatów, ale PRZED ucięciem do 30.
  - `type FeatureKeyStat = { key: string; products: number; values: number }`
  - `collectFeatureKeyStats(rows: { features: unknown }[]): FeatureKeyStat[]`:
    - klucze grupowane po `normalizeOptionName`, wygrywa pierwsza pisownia;
    - `products` liczy wiersz raz, nawet gdy klucz powtarza się w produkcie;
    - `values` liczy różne wartości po `trim().toLowerCase()`;
    - sortowanie malejąco po `products`, przy remisie `localeCompare(…, "pl")`;
    - pomija śmieci tak jak `featureEntries`.

- [ ] **Step 1: Napisz testy (najpierw czerwone)**

W `feature-filter.test.ts`:
- Istniejące wywołania `collectFeatureFacets(rows(...))` przestaw na `collectFeatureFacets(rows(...), DEFAULT_FILTERABLE_FEATURE_KEYS)`.
- W nazwie pierwszego testu zamień „FILTERABLE_FEATURE_KEYS” na „DEFAULT_FILTERABLE_FEATURE_KEYS”.
- Dopisz:

```ts
describe("collectFeatureFacets z listą kluczy", () => {
  it("kolejność grup = kolejność listy, nieznane klucze odpadają, pisownia z listy", () => {
    const out = collectFeatureFacets(
      rows(
        [{ key: "Kolor", value: "Szary" }],
        [{ key: "producent ", value: "Meble Kowalski" }],
        [{ key: "Wysokość nóżek", value: "15 cm" }]
      ),
      ["Producent", "Kolor"]
    );
    expect(out.map((g) => g.name)).toEqual(["Producent", "Kolor"]);
    expect(out[0]).toEqual({ slug: "producent", name: "Producent", values: ["Meble Kowalski"] });
  });
  it("pusta lista kluczy → brak grup", () => {
    expect(collectFeatureFacets(rows([{ key: "Kolor", value: "Szary" }]), [])).toEqual([]);
  });
});

describe("normalizeFilterableKeys", () => {
  it("trim, puste i nie-stringi odpadają, dedupe bez wielkości liter (pierwsza pisownia)", () => {
    expect(normalizeFilterableKeys([" Producent ", "producent", "", 5, "Kolor"])).toEqual(["Producent", "Kolor"]);
  });
  it("nie-tablica → []", () => {
    expect(normalizeFilterableKeys(null)).toEqual([]);
    expect(normalizeFilterableKeys("Kolor")).toEqual([]);
  });
  it("najwyżej 30 pozycji, nazwa obcięta do 100 znaków", () => {
    expect(normalizeFilterableKeys(Array.from({ length: 40 }, (_, i) => `K${i}`))).toHaveLength(30);
    expect(normalizeFilterableKeys(["x".repeat(150)])[0]).toHaveLength(100);
  });
});

describe("resolveFilterableKeys", () => {
  it("null / [] / śmieci → domyślne 5 kluczy", () => {
    for (const raw of [null, [], "x", [""]]) {
      expect(resolveFilterableKeys(raw)).toEqual([...DEFAULT_FILTERABLE_FEATURE_KEYS]);
    }
  });
  it("poprawna lista → ta lista", () => {
    expect(resolveFilterableKeys(["Kolor"])).toEqual(["Kolor"]);
  });
});

describe("validateFilterableKeys", () => {
  it("pusta lista → błąd", () => {
    for (const raw of [[], ["", "  "], null]) {
      expect(validateFilterableKeys(raw)).toEqual({ ok: false, error: "Wybierz przynajmniej jeden parametr jako filtr" });
    }
  });
  it("ponad 30 różnych → błąd (nie cicha obcinka)", () => {
    expect(validateFilterableKeys(Array.from({ length: 31 }, (_, i) => `K${i}`))).toEqual({ ok: false, error: "Maksymalnie 30 filtrów" });
  });
  it("poprawna → znormalizowana lista", () => {
    expect(validateFilterableKeys(["Kolor", "kolor", " Producent "])).toEqual({ ok: true, keys: ["Kolor", "Producent"] });
  });
});

describe("collectFeatureKeyStats", () => {
  it("liczy produkty (raz na wiersz) i różne wartości, sortuje malejąco po produktach", () => {
    expect(
      collectFeatureKeyStats(
        rows(
          [{ key: "Producent", value: "A" }, { key: "Kolor", value: "Szary" }],
          [{ key: "producent", value: "a" }, { key: "Producent", value: "B" }],
          null
        )
      )
    ).toEqual([
      { key: "Producent", products: 2, values: 2 },
      { key: "Kolor", products: 1, values: 1 },
    ]);
  });
});
```

- [ ] **Step 2: Uruchom i potwierdź, że testy padają**

Run: `npx vitest run app/_lib/__tests__/feature-filter.test.ts`
Expected: FAIL, bo nowe eksporty nie istnieją.

- [ ] **Step 3: Zaimplementuj eksporty z Interfaces w `app/_lib/feature-filter.ts`**

- Zaktualizuj komentarz nad stałą: lista jest teraz w bazie, a stała to zapas i wartość startowa migracji 89.
- `collectFeatureFacets` buduje mapę `byNorm` z parametru `keys` zamiast ze stałej.

- [ ] **Step 4: Utwórz migrację `supabase/migrations/89_store_settings_filterable_feature_keys.sql`**

```sql
-- Migracja 89: parametry produktu pokazywane jako filtry na /sklep (2026-12-22).
-- Kolejność w tablicy = kolejność sekcji filtrów. Edycja w /admin/filtry.
-- Start = dotychczasowa stała w kodzie, więc po wdrożeniu sklep wygląda tak samo.
-- store_settings: publiczny odczyt, zapis tylko service role (migracja 33) — bez nowych polityk.
alter table public.store_settings
  add column if not exists filterable_feature_keys text[] not null
  default array['Powierzchnia spania','Pojemnik na pościel','Tył mebla tapicerowany','Wysokość nóżek','Producent']::text[];
```

- [ ] **Step 5: Uruchom testy pliku, a potem `npx tsc --noEmit`**

Expected:
- testy pliku: PASS;
- `tsc`: przejdzie jedynie, gdy nie ma innych wywołań `collectFeatureFacets`. Jedyne inne wywołanie jest w `app/_lib/products.ts`. Dostosuj je minimalnie, przekazując `DEFAULT_FILTERABLE_FEATURE_KEYS`, a pełna zmiana należy do Task 2.

- [ ] **Step 6: Commit**

```bash
git add app/_lib/feature-filter.ts app/_lib/__tests__/feature-filter.test.ts supabase/migrations/89_store_settings_filterable_feature_keys.sql app/_lib/products.ts
git commit -m "feat(filtry): lista filtrów z parametrów jako dane + migracja 89"
```

### Task 2: Sklep czyta listę filtrów z bazy

**Files:**
- Modify: `app/_lib/products.ts` (`facetsFromRows`, `getFacetSource`, `getFilterFacets`, ok. linie 640–690)
- Test: `app/_lib/__tests__/cache-bledy-bazy.test.ts`

**Interfaces:**
- Consumes: `resolveFilterableKeys`, `DEFAULT_FILTERABLE_FEATURE_KEYS` i `collectFeatureFacets(rows, keys)` z Task 1.
- Produces: `getFilterFacets(locale)` ma bez zmian podpis i kształt wyniku.

- [ ] **Step 1: Napisz test (najpierw czerwony)**

W `cache-bledy-bazy.test.ts`:
- W istniejącym przypadku „filtry sklepu” dopisz do `tabele`: `store_settings: [{ filterable_feature_keys: ["Powierzchnia spania"] }]`.
- Dodaj nowy przypadek do `przypadki`:

```ts
{
  nazwa: "filtry sklepu — lista filtrów z ustawień",
  zapas: { options: [], dimensions: { width: null, depth: null, height: null }, features: [] },
  tabele: {
    products: [{ ...produkt, features: [{ key: "Kolor", value: "Szary" }] }],
    store_settings: [{ filterable_feature_keys: ["Kolor"] }],
  },
  awaria: ["store_settings"],
  wywolaj: () => getFilterFacets("pl"),
},
```

„Kolor” nie należy do listy domyślnej. Zdrowy wynik zawiera więc grupę „Kolor” tylko wtedy, gdy sklep naprawdę czyta listę z bazy.

- [ ] **Step 2: Uruchom i potwierdź, że test pada**

Run: `npx vitest run app/_lib/__tests__/cache-bledy-bazy.test.ts`
Expected: FAIL w nowym przypadku, bo zdrowy wynik nie ma grupy „Kolor”, więc wynik w awarii równa się zdrowemu.

- [ ] **Step 3: Zaimplementuj w `app/_lib/products.ts`**

- `facetsFromRows(rows, keys: readonly string[])` przekazuje `keys` do `collectFeatureFacets`.
- `getFacetSource` pobiera równolegle (`Promise.all`) produkty i `anon.from("store_settings").select("filterable_feature_keys").eq("id", true).single()`. Błąd któregokolwiek zapytania → `throw`. Lista = `resolveFilterableKeys(data.filterable_feature_keys)`.
- Klucz cache zmień z `"facet-source-v3"` na `"facet-source-v4"`.
- Zapas w `getFilterFacets`: `facetsFromRows([], DEFAULT_FILTERABLE_FEATURE_KEYS)`.
- Zaktualizuj komentarz nad `getFacetSource`: lista filtrów z `store_settings`, w tym samym wpisie cache, czyszczonym przez `invalidateFacetsCache`.

- [ ] **Step 4: Uruchom pełny Vitest i `npx tsc --noEmit`**

Expected: wszystko PASS.

- [ ] **Step 5: Commit**

```bash
git add app/_lib/products.ts app/_lib/__tests__/cache-bledy-bazy.test.ts
git commit -m "feat(sklep): filtry z parametrów według listy w ustawieniach sklepu"
```

### Task 3: Ekran „Filtry w sklepie” w panelu

**Files:**
- Create: `app/admin/filtry/page.tsx` (serwer)
- Create: `app/admin/filtry/actions.ts` (`"use server"`)
- Create: `app/admin/filtry/FiltersEditor.tsx` (`"use client"`)
- Modify: `app/admin/AdminShell.tsx` (pozycja menu i ikona)
- Test: `e2e/filtry-panel.spec.ts` (tylko czyta)

**Interfaces:**
- Consumes: `resolveFilterableKeys`, `validateFilterableKeys`, `collectFeatureKeyStats`, `FeatureKeyStat` i `MAX_FILTERABLE_FEATURE_KEYS` z Task 1; `invalidateFacetsCache` z `app/_lib/products.ts`; `requireAdmin` z `app/_lib/admin`; `createAdminClient` z `app/_lib/supabase/server`; `ActionResult` z `app/_lib/types`.
- Produces: `updateFilterableFeatureKeys(keys: string[]): Promise<ActionResult>`.

- [ ] **Step 1: Server action `app/admin/filtry/actions.ts`**

Wzorzec: `app/admin/ustawienia/actions.ts`.
- Kolejność: `requireAdmin()` → `validateFilterableKeys(keys)` (przy błędzie zwróć `{ ok: false, error }`) → `createAdminClient()`.
- Zapis: `.from("store_settings").update({ filterable_feature_keys, updated_at } as never).eq("id", true)`. Błąd → `{ ok: false, error: error.message }`.
- Po zapisie: `invalidateFacetsCache()`, `revalidatePath("/admin/filtry")`, potem `{ ok: true, message: "Zapisano filtry" }`.

- [ ] **Step 2: Strona `app/admin/filtry/page.tsx`**

- `export const metadata = { title: "Filtry w sklepie" }`.
- `requireAdmin()`, potem przez `createAdminClient()` równolegle:
  - `store_settings` (`filterable_feature_keys`, `.eq("id", true).single()`);
  - `products` (`features`, wszystkie produkty, także ukryte).
- Błąd któregokolwiek zapytania → `throw new Error(...)`. Panel pokazuje wtedy stronę błędu i nie podsuwa domyślnych, które zapis nadpisałby w bazie.
- Do `<FiltersEditor initialKeys={resolveFilterableKeys(...)} stats={collectFeatureKeyStats(rows)} />`.

- [ ] **Step 3: Komponent `app/admin/filtry/FiltersEditor.tsx`**

Props: `{ initialKeys: string[]; stats: FeatureKeyStat[] }`. Stan to lista wybranych kluczy. Styl jak `app/admin/ustawienia/SettingsForm.tsx` (karta, przycisk navy, komunikat z `data-toast-type`).

Teksty, dokładnie:
- nagłówek `h1`: „Filtry w sklepie”;
- pod nim: „Parametry produktu pokazywane jako filtry na liście sklepu.”;
- nagłówki sekcji: „Pokazywane w sklepie (w tej kolejności)” i „Pozostałe parametry z produktów”;
- wiersz: nazwa i „{n} prod. · {m} wartości” („wartość”, gdy m = 1).

Lista wybranych:
- numer pozycji;
- statystyka dopasowana po `normalizeOptionName` (gdy brak, „0 prod. · 0 wartości”);
- przyciski „↑”, „↓”, „Usuń” z `aria-label` odpowiednio „Przesuń „{nazwa}” wyżej”, „Przesuń „{nazwa}” niżej”, „Usuń „{nazwa}” z filtrów”;
- „↑” wyłączony na pierwszej pozycji, „↓” na ostatniej.

Pozostałe:
- `stats` bez kluczy już wybranych (porównanie po `normalizeOptionName`), w kolejności `stats`;
- przycisk „+ Dodaj” z `aria-label` „Dodaj „{nazwa}” do filtrów”, wyłączony przy 30 wybranych;
- dodanie dopisuje klucz na koniec listy wybranych;
- gdy `values > 15`, przy wierszu „⚠ długa lista” z `title` „Ponad 15 różnych wartości — filtr będzie długą listą”;
- pusta lista: „Wszystkie parametry z produktów są już filtrami.”

Zapis:
- przycisk „Zapisz filtry” (w trakcie „Zapisuję...”) z `data-guard-save`;
- woła `updateFilterableFeatureKeys(lista)` w `useTransition` i pokazuje `message` albo `error`.

Niezapisane zmiany:
- kontener ma `data-guard-section`;
- po przesunięciu, usunięciu i dodaniu wyślij na nim `new Event("input", { bubbles: true })`, wzorzec `markDirty` z `app/admin/strona-glowna/ArticlesForm.tsx`.

- [ ] **Step 4: Menu w `app/admin/AdminShell.tsx`**

- Za pozycją „Kategorie” dodaj `{ href: "/admin/filtry", label: "Filtry", icon: FiltersIcon }`.
- `FiltersIcon` zbuduj jak `CategoriesIcon` (svg 16×16, stroke), lejek: `<path d="M3 4h18l-7 8v6l-4 2v-8L3 4z" />`.

- [ ] **Step 5: e2e tylko czytający `e2e/filtry-panel.spec.ts`**

Nagłówek z komentarzem jak w `e2e/kafelki-artykulow-panel.spec.ts`: tylko czyta, baza wspólna z produkcją, `E2E_BASE_URL` na buildzie. Test:

```ts
test("ekran „Filtry w sklepie” pokazuje obie listy ze statystykami", async ({ page }) => {
  await page.goto("/admin/filtry");
  await expect(page.getByRole("heading", { name: "Filtry w sklepie", level: 1 })).toBeVisible();
  await expect(page.getByText("Pokazywane w sklepie (w tej kolejności)")).toBeVisible();
  await expect(page.getByText("Pozostałe parametry z produktów")).toBeVisible();
  await expect(page.getByRole("button", { name: "Usuń „Powierzchnia spania” z filtrów" })).toBeVisible();
  await expect(page.getByText(/\d+ prod\. · \d+ warto(ść|ści)/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Filtry", exact: true })).toBeVisible();
});
```

Test NIE klika „Zapisz filtry”. Uruchamia go Task 4, po migracji.

- [ ] **Step 6: `npx tsc --noEmit` i `npx eslint app/admin/filtry app/admin/AdminShell.tsx`**

Expected: czysto.

- [ ] **Step 7: Commit**

```bash
git add app/admin/filtry e2e/filtry-panel.spec.ts app/admin/AdminShell.tsx
git commit -m "feat(panel): ekran „Filtry w sklepie” — wybór parametrów jako filtrów"
```

### Task 4: Migracja na produkcji, sprawdzenie i wdrożenie (kontroler)

- [ ] **Step 1: Za zgodą Mikołaja zastosuj migrację 89 na produkcji**
  - Management API: token z `.mcp.json`, przepis z notatek o migracjach 84–88.
  - Dopisz wiersz do `supabase_migrations.schema_migrations` (`version` = `89`, nazwa pliku).
  - Sprawdź: `select filterable_feature_keys from public.store_settings` zwraca 5 kluczy w kolejności startowej.
- [ ] **Step 2: Zbuduj lokalnie i sprawdź**
  - `npm run build && npm start`.
  - Sekcje filtrów na `http://localhost:3000/sklep` mają te same nazwy i kolejność co na `https://www.mollien.pl/sklep`.
  - `E2E_BASE_URL=http://localhost:3000 npx playwright test e2e/filtry-panel.spec.ts --no-deps` przechodzi.
  - Zrzut ekranu `/admin/filtry` do oceny wyglądu.
- [ ] **Step 3: Pełny Vitest, `tsc` i lint na końcowym stanie gałęzi, potem recenzja całości**
- [ ] **Step 4: Za zgodą Mikołaja PR i merge (wdrożenie na Vercel), potem sprawdzenie**
  - Status wdrożenia: success.
  - `/sklep` i `/admin/filtry` odpowiadają 200.
- [ ] **Step 5: Uzupełnij STAN WYKONANIA**

## STAN WYKONANIA

Stan na 2026-12-22. Wykonanie metodą subagent-driven: wykonawcy i recenzenci na Sonnecie, recenzja całości na Opusie.

### Zrobione

| Zadanie | Commit | Recenzja |
|---|---|---|
| Task 1: logika i plik migracji 89 | `e305a4e` | czysta |
| Task 2: sklep czyta listę z bazy | `5adba3b` | czysta |
| Task 3: ekran `/admin/filtry` | `94f3ff2` | czysta |
| Poprawki po recenzji całości | `1c1478e` | ponowna recenzja: wszystkie poprawki przyjęte |

Wynik: Vitest 2274 testy zielone, `tsc` i eslint czyste.

Poprawki po recenzji całości:
- **F1:** klucze deduplikowane po slugu z URL (`optionParamSlug`), a klucze z pustym slugiem odpadają. „Wysokość nóżek” i „Wysokosc nozek” nie dają już dwóch sekcji filtra.
- **F2:** parametr `cecha_*` z usuniętego filtra pokazuje się w sklepie jako znacznik z krzyżykiem i liczy się do „Wyczyść (n)”. Logika siedzi w helperze `hiddenFeatureParams`.
- **F3:** zapis wywołuje `updateTag(FACETS_CACHE_TAG)`, więc sklep pokazuje nowe filtry od razu, bez starej wersji przy pierwszym wejściu.
- **F4:** „⚠ długa lista” pojawia się też przy wybranych parametrach.
- **F5:** `.order("id")` w zapytaniu strony.
- **F6:** test e2e nie zakłada konkretnego klucza.
- **F7:** dwa dodatkowe testy.

### Task 4: NIEZROBIONY

Czeka na Mikołaja:
- token Supabase w `.mcp.json` wygasł (401), potrzebny jest nowy;
- potrzebna zgoda na migrację 89 na produkcji.

Kolejność jest obowiązkowa:
1. migracja 89 na produkcji;
2. sprawdzenie w bazie, że kolumna zwraca 5 kluczy;
3. build i e2e lokalnie;
4. push, PR i merge.

Kod bez kolumny w bazie powoduje, że `/sklep` traci wszystkie filtry i za każdym razem skanuje produkty bez cache. Podgląd na Vercelu też korzysta z bazy produkcyjnej.

### Decyzje wykonawcze

- **Zapis pustej listy jest blokowany** komunikatem „Wybierz przynajmniej jeden parametr jako filtr”. Pusta lista w bazie oznacza 5 filtrów domyślnych.
- **Stare linki z usuniętym filtrem obsługuje klient** (F2, opcja A): znacznik w FilterBar, bez dodatkowego zapytania po stronie serwera.
- **Grupowanie zostaje bez zmian:** `collectFeatureFacets` i `collectFeatureKeyStats` nadal grupują bez rozróżniania wielkości liter, a nie po slugu, żeby wygląd sklepu się nie zmienił.

### Zostawione celowo (follow-upy)

- Zapis w `FiltersEditor` nie ma `try/catch`, tak jak w pozostałych edytorach panelu. Jeśli poprawiać, to w całym panelu.
- `.single()` przy braku wiersza `store_settings` rzuca błąd, więc w sklepie nie ma filtrów. Wiersz zakłada migracja 33.
- Przyciski są aktywne w trakcie zapisu. Ochrona przed niezapisanymi zmianami działa poprawnie.
- Pusta lista wybranych pokazuje się bez podpowiedzi. Zapis i tak zgłasza błąd.
- Nieaktualne parametry `opcja_*` po odznaczeniu „Filtr w sklepie” mają ten sam problem co F2. To poza zakresem.

### Niesprawdzone na żywo

- ekran `/admin/filtry` z prawdziwymi danymi;
- zapis listy;
- odświeżenie sklepu po zapisie.
