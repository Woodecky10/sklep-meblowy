import { test, expect, type Locator, type Page } from "@playwright/test";

// Lupa na próbce tkaniny: klik w próbkę tylko ją wybiera, więc zdjęcie
// powiększa osobny przycisk obok niej. Test tylko czyta — nic nie zapisuje.
//
// URUCHAMIANIE: ustaw E2E_BASE_URL na localhost i dodaj --no-deps. Bez
// E2E_BASE_URL playwright.config.ts celuje w PRODUKCJE (www.mollien.pl).
//
// Produkt: Naroznik Amica U (ten sam co w fabric-group-cards.spec.ts).
const PRODUCT_ID = "fe545101-de29-4a59-a012-c881e9971205";
const ZOOM = /^Powiększ zdjęcie: /;
const COLORS_PILL_RE = /\d+ kolor(y|ow|ów)?/;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "mollien.cookie-consent",
      JSON.stringify({
        necessary: true,
        analytics: false,
        marketing: false,
        version: 1,
        decidedAt: new Date().toISOString(),
      })
    );
  });
});

// Rozwija pierwszą grupę cenową i pierwszą tkaninę z co najmniej dwoma
// zdjęciami kolorów; zwraca siatkę próbek tej tkaniny.
async function openFabric(scope: Locator): Promise<Locator> {
  const groups = scope.getByTestId("fabric-groups").first();
  await groups.locator("button[aria-expanded]").first().click();
  const toggles = groups.locator("button[aria-expanded]").filter({ hasText: COLORS_PILL_RE });
  for (let i = 0; i < (await toggles.count()); i++) {
    const toggle = toggles.nth(i);
    await toggle.click();
    const fabric = toggle.locator("xpath=..");
    if ((await fabric.getByRole("button", { name: ZOOM }).count()) >= 2) return fabric;
    await toggle.click();
  }
  throw new Error("brak tkaniny z dwoma zdjęciami kolorów");
}

const pressedStates = (scope: Locator) =>
  scope.locator("[aria-pressed]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-pressed")));

const colorOf = async (zoomButton: Locator) =>
  (await zoomButton.getAttribute("aria-label"))!.replace(ZOOM, "");

test("lupa powiększa zdjęcie bez wybierania, strzałka przechodzi po kolorach tkaniny", async ({ page }) => {
  await page.goto(`/produkt/${PRODUCT_ID}`);
  const fabric = await openFabric(page.locator("body"));
  const zooms = fabric.getByRole("button", { name: ZOOM });
  const first = await colorOf(zooms.nth(0));
  const second = await colorOf(zooms.nth(1));
  const before = await pressedStates(fabric);

  await zooms.nth(0).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("img")).toBeVisible();
  await expect(dialog.locator("figcaption")).toHaveText(first);

  // Zdjęcie idzie przez next/image, mieści się w 85% wysokości okna, a element
  // przylega do zdjęcia (inaczej klik obok niego nie zamykałby lupy).
  const img = dialog.locator("img");
  await expect(img).toHaveAttribute("src", /\/_next\/image/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  const size = await img.evaluate((el: HTMLImageElement) => ({
    box: el.clientWidth / el.clientHeight,
    natural: el.naturalWidth / el.naturalHeight,
    height: el.clientHeight,
    maxHeight: window.innerHeight * 0.85,
  }));
  expect(size.box).toBeCloseTo(size.natural, 1);
  expect(size.height).toBeLessThanOrEqual(size.maxHeight + 1);

  expect(await pressedStates(fabric)).toEqual(before);

  await page.keyboard.press("ArrowRight");
  await expect(dialog.locator("figcaption")).toHaveText(second);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(zooms.nth(0)).toBeFocused();
  expect(await pressedStates(fabric)).toEqual(before);

  // Klik w tło zamyka i też niczego nie wybiera.
  await zooms.nth(0).click();
  await dialog.click({ position: { x: 5, y: 200 } });
  await expect(dialog).toHaveCount(0);
  expect(await pressedStates(fabric)).toEqual(before);

  // Klik w samą próbkę (środek kółka) nadal ją wybiera.
  const swatch = fabric.locator("[aria-pressed]").first();
  const box = (await swatch.boundingBox())!;
  await swatch.click({ position: { x: box.width / 2, y: 32 } });
  await expect(swatch).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

// Karta mebla, który należy do zestawu i ma tkaniny, z otwartym oknem zestawu.
// Wejście przez linki (/zestawy → zestaw → mebel), więc „wstecz" jest nawigacją
// po stronie klienta.
async function openBundleDialog(page: Page): Promise<Locator | null> {
  await page.goto("/zestawy");
  await expect(page.locator("h1").first()).toBeVisible();
  const bundles = await page
    .locator('a[href*="/zestaw/"]')
    .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("href")!))]);
  for (const bundle of bundles) {
    await page.goto(bundle);
    await expect(page.locator("h1").first()).toBeVisible();
    const products = await page
      .locator('a[href*="/produkt/"]')
      .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("href")!))]);
    for (const product of products) {
      await page.goto(bundle);
      await page.locator(`a[href="${product}"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`${product}$`));
      const buy = page.getByRole("button", { name: "Kup w zestawie" }).first();
      if (!(await buy.waitFor({ timeout: 5_000 }).then(() => true, () => false))) continue;
      await buy.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      if ((await dialog.getByTestId("fabric-groups").count()) > 0) return dialog;
    }
  }
  return null;
}

const bodyOverflow = (page: Page) => page.evaluate(() => document.body.style.overflow);

test("okno zestawu: Escape zamyka najpierw lupę, dopiero potem okno", async ({ page }) => {
  const bundleDialog = await openBundleDialog(page);
  test.skip(!bundleDialog, "brak zestawu z tkaninami");
  const fabric = await openFabric(bundleDialog!);
  const zoom = fabric.getByRole("button", { name: ZOOM }).first();
  const before = await pressedStates(fabric);

  await zoom.click();
  await expect(page.getByRole("dialog")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(zoom).toBeFocused();

  // Klik w tło lupy nie zamyka okna zestawu i niczego nie wybiera.
  await zoom.click();
  await page.getByRole("dialog").last().click({ position: { x: 5, y: 200 } });
  await expect(page.getByRole("dialog")).toHaveCount(1);
  expect(await pressedStates(fabric)).toEqual(before);
  expect(await bodyOverflow(page)).toBe("hidden");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await bodyOverflow(page)).toBe("");
});

test("„wstecz” z otwartą lupą w oknie zestawu nie zostawia zablokowanego przewijania", async ({ page }) => {
  const bundleDialog = await openBundleDialog(page);
  test.skip(!bundleDialog, "brak zestawu z tkaninami");
  const fabric = await openFabric(bundleDialog!);
  await fabric.getByRole("button", { name: ZOOM }).first().click();
  await expect(page.getByRole("dialog")).toHaveCount(2);

  await page.goBack();
  await expect(page).toHaveURL(/\/zestaw\//);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => bodyOverflow(page)).toBe("");
});
