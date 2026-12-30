# Próbki: „Napisz do klienta” zamiast Outlooka — projekt

Zaakceptowany przez Mikołaja 2026-12-30 (rozmowa). Rozszerza [odpowiadanie z panelu](2026-12-30-odpowiedzi-z-panelu-design.md).

## Po co

W panelu Próbki adres klienta to link `mailto:`, więc włącza Outlooka. To ostatni taki link w panelu. Właścicielka naprawdę musi czasem napisać do klienta (niekompletny adres, zamówienie bez pozycji), więc samo usunięcie linku nie wystarcza.

## Co powstaje

1. Adres e-mail na karcie zamówienia to zwykły tekst z przyciskiem „Kopiuj”.
2. Pod danymi klienta przycisk „Napisz do klienta” z tym samym polem co w Zapytaniach. Działa przy każdym statusie, także anulowanym.
3. Mail w wyglądzie sklepu: treść, a pod nią numer zamówienia próbek, data i lista tkanin.
4. Wysłane wiadomości zostają na karcie z datą.

## Zasady

- Status zamówienia się nie zmienia: oznacza pakowanie i wysyłkę.
- Odpowiedź klienta trafia na Gmaila sklepu (`MAIL_REPLY_TO`).
- Mail się nie wysłał: błąd, tekst zostaje w polu, nic się nie zapisuje.
- Mail poszedł, ale zapis się nie udał: osobny komunikat, żeby nie wysyłać drugi raz.
- Zamówienie bez zapisanych pozycji: mail wychodzi bez listy tkanin.

## Podejścia

- **Pole w panelu (wybrane).** Ten sam wzorzec i ta sama tabela `customer_replies` co w Zapytaniach. Kosztuje jedną kolumnę w bazie.
- **Sam adres z „Kopiuj”.** Bez bazy, ale wiadomość trzeba pisać ręcznie w Gmailu i panel jej nie pamięta.

## Poza zakresem

Zamówienia próbek na koncie klienta, załączniki, odbieranie poczty w panelu, link `tel:`.
