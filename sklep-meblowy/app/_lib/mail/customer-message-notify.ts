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
// o zamówieniach. Limit dobowy (ostatnie 24 h) łapie spam rozłożony w czasie.
export const MAX_INQUIRY_MAILS_PER_HOUR = 20;
export const MAX_INQUIRY_MAILS_PER_DAY = 40;

// Reply-To tylko ze zwykłego adresu ASCII. Adres pochodzi od klienta, a „<a@b.pl>”
// albo przecinek na końcu Resend odrzuca razem z całym mailem.
const REPLY_TO_RE =
  /^[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z][A-Za-z0-9-]*[A-Za-z0-9]$/;

function safeReplyTo(email: string): string | undefined {
  return REPLY_TO_RE.test(email) ? email : undefined;
}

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
    if (!issue) {
      console.error(`[mail] nie ma świeżo zapisanej reklamacji ${id} — mail nie poszedł`);
      return;
    }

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
      replyTo: safeReplyTo(issue.customer_email),
      subject: oneLine(`Reklamacja — ${order}: ${category}`),
      html,
    });
  } catch (err) {
    console.error("[mail] powiadomienie o reklamacji nieudane:", err);
  }
}

// Liczniki obejmują bieżące zapytanie. Ostrzeżenie idzie dokładnie raz: przy
// pierwszym zapytaniu ponad limit; dalsze zostają tylko w panelu.
async function inquiryMailKind(): Promise<"regular" | "warning" | "none"> {
  try {
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [hour, day] = await Promise.all([
      countRecentInquiries(hourAgo),
      countRecentInquiries(dayAgo),
    ]);
    // Limit dobowy najpierw: po jego przekroczeniu godzinowy już nie ostrzega.
    if (day > MAX_INQUIRY_MAILS_PER_DAY) {
      return day === MAX_INQUIRY_MAILS_PER_DAY + 1 ? "warning" : "none";
    }
    if (hour > MAX_INQUIRY_MAILS_PER_HOUR) {
      return hour === MAX_INQUIRY_MAILS_PER_HOUR + 1 ? "warning" : "none";
    }
    return "regular";
  } catch (err) {
    // Lepiej wysłać o jeden mail za dużo niż zgubić wiadomość od klienta.
    console.error("[mail] liczenie zapytań nieudane, wysyłam mimo to:", err);
    return "regular";
  }
}

async function sendInquiryLimitWarning(adminTo: string): Promise<void> {
  const subject = "Dużo wiadomości ze sklepu — kolejne tylko w panelu";
  const html = await render(
    AdminCustomerMessage({
      branding: await getMailBranding(),
      heading: "Dużo wiadomości ze sklepu",
      preview: subject,
      rows: [],
      message:
        "W krótkim czasie przyszło dużo wiadomości. Kolejne są zapisywane tylko w panelu, bez maila — zajrzyj tam.",
      photos: [],
      panelUrl: panelUrl("/admin/zapytania"),
      panelLabel: "Otwórz panel zapytań",
    })
  );
  await sendMail({ to: adminTo, subject, html });
}

export async function notifyAdminInquiry(id: string): Promise<void> {
  try {
    const adminTo = process.env.MAIL_ADMIN_TO;
    if (!adminTo) {
      console.info("[mail] brak MAIL_ADMIN_TO — pomijam powiadomienie o zapytaniu");
      return;
    }
    const inquiry = await getInquiryForMail(id);
    if (!inquiry) {
      console.error(`[mail] nie ma świeżo zapisanego zapytania ${id} — mail nie poszedł`);
      return;
    }
    const kind = await inquiryMailKind();
    if (kind !== "regular") {
      console.info("[mail] limit maili o zapytaniach — zostaje tylko w panelu");
      if (kind === "warning") await sendInquiryLimitWarning(adminTo);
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
      replyTo: safeReplyTo(inquiry.customer_email),
      subject: oneLine(`Nowa wiadomość: ${product}`),
      html,
    });
  } catch (err) {
    console.error("[mail] powiadomienie o zapytaniu nieudane:", err);
  }
}
