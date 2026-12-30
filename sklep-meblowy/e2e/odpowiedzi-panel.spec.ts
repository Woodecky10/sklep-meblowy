import { test, expect } from "@playwright/test";

// Odpowiadanie klientom z panelu (spec 2026-12-30). WYŁĄCZNIE czytający: NIE
// klika „Wyślij odpowiedź” — mail poszedłby do prawdziwego klienta, a baza jest
// wspólna z produkcją.
//
// URUCHAMIANIE: E2E_BASE_URL=http://localhost:3000 na buildzie (+ --no-deps).
// Bez E2E_BASE_URL playwright.config.ts celuje w PRODUKCJĘ.

for (const screen of [
  { path: "/admin/zapytania", heading: "Zapytania klientów" },
  { path: "/admin/reklamacje", heading: "Reklamacje" },
]) {
  test(`${screen.path}: odpowiedź pisze się w panelu, bez mailto:`, async ({ page }) => {
    await page.goto(screen.path);
    await expect(page.getByRole("heading", { name: screen.heading, level: 1 })).toBeVisible();
    await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0);

    const main = page.locator("main");
    const open = main.getByRole("button", { name: /^Odpowiedz( ponownie)?$/ }).first();
    test.skip((await open.count()) === 0, "lista jest pusta");

    await open.click();
    const field = main.getByLabel("Odpowiedź do klienta");
    await expect(field).toBeVisible();
    await main.getByRole("button", { name: "Anuluj" }).click();
    await expect(field).toHaveCount(0);
  });
}
