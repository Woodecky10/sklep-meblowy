# Spis treści na podstronach (blok „Spis treści")

Projekt z 2026-12-17. Prośba właścicielki (przekazana przez Mikołaja, zrzut
z rozmowy): przy poradniku `/jak-wybrac-naroznik-do-salonu-kompletny-poradnik-przed-zakupem`
— „niech zrobi tak, że zbiera nagłówki z całego artykułu i dodaj mi możliwość
dodawania spisu treści, i ja wybieram po nagłówkach, co ma być".

## Po co

Artykuły (podstrony z bloków) są długie — poradnik ma 15 nagłówków i ~100
akapitów. Czytelnik ma od razu zobaczyć, co jest w środku, i przeskoczyć do
interesującej go części. Właścicielka chce sama decydować, które nagłówki są
w spisie, bo w artykule wszystkie są jednego poziomu (`h2`), także podpunkty
typu „Narożnik w kształcie L".

## Stan wyjściowy — odczytany z kodu i strony

- Podstrona (`app/[slug]/page.tsx`) to lista bloków treściowych z tabeli
  `page_blocks` (migracja 52): `banner`, `gallery`, `products`, `faq`,
  `reviews`, `text`. Tabela **nie ma** ograniczenia na `block_type` — nowy typ
  nie wymaga migracji. Te same bloki treściowe działają na stronie głównej
  (`page_id is null`, obok bloków systemowych).
- Nagłówki w artykule pochodzą z **dwóch źródeł** (pomiar na produkcji
  2026-12-17, 15 nagłówków):
  - pole „nagłówek" bloku (`content.heading`; baner, galeria, produkty, FAQ,
    opinie) — renderowane jako `<h2>` (8 z 15),
  - nagłówki `h2`/`h3` w treści HTML bloku tekstowego i treści banera
    (`content.body`, edytor TipTap) (7 z 15).
- **Żaden nagłówek nie ma kotwicy.** Filtr HTML (`sanitizeRichHtml`,
  `app/_lib/product-html.ts`) przepuszcza na `h2/h3` tylko `style`, więc `id`
  wpisane w treść znika; filtr działa przy zapisie, przy lokalizacji i przy
  renderze.
- Menu jest sticky, a `globals.css` ma już `html { scroll-padding-top: 9rem }`
  — kotwice nie chowają się pod menu. Płynnego przewijania (`scroll-behavior`)
  nie ma.
- Panel: edytor podstrony `app/admin/podstrony/[id]/PageEditor.tsx` i edytor
  strony głównej `app/admin/strona-glowna/BlocksEditor.tsx`; formularze bloków
  w `app/admin/strona-glowna/BlockForms.tsx` dostają tylko własny blok
  (`{ block, onResult }`), nie widzą reszty strony. Zapis:
  `updateContentBlock(id, obiekt)` → `validateBlockContent(typ, treść)`.
  Nowy blok wstawia się na koniec, **ukryty** (`visible: false`), z
  `CONTENT_BLOCK_DEFS[typ].defaultContent()`.
- `/de` zamrożone (`DE_ENABLED = false`), ale pola `_de` istnieją i są
  zapisywane; lokalizacja per pole przez `pickLoc`.
- Przy okazji: w poradniku nagłówek „Narożnik L czy U – który kształt
  wybrać?" występuje dwa razy (raz z „2.", raz bez) — wygląda na zdublowany
  blok. Do przekazania właścicielce; nie jest częścią tej pracy.

## Rozstrzygnięcia z Mikołajem (2026-12-17)

1. **Nowy typ bloku „Spis treści"** (wariant A z trzech rozważonych — niżej),
   dodawany jak każdy inny blok, w dowolnym miejscu strony.
2. **Nagłówek trafia do spisu tylko po zaznaczeniu.** Nowy nagłówek dopisany
   później do artykułu nie wskakuje do spisu sam — spis nie zmienia się bez
   wiedzy właścicielki.

## Rozważone warianty

- **A. Blok „Spis treści" z listą nagłówków do zaznaczenia** — wybrany. Pasuje
  do sposobu, w jaki właścicielka już buduje strony; wybór w jednym miejscu.
  Koszt: nowy nagłówek trzeba zaznaczyć w bloku spisu, nie przy pisaniu.
- B. Spis automatycznie na górze każdego artykułu, wybór w ustawieniach
  strony — odrzucony: brak kontroli nad miejscem, a prośba brzmiała
  „dodawanie".
- C. Pole „pokaż w spisie" przy każdym nagłówku w edytorach banera, FAQ
  i tekstu — odrzucony: zmiana w każdym edytorze, zaznaczenia rozsiane po
  stronie.

## Cele

- Właścicielka dodaje blok „Spis treści", w jego edytorze widzi **wszystkie
  nagłówki strony w kolejności** (z obu źródeł) i zaznacza, które mają być
  w spisie.
- Na stronie blok pokazuje zaznaczone nagłówki jako listę odnośników; klik
  przewija do nagłówka (kotwica pod menu sticky).
- Działa bez zmian w treści artykułów — kotwice nadaje strona przy
  wyświetlaniu.

## Poza zakresem (świadomie)

- Automatyczna numeracja pozycji (liczby zostają takie, jak w tekście
  nagłówka).
- Spis „pływający"/przyklejony przy przewijaniu, spis w opisach produktów.
- Własne podpisy pozycji spisu (pozycja = aktualny tekst nagłówka).
- Nagłówki `h4` i niżej.
- Masowe dodanie spisu do wielu stron naraz.

## Antycele (porażka, nawet jeśli „działa")

- Spis, który zmienia się sam bez wiedzy właścicielki (np. nowy nagłówek
  pojawia się bez zaznaczenia).
- Zmiana wyglądu albo treści istniejących artykułów, które nie mają bloku
  spisu (poza niewidocznym atrybutem `id` na nagłówkach).
- Odnośnik w spisie, który prowadzi donikąd albo do złego nagłówka.

## Projekt

### Klucz nagłówka (wybór Claude'a)

Zaznaczenie zapisujemy po **kluczu niezależnym od języka i od treści**:

- nagłówek z pola bloku: `<id bloku>` (np. `0b6f…:h`),
- nagłówek w treści HTML: `<id bloku>:<numer kolejny h2/h3 w tej treści>`
  (od 0), np. `0b6f…:b2`.

Dokładny zapis klucza zostawiam budującemu; ważne, by rozróżniał pole
nagłówka od nagłówków w treści i nie zależał od tekstu.

Dlaczego tak: przeredagowanie nagłówka nie wyrzuca go ze spisu, a ta sama
selekcja działa po polsku i (po odmrożeniu) po niemiecku. Znany koszt: jeśli
właścicielka wstawi nowy nagłówek **wewnątrz tego samego bloku tekstowego
powyżej** zaznaczonego, zaznaczenie przesunie się na sąsiedni nagłówek.
Ograniczamy to edytorem (pokazuje aktualne teksty przy zaznaczeniach — widać,
co jest w spisie) i notką w edytorze spisu. Klucz, którego nagłówek już nie
istnieje, jest pomijany przy wyświetlaniu i usuwany przy następnym zapisie
bloku spisu.

### Zbieranie nagłówków (wspólna czysta funkcja)

Jedna czysta funkcja (moduł bez importów serwerowych, używana i przez stronę,
i przez panel) przechodzi bloki strony **w kolejności** i zwraca listę
nagłówków: klucz, tekst, poziom (2 lub 3), id bloku, czy blok jest widoczny,
oraz kotwicę.

- Źródła: pole `heading` bloków `banner`, `gallery`, `products`, `faq`,
  `reviews` (poziom 2) oraz `h2`/`h3` w `body` bloków `text` i `banner`
  (poziom z tagu). Kolejność w banerze: najpierw pole nagłówka, potem
  nagłówki z treści — tak, jak są wyświetlane.
- Bloki „Spis treści" nie są źródłem (ich tytuł nie trafia do żadnego spisu).
- Bloki systemowe strony głównej nie są źródłem.
- Tekst: znaczniki wewnątrz nagłówka usunięte, encje HTML zamienione na
  znaki, białe znaki znormalizowane. Pusty nagłówek pomijany.
- Kotwica: czytelny slug z tekstu (bez polskich znaków, małe litery,
  myślniki), unikalny na stronie (powtórka dostaje `-2`, `-3`…) — np.
  `#1-dopasuj-wielkosc-naroznika-do-salonu`. Liczona wyłącznie z nagłówków
  **widocznych** bloków, w kolejności strony, przy każdym renderze.

### Wyświetlanie

- `app/[slug]/page.tsx` i strona główna liczą listę nagłówków raz dla
  widocznych bloków i przekazują ją w dół: blokom — kotwice ich nagłówków,
  blokom spisu — listę nagłówków.
- Bloki z polem nagłówka dostają `id` na swoim `<h2>`. Treść HTML (tekst,
  baner) dostaje `id` na odpowiednim `h2`/`h3` **po** filtrze
  `sanitizeRichHtml` (filtra nie poszerzamy — zmieniłby też opisy
  produktów).
- Blok „Spis treści" na stronie: tytuł (domyślnie „Spis treści", edytowalny)
  i lista odnośników do zaznaczonych nagłówków **w kolejności strony** (nie
  w kolejności zaznaczania); `h3` z wcięciem. Pozycje, których nagłówek jest
  w ukrytym bloku albo już nie istnieje, nie są pokazywane. Brak żadnej
  pozycji → blok nic nie renderuje.
- Wygląd: spokojna ramka w kolumnie tekstu (szerokość jak blok tekstowy),
  w stylu panelu sklepu (kolory z `globals.css`), np.:

  ```
  ┌──────────────────────────────────────────────┐
  │ Spis treści                                  │
  │  · 1. Dopasuj wielkość narożnika do salonu   │
  │  · 2. Narożnik L czy U – który kształt…      │
  │      · Narożnik w kształcie L                │
  │  · 3. Lewy czy prawy narożnik…               │
  └──────────────────────────────────────────────┘
  ```

  Szczegóły (marginesy, znacznik listy, kolory) zostawiam budującemu, byle
  spójne z blokiem tekstowym i dobrze wyglądające na telefonie.
- Przewijanie: zwykły skok przeglądarki do kotwicy działa od razu.
  Płynne przewijanie — jeśli da się je włączyć bez psucia przewijania
  przy zmianie podstrony w Next.js i z poszanowaniem
  `prefers-reduced-motion`; inaczej zostaje skok.

### Panel

- Nowy wpis w `CONTENT_BLOCK_DEFS`: nazwa „Spis treści", opis w stylu
  pozostałych, domyślna treść: tytuł „Spis treści", brak zaznaczeń.
- Formularz bloku spisu (w `BlockForms.tsx`, jak inne): pole tytułu (PL; pole
  DE jak w innych blokach, jeśli formularze je mają) i lista **wszystkich**
  nagłówków strony w kolejności, z polami do zaznaczenia; `h3` z wcięciem;
  nagłówki z ukrytych bloków widoczne, ale oznaczone „(blok ukryty)".
  Grupa pól w `Field` z `composite` (pułapka `<label>`).
- Notka w formularzu: nowe nagłówki pojawiają się na liście po zapisaniu
  bloku, w którym je dopisano; nowy nagłówek nie wchodzi do spisu sam.
- Edytory podstrony i strony głównej przekazują formularzowi spisu bieżące
  bloki strony (stan edytora po ostatnim zapisie).
- Walidacja zapisu (`validateBlockContent`, gałąź spisu): tytuł jak w innych
  blokach (`locPair`), zaznaczenia — lista kluczy o poprawnym formacie, bez
  duplikatów, z rozsądnym limitem długości. Serwer nie sprawdza, czy nagłówek
  istnieje (robi to wyświetlanie).
- Blok dostępny także na stronie głównej (wspólne menu „Dodaj blok");
  zbiera tam tylko bloki treściowe.

### Wdrożenie

- Bez migracji bazy.
- Po wdrożeniu właścicielka dodaje blok spisu w poradniku (dodaje się ukryty
  — ustawia zaznaczenia, potem włącza widoczność).

## Testy

- Czyste funkcje (Vitest): zbieranie nagłówków z obu źródeł w kolejności
  strony (baner: pole przed treścią), poziomy h2/h3, pomijanie bloków spisu
  i pustych nagłówków, encje i znaczniki w tekście, unikalne kotwice przy
  powtórzeniach (przykład z poradnika: dwa razy „Narożnik L czy U…"),
  pomijanie ukrytych bloków przy kotwicach, wstawianie `id` do HTML po
  filtrze (właściwy nagłówek, reszta HTML bez zmian), walidacja treści bloku
  spisu, kolejność pozycji spisu = kolejność strony, klucze nieistniejących
  nagłówków pomijane.
- Rejestr bloków w `blocks.test.ts` (wymusza wpis dla nowego typu).
- Na buildzie lokalnym (tylko odczyt, baza produkcyjna): poradnik bez bloku
  spisu wygląda jak przed zmianą, nagłówki mają `id`, kotwica z adresu
  (`/…#1-dopasuj-wielkosc-naroznika-do-salonu`) przewija pod menu.
- Na żywo po wdrożeniu (właścicielka albo za jej zgodą): dodać blok spisu
  w poradniku, zaznaczyć kilka nagłówków, włączyć — sprawdzić odnośniki na
  komputerze i telefonie.

## Zostawione budującemu

- Dokładny format klucza i nazwy funkcji/plików (jedna czysta funkcja
  zbierająca, użyta w stronie i panelu).
- Wygląd ramki spisu w ramach stylu sklepu.
- Czy włączyć płynne przewijanie (warunki wyżej).
- Jak przekazać listę nagłówków do bloków (props przez `ContentBlock`).
