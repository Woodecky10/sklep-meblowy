import { Fragment } from "react";
import { Hr, Text } from "@react-email/components";
import type { MailBranding } from "../branding";
import { MailButton, MailLayout } from "./_Layout";

// Podział linii jako <br />: Outlook dla Windows i Samsung Email ignorują
// `white-space: pre-wrap`.
function withBreaks(text: string) {
  return text.split(/\r?\n/).map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line}
    </Fragment>
  ));
}

// Wiadomość sklepu do klienta: odpowiedź na zapytanie albo reklamację, albo
// pytanie o zamówienie próbek. Zawsze PL —
// sklep działa dziś tylko po polsku, a treść pisze właścicielka.
export function CustomerReply({
  branding,
  heading,
  preview,
  body,
  replyHint = "Masz jeszcze pytania? Odpowiedz na tego maila.",
  quoteLabel,
  quote,
  orderUrl,
}: {
  branding: MailBranding;
  heading: string;
  preview: string;
  body: string;
  replyHint?: string;
  quoteLabel: string;
  // Puste tylko przy zamówieniu próbek bez zapisanych pozycji.
  quote: string;
  // Tylko reklamacja — zapytań i próbek konto klienta nie pokazuje.
  orderUrl?: string;
}) {
  const c = branding.colors;
  const paragraph = { fontSize: "14px", lineHeight: "1.6" };
  return (
    <MailLayout branding={branding} locale="pl" preview={preview} heading={heading}>
      <Text style={{ ...paragraph, color: c.fg, margin: "0 0 24px" }}>{withBreaks(body)}</Text>

      {orderUrl ? (
        <MailButton branding={branding} href={orderUrl}>
          Zobacz w swoim koncie
        </MailButton>
      ) : null}

      <Text style={{ color: c.fg, fontSize: "14px", margin: "24px 0 0" }}>
        {replyHint}
      </Text>

      <Hr style={{ borderColor: c.border, margin: "16px 0" }} />

      <Text style={{ color: c.muted, fontSize: "14px", margin: "0 0 8px" }}>{quoteLabel}</Text>
      {quote ? (
        <Text style={{ ...paragraph, color: c.muted, margin: 0 }}>{withBreaks(quote)}</Text>
      ) : null}
    </MailLayout>
  );
}
