import type { OrderIssueCategory, OrderIssueStatus } from "./order-issues";

// Czysta logika wiadomości sklepu do klientów (zapytania, reklamacje, próbki) —
// bez bazy i bez `server-only`, bo importują ją także komponenty klienckie.

export type CustomerReply = { id: string; body: string; created_at: string };

// Zgłoszenie widziane przez klienta na karcie zamówienia.
export type AccountIssue = {
  id: string;
  category: OrderIssueCategory;
  message: string;
  status: OrderIssueStatus;
  created_at: string;
  replies: (CustomerReply & { seen_at: string | null })[];
};

// Te same granice pilnuje CHECK w migracji 90.
export const REPLY_MIN = 2;
export const REPLY_MAX = 5000;

export function validateReplyBody(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  // Formularz wysyła końce linii jako CRLF, a `maxLength` w przeglądarce liczy
  // je jako jeden znak.
  const value = typeof raw === "string" ? raw.replace(/\r\n/g, "\n").trim() : "";
  // Znaki jak `char_length` w bazie (emoji = 1), nie jednostki UTF-16 — inaczej
  // pojedyncze emoji przeszłoby tu, a CHECK odrzuciłby zapis po wysłaniu maila.
  const length = [...value].length;
  if (length < REPLY_MIN) {
    return { ok: false, error: `Wpisz treść (co najmniej ${REPLY_MIN} znaki).` };
  }
  if (length > REPLY_MAX) {
    return { ok: false, error: `Treść jest za długa (najwyżej ${REPLY_MAX} znaków).` };
  }
  return { ok: true, value };
}

export type ReplyResult =
  | { ok: true; message: string; reply: CustomerReply }
  // `sent` = mail już wyszedł, więc NIE wolno wysłać go drugi raz.
  | { ok: false; error: string; sent?: true };

// Od najstarszej. Porównuje chwile, nie napisy: strefa w zapisie może być różna.
export function sortReplies<T extends { created_at: string }>(
  replies: T[] | null | undefined
): T[] {
  return [...(replies ?? [])].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
  );
}
