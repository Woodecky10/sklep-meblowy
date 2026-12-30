import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sendMailMock = vi.fn();
const brandingMock = vi.fn();

vi.mock("../mail/send", () => ({ sendMail: (...a: unknown[]) => sendMailMock(...a) }));
vi.mock("../mail/branding-server", () => ({
  getMailBranding: (...a: unknown[]) => brandingMock(...a),
}));

import { brandingFromRaw } from "../mail/branding";
import { sendInquiryReply, sendIssueReply } from "../mail/customer-reply";

const REKLAMACJA = {
  id: "11111111-2222-3333-4444-555555555555",
  order_id: "o1",
  order_item_id: "i1",
  category: "damage" as const,
  message: "Noga od stołu jest pęknięta.",
  photos: [],
  status: "new" as const,
  customer_name: "Anna Kowalska",
  customer_email: "klient@example.com",
  created_at: "2026-12-28T10:00:00.000Z",
  updated_at: "2026-12-28T10:00:00.000Z",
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
  customer_phone: null,
  message: "Czy jest dostępny w zieleni?",
  status: "new" as const,
  // W Warszawie to już 28.12.
  created_at: "2026-12-27T23:30:00.000Z",
  updated_at: "2026-12-27T23:30:00.000Z",
};

const ODPOWIEDZ = "Tak, jest.\nPozdrawiamy";

const sent = () => sendMailMock.mock.calls[0][0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://sklep.example.com");
  vi.spyOn(console, "error").mockImplementation(() => {});
  sendMailMock.mockResolvedValue(true);
  brandingMock.mockResolvedValue(brandingFromRaw(null));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sendInquiryReply", () => {
  it("pisze do klienta, z produktem w temacie", async () => {
    await expect(sendInquiryReply(ZAPYTANIE, ODPOWIEDZ)).resolves.toBe(true);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sent().to).toBe("jan@example.com");
    expect(sent().subject).toBe("Odpowiedź na Twoją wiadomość: Narożnik Fado");
    expect(sent()).not.toHaveProperty("replyTo");
  });

  it("zawiera odpowiedź i wiadomość klienta z datą, bez linku do konta", async () => {
    await sendInquiryReply(ZAPYTANIE, ODPOWIEDZ);
    const { html } = sent();
    expect(html).toContain("Odpowiedź na Twoją wiadomość");
    expect(html).toContain(ODPOWIEDZ);
    expect(html).toContain("pre-wrap");
    expect(html).toContain("Masz jeszcze pytania? Odpowiedz na tego maila.");
    expect(html).toContain("Twoja wiadomość z 28.12.2026:");
    expect(html).toContain("Czy jest dostępny w zieleni?");
    expect(html).not.toContain("/konto/");
    expect(html).not.toContain("Zobacz w swoim koncie");
  });

  it.each([["Kontakt: Reklamacja"], [""], ["  "]])(
    "dla product_name %j temat bez nazwy",
    async (product_name) => {
      await sendInquiryReply({ ...ZAPYTANIE, product_name }, ODPOWIEDZ);
      expect(sent().subject).toBe("Odpowiedź na Twoją wiadomość");
    }
  );

  it("trzyma temat w jednej linii", async () => {
    await sendInquiryReply(
      { ...ZAPYTANIE, product_name: "Narożnik\r\nBcc: ktos@example.com" },
      ODPOWIEDZ
    );
    expect(sent().subject).toBe(
      "Odpowiedź na Twoją wiadomość: Narożnik Bcc: ktos@example.com"
    );
  });

  it("koduje HTML z odpowiedzi i z wiadomości klienta", async () => {
    await sendInquiryReply(
      { ...ZAPYTANIE, message: "<script>klient</script>" },
      "<script>sklep</script>"
    );
    expect(sent().html).toContain("&lt;script&gt;klient&lt;/script&gt;");
    expect(sent().html).toContain("&lt;script&gt;sklep&lt;/script&gt;");
    expect(sent().html).not.toContain("<script");
  });
});

describe("sendIssueReply", () => {
  it("pisze do klienta, z numerem zamówienia i linkiem do konta", async () => {
    await expect(sendIssueReply(REKLAMACJA, ODPOWIEDZ)).resolves.toBe(true);
    expect(sent().to).toBe("klient@example.com");
    expect(sent().subject).toBe("Odpowiedź na Twoje zgłoszenie — zamówienie #123");
    expect(sent()).not.toHaveProperty("replyTo");
    const { html } = sent();
    expect(html).toContain("Odpowiedź na Twoje zgłoszenie");
    expect(html).toContain(ODPOWIEDZ);
    expect(html).toContain("Noga od stołu jest pęknięta.");
    expect(html).toContain('href="https://sklep.example.com/konto/zamowienia/o1#zgloszenia"');
    expect(html).toContain("Zobacz w swoim koncie");
  });

  it("bez numeru zamówienia temat bez numeru", async () => {
    await sendIssueReply({ ...REKLAMACJA, order_number: null }, ODPOWIEDZ);
    expect(sent().subject).toBe("Odpowiedź na Twoje zgłoszenie");
  });
});

describe("nieudana wysyłka", () => {
  const WYSYLKI: [string, () => Promise<boolean>][] = [
    ["zapytanie", () => sendInquiryReply(ZAPYTANIE, ODPOWIEDZ)],
    ["reklamacja", () => sendIssueReply(REKLAMACJA, ODPOWIEDZ)],
  ];

  it.each(WYSYLKI)("%s: oddaje false z sendMail", async (_nazwa, wyslij) => {
    sendMailMock.mockResolvedValue(false);
    await expect(wyslij()).resolves.toBe(false);
  });

  it.each(WYSYLKI)("%s: nie rzuca, gdy pada branding", async (_nazwa, wyslij) => {
    brandingMock.mockRejectedValue(new Error("baza padła"));
    await expect(wyslij()).resolves.toBe(false);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("[mail]"),
      expect.any(Error)
    );
  });
});
