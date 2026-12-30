// Helpery do tabeli product_inquiries — zapytania klientów o niestandardowe
// kolory / własne warianty. Klient wypełnia modal na karcie produktu,
// admin moderuje w /admin/zapytania.

import { sortReplies, type CustomerReply } from "./customer-replies";
import { createAdminClient } from "./supabase/server";

export type InquiryStatus = "new" | "read" | "replied" | "closed";

export type Inquiry = {
  id: string;
  product_id: string | null;
  product_name: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  message: string;
  status: InquiryStatus;
  created_at: string;
  updated_at: string;
};

export type InquiryWithReplies = Inquiry & { replies: CustomerReply[] };

// Admin: lista wszystkich zapytań, najnowsze pierwsze, z odpowiedziami sklepu
export async function getAllInquiries(): Promise<InquiryWithReplies[]> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("product_inquiries")
    .select("*, replies:customer_replies(id, body, created_at)")
    .order("created_at", { ascending: false });
  if (error) console.error("[zapytania] lista nie wczytała się:", error.message);
  return ((data ?? []) as unknown as InquiryWithReplies[]).map((i) => ({
    ...i,
    replies: sortReplies(i.replies),
  }));
}

// Jedno zapytanie do maila. Rzuca przy błędzie bazy.
export async function getInquiryForMail(id: string): Promise<Inquiry | null> {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("product_inquiries")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Inquiry | null) ?? null;
}

// Liczba zapytań od `sinceIso`, opcjonalnie z jednego adresu. Rzuca przy błędzie
// bazy — o tym, co wtedy zrobić, decyduje wołający.
export async function countRecentInquiries(sinceIso: string, email?: string): Promise<number> {
  const supabase = await createAdminClient();
  let query = supabase
    .from("product_inquiries")
    .select("id", { count: "exact", head: true })
    .gte("created_at", sinceIso);
  if (email) query = query.eq("customer_email", email);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// Liczba nowych zapytań (do badge w sidebar / pulpicie)
export async function getNewInquiriesCount(): Promise<number> {
  const supabase = await createAdminClient();
  const { count, error } = await supabase
    .from("product_inquiries")
    .select("id", { count: "exact", head: true })
    .eq("status", "new");
  if (error) console.error("[zapytania] licznik nowych nieudany:", error.message);
  return count ?? 0;
}
