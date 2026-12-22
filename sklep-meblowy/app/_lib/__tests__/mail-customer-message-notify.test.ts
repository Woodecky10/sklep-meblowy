import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const getIssueMock = vi.fn();
const getInquiryMock = vi.fn();
const countMock = vi.fn();
const sendMailMock = vi.fn();

vi.mock("../order-issues-data", () => ({
  getOrderIssueForMail: (...a: unknown[]) => getIssueMock(...a),
}));
vi.mock("../inquiries", () => ({
  getInquiryForMail: (...a: unknown[]) => getInquiryMock(...a),
  countRecentInquiries: (...a: unknown[]) => countMock(...a),
}));
vi.mock("../mail/send", () => ({ sendMail: (...a: unknown[]) => sendMailMock(...a) }));
vi.mock("../mail/branding-server", async () => {
  const { brandingFromRaw } = await import("../mail/branding");
  return { getMailBranding: vi.fn(async () => brandingFromRaw(null)) };
});

import {
  MAX_INQUIRY_MAILS_PER_DAY,
  MAX_INQUIRY_MAILS_PER_HOUR,
  notifyAdminInquiry,
  notifyAdminOrderIssue,
} from "../mail/customer-message-notify";

const PHOTO_1 = "https://xyz.supabase.co/storage/v1/object/public/products/order-issues/1-a.jpg";
const PHOTO_2 = "https://xyz.supabase.co/storage/v1/object/public/products/order-issues/2-b.jpg";

const REKLAMACJA = {
  id: "11111111-2222-3333-4444-555555555555",
  order_id: "o1",
  order_item_id: "i1",
  category: "damage" as const,
  message: "Noga od stołu jest pęknięta.",
  photos: [PHOTO_1, PHOTO_2],
  status: "new" as const,
  customer_name: "Anna Kowalska",
  customer_email: "klient@example.com",
  created_at: "2026-12-22T10:00:00.000Z",
  updated_at: "2026-12-22T10:00:00.000Z",
  order_number: 123,
  order_status: "delivered",
  item_name: "Stół Nube",
};

const ZAPYTANIE = {
  id: "66666666-7777-8888-9999-000000000000",
  product_id: null,
  product_name: "Narożnik Fado",
  customer_name: "Jan Nowak",
  customer_email: "jan@example.com",
  customer_phone: "600 100 200",
  message: "Czy jest dostępny w zieleni?",
  status: "new" as const,
  created_at: "2026-12-22T10:00:00.000Z",
  updated_at: "2026-12-22T10:00:00.000Z",
};

const sent = () => sendMailMock.mock.calls[0][0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MAIL_ADMIN_TO", "wlascicielka@example.com");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  getIssueMock.mockResolvedValue(REKLAMACJA);
  getInquiryMock.mockResolvedValue(ZAPYTANIE);
  countMock.mockResolvedValue(1);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Reply-To tylko dla zwykłego adresu", () => {
  const PRZYPADKI: [string, string | undefined][] = [
    ["<jan@example.com>", undefined],
    ["jan@example.com,", undefined],
    ["jan@example.com,ktos@example.com", undefined],
    ["\"jan\"@example.com", undefined],
    ["jan kowalski@example.com", undefined],
    ["żaneta@example.com", undefined],
    ["jan@example", undefined],
    ["jan.kowalski+x@example.com", "jan.kowalski+x@example.com"],
  ];

  it.each(PRZYPADKI)("zapytanie od %s", async (email, replyTo) => {
    getInquiryMock.mockResolvedValue({ ...ZAPYTANIE, customer_email: email });
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sent().replyTo).toBe(replyTo);
  });

  it.each(PRZYPADKI)("reklamacja od %s", async (email, replyTo) => {
    getIssueMock.mockResolvedValue({ ...REKLAMACJA, customer_email: email });
    await notifyAdminOrderIssue(REKLAMACJA.id);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sent().replyTo).toBe(replyTo);
  });
});

describe("brak świeżo zapisanego wiersza", () => {
  it("reklamacja: zostawia ślad w logu", async () => {
    getIssueMock.mockResolvedValue(null);
    await notifyAdminOrderIssue(REKLAMACJA.id);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(REKLAMACJA.id));
  });

  it("zapytanie: zostawia ślad w logu", async () => {
    getInquiryMock.mockResolvedValue(null);
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(ZAPYTANIE.id));
  });
});

describe("notifyAdminOrderIssue", () => {
  it("pisze do właścicielki, z odpowiedzią do klienta i numerem w temacie", async () => {
    await notifyAdminOrderIssue(REKLAMACJA.id);
    expect(getIssueMock).toHaveBeenCalledWith(REKLAMACJA.id);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sent().to).toBe("wlascicielka@example.com");
    expect(sent().replyTo).toBe("klient@example.com");
    expect(sent().subject).toBe("Reklamacja — zamówienie #123: Uszkodzenie / wada");
    expect(sent().html).toContain("Nowa reklamacja");
    expect(sent().html).toContain("Noga od stołu jest pęknięta.");
    expect(sent().html).toContain("Stół Nube");
    expect(sent().html).toContain(`href="${PHOTO_1}"`);
    expect(sent().html).toContain(`href="${PHOTO_2}"`);
    expect(sent().html).toContain("/admin/reklamacje");
    expect(sent().html).toContain("Otwórz panel reklamacji");
    expect(sent().html).not.toContain("<img");
  });

  it("bez pozycji mówi, że chodzi o całe zamówienie", async () => {
    getIssueMock.mockResolvedValue({ ...REKLAMACJA, order_item_id: null, item_name: null });
    await notifyAdminOrderIssue(REKLAMACJA.id);
    expect(sent().html).toContain("Całe zamówienie");
  });

  it.each([
    ["brak wiersza", () => getIssueMock.mockResolvedValue(null)],
    ["błąd odczytu", () => getIssueMock.mockRejectedValue(new Error("baza padła"))],
  ])("%s: nie wysyła i nie rzuca", async (_nazwa, ustaw) => {
    ustaw();
    await expect(notifyAdminOrderIssue(REKLAMACJA.id)).resolves.toBeUndefined();
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it("bez MAIL_ADMIN_TO nie czyta bazy i nie wysyła", async () => {
    vi.stubEnv("MAIL_ADMIN_TO", "");
    await expect(notifyAdminOrderIssue(REKLAMACJA.id)).resolves.toBeUndefined();
    expect(getIssueMock).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
  });
});

describe("notifyAdminInquiry", () => {
  it("pisze do właścicielki, z produktem w temacie i telefonem w treści", async () => {
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(getInquiryMock).toHaveBeenCalledWith(ZAPYTANIE.id);
    expect(sent().to).toBe("wlascicielka@example.com");
    expect(sent().replyTo).toBe("jan@example.com");
    expect(sent().subject).toBe("Nowa wiadomość: Narożnik Fado");
    expect(sent().html).toContain("Czy jest dostępny w zieleni?");
    expect(sent().html).toContain("600 100 200");
    expect(sent().html).toContain("/admin/zapytania");
    expect(sent().html).toContain("Otwórz panel zapytań");
  });

  it("bez telefonu nie pokazuje wiersza z telefonem", async () => {
    getInquiryMock.mockResolvedValue({ ...ZAPYTANIE, customer_phone: null });
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(sent().html).not.toContain("Telefon");
  });

  it("z pustym product_name daje w temacie „zapytanie”", async () => {
    getInquiryMock.mockResolvedValue({ ...ZAPYTANIE, product_name: "" });
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(sent().subject).toBe("Nowa wiadomość: zapytanie");
  });

  it("trzyma temat w jednej linii i koduje HTML z imienia", async () => {
    getInquiryMock.mockResolvedValue({
      ...ZAPYTANIE,
      product_name: "Narożnik\r\nBcc: ktos@example.com",
      customer_name: "<b>x</b>",
    });
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(sent().subject).toBe("Nowa wiadomość: Narożnik Bcc: ktos@example.com");
    expect(sent().html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(sent().html).not.toContain("<b>x</b>");
  });

  it("liczy zapytania z ostatniej godziny i doby, bez filtra po adresie", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(countMock).toHaveBeenCalledWith("2026-12-22T11:00:00.000Z");
    expect(countMock).toHaveBeenCalledWith("2026-12-21T12:00:00.000Z");
  });

  // Liczniki obejmują bieżące zapytanie: [w godzinie, w dobie].
  function liczniki(hour: number, day: number) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    countMock.mockImplementation(async (since: string) =>
      since === "2026-12-22T11:00:00.000Z" ? hour : day
    );
  }

  const OSTRZEZENIE = "Dużo wiadomości ze sklepu — kolejne tylko w panelu";

  it.each([
    [20, 20, "zwykły"],
    [21, 21, "ostrzeżenie"],
    [22, 22, "nic"],
    [1, 40, "zwykły"],
    [1, 41, "ostrzeżenie"],
    [1, 42, "nic"],
    // Dobowe 41 ostrzega także przy przekroczonym limicie godzinowym.
    [25, 41, "ostrzeżenie"],
    // Po przekroczeniu doby godzinowe 21 nie wysyła drugiego ostrzeżenia.
    [21, 42, "nic"],
  ])("w godzinie %i, w dobie %i: %s", async (hour, day, wynik) => {
    expect(MAX_INQUIRY_MAILS_PER_HOUR).toBe(20);
    expect(MAX_INQUIRY_MAILS_PER_DAY).toBe(40);
    liczniki(hour, day);
    await notifyAdminInquiry(ZAPYTANIE.id);
    if (wynik === "nic") {
      expect(sendMailMock).not.toHaveBeenCalled();
      return;
    }
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sent().subject).toBe(
      wynik === "ostrzeżenie" ? OSTRZEZENIE : "Nowa wiadomość: Narożnik Fado"
    );
  });

  it("ostrzeżenie idzie do właścicielki, z linkiem do panelu i bez danych klienta", async () => {
    liczniki(21, 21);
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(sent().to).toBe("wlascicielka@example.com");
    expect(sent().replyTo).toBeUndefined();
    expect(sent().html).toContain("/admin/zapytania");
    expect(sent().html).toContain("tylko w panelu");
    expect(sent().html).not.toContain("jan@example.com");
    expect(sent().html).not.toContain("Czy jest dostępny w zieleni?");
  });

  it("wysyła, gdy liczenie pada", async () => {
    countMock.mockRejectedValue(new Error("baza padła"));
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["brak wiersza", () => getInquiryMock.mockResolvedValue(null)],
    ["błąd odczytu", () => getInquiryMock.mockRejectedValue(new Error("baza padła"))],
  ])("%s: nie wysyła i nie rzuca", async (_nazwa, ustaw) => {
    ustaw();
    await expect(notifyAdminInquiry(ZAPYTANIE.id)).resolves.toBeUndefined();
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it("bez MAIL_ADMIN_TO nie czyta bazy i nie wysyła", async () => {
    vi.stubEnv("MAIL_ADMIN_TO", "");
    await expect(notifyAdminInquiry(ZAPYTANIE.id)).resolves.toBeUndefined();
    expect(getInquiryMock).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
  });
});
