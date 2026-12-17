import { test, expect } from "@playwright/test";

// Kotwice na nagłówkach poradnika (spec 2026-12-17). Spec NIC nie zapisuje —
// baza jest wspólna z produkcją. Kotwice wynikają z treści poradnika na
// produkcji (pomiar 2026-12-17); gdy artykuł się zmieni, dobierz nagłówki.
//
// URUCHAMIANIE: E2E_BASE_URL=http://localhost:3000 na buildzie. Bez niego
// playwright.config.ts celuje w PRODUKCJE (www.mollien.pl).

const URL = "/jak-wybrac-naroznik-do-salonu-kompletny-poradnik-przed-zakupem";

test("nagłówki poradnika mają kotwice, podobne nagłówki różne kotwice", async ({ page }) => {
  await page.goto(URL);
  // Selektor atrybutu, nie `h2#1-…`: id zaczynające się od cyfry to niepoprawny selektor CSS.
  await expect(page.locator('h2[id="1-dopasuj-wielkosc-naroznika-do-salonu"]')).toHaveText(
    "1. Dopasuj wielkość narożnika do salonu"
  );
  // nagłówek z treści bloku tekstowego
  await expect(page.locator('h2[id="naroznik-w-ksztalcie-l"]')).toHaveCount(1);
  // dwa podobne nagłówki różnią się numeracją, więc kotwice bez „-2"
  await expect(page.locator('h2[id="2-naroznik-l-czy-u-ktory-ksztalt-wybrac"]')).toHaveCount(1);
  await expect(page.locator('h2[id="naroznik-l-czy-u-ktory-ksztalt-wybrac"]')).toHaveCount(1);
});

test("adres z kotwicą przewija do nagłówka pod menu", async ({ page }) => {
  await page.goto(`${URL}#naroznik-w-ksztalcie-l`);
  const h = page.locator('h2[id="naroznik-w-ksztalcie-l"]');
  await expect(h).toBeInViewport();
  // Przewijanie do kotwicy bywa płynne — czekamy aż nagłówek się ustabilizuje.
  await expect
    .poll(async () => {
      const header = await page.locator("[data-sticky-header]").boundingBox();
      const box = await h.boundingBox();
      return box!.y - (header!.y + header!.height);
    })
    .toBeGreaterThanOrEqual(-1);
});
