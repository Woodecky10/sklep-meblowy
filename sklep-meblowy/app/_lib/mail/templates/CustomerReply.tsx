import { Hr, Text } from "@react-email/components";
import type { MailBranding } from "../branding";
import { MailButton, MailLayout } from "./_Layout";

// Odpowiedź sklepu na zapytanie albo reklamację, do klienta. Zawsze PL —
// sklep działa dziś tylko po polsku, a treść pisze właścicielka.
export function CustomerReply({
  branding,
  heading,
  preview,
  body,
  quoteLabel,
  quote,
  orderUrl,
}: {
  branding: MailBranding;
  heading: string;
  preview: string;
  body: string;
  quoteLabel: string;
  quote: string;
  // Tylko reklamacja — zapytań konto klienta nie pokazuje.
  orderUrl?: string;
}) {
  const c = branding.colors;
  const paragraph = {
    fontSize: "14px",
    lineHeight: "1.6",
    whiteSpace: "pre-wrap" as const,
  };
  return (
    <MailLayout branding={branding} locale="pl" preview={preview} heading={heading}>
      <Text style={{ ...paragraph, color: c.fg, margin: "0 0 24px" }}>{body}</Text>

      {orderUrl ? (
        <MailButton branding={branding} href={orderUrl}>
          Zobacz w swoim koncie
        </MailButton>
      ) : null}

      <Text style={{ color: c.fg, fontSize: "14px", margin: "24px 0 0" }}>
        Masz jeszcze pytania? Odpowiedz na tego maila.
      </Text>

      <Hr style={{ borderColor: c.border, margin: "16px 0" }} />

      <Text style={{ color: c.muted, fontSize: "14px", margin: "0 0 8px" }}>{quoteLabel}</Text>
      <Text style={{ ...paragraph, color: c.muted, margin: 0 }}>{quote}</Text>
    </MailLayout>
  );
}
