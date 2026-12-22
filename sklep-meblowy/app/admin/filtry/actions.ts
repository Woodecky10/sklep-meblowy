"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/app/_lib/supabase/server";
import { requireAdmin } from "@/app/_lib/admin";
import { invalidateFacetsCache } from "@/app/_lib/products";
import { validateFilterableKeys } from "@/app/_lib/feature-filter";
import type { ActionResult } from "@/app/_lib/types";

// Zapis listy parametrów pokazywanych jako filtry w sklepie (kolejność = kolejność w UI).
export async function updateFilterableFeatureKeys(keys: string[]): Promise<ActionResult> {
  await requireAdmin();

  const checked = validateFilterableKeys(keys);
  if (!checked.ok) return { ok: false, error: checked.error };

  const supabase = await createAdminClient();
  const { error } = await supabase
    .from("store_settings")
    .update({
      filterable_feature_keys: checked.keys,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", true);

  if (error) return { ok: false, error: error.message };

  invalidateFacetsCache();
  revalidatePath("/admin/filtry");
  return { ok: true, message: "Zapisano filtry" };
}
