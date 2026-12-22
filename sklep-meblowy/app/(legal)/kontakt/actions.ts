"use server";

import { after } from "next/server";
import { createAdminClient } from "@/app/_lib/supabase/server";
import { getLocale } from "@/app/_lib/i18n-server";
import { getContactInfo } from "@/app/_lib/contact-server";
import { getDictionary } from "@/app/_lib/dictionaries";
import { countRecentInquiries } from "@/app/_lib/inquiries";
import { notifyAdminInquiry } from "@/app/_lib/mail/customer-message-notify";
import {
  MAX_CONTACT_PER_EMAIL_PER_HOUR,
  buildContactInquiry,
  validateContactInput,
  type ContactError,
} from "@/app/_lib/contact-form";

export type SubmitContactResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

const VALIDATION_ERRORS: Record<ContactError, { pl: string; de: string }> = {
  email: {
    pl: "Podaj poprawny adres e-mail",
    de: "Bitte geben Sie eine gültige E-Mail-Adresse an",
  },
  topic: { pl: "Wybierz temat wiadomości", de: "Bitte wählen Sie ein Thema" },
  orderNumber: { pl: "Podaj numer zamówienia", de: "Bitte geben Sie die Bestellnummer an" },
  message: {
    pl: "Wiadomość musi mieć od 5 do 1800 znaków",
    de: "Die Nachricht muss zwischen 5 und 1800 Zeichen lang sein",
  },
};

async function overEmailLimit(email: string): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    return (await countRecentInquiries(since, email)) >= MAX_CONTACT_PER_EMAIL_PER_HOUR;
  } catch (err) {
    // Lepiej przyjąć o jedną wiadomość za dużo niż zgubić reklamację.
    console.error("[kontakt] liczenie zapytań nieudane, zapisuję mimo to:", err);
    return false;
  }
}

// Publiczna akcja — pisze też klient bez konta. Zapis service rolem, jak
// submitInquiry z karty produktu.
export async function submitContact(formData: FormData): Promise<SubmitContactResult> {
  const locale = await getLocale();
  const tr = (pl: string, de: string) => (locale === "de" ? de : pl);

  // Przy odmowie, której klient nie naprawi sam, dostaje drugą drogę kontaktu.
  async function refuse(pl: string, de: string): Promise<SubmitContactResult> {
    const { email } = await getContactInfo();
    return { ok: false, error: `${tr(pl, de)} ${email}` };
  }

  // Pole-pułapka: człowiek go nie widzi, automat wypełnia wszystko.
  if (formData.get("strona_www")) {
    return refuse(
      "Nie udało się wysłać wiadomości — napisz do nas na adres",
      "Die Nachricht konnte nicht gesendet werden — schreiben Sie uns an"
    );
  }

  const input = validateContactInput({
    name: formData.get("customer_name"),
    email: formData.get("customer_email"),
    phone: formData.get("customer_phone"),
    topic: formData.get("topic"),
    orderNumber: formData.get("order_number"),
    message: formData.get("message"),
  });
  if (!input.ok) {
    const { pl, de } = VALIDATION_ERRORS[input.error];
    return { ok: false, error: tr(pl, de) };
  }
  const { value } = input;

  if (await overEmailLimit(value.email)) {
    return refuse(
      "Wysłano już kilka wiadomości z tego adresu. Spróbuj za godzinę lub napisz na",
      "Von dieser Adresse wurden bereits mehrere Nachrichten gesendet. Versuchen Sie es in einer Stunde erneut oder schreiben Sie an"
    );
  }

  const supabase = await createAdminClient();
  const { data: inquiry, error } = await supabase
    .from("product_inquiries")
    .insert({
      product_id: null,
      ...buildContactInquiry(value),
      customer_name: value.name,
      customer_email: value.email,
      customer_phone: value.phone || null,
    } as never)
    .select("id")
    .single();

  if (error) {
    console.error("[kontakt] zapis wiadomości nieudany:", error.message);
    return refuse(
      "Nie udało się wysłać wiadomości — spróbuj później lub napisz na",
      "Die Nachricht konnte nicht gesendet werden — versuchen Sie es später erneut oder schreiben Sie an"
    );
  }

  // after(): mail do sklepu nie może opóźnić ani zepsuć odpowiedzi dla klienta.
  after(() => notifyAdminInquiry((inquiry as { id: string }).id));

  return {
    ok: true,
    message: getDictionary(locale).contactForm.success,
  };
}
