import { Hr, Link, Text } from "@react-email/components";
import type { MailBranding } from "../branding";
import { MailButton, MailLayout } from "./_Layout";

// Wiadomość od klienta do właścicielki: reklamacja albo zapytanie. Zawsze PL —
// panel jest PL-only (jak AdminNewReview).
export function AdminCustomerMessage({
  branding,
  heading,
  preview,
  rows,
  message,
  photos,
  panelUrl,
  panelLabel,
}: {
  branding: MailBranding;
  heading: string;
  preview: string;
  rows: { label: string; value: string }[];
  message: string;
  photos: string[];
  panelUrl: string;
  panelLabel: string;
}) {
  const c = branding.colors;
  return (
    <MailLayout branding={branding} locale="pl" preview={preview} heading={heading}>
      {rows.map((row) => (
        <Text key={row.label} style={{ color: c.fg, fontSize: "14px", margin: "0 0 4px" }}>
          <span style={{ color: c.muted }}>{`${row.label}: `}</span>
          {row.value}
        </Text>
      ))}

      <Hr style={{ borderColor: c.border, margin: "16px 0" }} />

      <Text
        style={{
          color: c.fg,
          fontSize: "14px",
          lineHeight: "1.6",
          margin: "0 0 24px",
          whiteSpace: "pre-wrap",
        }}
      >
        {message}
      </Text>

      {/* Linki, nie <img>: zdjęcia klienta nie wychodzą poza witrynę. */}
      {photos.map((url, i) => (
        <Text key={url} style={{ fontSize: "14px", margin: "0 0 8px" }}>
          <Link href={url} style={{ color: c.goldText }}>{`Zdjęcie ${i + 1}`}</Link>
        </Text>
      ))}

      <MailButton branding={branding} href={panelUrl}>
        {panelLabel}
      </MailButton>
    </MailLayout>
  );
}
