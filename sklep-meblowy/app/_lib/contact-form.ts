// Czysta logika formularza na stronie Kontakt — bez bazy i bez next/*, bo
// importuje ją także komponent kliencki.
import type { Locale } from "./i18n";

export const CONTACT_TOPICS = ["produkt", "zamowienie", "reklamacja", "inne"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

const TOPIC_LABELS: Record<ContactTopic, Record<Locale, string>> = {
  produkt: { pl: "Pytanie o produkt", de: "Frage zu einem Produkt" },
  zamowienie: { pl: "Zamówienie i dostawa", de: "Bestellung und Lieferung" },
  reklamacja: { pl: "Reklamacja", de: "Reklamation" },
  inne: { pl: "Inne", de: "Sonstiges" },
};

// Początek `product_name` zapytania z formularza Kontakt (dalej jest temat).
export const CONTACT_PRODUCT_PREFIX = "Kontakt: ";
export const CONTACT_MESSAGE_MIN = 5;
// Baza przyjmuje 2000 znaków, a do treści doklejamy temat i numer zamówienia.
export const CONTACT_MESSAGE_MAX = 1800;
export const CONTACT_NAME_MAX = 200;
export const CONTACT_EMAIL_MAX = 200;
export const CONTACT_PHONE_MAX = 50;
export const CONTACT_ORDER_NUMBER_MAX = 50;
export const MAX_CONTACT_PER_EMAIL_PER_HOUR = 5;

export function contactTopicLabel(topic: ContactTopic, locale: Locale): string {
  return TOPIC_LABELS[topic][locale];
}

export function parseContactTopic(raw: unknown): ContactTopic | null {
  return CONTACT_TOPICS.find((topic) => topic === raw) ?? null;
}

// Numer z adresu (?zamowienie=) trafia do pola formularza, więc same cyfry.
export function parseOrderNumberParam(raw: unknown): string {
  return typeof raw === "string" && /^\d{1,10}$/.test(raw) ? raw : "";
}

export type ContactValue = {
  name: string;
  email: string;
  phone: string;
  topic: ContactTopic;
  orderNumber: string;
  message: string;
};

export type ContactError = "email" | "topic" | "orderNumber" | "message";

function text(input: unknown): string {
  return typeof input === "string" ? input.trim() : "";
}

export function validateContactInput(raw: {
  [K in keyof ContactValue]?: unknown;
}): { ok: true; value: ContactValue } | { ok: false; error: ContactError } {
  // Małymi literami: limit na godzinę porównuje adres dokładnie, więc inaczej
  // wystarczyłoby zmienić wielkość liter.
  const email = text(raw.email).toLowerCase();
  if (email.length > CONTACT_EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "email" };
  }

  const topic = parseContactTopic(raw.topic);
  if (!topic) return { ok: false, error: "topic" };

  const orderNumber = text(raw.orderNumber).slice(0, CONTACT_ORDER_NUMBER_MAX);
  if (topic === "reklamacja" && !orderNumber) return { ok: false, error: "orderNumber" };

  // Formularz wysyła końce linii jako CRLF, a `maxLength` w przeglądarce liczy
  // je jako jeden znak.
  const message = text(raw.message).replace(/\r\n/g, "\n");
  if (message.length < CONTACT_MESSAGE_MIN || message.length > CONTACT_MESSAGE_MAX) {
    return { ok: false, error: "message" };
  }

  return {
    ok: true,
    value: {
      name: text(raw.name).slice(0, CONTACT_NAME_MAX),
      email,
      phone: text(raw.phone).slice(0, CONTACT_PHONE_MAX),
      topic,
      orderNumber,
      message,
    },
  };
}

// Wiersz trafia do product_inquiries i czyta go właścicielka — stąd po polsku
// niezależnie od języka klienta.
export function buildContactInquiry(value: ContactValue): {
  product_name: string;
  message: string;
} {
  const topic = contactTopicLabel(value.topic, "pl");
  const header = [`Temat: ${topic}`];
  if (value.orderNumber) header.push(`Numer zamówienia: ${value.orderNumber}`);
  return {
    product_name: `${CONTACT_PRODUCT_PREFIX}${topic}`,
    message: `${header.join("\n")}\n\n${value.message}`,
  };
}
