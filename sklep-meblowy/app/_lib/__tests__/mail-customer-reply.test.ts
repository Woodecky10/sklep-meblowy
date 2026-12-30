import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sendMailMock = vi.fn();
const brandingMock = vi.fn();

vi.mock("../mail/send", () => ({ sendMail: (...a: unknown[]) => sendMailMock(...a) }));
vi.mock("../mail/branding-server", () => ({
  getMailBranding: (...a: unknown[]) => brandingMock(...a),
}));

import { brandingFromRaw } from "../mail/branding";
import { sendInquiryReply, sendIssueReply, sendSampleMessage } from "../mail/customer-reply";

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

const PROBKA = {
  id: "i1",
  sample_order_id: "a1b2c3d4-2222-3333-4444-555555555555",
  fabric_id: "f1",
  color: "16",
  fabric_name: "Riviera",
  is_free: true,
  unit_price: 0,
  created_at: "2026-12-27T23:30:00.000Z",
};

const PROBKI = {
  id: "a1b2c3d4-2222-3333-4444-555555555555",
  user_id: "u1",
  customer_name: "Ewa Lis",
  customer_email: "ewa@example.com",
  customer_phone: null,
  shipping_address: {},
  status: "new" as const,
  payment_status: "none" as const,
  amount_total: 0,
  payment_ref: null,
  free_count: 2,
  paid_count: 0,
  email_key: "ewa@example.com",
  tracking: null,
  sent_at: null,
  // W Warszawie to już 28.12.
  created_at: "2026-12-27T23:30:00.000Z",
  updated_at: "2026-12-27T23:30:00.000Z",
  items: [PROBKA, { ...PROBKA, id: "i2", fabric_name: "Monolith", color: "84" }],
};

const ODPOWIEDZ = "Tak, jest.\nPozdrawiamy";

const sent = () => sendMailMock.mock.calls[0][0];
// React wstawia `<!-- -->` między sąsiednie teksty — do porównań je wycinamy.
const sentText = () => (sent().html as string).replaceAll("<!-- -->", "");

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
    expect(sentText()).toContain("Tak, jest.<br/>Pozdrawiamy");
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

  // Outlook i Samsung Email ignorują `pre-wrap`, więc podział musi być w HTML.
  it("łamie linie przez <br/> i zostawia puste linie między akapitami", async () => {
    await sendInquiryReply(
      { ...ZAPYTANIE, message: "Dzień dobry,\r\n\r\nczy jest w zieleni?" },
      "Akapit pierwszy.\n\nAkapit drugi."
    );
    expect(sentText()).toContain("Akapit pierwszy.<br/><br/>Akapit drugi.");
    expect(sentText()).toContain("Dzień dobry,<br/><br/>czy jest w zieleni?");
    expect(sent().html).not.toContain("pre-wrap");
  });

  it("koduje HTML z odpowiedzi i z wiadomości klienta", async () => {
    await sendInquiryReply(
      { ...ZAPYTANIE, message: "linia\n<script>klient</script>" },
      "linia\n<script>sklep</script>"
    );
    expect(sentText()).toContain("linia<br/>&lt;script&gt;klient&lt;/script&gt;");
    expect(sentText()).toContain("linia<br/>&lt;script&gt;sklep&lt;/script&gt;");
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
    expect(sentText()).toContain("Tak, jest.<br/>Pozdrawiamy");
    expect(html).toContain("Noga od stołu jest pęknięta.");
    expect(html).toContain('href="https://sklep.example.com/konto/zamowienia/o1#zgloszenia"');
    expect(html).toContain("Zobacz w swoim koncie");
  });

  it("bez numeru zamówienia temat bez numeru", async () => {
    await sendIssueReply({ ...REKLAMACJA, order_number: null }, ODPOWIEDZ);
    expect(sent().subject).toBe("Odpowiedź na Twoje zgłoszenie");
  });
});

describe("sendSampleMessage", () => {
  it("pisze do klienta, z numerem zamówienia próbek w temacie", async () => {
    await expect(sendSampleMessage(PROBKI, ODPOWIEDZ)).resolves.toBe(true);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sent().to).toBe("ewa@example.com");
    expect(sent().subject).toBe("Wiadomość w sprawie zamówienia próbek A1B2C3D4");
    expect(sent()).not.toHaveProperty("replyTo");
  });

  it("zawiera wiadomość i listę zamówionych próbek, bez linku do konta", async () => {
    await sendSampleMessage(PROBKI, ODPOWIEDZ);
    expect(sentText()).toContain("Wiadomość w sprawie Twoich próbek");
    expect(sentText()).toContain("Tak, jest.<br/>Pozdrawiamy");
    expect(sentText()).toContain("Zamówienie próbek A1B2C3D4 z 28.12.2026:");
    expect(sentText()).toContain("Riviera 16<br/>Monolith 84");
    // To sklep pyta klienta, więc „Masz jeszcze pytania?” by tu nie pasowało.
    expect(sentText()).toContain("Aby odpisać, odpowiedz na tego maila.");
    expect(sentText()).not.toContain("Masz jeszcze pytania?");
    expect(sentText()).not.toContain("/konto/");
  });

  // Panel pokazuje takie zamówienia i każe wtedy napisać do klienta.
  it("zamówienie bez zapisanych próbek: sam numer i data, bez pustej listy", async () => {
    await expect(sendSampleMessage({ ...PROBKI, items: [] }, ODPOWIEDZ)).resolves.toBe(true);
    expect(sentText()).toMatch(/Zamówienie próbek A1B2C3D4 z 28\.12\.2026<\/p>/);
    expect(sentText()).not.toMatch(/<p[^>]*><\/p>/);
  });
});

describe("nieudana wysyłka", () => {
  const WYSYLKI: [string, () => Promise<boolean>][] = [
    ["zapytanie", () => sendInquiryReply(ZAPYTANIE, ODPOWIEDZ)],
    ["reklamacja", () => sendIssueReply(REKLAMACJA, ODPOWIEDZ)],
    ["próbki", () => sendSampleMessage(PROBKI, ODPOWIEDZ)],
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
