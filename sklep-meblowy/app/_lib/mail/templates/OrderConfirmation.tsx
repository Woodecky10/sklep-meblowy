import { Fragment } from "react";
import { Hr, Link, Row, Column, Section, Text } from "@react-email/components";
import { formatOrderAmount } from "../../money";
import { formatVariantLabel } from "../../variants";
import { orderItemDisplayName } from "../../order-items";
import type { Order, OrderItem } from "../../types";
import type { MailBranding } from "../branding";
import { MailButton, MailLayout } from "./_Layout";

const COPY = {
  pl: {
    preview: (nr: number) => `Zamówienie #${nr} przyjęte`,
    heading: "Dziękujemy za zamówienie",
    previewUpdated: (nr: number) => `Zaktualizowaliśmy zamówienie #${nr}`,
    headingUpdated: "Zaktualizowaliśmy Twoje zamówienie",
    introUpdated: (nr: number) =>
      `Zmieniliśmy Twoje zamówienie numer #${nr}. Poniżej aktualne podsumowanie.`,
    intro: (nr: number) =>
      `Przyjęliśmy Twoje zamówienie numer #${nr}. Poniżej podsumowanie.`,
    items: "Zamówione produkty",
    products: "Produkty",
    bundleDiscount: "Rabat za zestaw",
    promoDiscount: "Rabat",
    totalPaid: "Zapłacono",
    totalCod: "Do zapłaty przy odbiorze",
    // Po edycji suma mogła się zmienić względem tego, co klient zapłacił —
    // etykieta nie może twierdzić, że ta kwota jest zapłacona.
    totalUpdated: "Razem",
    address: "Adres dostawy",
    phone: "Telefon kontaktowy",
    customerNote: "Uwagi do zamówienia",
    cta: "Zobacz zamówienie",
    next: "Skontaktujemy się telefonicznie, aby ustalić termin dostawy.",
    nextUpdated: "W razie pytań odpowiedz na tę wiadomość.",
    returnsBefore:
      "Gdyby po dostawie coś było nie tak, sprawdź, jak zgłosić reklamację: ",
    returnsLink: "Zwroty i reklamacje",
    variantsFor: "Wybrane opcje",
    notes: "Uwagi",
    noAccount:
      "Zamówienie nie jest powiązane z kontem. Jeśli utworzysz konto na ten sam adres e-mail, zobaczysz w nim historię i status zamówienia.",
  },
  de: {
    preview: (nr: number) => `Bestellung #${nr} angenommen`,
    heading: "Vielen Dank für Ihre Bestellung",
    previewUpdated: (nr: number) => `Bestellung #${nr} aktualisiert`,
    headingUpdated: "Wir haben Ihre Bestellung aktualisiert",
    introUpdated: (nr: number) =>
      `Wir haben Ihre Bestellung Nummer #${nr} geändert. Hier ist die aktuelle Zusammenfassung.`,
    intro: (nr: number) =>
      `Wir haben Ihre Bestellung Nummer #${nr} erhalten. Hier ist die Zusammenfassung.`,
    items: "Bestellte Produkte",
    products: "Produkte",
    bundleDiscount: "Set-Rabatt",
    promoDiscount: "Rabatt",
    totalPaid: "Bezahlt",
    totalCod: "Bei Lieferung zu zahlen",
    totalUpdated: "Gesamt",
    address: "Lieferadresse",
    phone: "Telefonnummer",
    customerNote: "Anmerkungen zur Bestellung",
    cta: "Bestellung ansehen",
    next: "Wir rufen Sie an, um den Liefertermin zu vereinbaren.",
    nextUpdated: "Bei Fragen antworten Sie einfach auf diese E-Mail.",
    returnsBefore:
      "Falls nach der Lieferung etwas nicht stimmt, erfahren Sie hier, wie Sie reklamieren: ",
    returnsLink: "Rückgabe und Reklamation",
    variantsFor: "Gewählte Optionen",
    notes: "Anmerkungen",
    noAccount:
      "Diese Bestellung ist nicht mit einem Konto verknüpft. Wenn Sie ein Konto mit derselben E-Mail-Adresse erstellen, sehen Sie darin den Bestellverlauf und -status.",
  },
} as const;

export function OrderConfirmation({
  order,
  items,
  branding,
  locale,
  orderUrl,
  hasAccount,
  kind = "placed",
  returnsUrl,
}: {
  order: Order;
  items: OrderItem[];
  branding: MailBranding;
  locale: "pl" | "de";
  orderUrl: string;
  // Gościnne zamówienia (user_id = null) nie mają dokąd zaprowadzić:
  // /konto/zamowienia/<id> wymaga sesji i filtruje po user_id, więc
  // niezalogowany klik ląduje na gołym /logowanie. Przycisk tylko dla kont.
  hasAccount: boolean;
  // "updated" = mail po edycji zamówienia w panelu (spec 2026-10-06).
  kind?: "placed" | "updated";
  // Strona /zwroty — tam klient z kontem i bez konta znajdzie swoją drogę.
  returnsUrl: string;
}) {
  const t = COPY[locale];
  const c = branding.colors;
  const cur = order.currency;
  const isCod = order.payment_method === "cod";

  const subtotal = items.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0);
  const bundleDiscount = Number(order.bundle_discount ?? 0);
  const promoDiscount = Number(order.promo_discount ?? 0);
  const addr = order.shipping_address;
  const phone = addr?.phone?.trim() ? addr.phone.trim() : null;
  const customerNote = order.customer_note?.trim() ? order.customer_note : null;

  const rowStyle = { color: c.muted, fontSize: "13px", margin: "0 0 4px" };
  const labelStyle = {
    color: c.goldText,
    fontSize: "10px",
    letterSpacing: "2px",
    textTransform: "uppercase" as const,
    margin: "0 0 8px",
  };

  return (
    <MailLayout
      branding={branding}
      locale={locale}
      preview={kind === "updated" ? t.previewUpdated(order.order_number) : t.preview(order.order_number)}
      heading={kind === "updated" ? t.headingUpdated : t.heading}
    >
      <Text style={{ color: c.fg, fontSize: "14px", lineHeight: "1.6", margin: "0 0 24px" }}>
        {kind === "updated" ? t.introUpdated(order.order_number) : t.intro(order.order_number)}
      </Text>

      <Text style={labelStyle}>{t.items}</Text>
      {items.map((item) => (
        <Section key={item.id} style={{ margin: "0 0 12px" }}>
          <Text style={{ color: c.fg, fontSize: "14px", fontWeight: 600, margin: 0 }}>
            {orderItemDisplayName(item, "Produkt")}
            {item.bundle_label ? ` (${item.bundle_label})` : ""}
          </Text>
          {item.variant_values && (
            <Text style={rowStyle}>
              {t.variantsFor}: {formatVariantLabel(item.variant_values, locale)}
            </Text>
          )}
          {item.notes && (
            <Text style={rowStyle}>
              {t.notes}: {item.notes}
            </Text>
          )}
          {/* Ilosc x cena jednostkowa po lewej, suma pozycji po prawej — tak samo
              jak w szczegolach zamowienia w panelu admina. Bez sumy pozycji klient
              przy ilosci > 1 musi mnozyc w glowie, zeby zweryfikowac wiersz
              "Produkty". Pokazywana zawsze, takze przy jednej sztuce: spojna
              kolumna kwot czyta sie jak rachunek, warunek robilby dziury. */}
          <Row>
            <Column>
              <Text style={{ ...rowStyle, margin: 0 }}>
                {item.quantity} × {formatOrderAmount(Number(item.price), cur)}
              </Text>
            </Column>
            <Column align="right">
              <Text
                style={{
                  color: c.fg,
                  fontSize: "13px",
                  fontWeight: 600,
                  margin: 0,
                  whiteSpace: "nowrap",
                }}
              >
                {formatOrderAmount(Number(item.price) * item.quantity, cur)}
              </Text>
            </Column>
          </Row>
        </Section>
      ))}

      <Hr style={{ borderColor: c.border, margin: "16px 0" }} />

      <Row>
        <Column>
          <Text style={rowStyle}>{t.products}</Text>
        </Column>
        <Column align="right">
          <Text style={rowStyle}>{formatOrderAmount(subtotal, cur)}</Text>
        </Column>
      </Row>
      {bundleDiscount > 0 && (
        <Row>
          <Column>
            <Text style={rowStyle}>{t.bundleDiscount}</Text>
          </Column>
          <Column align="right">
            <Text style={rowStyle}>−{formatOrderAmount(bundleDiscount, cur)}</Text>
          </Column>
        </Row>
      )}
      {promoDiscount > 0 && (
        <Row>
          <Column>
            <Text style={rowStyle}>{t.promoDiscount}</Text>
          </Column>
          <Column align="right">
            <Text style={rowStyle}>−{formatOrderAmount(promoDiscount, cur)}</Text>
          </Column>
        </Row>
      )}
      <Row>
        <Column>
          <Text style={{ color: c.fg, fontSize: "15px", fontWeight: 700, margin: "8px 0 0" }}>
            {isCod ? t.totalCod : kind === "updated" ? t.totalUpdated : t.totalPaid}
          </Text>
        </Column>
        <Column align="right">
          <Text style={{ color: c.fg, fontSize: "15px", fontWeight: 700, margin: "8px 0 0" }}>
            {formatOrderAmount(Number(order.total), cur)}
          </Text>
        </Column>
      </Row>

      <Hr style={{ borderColor: c.border, margin: "24px 0 16px" }} />

      <Text style={labelStyle}>{t.address}</Text>
      <Text style={{ color: c.fg, fontSize: "13px", lineHeight: "1.6", margin: "0 0 24px" }}>
        {addr?.fullname ? `${addr.fullname}, ` : ""}
        {addr?.street}, {addr?.postal_code} {addr?.city}
      </Text>

      {/* Klient ma widzieć numer, pod który zadzwoni przewoźnik — inaczej nie
          sprawdzi, czy podał swój. */}
      {phone && (
        <>
          <Text style={labelStyle}>{t.phone}</Text>
          <Text style={{ color: c.fg, fontSize: "13px", lineHeight: "1.6", margin: "0 0 24px" }}>
            {phone}
          </Text>
        </>
      )}

      {customerNote && (
        <>
          <Text style={labelStyle}>{t.customerNote}</Text>
          <Text style={{ color: c.fg, fontSize: "13px", lineHeight: "1.6", margin: "0 0 24px" }}>
            {customerNote.split(/\r?\n/).map((line, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {line}
              </Fragment>
            ))}
          </Text>
        </>
      )}

      <Text style={{ color: c.muted, fontSize: "13px", lineHeight: "1.6", margin: "0 0 24px" }}>
        {kind === "updated" ? t.nextUpdated : t.next}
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

      <Text style={{ color: c.muted, fontSize: "13px", lineHeight: "1.6", margin: "24px 0 0" }}>
        {t.returnsBefore}
        <Link href={returnsUrl} style={{ color: c.goldText, textDecoration: "underline" }}>
          {t.returnsLink}
        </Link>
        .
      </Text>
    </MailLayout>
  );
}
