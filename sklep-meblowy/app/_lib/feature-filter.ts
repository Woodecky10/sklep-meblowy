// Filtry z parametrów produktu (?cecha_<slug>=w1|w2) na /sklep. Czyste
// funkcje (bez importów server-only) — wzorzec option-filter.ts. Separator
// "|" zamiast CSV: wartości typu "4,5 cm" mają przecinek w środku.
import { normalizeOptionName, optionParamSlug } from "./option-filter";
import { FEATURE_KEY_DE, FEATURE_VALUE_DE } from "./de-content-maps";
import type { Locale } from "./i18n";

export const FEATURE_PARAM_PREFIX = "cecha_";
export const FEATURE_PARAM_SEPARATOR = "|";

// Lista parametrów-filtrów jest teraz w bazie (store_settings.
// filterable_feature_keys, edycja w /admin/filtry); kolejność = kolejność
// sekcji w FilterBarze. Ta stała to zapas (gdy w bazie pusto/błąd) oraz
// wartość startowa migracji 89.
export const DEFAULT_FILTERABLE_FEATURE_KEYS: readonly string[] = [
  "Powierzchnia spania",
  "Pojemnik na pościel",
  "Tył mebla tapicerowany",
  "Wysokość nóżek",
  "Producent",
];

export const MAX_FILTERABLE_FEATURE_KEYS = 30;
const MAX_FEATURE_KEY_LENGTH = 100;

export type FeatureFacetGroup = {
  slug: string; // część parametru: ?cecha_<slug>=
  name: string; // nazwa PL z listy kluczy (pisownia z listy)
  values: string[]; // surowe wartości PL — niosą URL i dopasowanie
};

export type LocalizedFeatureFacet = {
  slug: string;
  label: string;
  values: { value: string; label: string }[];
};

// Surowa kolumna features (jsonb) → [{key, value}] z pominięciem śmieci.
function featureEntries(features: unknown): { key: string; value: string }[] {
  if (!Array.isArray(features)) return [];
  const out: { key: string; value: string }[] = [];
  for (const item of features) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { key?: unknown; value?: unknown };
    if (typeof rec.key !== "string" || typeof rec.value !== "string") continue;
    const key = rec.key.trim();
    const value = rec.value.trim();
    if (!key || !value) continue;
    out.push({ key, value });
  }
  return out;
}

// Agreguje wartości filtrowanych parametrów z aktywnych produktów w grupy
// facetów. Klucz dopasowany case-insensitive po trim; dedupe wartości
// (pierwsza pisownia wygrywa); wartość z separatorem nie przeżyje rundy
// przez URL — nie staje się filtrem. Grupy w kolejności listy, puste odpadają.
export function collectFeatureFacets(
  rows: { features: unknown }[],
  keys: readonly string[]
): FeatureFacetGroup[] {
  const byNorm = new Map(keys.map((k) => [normalizeOptionName(k), k]));
  const groups = new Map<string, Map<string, string>>(); // canonical → norm(value) → value
  for (const row of rows) {
    for (const { key, value } of featureEntries(row.features)) {
      const canonical = byNorm.get(normalizeOptionName(key));
      if (!canonical) continue;
      if (value.includes(FEATURE_PARAM_SEPARATOR)) continue;
      let values = groups.get(canonical);
      if (!values) {
        values = new Map();
        groups.set(canonical, values);
      }
      const dedupe = value.toLowerCase();
      if (!values.has(dedupe)) values.set(dedupe, value);
    }
  }
  return keys.filter((k) => groups.has(k)).map((name) => ({
    slug: optionParamSlug(name),
    name,
    values: [...groups.get(name)!.values()].sort((a, b) =>
      a.localeCompare(b, "pl", { numeric: true })
    ),
  }));
}

// Surowa wartość z bazy/formularza → czysta lista kluczy: trim, max 100
// znaków, bez pustych i nie-stringów, dedupe po slugu URL (optionParamSlug;
// pierwsza pisownia wygrywa), max 30 pozycji.
export function normalizeFilterableKeys(raw: unknown): string[] {
  return dedupeKeys(raw).slice(0, MAX_FILTERABLE_FEATURE_KEYS);
}

function dedupeKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const key = item.trim().slice(0, MAX_FEATURE_KEY_LENGTH).trim();
    if (!key) continue;
    // Slug URL, nie sama nazwa: facet i dopasowanie produktów liczą się po
    // optionParamSlug, więc „Wysokość nóżek” i „Wysokosc nozek” to jeden filtr.
    // Pusty slug (same znaki specjalne) dałby param, który parser odrzuca.
    const slug = optionParamSlug(key);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(key);
  }
  return out;
}

// Lista do użycia w sklepie: pusta/uszkodzona → domyślne klucze.
export function resolveFilterableKeys(raw: unknown): string[] {
  const keys = normalizeFilterableKeys(raw);
  return keys.length > 0 ? keys : [...DEFAULT_FILTERABLE_FEATURE_KEYS];
}

// Walidacja zapisu z panelu: sprawdza po dedupe, ale przed ucięciem do 30.
export function validateFilterableKeys(
  raw: unknown
): { ok: true; keys: string[] } | { ok: false; error: string } {
  const keys = dedupeKeys(raw);
  if (keys.length === 0) {
    return { ok: false, error: "Wybierz przynajmniej jeden parametr jako filtr" };
  }
  if (keys.length > MAX_FILTERABLE_FEATURE_KEYS) {
    return { ok: false, error: `Maksymalnie ${MAX_FILTERABLE_FEATURE_KEYS} filtrów` };
  }
  return { ok: true, keys };
}

export type FeatureKeyStat = { key: string; products: number; values: number };

// Statystyki kluczy parametrów z produktów (do wyboru w panelu): ile
// produktów ma klucz i ile ma różnych wartości. Klucze po normalizeOptionName.
export function collectFeatureKeyStats(
  rows: { features: unknown }[]
): FeatureKeyStat[] {
  const stats = new Map<string, { key: string; products: number; values: Set<string> }>();
  for (const row of rows) {
    const seenInRow = new Set<string>();
    for (const { key, value } of featureEntries(row.features)) {
      const norm = normalizeOptionName(key);
      let stat = stats.get(norm);
      if (!stat) {
        stat = { key, products: 0, values: new Set() };
        stats.set(norm, stat);
      }
      if (!seenInRow.has(norm)) {
        seenInRow.add(norm);
        stat.products += 1;
      }
      stat.values.add(value.trim().toLowerCase());
    }
  }
  return [...stats.values()]
    .map((s) => ({ key: s.key, products: s.products, values: s.values.size }))
    .sort((a, b) => b.products - a.products || a.key.localeCompare(b.key, "pl"));
}

// Projekcja grup na locale — value zostaje PL/surowe (niesie URL i filtr),
// label z map DE z fallbackiem (kody wymiarów "80x200"/"15 cm" bez zmian).
export function localizeFeatureFacets(
  groups: FeatureFacetGroup[],
  locale: Locale
): LocalizedFeatureFacet[] {
  const de = locale === "de";
  return groups.map((g) => ({
    slug: g.slug,
    label: de ? (FEATURE_KEY_DE[g.name] ?? g.name) : g.name,
    values: g.values.map((v) => ({
      value: v,
      label: de ? (FEATURE_VALUE_DE[v] ?? v) : v,
    })),
  }));
}

// selected: slug → wybrane wartości. Produkt pasuje, gdy dla KAŻDEJ grupy ma
// parametr o tym slugu z ≥1 wybraną wartością (OR w grupie, AND między
// grupami). Brak parametru = brak dopasowania (spójnie z opcjami/tkaniną).
// Dopasowanie wartości bez rozróżniania wielkości liter — spójnie z dedupe
// facetów (collectFeatureFacets), inaczej "Tak" vs "TAK" gubiłyby produkty;
// klucz i tak jest case-insensitive przez slug.
export function productMatchesFeatureFilters(
  features: unknown,
  selected: Record<string, string[]>
): boolean {
  const active = Object.entries(selected).filter(([, v]) => v.length > 0);
  if (active.length === 0) return true;
  const entries = featureEntries(features);
  for (const [slug, wanted] of active) {
    const values = new Set<string>();
    for (const { key, value } of entries) {
      if (optionParamSlug(key) !== slug) continue;
      values.add(value.toLowerCase());
    }
    if (!wanted.some((w) => values.has(w.trim().toLowerCase()))) return false;
  }
  return true;
}

// Parsuje searchParams strony: ?cecha_<slug>=w1|w2 → { slug: [w1, w2] }.
// Niepoprawne slugi/puste wartości ignorowane — żaden URL nie wywoła błędu.
export function parseFeatureFilterParams(
  sp: Record<string, string | string[] | undefined>
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [key, raw] of Object.entries(sp)) {
    if (!key.startsWith(FEATURE_PARAM_PREFIX)) continue;
    const slug = key.slice(FEATURE_PARAM_PREFIX.length);
    if (!/^[a-z0-9-]+$/.test(slug)) continue;
    const value = Array.isArray(raw) ? raw[0] : raw;
    const values = (value ?? "")
      .split(FEATURE_PARAM_SEPARATOR)
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length > 0) out[slug] = values;
  }
  return out;
}

// Parametry cecha_* z URL-a, których slug NIE ma już sekcji w filtrach (np.
// właścicielka usunęła filtr, a stary link zostaje). Serwer nadal nimi
// zawęża listę, więc pasek filtrów musi je pokazać i pozwolić zdjąć.
export function hiddenFeatureParams(
  params: URLSearchParams,
  facetSlugs: readonly string[]
): { param: string; slug: string; values: string[] }[] {
  const known = new Set(facetSlugs);
  const parsed = parseFeatureFilterParams(Object.fromEntries(params.entries()));
  return Object.entries(parsed)
    .filter(([slug]) => !known.has(slug))
    .map(([slug, values]) => ({ param: `${FEATURE_PARAM_PREFIX}${slug}`, slug, values }));
}
