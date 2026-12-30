// Wspólny przebieg odpowiedzi na zapytanie i reklamację oraz wiadomości do
// zamówienia próbek. Osobno od plików akcji, bo z modułu "use server" każdy eksport byłby publicznym endpointem.
// ⚠️ Uprawnień NIE sprawdza — `requireAdmin` woła akcja.
import "server-only";

import { validateReplyBody, type ReplyResult } from "@/app/_lib/customer-replies";
import { saveReply, type ReplyParent } from "@/app/_lib/customer-replies-data";
import { createAdminClient } from "@/app/_lib/supabase/server";

const REPLY_TEXTS = {
  unreadable: "Nie udało się wczytać wiadomości. Spróbuj ponownie.",
  missing: "Tej wiadomości już nie ma. Odśwież stronę.",
  sent: "Odpowiedź wysłana do klienta",
  notSaved:
    "Mail do klienta poszedł, ale nie zapisał się w panelu. Nie wysyłaj go drugi raz, tylko zmień status ręcznie.",
};

// `getSampleOrderById` oddaje null także przy błędzie bazy, stąd jeden tekst.
const SAMPLE_UNREADABLE = "Nie udało się wczytać zamówienia. Odśwież stronę i spróbuj ponownie.";
const SAMPLE_TEXTS: typeof REPLY_TEXTS = {
  unreadable: SAMPLE_UNREADABLE,
  missing: SAMPLE_UNREADABLE,
  sent: "Wiadomość wysłana do klienta",
  notSaved: "Mail do klienta poszedł, ale nie zapisał się w panelu. Nie wysyłaj go drugi raz.",
};

export async function deliverReply<Row>({
  formData,
  table,
  parent,
  load,
  send,
  revalidate,
}: {
  formData: FormData;
  table: "product_inquiries" | "order_issues" | "sample_orders";
  parent: (id: string) => ReplyParent;
  load: (id: string) => Promise<Row | null>;
  send: (row: Row, body: string) => Promise<boolean>;
  revalidate: (row: Row) => void;
}): Promise<ReplyResult> {
  const isSample = table === "sample_orders";
  const texts = isSample ? SAMPLE_TEXTS : REPLY_TEXTS;

  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Brak id" };
  const body = validateReplyBody(formData.get("body"));
  if (!body.ok) return body;

  let row: Row | null;
  try {
    row = await load(id);
  } catch (err) {
    console.error(`[odpowiedzi] odczyt z ${table} nieudany:`, err);
    return { ok: false, error: texts.unreadable };
  }
  if (!row) return { ok: false, error: texts.missing };

  if (!(await send(row, body.value))) {
    return {
      ok: false,
      error: "Mail nie został wysłany. Sprawdź adres klienta i spróbuj ponownie.",
    };
  }

  // Od tego miejsca klient ma już maila: każdy błąd musi wrócić z `sent: true`.
  try {
    const reply = await saveReply(parent(id), body.value);
    // Status zamówienia próbek znaczy pakowanie i wysyłkę, więc go nie ruszamy.
    if (!isSample) {
      const supabase = await createAdminClient();
      const { error } = await supabase
        .from(table)
        .update({ status: "replied" } as never)
        .eq("id", id);
      if (error) throw new Error(error.message);
    }
    revalidate(row);
    return { ok: true, message: texts.sent, reply };
  } catch (err) {
    console.error(`[odpowiedzi] mail poszedł, zapis nieudany (${table} ${id}):`, err);
    return { ok: false, sent: true, error: texts.notSaved };
  }
}
