// Powiadomienie klienta w sklepie o zmianie statusu zamówienia (migracja 88).
//
// `status_updated_at` ustawia WYŁĄCZNIE zmiana statusu w panelu admina
// (updateOrderStatus) — ani utworzenie zamówienia, ani wpłata z P24, ani
// anulowanie przez samego klienta. Czyli „zmiana, o której klient mógł nie
// wiedzieć". `status_seen_at` zapisuje karta zamówienia w koncie klienta.
//
// Czysta reguła, bez bazy — ta sama dla znacznika przy koncie, listy zamówień
// i karty zamówienia.
export type StatusNoticeFields = {
  status_updated_at: string | null;
  // OPCJONALNE: `select("*")` przed ręczną aplikacją migracji 88 nie zwraca
  // kolumny. `undefined` znaczy „nie wiemy" i NIE może zapalić powiadomienia —
  // inaczej każde kiedykolwiek ruszone zamówienie świeciłoby bez możliwości
  // zgaszenia (zapis do nieistniejącej kolumny się nie uda).
  status_seen_at?: string | null;
};

export function hasUnseenStatusChange(order: StatusNoticeFields): boolean {
  if (!order.status_updated_at) return false;
  if (order.status_seen_at === undefined) return false;
  if (order.status_seen_at === null) return true;
  // Chwile, nie napisy: PostgREST potrafi oddać tę samą chwilę w innym zapisie.
  return new Date(order.status_seen_at).getTime() < new Date(order.status_updated_at).getTime();
}

export function countUnseenStatusChanges(orders: StatusNoticeFields[]): number {
  return orders.filter(hasUnseenStatusChange).length;
}
