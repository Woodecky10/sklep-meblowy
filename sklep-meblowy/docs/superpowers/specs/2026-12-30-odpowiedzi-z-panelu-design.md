# Odpowiadanie klientom z panelu — projekt

Zaakceptowany przez Mikołaja 2026-12-30 (rozmowa). Prośba właścicielki.

## Po co

Przycisk „Odpowiedz emailem” w panelu to link `mailto:`, więc włącza Outlooka. Właścicielka chce odpowiadać bez programu pocztowego i widzieć w panelu, ile pytań czeka. Klient ma widzieć na koncie, że dostał odpowiedź.

## Co powstaje

1. **Odpowiedź z panelu** w Zapytaniach i Reklamacjach. „Odpowiedz” rozwija pole tekstowe pod wiadomością, „Wyślij odpowiedź” wysyła maila do klienta w wyglądzie sklepu: treść odpowiedzi, a pod nią jego wiadomość. Wysłane odpowiedzi widać pod wiadomością z datą. Status zmienia się sam na „Odpowiedziane”.
2. **Podgląd na koncie** (tylko reklamacje zgłoszone z konta). Na stronie zamówienia, nad „Zgłoś problem”, sekcja „Twoje zgłoszenia”: rodzaj problemu, data, status, treść i odpowiedzi sklepu. Widać ją przy każdym statusie zamówienia, także anulowanym.
3. **Nieprzeczytana odpowiedź.** Znacznik z liczbą przy koncie w nagłówku (ten sam co przy zmianie statusu), „Nowa odpowiedź” na liście zamówień i komunikat na górze strony zamówienia. Gaśnie po otwarciu tej strony.
4. **Liczniki w panelu.** Liczba zapytań o statusie „Nowe” przy „Zapytania” w menu bocznym i na Pulpicie, tak jak jest dziś przy Reklamacjach i Zamówieniach.

## Zasady

- Odpowiedź klienta na maila trafia na Gmaila sklepu (`MAIL_REPLY_TO`), nie do panelu.
- Mail się nie wysłał: panel pokazuje błąd, tekst zostaje w polu, status i baza bez zmian.
- Mail poszedł, ale zapis się nie udał: osobny komunikat, żeby nie wysyłać drugi raz.
- Do jednej wiadomości można wysłać kilka odpowiedzi.
- Usunięcie zapytania lub reklamacji usuwa odpowiedzi, także z konta klienta.
- Znacznik w nagłówku liczy zamówienia, nie zdarzenia: zamówienie z nowym statusem i nową odpowiedzią to 1.
- Odpowiedzi i mail są po polsku (`/de` zamrożone). Etykiety sekcji na koncie mają wersję DE jak reszta strony.

## Podejścia

- **A. Wysyłka z panelu (wybrane).** Historia odpowiedzi i status w jednym miejscu. Kosztuje jedną tabelę w bazie.
- **B. Link otwierający Gmaila w przeglądarce.** Bez bazy, ale trzeba być zalogowanym na właściwe konto, a panel nie wie, co odpisano.
- **C. Zmiana domyślnego programu pocztowego.** Bez kodu, osobno na każdym komputerze.

Zapis: osobna tabela `customer_replies` zamiast kolumn w obu tabelach, bo odpowiedzi może być kilka.

## Poza zakresem

Pisanie przez klienta z konta, zapytania i wiadomości z Kontaktu na koncie (wysyła je każdy bez logowania), załączniki, odbieranie poczty w panelu, adres `mailto:` w panelu próbek.
