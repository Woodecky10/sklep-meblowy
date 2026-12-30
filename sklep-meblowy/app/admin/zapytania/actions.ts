"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/app/_lib/supabase/server";
import { requireAdmin } from "@/app/_lib/admin";
import type { ReplyResult } from "@/app/_lib/customer-replies";
import { getInquiryForMail, type InquiryStatus } from "@/app/_lib/inquiries";
import { sendInquiryReply } from "@/app/_lib/mail/customer-reply";
import { deliverReply } from "../_shared/deliver-reply";

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string };

const ALLOWED_STATUSES: InquiryStatus[] = ["new", "read", "replied", "closed"];

export async function updateInquiryStatus(
  formData: FormData
): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim() as InquiryStatus;
  if (!id) return { ok: false, error: "Brak id" };
  if (!ALLOWED_STATUSES.includes(status)) {
    return { ok: false, error: "Nieprawidłowy status" };
  }

  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("product_inquiries")
    .update({ status } as never)
    .eq("id", id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/admin/zapytania");
  return { ok: true, message: `Status zmieniony na "${status}"` };
}

export async function replyToInquiry(formData: FormData): Promise<ReplyResult> {
  await requireAdmin();
  return deliverReply({
    formData,
    table: "product_inquiries",
    parent: (id) => ({ inquiry_id: id }),
    load: getInquiryForMail,
    send: sendInquiryReply,
    revalidate: () => revalidatePath("/admin/zapytania"),
  });
}

export async function deleteInquiry(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Brak id" };

  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("product_inquiries")
    .delete()
    .eq("id", id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/admin/zapytania");
  return { ok: true, message: "Zapytanie usunięte" };
}
