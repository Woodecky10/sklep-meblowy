# Blok „Kafelki artykułów” — projekt

Data: 2026-12-21 · Zaakceptowany przez Mikołaja (polecenie właścicielki).

## Po co

Właścicielka chce, żeby artykuły na `/blog` były w siatce obok siebie, a nie
jako 4 duże banery jeden pod drugim z dużymi przerwami. `/blog` to zwykła
podstrona CMS, którą sama składa z bloków, i tak ma zostać.

## Podejścia

1. **Ręczny blok kafelków (wybrany).** Nowy typ bloku, w którym właścicielka
   sama dodaje kafelki (zdjęcie, tytuł, opis, link), tak jak dziś banery.
   Zostaje jej sposób pracy, kolejność i treść są w jej rękach, bez migracji.
   Koszt: po dopisaniu artykułu trzeba pamiętać o kafelku.
2. **Automatyczna lista artykułów.** Flaga „Artykuł bloga” i okładka przy
   podstronie, `/blog` sam listuje opublikowane. Odrzucone: migracja, więcej
   pracy, opisy z pola SEO zamiast jej tekstów.

## Zakres

- Nowy typ bloku treściowego `articles`, w galerii „Dodaj sekcję” jako
  „Kafelki artykułów”. Dostępny na podstronach i na stronie głównej (menu
  „Dodaj blok” jest wspólne).
- Treść: opcjonalny nagłówek bloku (PL/DE) i lista kafelków. Kafelek: tytuł
  (PL/DE, wymagany), krótki opis (PL/DE, zwykły tekst, opcjonalny), zdjęcie
  (opcjonalne), link (wymagany, `/…` albo `https://…`).
- Wygląd: siatka 3 kafelki w rzędzie na komputerze, 2 na tablecie, 1 na
  telefonie. Zdjęcia przycięte do jednej proporcji, żeby rzędy były równe.
  Kafelek bez zdjęcia ma neutralne tło. Cały kafelek jest klikalny, na dole
  „Czytaj dalej →” (DE „Weiterlesen →”).
- Panel: dodawanie, usuwanie i przesuwanie kafelków strzałkami; zdjęcie
  wgrywane jak w banerze.
- Zapis: kafelek bez tytułu albo bez linku blokuje zapis z czytelnym błędem
  (który kafelek); co najmniej 1, najwyżej 20 kafelków.
- Nagłówek bloku trafia do listy nagłówków spisu treści, jak nagłówki innych
  bloków.

## Poza zakresem

- Przebudowa samego `/blog` to praca właścicielki w panelu (dodaje blok,
  wpisuje kafelki, ukrywa banery). Przeniesienie jej 4 banerów na kafelki
  przeze mnie to zapis na produkcji, więc tylko na osobną zgodę.
- Automatyczna lista artykułów, daty, kategorie bloga.
- Filtry z parametrów produktu konfigurowane w panelu (osobny temat).

## Decyzje zostawione wykonawcy

- Proporcja zdjęcia (np. 4:3), odstępy i typografia kafelka w stylu reszty
  sklepu (karty opinii i produktów).
- Limit długości opisu.
