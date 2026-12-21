import { test, expect } from "@playwright/test";

// Blok „Kafelki artykułów" jest w oknie dodawania sekcji (spec 2026-12-21).
// WYŁĄCZNIE czytający: otwiera okno i zamyka je BEZ dodawania — baza jest
// wspólna z produkcją.
//
// URUCHAMIANIE: E2E_BASE_URL=http://localhost:3000 na buildzie (+ --no-deps).
// Bez E2E_BASE_URL playwright.config.ts celuje w PRODUKCJĘ.

test("okno dodawania sekcji ma pozycję „Kafelki artykułów” z opisem", async ({ page }) => {
  await page.goto("/admin/podstrony");
  await page.getByRole("link", { name: "Edytuj", exact: true }).first().click();
  await page.waitForURL(/\/admin\/podstrony\/[^/]+$/);

  await page.getByRole("button", { name: "+ Dodaj sekcję" }).click();
  const dialog = page.getByRole("dialog", { name: "Dodaj sekcję" });
  await expect(dialog).toBeVisible();

  await expect(dialog.getByText("Kafelki artykułów", { exact: true })).toBeVisible();
  await expect(
    dialog.getByText("Siatka kafelków z linkami do artykułów: zdjęcie, tytuł i krótki opis.")
  ).toBeVisible();

  await dialog.getByRole("button", { name: "Zamknij" }).click();
  await expect(dialog).toBeHidden();
});
