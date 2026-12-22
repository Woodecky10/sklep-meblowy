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

  it("liczy zapytania z ostatniej godziny, bez filtra po adresie", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(countMock).toHaveBeenCalledWith("2026-12-22T11:00:00.000Z");
  });

  it("wysyła jeszcze dwudzieste zapytanie w godzinie", async () => {
    expect(MAX_INQUIRY_MAILS_PER_HOUR).toBe(20);
    countMock.mockResolvedValue(20);
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it("dwudziestego pierwszego już nie wysyła", async () => {
    countMock.mockResolvedValue(21);
    await notifyAdminInquiry(ZAPYTANIE.id);
    expect(sendMailMock).not.toHaveBeenCalled();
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
