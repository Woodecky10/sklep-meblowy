import { test, expect } from "@playwright/test";

// Pisanie do klientów z panelu (specy 2026-12-30). WYŁĄCZNIE czytający: NIE
// klika „Wyślij…” — mail poszedłby do prawdziwego klienta, a baza jest
// wspólna z produkcją.
//
// URUCHAMIANIE: E2E_BASE_URL=http://localhost:3000 na buildzie (+ --no-deps).
// Bez E2E_BASE_URL playwright.config.ts celuje w PRODUKCJĘ.

for (const screen of [
  {
    path: "/admin/zapytania",
    heading: "Zapytania klientów",
    open: /^Odpowiedz( ponownie)?$/,
    field: "Odpowiedź do klienta",
  },
  {
    path: "/admin/reklamacje",
    heading: "Reklamacje",
    open: /^Odpowiedz( ponownie)?$/,
    field: "Odpowiedź do klienta",
  },
  {
    path: "/admin/probki",
    heading: "Zamówienia próbek",
    open: /^Napisz (do klienta|ponownie)$/,
    field: "Wiadomość do klienta",
  },
]) {
  test(`${screen.path}: do klienta pisze się w panelu, bez mailto:`, async ({ page }) => {
    await page.goto(screen.path);
    await expect(page.getByRole("heading", { name: screen.heading, level: 1 })).toBeVisible();
    await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0);

    const main = page.locator("main");
    const open = main.getByRole("button", { name: screen.open }).first();
    test.skip((await open.count()) === 0, "lista jest pusta");

    await open.click();
    const field = main.getByLabel(screen.field);
    await expect(field).toBeVisible();
    // exact: w Próbkach obok jest „Anuluj zamówienie”.
    await main.getByRole("button", { name: "Anuluj", exact: true }).click();
    await expect(field).toHaveCount(0);
  });
}
