"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { localizeHref } from "@/app/_lib/i18n";
import { useClientLocale } from "@/app/_lib/useClientLocale";
import { getDictionary } from "@/app/_lib/dictionaries";
import {
  FEATURE_PARAM_PREFIX,
  FEATURE_PARAM_SEPARATOR,
  hiddenFeatureParams,
} from "@/app/_lib/feature-filter";
import type { MenuNode } from "@/app/_lib/category-tree";
import {
  DEFAULT_PER_PAGE,
  PER_PAGE_OPTIONS,
  PER_PAGE_PARAM,
  parsePerPage,
} from "@/app/_lib/per-page";

export type FilterBarCollection = {
  slug: string;
  label: string;
};

// Wartość facetu: `value` = kanoniczna wartość PL (niesie parametr URL i filtr
// DB), `label` = zlokalizowana etykieta do wyświetlenia (DE gdy dostępna).
export type FilterBarFacet = {
  value: string;
  label: string;
};

// Facet opcji wariantu (?opcja_<slug>=): values jak facety parametrów.
export type FilterBarOptionFacet = {
  slug: string;
  label: string;
  values: FilterBarFacet[];
};

export type FilterBarDimensionBounds = {
  width: { min: number; max: number } | null;
  depth: { min: number; max: number } | null;
  height: { min: number; max: number } | null;
};

type Props = {
  // Facety parametrów produktu (?cecha_<slug>=) — sekcje filtrów z cech.
  featureFacets?: FilterBarOptionFacet[];
  optionFacets?: FilterBarOptionFacet[];
  dimensionBounds?: FilterBarDimensionBounds;
  // Drzewo kategorii do trzech poziomów (ta sama projekcja co megamenu).
  nodes?: MenuNode[];
  collections?: FilterBarCollection[];
};

type DropdownKey =
  | "category"
  | "collection"
  | "price"
  | "sort"
  | "dimensions"
  | `option:${string}`
  | `cecha:${string}`
  | null;

// Parametry URL zakresów wymiarów (cm) — kolejność = kolejność pól w panelu.
const DIM_KEYS = ["szer_od", "szer_do", "gl_od", "gl_do", "wys_od", "wys_do"] as const;

// Drzewo → płaska lista (DFS) — aktywny węzeł może być na każdym poziomie,
// nie tylko liściem. Funkcja modułowa (nie IIFE w komponencie): rekurencyjna
// funkcja nazwana wewnątrz komponentu usypia bailout react-compiler-lint,
// który wtedy przestaje raportować cokolwiek w tym komponencie (i odsłania
// „Unused eslint-disable directive" na niezwiązanym efekcie wyżej).
function flattenMenuNodes(list: MenuNode[]): MenuNode[] {
  const out: MenuNode[] = [];
  for (const n of list) {
    out.push(n);
    out.push(...flattenMenuNodes(n.children));
  }
  return out;
}

export default function FilterBar({
  featureFacets = [],
  optionFacets = [],
  dimensionBounds,
  nodes = [],
  collections = [],
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = useClientLocale();
  const t = getDictionary(locale);

  const SORTS = [
    { value: "alphabetic", label: t.filter.sortAlpha },
    { value: "newest", label: t.filter.sortNewest },
    { value: "price_asc", label: t.filter.sortPriceAsc },
    { value: "price_desc", label: t.filter.sortPriceDesc },
  ];

  // Optymistyczny stan URL: useSearchParams aktualizuje się dopiero po
  // nadejściu odpowiedzi RSC (~setki ms), więc bez tego kliknięty chip/suwak
  // podświetlał się z opóźnieniem. pendingQuery = docelowe parametry ustawiane
  // od razu przy kliku; zwalniane gdy nawigacja się zatwierdzi. Szybkie
  // wieloklikanie: każdy klik nadpisuje pendingQuery (buduje na effectiveParams,
  // więc wybory się składają); zatwierdzenie starszej nawigacji może na moment
  // pokazać jej stan — akceptowalne. Dwa mechanizmy zwalniania pendingu:
  // (1) zmiana committedQuery (efekt niżej), (2) zakończenie transition bez
  // zmiany URL — patrz wasNavPending (nawigacja na IDENTYCZNY URL, np. ponowny
  // klik już-aktywnej opcji sortowania, nigdy nie zmieni committedQuery).
  const [isPending, startTransition] = useTransition();
  const [pendingQuery, setPendingQuery] = useState<string | null>(null);
  const committedQuery = searchParams.toString();
  useEffect(() => {
    // Synchronizacja z zewnętrznym źródłem (URL z next/navigation po
    // zatwierdzeniu nawigacji) — nie da się tego wyrazić jako obliczenie
    // podczas renderu, bo committedQuery zmienia się poza cyklem renderu tego
    // komponentu (nawigacja przeglądarki/routera).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPendingQuery(null);
  }, [committedQuery]);
  // Nawigacja na IDENTYCZNY URL nie zmienia committedQuery — pending zwalniamy
  // też gdy transition się zakończy (true→false), inaczej pasek wisiałby na zawsze.
  const wasNavPending = useRef(false);
  useEffect(() => {
    if (wasNavPending.current && !isPending) setPendingQuery(null);
    wasNavPending.current = isPending;
  }, [isPending]);
  const effectiveParams = new URLSearchParams(pendingQuery ?? committedQuery);
  const showPending = isPending || pendingQuery !== null;

  const category = effectiveParams.get("kategoria") ?? "";
  const collection = effectiveParams.get("kolekcja") ?? "";
  const sort = effectiveParams.get("sortuj") ?? "alphabetic";
  const perPage = parsePerPage(effectiveParams.get(PER_PAGE_PARAM) ?? undefined);
  const inStockOnly = effectiveParams.get("dostepne") === "1";

  // Wybrane wartości per opcja (z URL).
  const selectedOptions = new Map(
    optionFacets.map((g) => [
      g.slug,
      (effectiveParams.get(`opcja_${g.slug}`) ?? "").split(",").filter(Boolean),
    ])
  );

  // Wybrane wartości per parametr (z URL — jak selectedOptions; separator "|"
  // bo wartości typu "4,5 cm" mają przecinek).
  const selectedFeatures = new Map(
    featureFacets.map((g) => [
      g.slug,
      (effectiveParams.get(`${FEATURE_PARAM_PREFIX}${g.slug}`) ?? "")
        .split(FEATURE_PARAM_SEPARATOR)
        .filter(Boolean),
    ])
  );

  // cecha_* z URL-a bez sekcji w filtrach (filtr usunięty w panelu, a stary
  // link został): serwer nadal nimi zawęża listę, więc pokazujemy je jako chipy.
  const hiddenFeatures = hiddenFeatureParams(
    effectiveParams,
    featureFacets.map((g) => g.slug)
  );

  const [priceMin, setPriceMin] = useState(searchParams.get("cena_od") ?? "");
  const [priceMax, setPriceMax] = useState(searchParams.get("cena_do") ?? "");
  // Zakresy wymiarów — lokalny stan + debounce, dokładnie jak cena.
  const [dims, setDims] = useState<Record<string, string>>(() =>
    Object.fromEntries(DIM_KEYS.map((k) => [k, searchParams.get(k) ?? ""]))
  );
  const [openDropdown, setOpenDropdown] = useState<DropdownKey>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  // Click-outside i Escape zamykają dropdown
  useEffect(() => {
    if (!openDropdown) return;
    function handleClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpenDropdown(null);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenDropdown(null);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [openDropdown]);

  // Debounce na cenie — odpalanie nawigacji co 500 ms po ostatnim wpisaniu
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const params = new URLSearchParams(pendingQuery ?? searchParams.toString());
      if (priceMin) params.set("cena_od", priceMin);
      else params.delete("cena_od");
      if (priceMax) params.set("cena_do", priceMax);
      else params.delete("cena_do");

      const currentMin = searchParams.get("cena_od") ?? "";
      const currentMax = searchParams.get("cena_do") ?? "";
      if (priceMin === currentMin && priceMax === currentMax) return;

      params.delete("strona");
      navigate(params);
    }, 500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // navigate/effectiveParams celowo pominięte: navigate jest nowym obiektem
    // funkcji przy każdym renderze (niezmemoizowany), więc dodanie go
    // resetowałoby debounce przy każdym renderze zamiast tylko przy zmianie
    // ceny — zmieniłoby to zachowanie debounce'a. pendingQuery jest w deps:
    // restart debounce'a gdy w trakcie wpisywania ceny wystartuje inna
    // nawigacja (np. klik chipa) jest akceptowalny, a dzięki temu efekt buduje
    // params na aktualnym stanie optymistycznym zamiast go nadpisywać.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceMin, priceMax, router, searchParams, locale, pendingQuery]);

  // Debounce zakresów wymiarów — bliźniak debounce'a ceny wyżej (uzasadnienie
  // pominiętych deps identyczne).
  const dimsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (dimsDebounceRef.current) clearTimeout(dimsDebounceRef.current);
    dimsDebounceRef.current = setTimeout(() => {
      const params = new URLSearchParams(pendingQuery ?? searchParams.toString());
      let changed = false;
      for (const k of DIM_KEYS) {
        if (dims[k]) params.set(k, dims[k]);
        else params.delete(k);
        if ((searchParams.get(k) ?? "") !== dims[k]) changed = true;
      }
      if (!changed) return;
      params.delete("strona");
      navigate(params);
    }, 500);
    return () => {
      if (dimsDebounceRef.current) clearTimeout(dimsDebounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dims, router, searchParams, locale, pendingQuery]);

  // Jedyna ścieżka nawigacji filtrów: ustawia optymistyczny stan i odpala
  // router.push w transition (isPending → pasek pending pod FilterBarem).
  function navigate(params: URLSearchParams) {
    const qs = params.toString();
    setPendingQuery(qs);
    startTransition(() => {
      router.push(localizeHref(`/sklep?${qs}`, locale));
    });
  }

  function update(key: string, value: string) {
    // Baza = effectiveParams (nie searchParams): szybkie kliki składają się
    // zamiast nadpisywać nawzajem sprzed zatwierdzenia.
    const params = new URLSearchParams(effectiveParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete("strona");
    navigate(params);
  }

  function toggleMulti(key: string, current: string[], value: string, sep = ",") {
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    update(key, next.join(sep));
  }

  function toggleDropdown(key: Exclude<DropdownKey, null>) {
    setOpenDropdown(openDropdown === key ? null : key);
  }

  // Aktywny węzeł może być na każdym poziomie drzewa, nie tylko liściem.
  const activeCategory = flattenMenuNodes(nodes).find((c) => c.slug === category);

  const activeCollection = collections.find((c) => c.slug === collection);

  const priceActive = priceMin !== "" || priceMax !== "";
  const categoryCount = category ? 1 : 0;
  const collectionCount = collection ? 1 : 0;
  const priceCount = priceActive ? 1 : 0;
  const optionCount = [...selectedOptions.values()].reduce((s, v) => s + v.length, 0);
  const featureCount = [...selectedFeatures.values()].reduce((s, v) => s + v.length, 0);
  const dimsActive = DIM_KEYS.some((k) => dims[k] !== "");
  const hasDimensionBounds = !!(
    dimensionBounds &&
    (dimensionBounds.width || dimensionBounds.depth || dimensionBounds.height)
  );

  const totalActiveFilters =
    categoryCount +
    collectionCount +
    priceCount +
    (inStockOnly ? 1 : 0) +
    optionCount +
    featureCount +
    hiddenFeatures.reduce((s, h) => s + h.values.length, 0) +
    (dimsActive ? 1 : 0);

  const activeSort = SORTS.find((s) => s.value === sort) ?? SORTS[0];

  function clearAll() {
    const params = new URLSearchParams();
    const q = effectiveParams.get("q");
    if (q) params.set("q", q);
    // Sortowanie zachowujemy jeśli różne od default (alphabetic).
    if (sort && sort !== "alphabetic") params.set("sortuj", sort);
    // Liczba produktów na stronę to też widok, nie filtr — zostaje jak sortowanie.
    if (perPage !== DEFAULT_PER_PAGE) params.set(PER_PAGE_PARAM, String(perPage));
    setPriceMin("");
    setPriceMax("");
    setDims(Object.fromEntries(DIM_KEYS.map((k) => [k, ""])));
    setOpenDropdown(null);
    navigate(params);
  }

  return (
    <div ref={containerRef} className="mb-10 relative" aria-busy={showPending}>
      {/* Wskaźnik trwającej nawigacji filtrów: cienki pulsujący pasek pod
          FilterBarem. FilterBar nie ma dostępu do siatki produktów (sibling
          server component), więc sygnalizuje we własnym obszarze. */}
      {showPending && (
        <div
          aria-hidden="true"
          className="absolute -bottom-1 left-0 right-0 h-0.5 rounded-full bg-[var(--color-gold)] animate-pulse"
        />
      )}
      {/* Pasek filtrów. Na mobile: horizontal scroll (overflow-x-auto), żeby
          nie wieszały się na 3 linie. Na desktop: flex-wrap z gap. */}
      <div className="flex items-center gap-2 overflow-x-auto md:overflow-x-visible md:flex-wrap pb-2 md:pb-0 -mx-1 px-1 scrollbar-thin">
        {nodes.length > 0 && (
          <FilterPill
            label={t.filter.category}
            count={categoryCount}
            open={openDropdown === "category"}
            onClick={() => toggleDropdown("category")}
          />
        )}
        {collections.length > 0 && (
          <FilterPill
            label={t.filter.collection}
            count={collectionCount}
            open={openDropdown === "collection"}
            onClick={() => toggleDropdown("collection")}
          />
        )}
        {optionFacets.map((g) => (
          <FilterPill
            key={g.slug}
            label={g.label}
            count={selectedOptions.get(g.slug)?.length ?? 0}
            open={openDropdown === `option:${g.slug}`}
            onClick={() => toggleDropdown(`option:${g.slug}`)}
          />
        ))}
        {featureFacets.map((g) => (
          <FilterPill
            key={`cecha:${g.slug}`}
            label={g.label}
            count={selectedFeatures.get(g.slug)?.length ?? 0}
            open={openDropdown === `cecha:${g.slug}`}
            onClick={() => toggleDropdown(`cecha:${g.slug}`)}
          />
        ))}
        {hasDimensionBounds && (
          <FilterPill
            label={t.filter.dimensions}
            count={dimsActive ? 1 : 0}
            open={openDropdown === "dimensions"}
            onClick={() => toggleDropdown("dimensions")}
          />
        )}
        <FilterPill
          label={t.filter.price}
          count={priceCount}
          open={openDropdown === "price"}
          onClick={() => toggleDropdown("price")}
        />

        {/* Toggle switch zamiast checkboxa w pillu */}
        <ToggleSwitch
          label={t.filter.inStock}
          checked={inStockOnly}
          onChange={(v) => update("dostepne", v ? "1" : "")}
        />

        {totalActiveFilters > 0 && (
          <button
            onClick={clearAll}
            className="shrink-0 px-3 py-2 text-xs font-sans uppercase tracking-widest text-[var(--muted)] hover:text-red-500 transition-colors inline-flex items-center gap-1.5"
          >
            <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
            {t.filter.clear} ({totalActiveFilters})
          </button>
        )}

        {/* Sort pill — po prawej, ten sam styl co inne. Specjalny pill bo
            dropdown ma checkmark + zamykanie po kliknięciu.
            „Pokaż” obok jest przełącznikiem, nie dropdownem: panele tego paska
            wyrównują się do prawej krawędzi, więc lista „Pokaż” otwierałaby się
            pod „Sortuj”. Trzy wartości mieszczą się w jednej pigułce. */}
        <div className="ml-auto shrink-0 flex items-center gap-2">
          <PerPageSwitch
            label={t.filter.perPageLabel}
            current={perPage}
            onSelect={(n) => update(PER_PAGE_PARAM, n === DEFAULT_PER_PAGE ? "" : String(n))}
          />
          <SortPill
            label={t.filter.sortLabel}
            current={activeSort.label}
            open={openDropdown === "sort"}
            onClick={() => toggleDropdown("sort")}
          />
        </div>
      </div>

      {/* Dropdown panels — z animacją slide-fade */}
      {openDropdown === "category" && (
        <DropdownPanel align="left">
          <button
            onClick={() => {
              update("kategoria", "");
              setOpenDropdown(null);
            }}
            className={`mb-3 px-3 py-1.5 rounded-full text-xs font-sans uppercase tracking-widest transition-colors ${
              category === ""
                ? "bg-[var(--color-navy)] text-white"
                : "border border-[var(--border)] text-[var(--muted)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
            }`}
          >
            {t.filter.allCategories}
          </button>
          {nodes.map((root) => (
            <div key={root.slug} className="mb-3 last:mb-0">
              <button
                onClick={() => {
                  update("kategoria", root.slug);
                  setOpenDropdown(null);
                }}
                className={`mb-1.5 text-[10px] font-sans uppercase tracking-widest transition-colors ${
                  category === root.slug
                    ? "text-[var(--color-gold)]"
                    : "text-[var(--muted)] hover:text-[var(--color-gold)]"
                }`}
              >
                {root.label}
              </button>
              <div className="flex flex-col gap-1.5">
                {root.children.map((child) => (
                  <div key={child.slug} className="flex flex-wrap gap-1.5 items-center">
                    <button
                      onClick={() => {
                        update("kategoria", child.slug);
                        setOpenDropdown(null);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-sans transition-colors ${
                        category === child.slug
                          ? "bg-[var(--color-navy)] text-white"
                          : "border border-[var(--border)] text-[var(--fg)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
                      }`}
                    >
                      {child.label}
                    </button>
                    {/* Trzeci poziom — wcięty i mniejszy, żeby było widać,
                        że należy do chipa po lewej. */}
                    {child.children.map((grand) => (
                      <button
                        key={grand.slug}
                        onClick={() => {
                          update("kategoria", grand.slug);
                          setOpenDropdown(null);
                        }}
                        className={`ml-1 px-2.5 py-1 rounded-full text-[11px] font-sans transition-colors ${
                          category === grand.slug
                            ? "bg-[var(--color-navy)] text-white"
                            : "border border-dashed border-[var(--border)] text-[var(--muted)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
                        }`}
                      >
                        {grand.label}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </DropdownPanel>
      )}

      {openDropdown === "collection" && (
        <DropdownPanel align="left">
          <button
            onClick={() => {
              update("kolekcja", "");
              setOpenDropdown(null);
            }}
            className={`mb-3 px-3 py-1.5 rounded-full text-xs font-sans uppercase tracking-widest transition-colors ${
              collection === ""
                ? "bg-[var(--color-navy)] text-white"
                : "border border-[var(--border)] text-[var(--muted)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
            }`}
          >
            {t.filter.allCollections}
          </button>
          <div className="flex flex-wrap gap-1.5">
            {collections.map((col) => {
              const active = collection === col.slug;
              return (
                <button
                  key={col.slug}
                  onClick={() => {
                    update("kolekcja", col.slug);
                    setOpenDropdown(null);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-sans transition-colors ${
                    active
                      ? "bg-[var(--color-navy)] text-white"
                      : "border border-[var(--border)] text-[var(--fg)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
                  }`}
                >
                  {col.label}
                </button>
              );
            })}
          </div>
        </DropdownPanel>
      )}

      {optionFacets.map((g) =>
        openDropdown === `option:${g.slug}` ? (
          <DropdownPanel key={g.slug} align="left">
            <div className="flex flex-wrap gap-1.5">
              {g.values.map((val) => {
                const selected = selectedOptions.get(g.slug) ?? [];
                const active = selected.includes(val.value);
                return (
                  <button
                    key={val.value}
                    onClick={() => toggleMulti(`opcja_${g.slug}`, selected, val.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-sans capitalize transition-colors ${
                      active
                        ? "bg-[var(--color-gold)] text-white"
                        : "border border-[var(--border)] text-[var(--fg)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
                    }`}
                  >
                    {val.label}
                  </button>
                );
              })}
            </div>
          </DropdownPanel>
        ) : null
      )}

      {featureFacets.map((g) =>
        openDropdown === `cecha:${g.slug}` ? (
          <DropdownPanel key={g.slug} align="left">
            <div className="flex flex-wrap gap-1.5">
              {g.values.map((val) => {
                const selected = selectedFeatures.get(g.slug) ?? [];
                const active = selected.includes(val.value);
                return (
                  <button
                    key={val.value}
                    onClick={() =>
                      toggleMulti(
                        `${FEATURE_PARAM_PREFIX}${g.slug}`,
                        selected,
                        val.value,
                        FEATURE_PARAM_SEPARATOR
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-sans transition-colors ${
                      active
                        ? "bg-[var(--color-gold)] text-white"
                        : "border border-[var(--border)] text-[var(--fg)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
                    }`}
                  >
                    {val.label}
                  </button>
                );
              })}
            </div>
          </DropdownPanel>
        ) : null
      )}

      {openDropdown === "price" && (
        <DropdownPanel align="left">
          <p className="text-[10px] font-sans uppercase tracking-widest text-[var(--muted)] mb-2">
            {t.filter.priceRange}
          </p>
          <div className="flex items-center gap-2 text-sm text-[var(--fg)]">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              placeholder={t.filter.priceFrom}
              value={priceMin}
              onChange={(e) => setPriceMin(e.target.value)}
              className="w-24 px-3 py-1.5 text-sm border border-[var(--border)] bg-[var(--bg)] rounded-full outline-none focus:border-[var(--color-gold)]"
            />
            <span className="text-[var(--muted)]">—</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              placeholder={t.filter.priceTo}
              value={priceMax}
              onChange={(e) => setPriceMax(e.target.value)}
              className="w-24 px-3 py-1.5 text-sm border border-[var(--border)] bg-[var(--bg)] rounded-full outline-none focus:border-[var(--color-gold)]"
            />
            <span className="text-[var(--muted)]">zł</span>
          </div>
        </DropdownPanel>
      )}

      {openDropdown === "dimensions" && (
        <DropdownPanel align="left">
          <div className="flex flex-col gap-3">
            {(
              [
                { label: t.filter.dimWidth, from: "szer_od", to: "szer_do", bounds: dimensionBounds?.width },
                { label: t.filter.dimDepth, from: "gl_od", to: "gl_do", bounds: dimensionBounds?.depth },
                { label: t.filter.dimHeight, from: "wys_od", to: "wys_do", bounds: dimensionBounds?.height },
              ] as const
            ).map((row) => (
              <div key={row.from}>
                <p className="text-[10px] font-sans uppercase tracking-widest text-[var(--muted)] mb-2">
                  {row.label}
                </p>
                <div className="flex items-center gap-2 text-sm text-[var(--fg)]">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder={row.bounds ? `${t.filter.priceFrom} (${row.bounds.min})` : t.filter.priceFrom}
                    value={dims[row.from]}
                    onChange={(e) => setDims((d) => ({ ...d, [row.from]: e.target.value }))}
                    className="w-24 px-3 py-1.5 text-sm border border-[var(--border)] bg-[var(--bg)] rounded-full outline-none focus:border-[var(--color-gold)]"
                  />
                  <span className="text-[var(--muted)]">—</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder={row.bounds ? `${t.filter.priceTo} (${row.bounds.max})` : t.filter.priceTo}
                    value={dims[row.to]}
                    onChange={(e) => setDims((d) => ({ ...d, [row.to]: e.target.value }))}
                    className="w-24 px-3 py-1.5 text-sm border border-[var(--border)] bg-[var(--bg)] rounded-full outline-none focus:border-[var(--color-gold)]"
                  />
                  <span className="text-[var(--muted)]">cm</span>
                </div>
              </div>
            ))}
          </div>
        </DropdownPanel>
      )}

      {openDropdown === "sort" && (
        <DropdownPanel align="right">
          <div className="flex flex-col gap-0.5 min-w-[180px]">
            {SORTS.map((s) => {
              const active = sort === s.value;
              return (
                <button
                  key={s.value}
                  onClick={() => {
                    update("sortuj", s.value);
                    setOpenDropdown(null);
                  }}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-sans transition-colors ${
                    active
                      ? "bg-[var(--bg)] text-[var(--color-gold)] font-semibold"
                      : "text-[var(--fg)] hover:bg-[var(--bg)]"
                  }`}
                >
                  {s.label}
                  {active && (
                    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </DropdownPanel>
      )}

      {/* Chipsy aktywnych filtrów — wizualne podsumowanie z X do usunięcia */}
      {totalActiveFilters > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          {activeCategory && (
            <ActiveChip
              label={`${t.filter.category}: ${activeCategory.label}`}
              removeLabel={t.filter.removeFilter}
              onRemove={() => update("kategoria", "")}
            />
          )}
          {activeCollection && (
            <ActiveChip
              label={`${t.filter.collection}: ${activeCollection.label}`}
              removeLabel={t.filter.removeFilter}
              onRemove={() => update("kolekcja", "")}
            />
          )}
          {optionFacets.flatMap((g) => {
            const selected = selectedOptions.get(g.slug) ?? [];
            return selected.map((val) => (
              <ActiveChip
                key={`opt-${g.slug}-${val}`}
                label={`${g.label}: ${g.values.find((x) => x.value === val)?.label ?? val}`}
                removeLabel={t.filter.removeFilter}
                onRemove={() => toggleMulti(`opcja_${g.slug}`, selected, val)}
              />
            ));
          })}
          {featureFacets.flatMap((g) => {
            const selected = selectedFeatures.get(g.slug) ?? [];
            return selected.map((val) => (
              <ActiveChip
                key={`cecha-${g.slug}-${val}`}
                label={`${g.label}: ${g.values.find((x) => x.value === val)?.label ?? val}`}
                removeLabel={t.filter.removeFilter}
                onRemove={() =>
                  toggleMulti(
                    `${FEATURE_PARAM_PREFIX}${g.slug}`,
                    selected,
                    val,
                    FEATURE_PARAM_SEPARATOR
                  )
                }
              />
            ));
          })}
          {hiddenFeatures.flatMap((h) =>
            h.values.map((val) => (
              <ActiveChip
                key={`cecha-ukryta-${h.slug}-${val}`}
                label={val}
                removeLabel={t.filter.removeFilter}
                onRemove={() =>
                  toggleMulti(h.param, h.values, val, FEATURE_PARAM_SEPARATOR)
                }
              />
            ))
          )}
          {dimsActive && (
            <ActiveChip
              label={t.filter.dimensions}
              removeLabel={t.filter.removeFilter}
              onRemove={() => setDims(Object.fromEntries(DIM_KEYS.map((k) => [k, ""])))}
            />
          )}
          {priceActive && (
            <ActiveChip
              label={`${t.filter.price}: ${priceMin || "0"}–${priceMax || "∞"} zł`}
              removeLabel={t.filter.removeFilter}
              onRemove={() => {
                setPriceMin("");
                setPriceMax("");
              }}
            />
          )}
          {inStockOnly && (
            <ActiveChip
              label={t.filter.inStock}
              removeLabel={t.filter.removeFilter}
              onRemove={() => update("dostepne", "")}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================
// Pomocnicze komponenty
// ============================================================

function FilterPill({
  label,
  count,
  open,
  onClick,
}: {
  label: string;
  count: number;
  open: boolean;
  onClick: () => void;
}) {
  const active = count > 0;
  return (
    <button
      onClick={onClick}
      aria-expanded={open}
      className={`shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-sans uppercase tracking-widest transition-all whitespace-nowrap ${
        active
          ? "bg-[var(--color-navy)] text-white border border-[var(--color-navy)] shadow-sm"
          : open
            ? "border border-[var(--color-gold)] text-[var(--color-gold)]"
            : "border border-[var(--border)] text-[var(--muted)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
      }`}
    >
      {label}
      {count > 0 && (
        <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-[var(--color-gold)] text-[var(--color-navy)]">
          {count}
        </span>
      )}
      <svg
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>
  );
}

function SortPill({
  label,
  current,
  open,
  onClick,
}: {
  label: string;
  current: string;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-expanded={open}
      className={`shrink-0 flex items-center gap-2 px-4 py-2 rounded-full text-xs font-sans transition-all whitespace-nowrap ${
        open
          ? "border border-[var(--color-gold)] text-[var(--color-gold)]"
          : "border border-[var(--border)] text-[var(--fg)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
      }`}
    >
      <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M3 6h18M6 12h12M10 18h4" />
      </svg>
      <span className="text-[var(--muted)] uppercase tracking-widest">{label}</span>
      <span className="font-medium">{current}</span>
      <svg
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>
  );
}

// Wysokość jak SortPill (32 px): py-1 pigułki + py-1 przycisku + linia text-xs.
function PerPageSwitch({
  label,
  current,
  onSelect,
}: {
  label: string;
  current: number;
  onSelect: (n: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="shrink-0 flex items-center gap-0.5 pl-4 pr-1 py-1 rounded-full border border-[var(--border)] text-xs font-sans whitespace-nowrap"
    >
      <span className="text-[var(--muted)] uppercase tracking-widest mr-1.5">{label}</span>
      {PER_PAGE_OPTIONS.map((n) => {
        const active = n === current;
        return (
          <button
            key={n}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (!active) onSelect(n);
            }}
            className={`px-2.5 py-1 rounded-full font-medium transition-colors ${
              active
                ? "bg-[var(--color-navy)] text-white"
                : "text-[var(--fg)] hover:text-[var(--color-gold)]"
            }`}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}

function ToggleSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`shrink-0 flex items-center gap-2.5 px-4 py-2 rounded-full text-xs font-sans uppercase tracking-widest transition-all whitespace-nowrap ${
        checked
          ? "bg-[var(--color-navy)] text-white border border-[var(--color-navy)] shadow-sm"
          : "border border-[var(--border)] text-[var(--muted)] hover:border-[var(--color-gold)] hover:text-[var(--color-gold)]"
      }`}
    >
      <span
        className={`relative inline-block w-7 h-4 rounded-full transition-colors ${
          checked ? "bg-[var(--color-gold)]" : "bg-[var(--border)]"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform ${
            checked ? "translate-x-3" : "translate-x-0"
          }`}
        />
      </span>
      {label}
    </button>
  );
}

function DropdownPanel({
  children,
  align,
}: {
  children: React.ReactNode;
  align: "left" | "right";
}) {
  return (
    <div
      className={`absolute top-full z-30 mt-2 p-4 bg-[var(--card-bg)] border border-[var(--border)] rounded-2xl shadow-2xl animate-dropdown-in max-w-[90vw] ${
        align === "right" ? "right-0" : "left-0 right-0 md:right-auto md:max-w-2xl"
      }`}
    >
      {children}
    </div>
  );
}

function ActiveChip({
  label,
  removeLabel,
  onRemove,
}: {
  label: string;
  removeLabel: string;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full text-xs font-sans bg-[var(--card-bg)] border border-[var(--border)] text-[var(--fg)]">
      {label}
      <button
        onClick={onRemove}
        aria-label={`${removeLabel}: ${label}`}
        className="w-4 h-4 rounded-full bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center text-[var(--muted)] hover:bg-red-50 hover:border-red-300 hover:text-red-500 dark:hover:bg-red-950 dark:hover:border-red-900 transition-colors"
      >
        <svg width="10" height="10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </span>
  );
}
