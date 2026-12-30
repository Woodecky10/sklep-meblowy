// Wspólny przebieg odpowiedzi na zapytanie i reklamację. Osobno od plików
// akcji, bo z modułu "use server" każdy eksport byłby publicznym endpointem.
// ⚠️ Uprawnień NIE sprawdza — `requireAdmin` woła akcja.
import "server-only";

import { validateReplyBody, type ReplyResult } from "@/app/_lib/customer-replies";
import { saveReply } from "@/app/_lib/customer-replies-data";
import { createAdminClient } from "@/app/_lib/supabase/server";

export async function deliverReply<Row>({
  formData,
  table,
  parent,
  load,
  send,
  revalidate,
}: {
  formData: FormData;
  table: "product_inquiries" | "order_issues";
  parent: (id: string) => { inquiry_id: string } | { issue_id: string };
  load: (id: string) => Promise<Row | null>;
  send: (row: Row, body: string) => Promise<boolean>;
  revalidate: (row: Row) => void;
}): Promise<ReplyResult> {
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Brak id" };
  const body = validateReplyBody(formData.get("body"));
  if (!body.ok) return body;

  let row: Row | null;
  try {
    row = await load(id);
  } catch (err) {
    console.error(`[odpowiedzi] odczyt z ${table} nieudany:`, err);
    return { ok: false, error: "Nie udało się wczytać wiadomości. Spróbuj ponownie." };
  }
  if (!row) return { ok: false, error: "Tej wiadomości już nie ma. Odśwież stronę." };

  if (!(await send(row, body.value))) {
    return {
      ok: false,
      error: "Mail nie został wysłany. Sprawdź adres klienta i spróbuj ponownie.",
    };
  }

  // Od tego miejsca klient ma już maila: każdy błąd musi wrócić z `sent: true`.
  try {
    const reply = await saveReply(parent(id), body.value);
    const supabase = await createAdminClient();
    const { error } = await supabase
      .from(table)
      .update({ status: "replied" } as never)
      .eq("id", id);
    if (error) throw new Error(error.message);
    revalidate(row);
    return { ok: true, message: "Odpowiedź wysłana do klienta", reply };
  } catch (err) {
    console.error(`[odpowiedzi] mail poszedł, zapis nieudany (${table} ${id}):`, err);
    return {
      ok: false,
      sent: true,
      error:
        "Mail do klienta poszedł, ale nie zapisał się w panelu. Nie wysyłaj go drugi raz, tylko zmień status ręcznie.",
    };
  }
}
