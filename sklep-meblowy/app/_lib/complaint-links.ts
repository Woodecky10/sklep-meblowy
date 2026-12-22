// Adres formularza z wybraną Reklamacją — droga dla klienta bez konta (klient
// z kontem zgłasza problem ze strony zamówienia). Bez prefiksu locale: w
// stronach przez localizeHref, w mailach dokleja go notify-order.ts.
export function contactComplaintPath(orderNumber?: number): string {
  const order = orderNumber === undefined ? "" : `&zamowienie=${orderNumber}`;
  return `/kontakt?temat=reklamacja${order}#formularz`;
}
