import { requireAdmin } from "@/app/_lib/admin";
import { createAdminClient } from "@/app/_lib/supabase/server";
import { collectFeatureKeyStats, resolveFilterableKeys } from "@/app/_lib/feature-filter";
import FiltersEditor from "./FiltersEditor";

export const metadata = { title: "Filtry w sklepie" };

export default async function AdminFiltryPage() {
  await requireAdmin();

  const supabase = await createAdminClient();
  const [settings, products] = await Promise.all([
    supabase.from("store_settings").select("filterable_feature_keys").eq("id", true).single(),
    supabase.from("products").select("features").order("id"),
  ]);

  // Błąd = strona błędu, a nie domyślne: zapis nadpisałby nimi listę w bazie.
  if (settings.error) throw new Error(`Nie udało się wczytać ustawień: ${settings.error.message}`);
  if (products.error) throw new Error(`Nie udało się wczytać produktów: ${products.error.message}`);

  const raw = (settings.data as { filterable_feature_keys?: unknown } | null)?.filterable_feature_keys;
  const rows = (products.data ?? []) as { features: unknown }[];

  return (
    <FiltersEditor
      initialKeys={resolveFilterableKeys(raw)}
      stats={collectFeatureKeyStats(rows)}
    />
  );
}
