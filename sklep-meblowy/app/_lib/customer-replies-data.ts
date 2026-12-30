// Server-owa warstwa danych odpowiedzi sklepu. Czyste helpery w customer-replies.ts.
import "server-only";

import { sortReplies, type AccountIssue, type CustomerReply } from "./customer-replies";
import { createAdminClient } from "./supabase/server";

export type ReplyParent =
  | { inquiry_id: string }
  | { issue_id: string }
  | { sample_order_id: string };

// Zapis odpowiedzi, której mail JUŻ poszedł. Rzuca przy błędzie.
export async function saveReply(
  parent: ReplyParent,
  body: string
): Promise<CustomerReply> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("customer_replies")
    .insert({ ...parent, body } as never)
    .select("id, body, created_at")
    .single();
  if (error) throw new Error(error.message);
  return data as CustomerReply;
}

// Zgłoszenia jednego zamówienia na koncie klienta, najnowsze pierwsze.
// Service role omija RLS, więc wołać WYŁĄCZNIE po sprawdzeniu, że zamówienie
// należy do zalogowanego. Kolumny wymienione z nazwy: dane kontaktowe i zdjęcia
// nie mają tu po co wychodzić z bazy.
export async function getAccountIssues(orderId: string): Promise<AccountIssue[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("order_issues")
    .select(
      "id, category, message, status, created_at, replies:customer_replies(id, body, created_at, seen_at)"
    )
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });
  if (error) {
    console.error("[konto] odczyt zgloszen nieudany:", error.message);
    return [];
  }
  return ((data ?? []) as unknown as AccountIssue[]).map((issue) => ({
    id: issue.id,
    category: issue.category,
    message: issue.message,
    status: issue.status,
    created_at: issue.created_at,
    replies: sortReplies(issue.replies),
  }));
}

// Zamówienia klienta, na których czeka nieobejrzana odpowiedź. Idzie do
// nagłówka na każdej stronie, więc nigdy nie rzuca: błąd = [].
export async function getOrderIdsWithUnseenReplies(userId: string): Promise<string[]> {
  try {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from("customer_replies")
      .select("order_issues!inner(order_id, orders!inner(user_id))")
      .is("seen_at", null)
      .eq("order_issues.orders.user_id", userId);
    if (error) {
      // Brak tabeli (okno przed ręczną migracją 90) — bez hałasu.
      if (error.code !== "PGRST205" && error.code !== "42P01") {
        console.error("[konto] odczyt nieobejrzanych odpowiedzi nieudany:", error.message);
      }
      return [];
    }
    const rows = (data ?? []) as unknown as { order_issues: { order_id: string } }[];
    return [...new Set(rows.map((r) => r.order_issues.order_id))];
  } catch (err) {
    console.error("[konto] odczyt nieobejrzanych odpowiedzi nieudany:", err);
    return [];
  }
}
