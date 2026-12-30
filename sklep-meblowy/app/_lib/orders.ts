import { createAdminClient } from "./supabase/server";
import { toOrderItemRows } from "./order-items";
import { customerNoteInsert } from "./customer-note";
import { STATUS_AFTER_PAYMENT } from "./order-status";
import { hasUnseenStatusChange, type StatusNoticeFields } from "./order-status-notice";
import { getOrderIdsWithUnseenReplies } from "./customer-replies-data";
import type { Address, Order, OrderItem, OrderStatus, PaymentMethod } from "./types";

type CreateOrderInput = {
  userId: string | null;
  guestEmail: string | null;
  items: {
    // null = pozycja spoza katalogu (migracja 82) — np. wniesienie mebli.
    product_id: string | null;
    quantity: number;
    price: number;
    variant_values?: Record<string, string> | null;
    notes?: string | null;
    bundle_id?: string | null;
    bundle_label?: string | null;
    custom_name?: string;
  }[];
  total: number;
  shippingAddress: Address;
  promoCodeId?: string | null;
  promoDiscount?: number;
  bundleDiscount?: number;
  currency: "pln" | "eur";
  fxRate: number | null;
  paymentMethod: PaymentMethod;
  customerNote?: string | null;
};

export async function createOrder({
  userId,
  guestEmail,
  items,
  total,
  shippingAddress,
  promoCodeId,
  promoDiscount,
  bundleDiscount,
  currency,
  fxRate,
  paymentMethod,
  customerNote,
}: CreateOrderInput) {
  // Service role — pomijamy RLS, walidacja jest w API route (ceny, stock, auth)
  const supabase = await createAdminClient();

  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .insert({
      user_id: userId,
      guest_email: guestEmail,
      total,
      shipping_address: shippingAddress as unknown as Record<string, unknown>,
      promo_code_id: promoCodeId ?? null,
      promo_discount: promoDiscount ?? 0,
      ...(bundleDiscount ? { bundle_discount: bundleDiscount } : {}),
      ...customerNoteInsert(customerNote ?? null),
      currency,
      fx_rate: fxRate,
      payment_method: paymentMethod,
      // COD nie ma etapu płatności — od razu "processing" (przyjęte do
      // realizacji). Dzięki temu nie miesza się z porzuconymi "pending"
      // (nieopłacone checkouty online) i notyfikacja P24 go nie dotyczy.
      // Reguła TYLKO tu — caller nie przekazuje statusu.
      ...(paymentMethod === "cod" ? { status: "processing" } : {}),
    } as never)
    .select()
    .single();

  if (orderErr || !order) throw orderErr ?? new Error("Failed to create order");

  const orderId = (order as unknown as Order).id;
  const { error: itemsErr } = await supabase
    .from("order_items")
    .insert(toOrderItemRows(items, orderId) as never[]);

  if (itemsErr) {
    // Zamówienie bez pozycji to śmieć (przy COD wisiałoby w panelu jako
    // „processing") — sprzątamy best-effort, jak akcja zamówień zewnętrznych,
    // i oddajemy ORYGINALNY błąd.
    const { error: cleanupErr } = await supabase.from("orders").delete().eq("id", orderId);
    if (cleanupErr) {
      console.error(
        "[orders] sprzatanie po nieudanym zapisie pozycji nieudane:",
        orderId,
        cleanupErr.message
      );
    }
    throw itemsErr;
  }

  return order as unknown as Order;
}

// Admin client (service role) zamiast user-scoped: RLS na products
// (is_active=true) ukrywałby KUPIONE produkty, które admin/sync później
// ukrył (normalny flow dla mebli na zamówienie) — historia pokazywałaby
// "Produkt" bez nazwy/zdjęcia. promo_codes nie ma polityki odczytu dla
// klienta, więc embed kodu też wymagał service role. Ownership wymusza
// filtr .eq("user_id", userId) — userId pochodzi z sesji wołającego.
export async function getUserOrders(userId: string) {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("orders")
    .select(`*, items:order_items(*, product:products(*)), promo_code:promo_codes(code)`)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as (Order & { items: OrderItem[] })[];
}

export async function markOrderPaid(
  orderId: string,
  paymentRef: string
): Promise<boolean> {
  const supabase = await createAdminClient();
  // CAS: aktualizuj TYLKO przy wyjściu z pending (→ STATUS_AFTER_PAYMENT). Zwraca true, jeśli TO
  // wywołanie faktycznie przestawiło status — zwycięzca wyścigu duplikatów
  // notyfikacji P24. Caller używa tego do JEDNOKROTNEGO incrementu used_count.
  const { data, error } = await supabase
    .from("orders")
    .update({
      payment_ref: paymentRef,
      payment_provider: "p24",
      status: STATUS_AFTER_PAYMENT,
    } as never)
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id");

  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function getOrderById(orderId: string) {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("orders")
    .select(`*, items:order_items(*, product:products(*)), promo_code:promo_codes(code)`)
    .eq("id", orderId)
    .single();

  if (error) throw error;
  return data as unknown as Order & { items: OrderItem[] };
}

const ADMIN_ORDERS_PAGE_SIZE = 30;

export type AdminOrderRow = Order & {
  // `custom_name` obok produktu z joina: pozycja spoza katalogu (migracja 82)
  // nie ma czego dociągnąć z `products`, a lista zamówień ma pokazać jej nazwę,
  // nie „produkt usunięty". Opcjonalne — przed aplikacją migracji 82 PostgREST
  // po prostu nie zwraca tego pola.
  items: { quantity: number; custom_name?: string | null; product: { name: string } | null }[];
};

// Lista zamówień dla panelu admina — filtr statusu, szukajka (numer / e-mail
// gościa / nazwisko z adresu), paginacja po dacie malejąco. `items` to ilości
// + nazwa produktu (do skrótu pozycji na liście) — pełne szczegóły: getOrderById.
export async function getAdminOrders({
  status,
  search,
  page = 1,
  external = false,
}: {
  status?: OrderStatus | "all";
  search?: string;
  page?: number;
  // Tylko zamówienia spoza sklepu (orders.source is not null) — filtr
  // „Zewnętrzne" na liście w panelu.
  external?: boolean;
}): Promise<{ orders: AdminOrderRow[]; total: number; pages: number; page: number }> {
  const supabase = await createAdminClient();
  const safePage = Number.isFinite(page) && page > 0 ? Math.trunc(page) : 1;
  const from = (safePage - 1) * ADMIN_ORDERS_PAGE_SIZE;
  const to = from + ADMIN_ORDERS_PAGE_SIZE - 1;

  // `order_items(*)` zamiast wyliczanki kolumn — potrzebujemy jeszcze
  // `custom_name` (migracja 82), a PostgREST na WYMIENIONĄ z nazwy kolumnę,
  // której w bazie nie ma, odpowiada błędem: wpisanie jej wprost zamieniłoby
  // brak migracji w awarię CAŁEJ listy zamówień, nie tylko nowej funkcji.
  // `*` takiej kolumny po prostu nie zwraca. Kilka pól więcej na 30 wierszy
  // strony to żaden koszt, a `getOrderById`/`getUserOrders` czytają tak samo.
  let query = supabase
    .from("orders")
    .select("*, items:order_items(*, product:products(name))", { count: "exact" })
    .order("created_at", { ascending: false });

  if (status && status !== "all") {
    query = query.eq("status", status);
  }

  if (external) {
    query = query.not("source", "is", null);
  }

  const term = search?.trim();
  if (term) {
    const numeric = term.replace(/^#/, "");
    if (/^\d+$/.test(numeric)) {
      query = query.eq("order_number", Number(numeric));
    } else {
      // Usuwamy znaki łamiące składnię filtra `or` PostgREST.
      const esc = term.replace(/[%,()*]/g, " ").trim();
      query = query.or(
        `guest_email.ilike.%${esc}%,shipping_address->>fullname.ilike.%${esc}%`
      );
    }
  }

  const { data, error, count } = await query.range(from, to);
  if (error) throw error;

  const orders = (data ?? []) as unknown as AdminOrderRow[];
  const total = count ?? 0;
  return {
    orders,
    total,
    pages: Math.max(1, Math.ceil(total / ADMIN_ORDERS_PAGE_SIZE)),
    page: safePage,
  };
}

// Statusy zamówienia „w toku” — od przyjęcia do wysłania włącznie.
// `processing` — tu wpada KAŻDE nowe zamówienie ze sklepu: pobranie dostaje
//   ten status przy utworzeniu, opłacone online — z notyfikacji P24
//   (STATUS_AFTER_PAYMENT, od 2026-11-23).
// `paid` — zamówienia zewnętrzne wpisane ręcznie oraz opłacone online sprzed
//   tej zmiany.
// `shipped` — wysłane, ale jeszcze nie dostarczone: nadal do dopilnowania.
// Świadomie NIE ma `pending` — to porzucone checkouty, które nigdy nie doszły
// do zapłaty; admin nie ma się nimi zajmować. `delivered` i `cancelled` to
// stany końcowe.
const OPEN_ORDER_STATUSES: OrderStatus[] = ["paid", "processing", "shipped"];

// Liczba zamówień w toku (badge w nawigacji + Pulpit).
//
// Decyzja właścicielki 2026-12-04: licznik pokazuje WSZYSTKIE zamówienia
// będące jeszcze w realizacji, niezależnie od sposobu płatności i od tego,
// czy status był już ręcznie zmieniany. Gaśnie dopiero przy „Dostarczone”
// albo „Anulowane”. Wcześniej liczył tylko zamówienia z pustym
// `status_updated_at` („nietknięte”), przez co nie zgadzał się z listą.
export async function getOpenOrdersCount(): Promise<number> {
  const supabase = await createAdminClient();
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .in("status", OPEN_ORDER_STATUSES);
  if (error) {
    // Badge nie może wywalić całego panelu — layout admina renderuje się na
    // każdej podstronie. Spójne z getPendingTranslationCount.
    console.error("[admin] odczyt licznika zamowien w toku nieudany:", error.message);
    return 0;
  }
  return count ?? 0;
}

// Ile zamówień klienta ma nowość, której jeszcze nie widział (zmiana statusu
// lub odpowiedź na zgłoszenie) — znacznik przy koncie w nagłówku sklepu.
// Wołane na KAŻDEJ stronie dla zalogowanego, więc dwa zapytania równolegle
// i nigdy nie rzuca; awaria jednego źródła nie zeruje drugiego.
export async function getOrdersWithNewsCount(userId: string): Promise<number> {
  const [statusIds, replyIds] = await Promise.all([
    getOrderIdsWithUnseenStatus(userId),
    getOrderIdsWithUnseenReplies(userId),
  ]);
  return new Set([...statusIds, ...replyIds]).size;
}

// Błąd (także brak kolumny przed migracją 88) to pusta lista. Porównania dwóch
// kolumn nie da się zapisać filtrem PostgREST, stąd filtrowanie w kodzie;
// wierszy jest tyle, ile zamówień jednego klienta.
async function getOrderIdsWithUnseenStatus(userId: string): Promise<string[]> {
  try {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from("orders")
      .select("id, status_updated_at, status_seen_at")
      .eq("user_id", userId)
      .not("status_updated_at", "is", null);
    if (error) {
      // 42703 = kolumny jeszcze nie ma (okno przed ręczną migracją) — bez hałasu.
      if (error.code !== "42703") {
        console.error("[konto] odczyt powiadomien o statusie nieudany:", error.message);
      }
      return [];
    }
    return ((data ?? []) as unknown as (StatusNoticeFields & { id: string })[])
      .filter(hasUnseenStatusChange)
      .map((o) => o.id);
  } catch (err) {
    console.error("[konto] odczyt powiadomien o statusie nieudany:", err);
    return [];
  }
}

// Mapa profili (email + nazwisko) po id usera — do wyświetlenia klienta na liście.
export async function getProfilesByIds(
  ids: string[]
): Promise<Record<string, { email: string; full_name: string | null }>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {};
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name")
    .in("id", unique);
  if (error) throw error;
  const map: Record<string, { email: string; full_name: string | null }> = {};
  for (const p of (data ?? []) as { id: string; email: string; full_name: string | null }[]) {
    map[p.id] = { email: p.email, full_name: p.full_name };
  }
  return map;
}
