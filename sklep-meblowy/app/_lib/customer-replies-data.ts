// Server-owa warstwa danych odpowiedzi sklepu. Czyste helpery w customer-replies.ts.
import "server-only";

import type { CustomerReply } from "./customer-replies";
import { createAdminClient } from "./supabase/server";

// Zapis odpowiedzi, której mail JUŻ poszedł. Rzuca przy błędzie.
export async function saveReply(
  parent: { inquiry_id: string } | { issue_id: string },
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
