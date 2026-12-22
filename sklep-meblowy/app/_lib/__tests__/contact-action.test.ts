import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const insertMock = vi.fn();
const insertResultMock = vi.fn();
const countMock = vi.fn();
const notifyMock = vi.fn();
const localeMock = vi.fn();

vi.mock("@/app/_lib/supabase/server", () => ({
  createAdminClient: vi.fn(async () => ({
    from: (table: string) => ({
      insert: (row: unknown) => {
        insertMock(table, row);
        return { select: () => ({ single: async () => insertResultMock() }) };
      },
    }),
  })),
}));
vi.mock("@/app/_lib/inquiries", () => ({
  countRecentInquiries: (...a: unknown[]) => countMock(...a),
}));
vi.mock("@/app/_lib/i18n-server", () => ({ getLocale: () => localeMock() }));
vi.mock("@/app/_lib/contact-server", () => ({
  getContactInfo: vi.fn(async () => ({ email: "sklep@example.com", phone: null })),
}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("@/app/_lib/mail/customer-message-notify", () => ({
  notifyAdminInquiry: (...a: unknown[]) => notifyMock(...a),
}));

import { submitContact } from "@/app/(legal)/kontakt/actions";

function form(over: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const fields = {
    customer_name: "Anna Kowalska",
    customer_email: "Klient@Example.com",
    customer_phone: "",
    topic: "reklamacja",
    order_number: "123",
    message: "Noga od stołu jest pęknięta.",
    strona_www: "",
    ...over,
  };
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  localeMock.mockResolvedValue("pl");
  countMock.mockResolvedValue(0);
  insertResultMock.mockReturnValue({ data: { id: "id" }, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("submitContact", () => {
  it("zapisuje zapytanie bez produktu i powiadamia raz", async () => {
    const result = await submitContact(form());

    expect(result).toEqual({
      ok: true,
      message: "Dziękujemy! Wiadomość dotarła — odpowiemy na podany adres e-mail.",
    });
    expect(insertMock).toHaveBeenCalledTimes(1);
    expect(insertMock).toHaveBeenCalledWith("product_inquiries", {
      product_id: null,
      product_name: "Kontakt: Reklamacja",
      customer_name: "Anna Kowalska",
      customer_email: "klient@example.com",
      customer_phone: null,
      message: "Temat: Reklamacja\nNumer zamówienia: 123\n\nNoga od stołu jest pęknięta.",
    });
    expect(notifyMock).toHaveBeenCalledTimes(1);
    expect(notifyMock).toHaveBeenCalledWith("id");
  });

  it("błąd walidacji nie zapisuje", async () => {
    const result = await submitContact(form({ order_number: "" }));

    expect(result).toEqual({ ok: false, error: "Podaj numer zamówienia" });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("wypełnione pole-pułapka: błąd z e-mailem sklepu, bez zapisu", async () => {
    const result = await submitContact(form({ strona_www: "http://spam.example.com" }));

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("sklep@example.com");
    expect(insertMock).not.toHaveBeenCalled();
    expect(countMock).not.toHaveBeenCalled();
  });

  it("5 wiadomości z adresu w ostatniej godzinie blokuje kolejną", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    countMock.mockResolvedValue(5);

    const result = await submitContact(form());

    expect(countMock).toHaveBeenCalledWith("2026-12-22T11:00:00.000Z", "klient@example.com");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("sklep@example.com");
    expect(insertMock).not.toHaveBeenCalled();
    expect(notifyMock).not.toHaveBeenCalled();
  });

  it("przy 4 wiadomościach zapisuje", async () => {
    countMock.mockResolvedValue(4);

    expect((await submitContact(form())).ok).toBe(true);
    expect(insertMock).toHaveBeenCalledTimes(1);
  });

  it("błąd licznika nie blokuje zapisu", async () => {
    countMock.mockRejectedValue(new Error("baza"));

    expect((await submitContact(form())).ok).toBe(true);
    expect(insertMock).toHaveBeenCalledTimes(1);
  });

  it("błąd insertu: komunikat z e-mailem sklepu, bez powiadomienia", async () => {
    insertResultMock.mockReturnValue({ data: null, error: { message: "check" } });

    const result = await submitContact(form());

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("sklep@example.com");
    expect(notifyMock).not.toHaveBeenCalled();
  });

  it("klient DE dostaje niemiecki komunikat, panel polską treść", async () => {
    localeMock.mockResolvedValue("de");

    const result = await submitContact(form());

    expect(result.ok && result.message).toMatch(/^Vielen Dank/);
    expect(insertMock.mock.calls[0][1]).toMatchObject({ product_name: "Kontakt: Reklamacja" });
  });
});
