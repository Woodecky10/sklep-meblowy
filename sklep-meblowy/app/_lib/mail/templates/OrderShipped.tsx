import { Hr, Text } from "@react-email/components";
import type { Order } from "../../types";
import type { MailBranding } from "../branding";
import { MailButton, MailLayout } from "./_Layout";

const COPY = {
  pl: {
    preview: (nr: number) => `Zamówienie #${nr} przekazane firmie transportowej`,
    heading: "Zamówienie przekazane firmie transportowej",
    intro: (nr: number) =>
      `Twoje zamówienie #${nr} jest gotowe i zostało przekazane firmie transportowej.`,
    carrier: "Przewoźnik",
    tracking: "Numer śledzenia",
    nextLabel: "Co dalej",
    next: "Firma transportowa skontaktuje się z Tobą telefonicznie, aby ustalić dogodny termin dostawy. Prosimy o odbieranie połączeń z nieznanych numerów.",
    cta: "Zobacz zamówienie",
    problem: "Coś jest nie tak z zamówieniem?",
    problemCta: "Zgłoś problem",
    noAccount:
      "Zamówienie nie jest powiązane z kontem. Jeśli utworzysz konto na ten sam adres e-mail, zobaczysz w nim historię i status zamówienia.",
  },
  de: {
    preview: (nr: number) => `Bestellung #${nr} an die Spedition übergeben`,
    heading: "Bestellung an die Spedition übergeben",
    intro: (nr: number) =>
      `Ihre Bestellung #${nr} ist fertig und wurde an die Spedition übergeben.`,
    carrier: "Spediteur",
    tracking: "Sendungsnummer",
    nextLabel: "Wie geht es weiter",
    next: "Die Spedition ruft Sie an, um einen passenden Liefertermin zu vereinbaren. Bitte nehmen Sie auch Anrufe von unbekannten Nummern entgegen.",
    cta: "Bestellung ansehen",
    problem: "Stimmt etwas mit Ihrer Bestellung nicht?",
    problemCta: "Problem melden",
    noAccount:
      "Diese Bestellung ist nicht mit einem Konto verknüpft. Wenn Sie ein Konto mit derselben E-Mail-Adresse erstellen, sehen Sie darin den Bestellverlauf und -status.",
  },
} as const;

// Mail po przejściu zamówienia na status `shipped`, który w panelu i u klienta
// nazywa się „Przekazane przewoźnikowi" (do 2026-12-04: „Wysłane" — zmiana
// nazwy i treści na prośbę właściciela, wartość w bazie została). Meble
// wyjechały od nas do firmy transportowej, termin dostawy ustala przewoźnik.
export function OrderShipped({
  order,
  branding,
  locale,
  orderUrl,
  hasAccount,
  complaintUrl,
}: {
  order: Order;
  branding: MailBranding;
  locale: "pl" | "de";
  orderUrl: string;
  // Patrz komentarz w OrderConfirmation.tsx — gość (user_id = null) nie ma
  // dokąd wejść pod /konto/zamowienia/<id>, więc przycisk tylko dla kont.
  hasAccount: boolean;
  // Z kontem: strona zamówienia (tam jest „Zgłoś problem”). Bez konta:
  // formularz na /kontakt z wpisanym numerem zamówienia.
  complaintUrl: string;
}) {
  const t = COPY[locale];
  const c = branding.colors;
  const labelStyle = {
    color: c.goldText,
    fontSize: "10px",
    letterSpacing: "2px",
    textTransform: "uppercase" as const,
    margin: "0 0 4px",
  };

  return (
    <MailLayout
      branding={branding}
      locale={locale}
      preview={t.preview(order.order_number)}
      heading={t.heading}
    >
      <Text style={{ color: c.fg, fontSize: "14px", lineHeight: "1.6", margin: "0 0 24px" }}>
        {t.intro(order.order_number)}
      </Text>

      {order.carrier && (
        <>
          <Text style={labelStyle}>{t.carrier}</Text>
          <Text style={{ color: c.fg, fontSize: "14px", margin: "0 0 16px" }}>
            {order.carrier}
          </Text>
        </>
      )}
      {order.tracking_number && (
        <>
          <Text style={labelStyle}>{t.tracking}</Text>
          <Text style={{ color: c.fg, fontSize: "14px", margin: "0 0 16px" }}>
            {order.tracking_number}
          </Text>
        </>
      )}

      <Text style={labelStyle}>{t.nextLabel}</Text>
      <Text style={{ color: c.fg, fontSize: "14px", lineHeight: "1.6", margin: "0 0 24px" }}>
        {t.next}
      </Text>

      {hasAccount ? (
        <MailButton branding={branding} href={orderUrl}>
          {t.cta}
        </MailButton>
      ) : (
        <Text style={{ color: c.muted, fontSize: "13px", lineHeight: "1.6", margin: 0 }}>
          {t.noAccount}
        </Text>
      )}

      <Hr style={{ borderColor: c.border, margin: "24px 0 16px" }} />
      <Text style={{ color: c.fg, fontSize: "14px", lineHeight: "1.6", margin: "0 0 12px" }}>
        {t.problem}
      </Text>
      <MailButton branding={branding} href={complaintUrl}>
        {t.problemCta}
      </MailButton>
    </MailLayout>
  );
}
