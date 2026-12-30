// Server-owa warstwa danych order_issues (panel admina). Czyste helpery w order-issues.ts.
import { sortReplies, type CustomerReply } from "./customer-replies";
import { createAdminClient } from "./supabase/server";
import { orderItemDisplayName } from "./order-items";
import type { OrderIssue } from "./order-issues";

export type AdminOrderIssue = OrderIssue & {
  order_number: number | null;
  order_status: string | null;
  item_name: string | null;
};

export type AdminOrderIssueWithReplies = AdminOrderIssue & { replies: CustomerReply[] };

type Row = OrderIssue & {
  order: { order_number: number | null; status: string | null } | null;
  item: { custom_name?: string | null; product: { name: string } | null } | null;
};

// `order_items(*)`, bo potrzebujemy też `custom_name` (migracja 82).
// Wymieniona z nazwy kolumna, której w bazie jeszcze nie ma, byłaby dla
// PostgREST błędem i wywaliłaby całą listę reklamacji; `*` jej po prostu
// nie zwraca.
const ISSUE_SELECT = `*, order:orders(order_number, status), item:order_items(*, product:products(name))`;

function toAdminOrderIssue(r: Row): AdminOrderIssue {
  return {
    id: r.id,
    order_id: r.order_id,
    order_item_id: r.order_item_id,
    category: r.category,
    message: r.message,
    photos: r.photos ?? [],
    status: r.status,
    customer_name: r.customer_name,
    customer_email: r.customer_email,
    created_at: r.created_at,
    updated_at: r.updated_at,
    order_number: r.order?.order_number ?? null,
    order_status: r.order?.status ?? null,
    // null = zgłoszenie dotyczy całego zamówienia (tak je czyta ReklamacjeList).
    // Pozycja spoza katalogu ma nazwę tylko w `custom_name` — bez tego panel
    // twierdziłby, że reklamacja konkretnej pozycji dotyczy całego zamówienia.
    item_name: r.item ? orderItemDisplayName(r.item, "") || null : null,
  };
}

// Lista wszystkich zgłoszeń, najnowsze pierwsze, z kontekstem zamówienia, nazwą
// pozycji i odpowiedziami sklepu. Odpowiedzi tylko tutaj: ISSUE_SELECT służy też
// powiadomieniu o nowej reklamacji, a ono nie może zależeć od ich tabeli.
export async function getAllOrderIssues(): Promise<AdminOrderIssueWithReplies[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("order_issues")
    .select(`${ISSUE_SELECT}, replies:customer_replies(id, body, created_at)`)
    .order("created_at", { ascending: false });
  if (error) console.error("[reklamacje] lista nie wczytała się:", error.message);

  return ((data ?? []) as unknown as (Row & { replies: CustomerReply[] | null })[]).map(
    (r) => ({ ...toAdminOrderIssue(r), replies: sortReplies(r.replies) })
  );
}

// Jedno zgłoszenie do maila. Rzuca przy błędzie bazy (łapie notify*).
export async function getOrderIssueForMail(id: string): Promise<AdminOrderIssue | null> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("order_issues")
    .select(ISSUE_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toAdminOrderIssue(data as unknown as Row) : null;
}

// Liczba nowych zgłoszeń (badge w nawigacji admina).
export async function getNewOrderIssuesCount(): Promise<number> {
  const supabase = await createAdminClient();
  const { count } = await supabase
    .from("order_issues")
    .select("id", { count: "exact", head: true })
    .eq("status", "new");
  return count ?? 0;
}
