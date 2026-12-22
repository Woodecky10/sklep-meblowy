import { describe, it, expect } from "vitest";
import {
  CONTACT_MESSAGE_MAX,
  CONTACT_TOPICS,
  buildContactInquiry,
  contactTopicLabel,
  parseContactTopic,
  parseOrderNumberParam,
  validateContactInput,
} from "../contact-form";

const RAW = {
  name: "Anna Kowalska",
  email: "klient@example.com",
  phone: "600 000 000",
  topic: "reklamacja",
  orderNumber: "123",
  message: "Noga od stołu jest pęknięta.",
};

function valueOf(raw: Partial<Record<keyof typeof RAW, unknown>>) {
  const result = validateContactInput({ ...RAW, ...raw });
  if (!result.ok) throw new Error(`odrzucone: ${result.error}`);
  return result.value;
}

function errorOf(raw: Partial<Record<keyof typeof RAW, unknown>>) {
  const result = validateContactInput({ ...RAW, ...raw });
  return result.ok ? null : result.error;
}

describe("tematy", () => {
  it("mają etykiety PL i DE", () => {
    expect(CONTACT_TOPICS.map((t) => contactTopicLabel(t, "pl"))).toEqual([
      "Pytanie o produkt",
      "Zamówienie i dostawa",
      "Reklamacja",
      "Inne",
    ]);
    expect(CONTACT_TOPICS.map((t) => contactTopicLabel(t, "de"))).toEqual([
      "Frage zu einem Produkt",
      "Bestellung und Lieferung",
      "Reklamation",
      "Sonstiges",
    ]);
  });

  it("parseContactTopic przepuszcza tylko znane wartości", () => {
    expect(parseContactTopic("reklamacja")).toBe("reklamacja");
    for (const raw of ["", "REKLAMACJA", "toString", ["inne"], undefined, 1]) {
      expect(parseContactTopic(raw)).toBeNull();
    }
  });
});

describe("parseOrderNumberParam", () => {
  it("przyjmuje same cyfry, 1–10 znaków", () => {
    expect(parseOrderNumberParam("123")).toBe("123");
    expect(parseOrderNumberParam("1234567890")).toBe("1234567890");
  });

  it("wszystko inne daje pusty tekst", () => {
    for (const raw of ["<b>", "12a", "", "12345678901", "123\n", ["123"], undefined]) {
      expect(parseOrderNumberParam(raw)).toBe("");
    }
  });
});

describe("validateContactInput", () => {
  it("przycina spacje i zapisuje adres małymi literami", () => {
    expect(valueOf({ email: "  Klient@Example.COM ", name: " Anna " })).toMatchObject({
      email: "klient@example.com",
      name: "Anna",
    });
  });

  it("reklamacja wymaga numeru zamówienia, inne tematy nie", () => {
    expect(errorOf({ orderNumber: "   " })).toBe("orderNumber");
    for (const topic of ["produkt", "zamowienie", "inne"]) {
      expect(errorOf({ topic, orderNumber: "" })).toBeNull();
    }
  });

  it("odrzuca treść 4 i 1801 znaków, przyjmuje 5 i 1800", () => {
    expect(errorOf({ message: "abcd" })).toBe("message");
    expect(errorOf({ message: "  abcd  " })).toBe("message");
    expect(errorOf({ message: "a".repeat(CONTACT_MESSAGE_MAX + 1) })).toBe("message");
    expect(errorOf({ message: "abcde" })).toBeNull();
    expect(errorOf({ message: "a".repeat(1800) })).toBeNull();
  });

  // Przeglądarka liczy koniec linii jako 1 znak, a multipart wysyła CRLF.
  it("CRLF z formularza liczy jako jeden znak", () => {
    const message = "a\r\n".repeat(900).slice(0, -2) + "b";
    expect(valueOf({ message }).message).not.toContain("\r");
  });

  it("odrzuca nieznany temat i zły e-mail", () => {
    expect(errorOf({ topic: "spam" })).toBe("topic");
    for (const email of ["", "klient", "klient@example", "a b@example.com", undefined]) {
      expect(errorOf({ email })).toBe("email");
    }
    expect(errorOf({ email: `${"a".repeat(189)}@example.com` })).toBe("email");
  });

  it("przycina numer do 50, imię do 200 i telefon do 50 znaków", () => {
    const value = valueOf({
      orderNumber: "1".repeat(80),
      name: "a".repeat(300),
      phone: "2".repeat(80),
    });
    expect(value.orderNumber).toHaveLength(50);
    expect(value.name).toHaveLength(200);
    expect(value.phone).toHaveLength(50);
  });
});

describe("buildContactInquiry", () => {
  it("składa reklamację z numerem zamówienia", () => {
    expect(buildContactInquiry(valueOf({}))).toEqual({
      product_name: "Kontakt: Reklamacja",
      message: "Temat: Reklamacja\nNumer zamówienia: 123\n\nNoga od stołu jest pęknięta.",
    });
  });

  it("bez numeru nie ma linii z numerem", () => {
    expect(buildContactInquiry(valueOf({ topic: "inne", orderNumber: "" })).message).toBe(
      "Temat: Inne\n\nNoga od stołu jest pęknięta."
    );
  });

  it("najdłuższe dane mieszczą się w limicie bazy (2000)", () => {
    for (const topic of CONTACT_TOPICS) {
      const value = valueOf({
        topic,
        orderNumber: "1".repeat(50),
        message: "a".repeat(1800),
      });
      expect(buildContactInquiry(value).message.length).toBeLessThanOrEqual(2000);
    }
  });
});
