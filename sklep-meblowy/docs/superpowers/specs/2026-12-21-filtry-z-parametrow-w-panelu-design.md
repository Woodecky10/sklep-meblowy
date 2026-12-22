# Filtry z parametrów produktu — wybór w panelu (projekt)

Data: 2026-12-21 · Status: **zaakceptowany przez Mikołaja (2026-12-21)** · Rozmiar: mała zmiana (krótki projekt)

## Po co

Dziś parametry produktu (`products.features`, sekcja „Specyfikacja”), które są
filtrami na `/sklep`, to stała lista w kodzie: `FILTERABLE_FEATURE_KEYS` w
`app/_lib/feature-filter.ts`. Ma 5 pozycji: Powierzchnia spania, Pojemnik na pościel,
Tył mebla tapicerowany, Wysokość nóżek i Producent. Producent doszedł w PR #221 na
prośbę właścicielki. Każdy nowy filtr wymaga programisty i wdrożenia. Mikołaj chce,
żeby admin sam wybierał w panelu, które parametry są filtrami i w jakiej kolejności.

## Cele

- Nowy ekran w panelu, na którym admin dodaje i usuwa parametry jako filtry w sklepie oraz ustala ich kolejność.
- Przy każdym parametrze ekran pokazuje, ile produktów go ma i ile ma różnych wartości. Dzięki temu widać, że np. „Szerokość siedziska” (58 wartości) dałaby długą listę.
- Zmiana działa w sklepie od razu po zapisie.
- Po wdrożeniu sklep wygląda tak samo jak dziś: na start lista zawiera obecne 5 filtrów.

## Poza zakresem

- **Filtry z opcji wariantów** (checkbox „Filtr w sklepie” w edytorze wariantów) zostają bez zmian.
- **Ujednolicanie wartości** (np. „Meble Kowalski” i „Kowalski meble”) to osobne narzędzie, jeśli kiedyś będzie potrzebne.
- **Niemieckie nazwy filtrów:** `/de` jest zamrożone. Etykiety DE nadal pochodzą z `FEATURE_KEY_DE` (`de-content-maps.ts`), a dla nowych kluczy pokazuje się nazwa PL.
- **Zmiana nazw parametrów w produktach.**

## Rozważone podejścia

1. **Kolumna z listą w `store_settings` (wybrane).** `store_settings` to tabela z jednym
   wierszem, publicznym odczytem RLS i zapisem tylko przez service role. Według tego
   samego wzorca działają kurs EUR, baner promo, OG i kontakt. Wystarczy jedna kolumna
   `text[]`, a kolejność w tablicy wyznacza kolejność sekcji.
2. **Osobna tabela definicji filtrów** (wzorzec `fabric_property_defs`, z `label_de` i
   `sort_order`). Odrzucona: daje edycję nazw DE, a `/de` jest zamrożone (YAGNI).
3. **Znacznik „filtr” przy parametrze w każdym produkcie.** Odrzucony: filtr dotyczy
   nazwy parametru w całym sklepie, a nie pojedynczego produktu.

## Projekt

### Baza — migracja 89

- Dodać kolumnę `public.store_settings.filterable_feature_keys text[] not null default`
  z obecnymi 5 kluczami w obecnej kolejności. Istniejący wiersz dostaje ją przez default.
- Migrację stosuje się **ręcznie** na produkcji (auto-apply nie działa). Przepis: Management API
  i ręczny wpis do `supabase_migrations.schema_migrations`, jak przy migracjach 84–88.
  Wymaga zgody Mikołaja.
- Migracja musi trafić na produkcję **przed** wdrożeniem kodu, bo inaczej odczyt kolumny się wysypie.

### Logika (`app/_lib/feature-filter.ts`)

- Zmienić nazwę stałej `FILTERABLE_FEATURE_KEYS` na `DEFAULT_FILTERABLE_FEATURE_KEYS`.
  Służy jako zapas, gdy odczyt ustawień zawiedzie, i jako wartość startowa w migracji.
- `collectFeatureFacets(rows, keys)` przyjmuje listę kluczy jako parametr. Kolejność grup
  odpowiada kolejności `keys`, a dopasowanie klucza zostaje bez rozróżniania wielkości
  liter, po `trim` (jak dziś).
- Nowa czysta funkcja do normalizacji listy z formularza i z bazy:
  - przycina spacje i obcina nazwę do 100 znaków (ten sam limit co klucz parametru w `product-features.ts`);
  - usuwa puste pozycje;
  - usuwa duplikaty bez rozróżniania wielkości liter (wygrywa pierwsza pisownia);
  - przyjmuje najwyżej 30 pozycji.
- `productMatchesFeatureFilters` i `parseFeatureFilterParams` zostają bez zmian, bo już
  dopasowują po slugu dowolny klucz.

### Odczyt w sklepie (`app/_lib/products.ts`)

- `getFacetSource` (`unstable_cache`, tag `FACETS_CACHE_TAG`, 300 s) czyta listę z
  `store_settings` tym samym czystym klientem anon co produkty i przekazuje ją do
  `collectFeatureFacets`. Lista i produkty są w jednym wpisie cache.
- Klucz cache trzeba podbić z `facet-source-v3` na `v4`.
- Błąd odczytu ustawień → `throw`, tak jak przy błędzie produktów (zasada z
  `cache-fallback.ts`: nigdy nie cache'ować awaryjnej wartości). Pusta lub
  nieprawidłowa wartość w bazie → `DEFAULT_FILTERABLE_FEATURE_KEYS`.

### Panel — `/admin/filtry`

- Nowa pozycja „Filtry” w menu `AdminShell.tsx`, obok „Kategorii”. Panel jest tylko po polsku.
- Szkic ekranu:

```
Filtry w sklepie                                              [Zapisz]
Parametry produktu pokazywane jako filtry na liście sklepu.

Pokazywane w sklepie (w tej kolejności):
  1. Powierzchnia spania   238 prod. · 19 wartości   [↑][↓][Usuń]
  2. Pojemnik na pościel   209 prod. · 2 wartości    [↑][↓][Usuń]
  …
Pozostałe parametry z produktów:
  Rodzaj Łóżka             177 prod. · 2 wartości    [+ Dodaj]
  Szerokość siedziska       97 prod. · 58 wartości ⚠ długa lista   [+ Dodaj]
```

- **Liczby na ekranie:**
  - Liczby produktów i wartości liczy serwer z kolumny `features` wszystkich produktów
    (admin client, jak `getFeatureSuggestionsAdmin`). Klucze są grupowane bez
    rozróżniania wielkości liter, a wartości liczone bez duplikatów.
  - Pozostałe parametry są posortowane malejąco po liczbie produktów.
  - Wybrany klucz, którego nie ma żaden produkt, zostaje na liście z „0 prod.” (sklep i tak go nie pokaże).
- **Ostrzeżenie „długa lista”:** pojawia się powyżej 15 różnych wartości. To moja decyzja, łatwa do zmiany.
- **Zapis:** server action, tylko dla admina, wzorzec akcji z `/admin/ustawienia`.
  - normalizuje listę i zapisuje ją przez `createAdminClient`;
  - woła `invalidateFacetsCache()`;
  - zwraca `ActionResult`.
- **Niezapisane zmiany:** formularz jest objęty `UnsavedChangesGuard`. Przesuwanie,
  dodawanie i usuwanie nie wyzwala zdarzeń `input`, więc trzeba sztucznie oznaczać
  formularz jako zmieniony. Wzorzec: `markDirty` w `ArticlesForm.tsx`.

### Testy

- Vitest:
  - `collectFeatureFacets` z listą kluczy (kolejność, nieznany klucz, pusta lista);
  - normalizacja listy (spacje, duplikaty różniące się wielkością liter, limit 30, długość 100);
  - zliczanie produktów i wartości dla ekranu.
  - Dotychczasowe testy przestawić na nowy podpis funkcji.
- e2e na lokalnym buildzie z `E2E_BASE_URL`: test **tylko czytający**, który otwiera
  `/admin/filtry` i sprawdza, że są obie listy i liczby. Zapis wolno sprawdzić tylko za
  zgodą, bo baza jest wspólna z produkcją.

## Dane z produkcji (2026-12-21, 433 produkty)

Jest około 40 różnych nazw parametrów. Najczęstsze z liczbą produktów i liczbą różnych wartości:

| Parametr | Produkty | Wartości |
|---|---|---|
| Powierzchnia spania | 238 | 19 |
| Pojemnik na pościel | 209 | 2 |
| Wysokość nóżek | 196 | 9 |
| Rodzaj Łóżka | 177 | 2 |
| Materac wbudowany | 154 | 2 |
| Wysokość siedziska | 150 | 9 |
| Głębokość siedziska | 141 | 29 |
| Szerokość siedziska | 97 | 58 |

„Producent” jest już wpisany przy 9 produktach (1 wartość), więc ta sekcja filtrów już działa w sklepie.

## Do decyzji wykonawcy

Układ i style ekranu dobrać do pozostałych ekranów panelu (np. `/admin/kategorie`). Nazwy plików i komponentów są dowolne.
