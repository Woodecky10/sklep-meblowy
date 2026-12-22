import { test, expect, type Page } from "@playwright/test";

// Formularz na /kontakt (także reklamacje bez konta).
//
// ⚠️ Baza jest wspólna z produkcją — ten spec NIC nie wysyła: każdy POST jest
// przerywany w przeglądarce, a test wysyłki dodatkowo wypełnia pole-pułapkę,
// więc nawet przeciek nie zapisałby wiersza.
//
// URUCHAMIANIE: ustaw E2E_BASE_URL na localhost i dodaj --no-deps. Bez
// E2E_BASE_URL playwright.config.ts celuje w PRODUKCJE (www.mollien.pl).

// Formularz jest dla klientów bez konta — bez sesji admina.
test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue()
  );
});

const form = (page: Page) => page.locator("#formularz");

test("reklamacja z linku: temat, wymagany numer i podpowiedź", async ({ page }) => {
  await page.goto("/kontakt?temat=reklamacja&zamowienie=123");

  const topic = form(page).getByLabel("Temat");
  const orderNumber = form(page).getByLabel("Numer zamówienia");
  const hint = page.getByTestId("complaint-hint");

  await expect(form(page).getByRole("heading", { level: 2 })).toHaveText("Napisz do nas");
  await expect(topic).toHaveValue("reklamacja");
  await expect(orderNumber).toHaveValue("123");
  await expect(orderNumber).toHaveAttribute("required", "");
  await expect(hint).toBeVisible();
  await expect(hint.getByRole("link", { name: "Moich zamówieniach" })).toHaveAttribute(
    "href",
    "/konto/zamowienia"
  );

  await topic.selectOption("inne");
  await expect(orderNumber).not.toHaveAttribute("required", "");
  await expect(hint).toHaveCount(0);

  // Pole-pułapka jest w formularzu, ale poza ekranem i poza tabulacją.
  const trap = page.locator('input[name="strona_www"]');
  await expect(trap).toHaveCount(1);
  await expect(trap).not.toBeInViewport();
  await expect(trap).toHaveAttribute("tabindex", "-1");
});

test("link „formularz kontaktowy” na tej stronie przestawia temat i nie czyści treści", async ({
  page,
}) => {
  await page.goto("/kontakt");
  await expect(form(page).getByLabel("Temat")).toHaveValue("");
  await form(page).getByLabel("Wiadomość").fill("Noga od stołu jest pęknięta.");

  await page.locator("article").getByRole("link", { name: "formularz kontaktowy" }).click();

  await expect(form(page).getByLabel("Temat")).toHaveValue("reklamacja");
  await expect(form(page).getByLabel("Wiadomość")).toHaveValue("Noga od stołu jest pęknięta.");
});

test("nieudana wysyłka pokazuje błąd i zostawia wpisane dane", async ({ page }) => {
  await page.goto("/kontakt?temat=inne");
  await form(page).getByLabel("E-mail").fill("klient@example.com");
  await form(page).getByLabel("Wiadomość").fill("Proszę nie wysyłać — test.");
  await page.locator('input[name="strona_www"]').evaluate((el: HTMLInputElement) => {
    el.value = "test-e2e";
  });

  const post = page.waitForRequest((r) => r.method() === "POST" && r.url().includes("/kontakt"));
  await form(page).getByRole("button", { name: "Wyślij wiadomość" }).click();
  await post;

  await expect(form(page).getByRole("alert")).toContainText("Nie udało się wysłać wiadomości");
  await expect(form(page).getByLabel("E-mail")).toHaveValue("klient@example.com");
  await expect(form(page).getByLabel("Wiadomość")).toHaveValue("Proszę nie wysyłać — test.");
});

test.describe("bez JavaScriptu", () => {
  test.use({ javaScriptEnabled: false });

  test("formularza nie da się wysłać", async ({ page }) => {
    await page.goto("/kontakt?temat=inne");
    await expect(form(page).locator("form")).toHaveAttribute("method", "post");
    await expect(form(page).getByRole("button", { name: "Wyślij wiadomość" })).toBeDisabled();
  });
});

// Odpowiedź akcji podstawia przeglądarka — żądanie nie dociera do serwera.
test("po wysłaniu potwierdzenie ma fokus i jest na ekranie", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/kontakt**", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          contentType: "text/x-component",
          body: '0:{"a":"$@1","f":""}\n1:{"ok":true,"message":"Wiadomość testowa"}\n',
        })
      : route.fallback()
  );
  await page.goto("/kontakt?temat=inne");
  await form(page).getByLabel("E-mail").fill("klient@example.com");
  await form(page).getByLabel("Wiadomość").fill("Proszę nie wysyłać — test.");
  await form(page).getByRole("button", { name: "Wyślij wiadomość" }).click();

  const status = form(page).getByRole("status");
  await expect(status).toHaveText("Wiadomość testowa");
  await expect(status).toBeFocused();
  await expect(status).toBeInViewport();
});

test("/zwroty prowadzi do formularza", async ({ page }) => {
  await page.goto("/zwroty");
  await expect(
    page.locator("article").getByRole("link", { name: "formularz kontaktowy" })
  ).toHaveAttribute("href", "/kontakt?temat=reklamacja#formularz");
});

test("390 px: brak poziomego przewijania", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/kontakt?temat=reklamacja#formularz");
  await expect(form(page).getByRole("button", { name: "Wyślij wiadomość" })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("/zwroty: kafelki dla klienta z kontem i bez konta", async ({ page }) => {
  await page.goto("/zwroty");
  const section = page.locator("#reklamacja");

  await expect(section.getByRole("heading", { level: 2 })).toHaveText(
    "Chcesz złożyć reklamację?"
  );
  await expect(section.getByText("Zamówienie z konta")).toBeVisible();
  await expect(section.getByText("Zamówienie bez konta")).toBeVisible();
  await expect(section.getByRole("link", { name: "Moje zamówienia" })).toHaveAttribute(
    "href",
    "/konto/zamowienia"
  );

  await section.getByRole("link", { name: "Wypełnij formularz" }).click();

  await expect(page).toHaveURL(/\/kontakt\?temat=reklamacja#formularz$/);
  await expect(form(page).getByLabel("Temat")).toHaveValue("reklamacja");
});

test("390 px: /zwroty bez poziomego przewijania", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/zwroty");
  await expect(page.getByRole("link", { name: "Wypełnij formularz" })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
