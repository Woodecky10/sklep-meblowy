import { test, expect } from "@playwright/test";

// Ekran „Filtry w sklepie” (spec 2026-12-21). WYŁĄCZNIE czytający: nie klika
// „Zapisz filtry” — baza jest wspólna z produkcją.
//
// URUCHAMIANIE: E2E_BASE_URL=http://localhost:3000 na buildzie (+ --no-deps).
// Bez E2E_BASE_URL playwright.config.ts celuje w PRODUKCJĘ.

test("ekran „Filtry w sklepie” pokazuje obie listy ze statystykami", async ({ page }) => {
  await page.goto("/admin/filtry");
  await expect(page.getByRole("heading", { name: "Filtry w sklepie", level: 1 })).toBeVisible();
  await expect(page.getByText("Pokazywane w sklepie (w tej kolejności)")).toBeVisible();
  await expect(page.getByText("Pozostałe parametry z produktów")).toBeVisible();
  await expect(page.getByRole("button", { name: "Usuń „Powierzchnia spania” z filtrów" })).toBeVisible();
  await expect(page.getByText(/\d+ prod\. · \d+ warto(ść|ści)/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Filtry", exact: true })).toBeVisible();
});
