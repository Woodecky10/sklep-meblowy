import "server-only";

import { render } from "@react-email/components";
import { countRecentInquiries, getInquiryForMail } from "../inquiries";
import { orderIssueCategoryLabel } from "../order-issues";
import { getOrderIssueForMail } from "../order-issues-data";
import { getMailBranding } from "./branding-server";
import { sendMail } from "./send";
import { AdminCustomerMessage } from "./templates/AdminCustomerMessage";

// Po tylu zapytaniach w godzinie kolejne zostają tylko w panelu — spam z
// publicznego formularza nie może zużyć limitu Resend i zablokować maili
// o zamówieniach.
export const MAX_INQUIRY_MAILS_PER_HOUR = 20;

function panelUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_APP_URL ?? "https://mollien.pl"}${path}`;
}

// Temat maila ma jedną linię, cokolwiek wpisał klient.
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// ⚠️ KONTRAKT obu funkcji notify*: NIE rzucają. Są wołane przez after() po
// zapisie — nieudany mail nie może zmienić odpowiedzi dla klienta.
export async function notifyAdminOrderIssue(id: string): Promise<void> {
  try {
    const adminTo = process.env.MAIL_ADMIN_TO;
    if (!adminTo) {
      console.info("[mail] brak MAIL_ADMIN_TO — pomijam powiadomienie o reklamacji");
      return;
    }
    const issue = await getOrderIssueForMail(id);
    if (!issue) return;

    const category = orderIssueCategoryLabel(issue.category, "pl");
    const order = issue.order_number === null ? "zamówienie" : `zamówienie #${issue.order_number}`;
    const item = issue.item_name ?? "Całe zamówienie";
    const customer = issue.customer_name || "—";

    const html = await render(
      AdminCustomerMessage({
        branding: await getMailBranding(),
        heading: "Nowa reklamacja",
        preview: `${customer} — ${category}`,
        rows: [
          {
            label: "Zamówienie",
            value: issue.order_number === null ? "—" : `#${issue.order_number}`,
          },
          { label: "Problem", value: category },
          { label: "Dotyczy", value: item },
          { label: "Klient", value: customer },
          { label: "E-mail", value: issue.customer_email || "—" },
        ],
        message: issue.message,
        photos: issue.photos,
        panelUrl: panelUrl("/admin/reklamacje"),
        panelLabel: "Otwórz panel reklamacji",
      })
    );
    await sendMail({
      to: adminTo,
      replyTo: issue.customer_email,
      subject: oneLine(`Reklamacja — ${order}: ${category}`),
      html,
    });
  } catch (err) {
    console.error("[mail] powiadomienie o reklamacji nieudane:", err);
  }
}

async function overInquiryLimit(): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    // Licznik obejmuje bieżące zapytanie, stąd „>”, nie „>=”.
    return (await countRecentInquiries(since)) > MAX_INQUIRY_MAILS_PER_HOUR;
  } catch (err) {
    // Lepiej wysłać o jeden mail za dużo niż zgubić wiadomość od klienta.
    console.error("[mail] liczenie zapytań nieudane, wysyłam mimo to:", err);
    return false;
  }
}

export async function notifyAdminInquiry(id: string): Promise<void> {
  try {
    const adminTo = process.env.MAIL_ADMIN_TO;
    if (!adminTo) {
      console.info("[mail] brak MAIL_ADMIN_TO — pomijam powiadomienie o zapytaniu");
      return;
    }
    const inquiry = await getInquiryForMail(id);
    if (!inquiry) return;
    if (await overInquiryLimit()) {
      console.info("[mail] limit maili o zapytaniach — zostaje tylko w panelu");
      return;
    }

    const product = inquiry.product_name || "zapytanie";
    const customer = inquiry.customer_name || "—";
    const rows = [
      { label: "Dotyczy", value: product },
      { label: "Klient", value: customer },
      { label: "E-mail", value: inquiry.customer_email },
    ];
    if (inquiry.customer_phone) {
      rows.push({ label: "Telefon", value: inquiry.customer_phone });
    }

    const html = await render(
      AdminCustomerMessage({
        branding: await getMailBranding(),
        heading: "Nowa wiadomość",
        preview: `${customer} — ${product}`,
        rows,
        message: inquiry.message,
        photos: [],
        panelUrl: panelUrl("/admin/zapytania"),
        panelLabel: "Otwórz panel zapytań",
      })
    );
    await sendMail({
      to: adminTo,
      replyTo: inquiry.customer_email,
      subject: oneLine(`Nowa wiadomość: ${product}`),
      html,
    });
  } catch (err) {
    console.error("[mail] powiadomienie o zapytaniu nieudane:", err);
  }
}
