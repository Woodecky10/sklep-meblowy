import "server-only";

import { render } from "@react-email/components";
import { CONTACT_PRODUCT_PREFIX } from "../contact-form";
import type { Inquiry } from "../inquiries";
import type { AdminOrderIssue } from "../order-issues-data";
import { shortSampleOrderRef } from "../sample-pricing";
import type { SampleOrderWithItems } from "../samples";
import { getMailBranding } from "./branding-server";
import { sendMail } from "./send";
import { CustomerReply } from "./templates/CustomerReply";

// Temat maila ma jedną linię, cokolwiek wpisał klient.
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function dayOf(createdAt: string): string {
  return new Date(createdAt).toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Warsaw",
  });
}

function messageLabel(createdAt: string): string {
  return `Twoja wiadomość z ${dayOf(createdAt)}:`;
}

// ⚠️ KONTRAKT wszystkich funkcji send* niżej: NIE rzucają; false = mail nie poszedł.
// Reply-To zostaje domyślne (MAIL_REPLY_TO), więc klient odpisuje do sklepu.
async function sendReply(mail: {
  to: string;
  subject: string;
  heading: string;
  body: string;
  replyHint?: string;
  quoteLabel: string;
  quote: string;
  orderUrl?: string;
}): Promise<boolean> {
  try {
    const branding = await getMailBranding();
    const html = await render(
      CustomerReply({
        branding,
        heading: mail.heading,
        preview: oneLine(mail.body).slice(0, 100),
        body: mail.body,
        replyHint: mail.replyHint,
        quoteLabel: mail.quoteLabel,
        quote: mail.quote,
        orderUrl: mail.orderUrl,
      })
    );
    return await sendMail({ to: mail.to, subject: mail.subject, html });
  } catch (err) {
    console.error("[mail] odpowiedź do klienta nie poszła:", err);
    return false;
  }
}

export async function sendInquiryReply(inquiry: Inquiry, body: string): Promise<boolean> {
  const heading = "Odpowiedź na Twoją wiadomość";
  const product = oneLine(inquiry.product_name);
  // Z formularza Kontakt w `product_name` siedzi temat, nie nazwa produktu.
  const named = product && !product.startsWith(CONTACT_PRODUCT_PREFIX);
  return sendReply({
    to: inquiry.customer_email,
    subject: named ? `${heading}: ${product}` : heading,
    heading,
    body,
    quoteLabel: messageLabel(inquiry.created_at),
    quote: inquiry.message,
  });
}

export async function sendIssueReply(issue: AdminOrderIssue, body: string): Promise<boolean> {
  const heading = "Odpowiedź na Twoje zgłoszenie";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://mollien.pl";
  return sendReply({
    to: issue.customer_email,
    subject:
      issue.order_number === null ? heading : `${heading} — zamówienie #${issue.order_number}`,
    heading,
    body,
    quoteLabel: messageLabel(issue.created_at),
    quote: issue.message,
    orderUrl: `${appUrl}/konto/zamowienia/${issue.order_id}#zgloszenia`,
  });
}

// Pisze pierwszy sklep, więc zamiast wiadomości klienta pod treścią jest to, co
// zamówił. Bez linku: zamówień próbek konto klienta nie pokazuje.
export async function sendSampleMessage(
  order: SampleOrderWithItems,
  body: string
): Promise<boolean> {
  const name = `Zamówienie próbek ${shortSampleOrderRef(order.id)} z ${dayOf(order.created_at)}`;
  const items = order.items.map((item) => `${item.fabric_name} ${item.color}`).join("\n");
  return sendReply({
    to: order.customer_email,
    subject: `Wiadomość w sprawie zamówienia próbek ${shortSampleOrderRef(order.id)}`,
    heading: "Wiadomość w sprawie Twoich próbek",
    body,
    replyHint: "Aby odpisać, odpowiedz na tego maila.",
    quoteLabel: items ? `${name}:` : name,
    quote: items,
  });
}
