import { expect, test } from "@playwright/test";

// Mail o wysyłce linkuje do /konto/zamowienia/<id>. Klient bez sesji ma po
// zalogowaniu wrócić do tego zamówienia, więc adres musi przetrwać w ?next=.
// Test tylko czyta.
//
// URUCHAMIANIE: ustaw E2E_BASE_URL na localhost i dodaj --no-deps.
test.use({ storageState: { cookies: [], origins: [] } });

const CEL = "/konto/zamowienia/11111111-2222-3333-4444-555555555555";

test("wejście bez sesji na zamówienie: logowanie z adresem powrotu", async ({ page }) => {
  await page.goto(CEL);
  await expect(page).toHaveURL(`/logowanie?next=${encodeURIComponent(CEL)}`);
  // Hasło i Google: oba formularze niosą cel powrotu do akcji logowania.
  const hidden = page.locator('input[name="next"]');
  await expect(hidden).toHaveCount(2);
  for (const input of await hidden.all()) await expect(input).toHaveValue(CEL);
});
