import { describe, it, expect } from "vitest";
import {
  FEATURE_PARAM_PREFIX,
  FEATURE_PARAM_SEPARATOR,
  DEFAULT_FILTERABLE_FEATURE_KEYS,
  collectFeatureFacets,
  collectFeatureKeyStats,
  hiddenFeatureParams,
  localizeFeatureFacets,
  normalizeFilterableKeys,
  productMatchesFeatureFilters,
  parseFeatureFilterParams,
  resolveFilterableKeys,
  validateFilterableKeys,
} from "../feature-filter";

const rows = (...features: unknown[]) => features.map((f) => ({ features: f }));

describe("collectFeatureFacets", () => {
  it("grupuje po kanonicznych kluczach w kolejności DEFAULT_FILTERABLE_FEATURE_KEYS", () => {
    const out = collectFeatureFacets(
      rows(
        [{ key: "Wysokość nóżek", value: "15 cm" }],
        [{ key: "Powierzchnia spania", value: "160x200" }],
        [{ key: "Pojemnik na pościel", value: "Tak" }]
      ),
      DEFAULT_FILTERABLE_FEATURE_KEYS
    );
    expect(out.map((g) => g.name)).toEqual([
      "Powierzchnia spania",
      "Pojemnik na pościel",
      "Wysokość nóżek",
    ]);
    expect(out.map((g) => g.slug)).toEqual([
      "powierzchnia-spania",
      "pojemnik-na-posciel",
      "wysokosc-nozek",
    ]);
  });

  it("Producent jest filtrem: ostatnia grupa, wartości z produktów, etykieta DE „Hersteller”", () => {
    const out = collectFeatureFacets(
      rows(
        [{ key: "Producent", value: "Meble Kowalski" }],
        [{ key: "producent ", value: "Fabryka XYZ" }],
        [{ key: "Wysokość nóżek", value: "15 cm" }]
      ),
      DEFAULT_FILTERABLE_FEATURE_KEYS
    );
    expect(out.map((g) => g.name)).toEqual(["Wysokość nóżek", "Producent"]);
    expect(out[1]).toEqual({
      slug: "producent",
      name: "Producent",
      values: ["Fabryka XYZ", "Meble Kowalski"],
    });
    expect(localizeFeatureFacets(out, "de")[1].label).toBe("Hersteller");
    expect(localizeFeatureFacets(out, "pl")[1].label).toBe("Producent");
  });

  it("dopasowuje klucz case-insensitive po trim, nazwa grupy = kanoniczna", () => {
    const out = collectFeatureFacets(
      rows([{ key: "  POJEMNIK NA POŚCIEL ", value: "Tak" }]),
      DEFAULT_FILTERABLE_FEATURE_KEYS
    );
    expect(out).toEqual([
      { slug: "pojemnik-na-posciel", name: "Pojemnik na pościel", values: ["Tak"] },
    ]);
  });

  it("dedupe wartości po trim (pierwsza pisownia wygrywa) + sort numeric pl", () => {
    const out = collectFeatureFacets(
      rows(
        [{ key: "Powierzchnia spania", value: "160x200" }],
        [{ key: "Powierzchnia spania", value: " 160x200 " }],
        [{ key: "Powierzchnia spania", value: "80x200" }],
        [{ key: "Wysokość nóżek", value: "15 cm" }],
        [{ key: "Wysokość nóżek", value: "4,5 cm" }],
        [{ key: "Wysokość nóżek", value: "1 cm" }]
      ),
      DEFAULT_FILTERABLE_FEATURE_KEYS
    );
    expect(out[0].values).toEqual(["80x200", "160x200"]);
    expect(out[1].values).toEqual(["1 cm", "4,5 cm", "15 cm"]);
  });

  it("pomija: klucze spoza listy, wartości z separatorem, puste, śmieciowe wejścia", () => {
    const out = collectFeatureFacets(
      rows(
        [{ key: "Materac wbudowany", value: "Tak" }],
        [{ key: "Wysokość nóżek", value: `1${FEATURE_PARAM_SEPARATOR}2 cm` }],
        [{ key: "Wysokość nóżek", value: "   " }],
        [{ key: 7, value: "x" }, { value: "bez klucza" }, "tekst", null],
        "nie-tablica",
        null,
        [{ key: "Wysokość nóżek", value: "15 cm" }]
      ),
      DEFAULT_FILTERABLE_FEATURE_KEYS
    );
    expect(out).toEqual([
      { slug: "wysokosc-nozek", name: "Wysokość nóżek", values: ["15 cm"] },
    ]);
  });

  it("dedupe wartości case-insensitive (pierwsza pisownia wygrywa)", () => {
    const out = collectFeatureFacets(
      rows(
        [{ key: "Pojemnik na pościel", value: "Tak" }],
        [{ key: "Pojemnik na pościel", value: "TAK" }]
      ),
      DEFAULT_FILTERABLE_FEATURE_KEYS
    );
    expect(out).toEqual([
      { slug: "pojemnik-na-posciel", name: "Pojemnik na pościel", values: ["Tak"] },
    ]);
  });

  it("puste grupy wypadają (brak danych → [])", () => {
    expect(collectFeatureFacets([], DEFAULT_FILTERABLE_FEATURE_KEYS)).toEqual([]);
  });
});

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
  it("po obcięciu do 100 znaków ucina też spację na końcu", () => {
    const out = normalizeFilterableKeys([" " + "x".repeat(99) + " y"]);
    expect(out).toEqual(["x".repeat(99)]);
    expect(out[0]).toBe(out[0].trimEnd());
  });
  it("dedupe po slugu URL (diakrytyki, ł→l) — pierwsza pisownia wygrywa", () => {
    expect(normalizeFilterableKeys(["Wysokość nóżek", "Wysokosc nozek"])).toEqual(["Wysokość nóżek"]);
  });
  it("klucz bez slugu (same znaki specjalne) odpada", () => {
    expect(normalizeFilterableKeys(["???", "Kolor"])).toEqual(["Kolor"]);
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
  it("klucze o tym samym slugu URL → jeden (pierwsza pisownia)", () => {
    expect(validateFilterableKeys(["Wysokość nóżek", "Wysokosc nozek"])).toEqual({ ok: true, keys: ["Wysokość nóżek"] });
  });
  it("sam klucz bez slugu → błąd pustej listy", () => {
    expect(validateFilterableKeys(["???"])).toEqual({ ok: false, error: "Wybierz przynajmniej jeden parametr jako filtr" });
  });
});

describe("hiddenFeatureParams", () => {
  it("zwraca tylko cecha_* spoza podanych slugów, z rozbitymi wartościami", () => {
    const sp = new URLSearchParams("cecha_producent=Meble+Kowalski|Inny&cecha_kolor=Szary&kategoria=sofy");
    expect(hiddenFeatureParams(sp, ["kolor"])).toEqual([
      { param: "cecha_producent", slug: "producent", values: ["Meble Kowalski", "Inny"] },
    ]);
  });
  it("brak ukrytych / puste wartości / zły slug → []", () => {
    const sp = new URLSearchParams("cecha_kolor=Szary&cecha_x=&cecha_Zły!=a");
    expect(hiddenFeatureParams(sp, ["kolor"])).toEqual([]);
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
  it("remis po produktach → kolejność alfabetyczna po polsku (ł po l)", () => {
    const out = collectFeatureKeyStats(
      rows([{ key: "Łączenie", value: "a" }, { key: "Lampa", value: "b" }])
    );
    expect(out.map((s) => s.key)).toEqual(["Lampa", "Łączenie"]);
  });
});

describe("localizeFeatureFacets", () => {
  const groups = collectFeatureFacets(
    rows(
      [{ key: "Powierzchnia spania", value: "160x200" }],
      [{ key: "Pojemnik na pościel", value: "Tak" }]
    ),
    DEFAULT_FILTERABLE_FEATURE_KEYS
  );
  it("pl: label = nazwa/wartość surowa", () => {
    const out = localizeFeatureFacets(groups, "pl");
    expect(out[0]).toEqual({
      slug: "powierzchnia-spania",
      label: "Powierzchnia spania",
      values: [{ value: "160x200", label: "160x200" }],
    });
  });
  it("de: label grupy z FEATURE_KEY_DE, wartość Tak→Ja, wymiary bez zmian", () => {
    const out = localizeFeatureFacets(groups, "de");
    expect(out[0].label).toBe("Liegefläche");
    expect(out[0].values[0]).toEqual({ value: "160x200", label: "160x200" });
    expect(out[1].label).toBe("Bettkasten");
    expect(out[1].values[0]).toEqual({ value: "Tak", label: "Ja" });
  });
});

describe("productMatchesFeatureFilters", () => {
  const features = [
    { key: "Powierzchnia spania", value: "160x200" },
    { key: "pojemnik na pościel", value: " Tak " },
  ];
  it("pusty wybór → pasuje wszystko", () => {
    expect(productMatchesFeatureFilters(features, {})).toBe(true);
    expect(productMatchesFeatureFilters(null, {})).toBe(true);
  });
  it("OR w grupie, klucz case-insensitive, wartości po trim", () => {
    expect(
      productMatchesFeatureFilters(features, {
        "powierzchnia-spania": ["80x200", "160x200"],
        "pojemnik-na-posciel": ["Tak"],
      })
    ).toBe(true);
  });
  it("AND między grupami — jedna niepasująca grupa odrzuca", () => {
    expect(
      productMatchesFeatureFilters(features, {
        "powierzchnia-spania": ["160x200"],
        "wysokosc-nozek": ["15 cm"],
      })
    ).toBe(false);
  });
  it("dopasowanie wartości case-insensitive (Tak ↔ TAK)", () => {
    expect(
      productMatchesFeatureFilters([{ key: "Pojemnik na pościel", value: "TAK" }], {
        "pojemnik-na-posciel": ["Tak"],
      })
    ).toBe(true);
    expect(
      productMatchesFeatureFilters([{ key: "Pojemnik na pościel", value: "Tak" }], {
        "pojemnik-na-posciel": ["TAK"],
      })
    ).toBe(true);
  });
  it("brak parametru / śmieciowe features przy aktywnej grupie → false", () => {
    expect(
      productMatchesFeatureFilters(null, { "wysokosc-nozek": ["15 cm"] })
    ).toBe(false);
    expect(
      productMatchesFeatureFilters("śmieć", { "wysokosc-nozek": ["15 cm"] })
    ).toBe(false);
  });
});

describe("parseFeatureFilterParams", () => {
  it("czyta cecha_<slug>, splituje po separatorze, trim, puste odpadają", () => {
    expect(
      parseFeatureFilterParams({
        [`${FEATURE_PARAM_PREFIX}wysokosc-nozek`]: `1 cm${FEATURE_PARAM_SEPARATOR} 4,5 cm ${FEATURE_PARAM_SEPARATOR}`,
        [`${FEATURE_PARAM_PREFIX}powierzchnia-spania`]: ["80x200", "ignored-second"],
        [`${FEATURE_PARAM_PREFIX}ZłY_slug!`]: "x",
        cecha_pusty: "  ",
        inne: "y",
      })
    ).toEqual({
      "wysokosc-nozek": ["1 cm", "4,5 cm"],
      "powierzchnia-spania": ["80x200"],
    });
  });
});
