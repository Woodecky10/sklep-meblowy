import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@react-email/components";

const getOrderByIdMock = vi.fn();
const sendMailMock = vi.fn();

vi.mock("../orders", () => ({
  getOrderById: (...args: unknown[]) => getOrderByIdMock(...args),
  getProfilesByIds: vi.fn(async () => ({ u1: { email: "konto@example.com" } })),
}));
vi.mock("../mail/send", () => ({
  sendMail: (...args: unknown[]) => sendMailMock(...args),
}));
// Bez mocka getMailBranding() czytałoby store_settings z produkcyjnej bazy.
vi.mock("../mail/branding-server", async () => {
  const { brandingFromRaw } = await import("../mail/branding");
  return { getMailBranding: vi.fn(async () => brandingFromRaw(null)) };
});

import { brandingFromRaw } from "../mail/branding";
import {
  notifyOrderPlaced,
  notifyOrderUpdated,
  notifyStatusChange,
} from "../mail/notify-order";
import { OrderConfirmation } from "../mail/templates/OrderConfirmation";
import { OrderShipped } from "../mail/templates/OrderShipped";
import type { Order } from "../types";

const BASE = "https://sklep.example.com";

function order(over: Record<string, unknown> = {}) {
  return {
    id: "o1",
    user_id: null,
    guest_email: "klient@example.com",
    status: "shipped",
    total: 100,
    currency: "pln",
    shipping_address: {
      fullname: "Jan Testowy",
      street: "Testowa 1",
      postal_code: "00-001",
      city: "Warszawa",
    },
    payment_method: "online",
    promo_discount: 0,
    bundle_discount: 0,
    order_number: 123,
    items: [],
    ...over,
  } as unknown as Order;
}

const account = () => order({ user_id: "u1", guest_email: null });

function shipped(hasAccount: boolean, locale: "pl" | "de" = "pl") {
  const orderUrl = `${BASE}/konto/zamowienia/o1`;
  return render(
    OrderShipped({
      order: order(),
      branding: brandingFromRaw(null),
      locale,
      orderUrl,
      hasAccount,
      complaintUrl: hasAccount
        ? orderUrl
        : `${BASE}/kontakt?temat=reklamacja&zamowienie=123#formularz`,
    })
  );
}

function confirmation(
  hasAccount: boolean,
  kind: "placed" | "updated",
  locale: "pl" | "de" = "pl"
) {
  return render(
    OrderConfirmation({
      order: order(),
      items: [],
      branding: brandingFromRaw(null),
      locale,
      orderUrl: `${BASE}/konto/zamowienia/o1`,
      hasAccount,
      kind,
      returnsUrl: `${BASE}${locale === "de" ? "/de" : ""}/zwroty`,
    })
  );
}

// Href linku (<a>), którego treść zawiera `label`.
function hrefOf(html: string, label: string): string | undefined {
  for (const m of html.matchAll(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (m[2].includes(label)) return m[1].replaceAll("&amp;", "&");
  }
}

describe("OrderShipped — gdzie zgłosić problem", () => {
  it("z kontem: przycisk „Zgłoś problem” prowadzi do zamówienia", async () => {
    const html = await shipped(true);
    expect(html).toContain("Coś jest nie tak z zamówieniem?");
    expect(hrefOf(html, "Zgłoś problem")).toBe(`${BASE}/konto/zamowienia/o1`);
    expect(hrefOf(html, "Zobacz zamówienie")).toBe(`${BASE}/konto/zamowienia/o1`);
  });

  it("bez konta: przycisk prowadzi do formularza z numerem zamówienia", async () => {
    const html = await shipped(false);
    expect(html).toContain("Coś jest nie tak z zamówieniem?");
    expect(html).toContain("/kontakt?temat=reklamacja&amp;zamowienie=123");
    expect(hrefOf(html, "Zgłoś problem")).toBe(
      `${BASE}/kontakt?temat=reklamacja&zamowienie=123#formularz`
    );
    expect(html).not.toContain("/konto/zamowienia/");
  });

  it("DE: niemiecki tekst", async () => {
    const html = await shipped(false, "de");
    expect(html).toContain("Stimmt etwas mit Ihrer Bestellung nicht?");
    expect(hrefOf(html, "Problem melden")).toContain("temat=reklamacja");
    expect(html).not.toContain("Zgłoś problem");
  });
});

describe("OrderConfirmation — zdanie o reklamacji", () => {
  for (const kind of ["placed", "updated"] as const) {
    for (const hasAccount of [true, false]) {
      it(`${kind}, ${hasAccount ? "z kontem" : "bez konta"}: link do /zwroty`, async () => {
        const html = await confirmation(hasAccount, kind);
        expect(html).toContain(
          "Gdyby po dostawie coś było nie tak, sprawdź, jak zgłosić reklamację:"
        );
        expect(hrefOf(html, "Zwroty i reklamacje")).toBe(`${BASE}/zwroty`);
        expect(html).not.toContain("Zgłoś problem");
        if (!hasAccount) expect(html).not.toContain("/konto/zamowienia/");
      });
    }
  }

  it("DE: niemiecki tekst i link z /de", async () => {
    const html = await confirmation(false, "placed", "de");
    expect(html).toContain(
      "Falls nach der Lieferung etwas nicht stimmt, erfahren Sie hier, wie Sie reklamieren:"
    );
    expect(hrefOf(html, "Rückgabe und Reklamation")).toBe(`${BASE}/de/zwroty`);
  });
});

describe("notify-order składa pełne adresy", () => {
  beforeEach(() => {
    getOrderByIdMock.mockReset();
    sendMailMock.mockReset();
    sendMailMock.mockResolvedValue(true);
    vi.stubEnv("NEXT_PUBLIC_APP_URL", BASE);
    vi.stubEnv("MAIL_ADMIN_TO", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  const sentHtml = () => sendMailMock.mock.calls[0][0].html as string;
  const de = { currency: "eur", fx_rate: 4.3 };

  it("wysyłka bez konta: formularz", async () => {
    getOrderByIdMock.mockResolvedValue(order());
    await notifyStatusChange("o1", "shipped", "processing");
    expect(hrefOf(sentHtml(), "Zgłoś problem")).toBe(
      `${BASE}/kontakt?temat=reklamacja&zamowienie=123#formularz`
    );
  });

  it("wysyłka z kontem: strona zamówienia", async () => {
    getOrderByIdMock.mockResolvedValue(account());
    await notifyStatusChange("o1", "shipped", "processing");
    expect(hrefOf(sentHtml(), "Zgłoś problem")).toBe(`${BASE}/konto/zamowienia/o1`);
  });

  it("wysyłka DE bez konta: formularz pod /de", async () => {
    getOrderByIdMock.mockResolvedValue(order(de));
    await notifyStatusChange("o1", "shipped", "processing");
    expect(hrefOf(sentHtml(), "Problem melden")).toBe(
      `${BASE}/de/kontakt?temat=reklamacja&zamowienie=123#formularz`
    );
  });

  it("potwierdzenie bez konta: żadnego linku do konta", async () => {
    getOrderByIdMock.mockResolvedValue(order());
    await notifyOrderPlaced("o1");
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sentHtml()).not.toContain("/konto/zamowienia/");
  });

  for (const [name, notify] of [
    ["potwierdzenie", notifyOrderPlaced],
    ["po edycji", notifyOrderUpdated],
  ] as const) {
    it(`${name}: /zwroty, a w DE /de/zwroty`, async () => {
      getOrderByIdMock.mockResolvedValue(order());
      await notify("o1");
      expect(hrefOf(sentHtml(), "Zwroty i reklamacje")).toBe(`${BASE}/zwroty`);

      sendMailMock.mockClear();
      getOrderByIdMock.mockResolvedValue(order(de));
      await notify("o1");
      expect(hrefOf(sentHtml(), "Rückgabe und Reklamation")).toBe(`${BASE}/de/zwroty`);
    });
  }
});
