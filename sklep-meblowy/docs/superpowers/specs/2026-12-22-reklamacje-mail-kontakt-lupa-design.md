# Reklamacje na maila, formularz kontaktowy, lupa na próbkach tkanin — projekt

**Status:** zaakceptowany przez Mikołaja 2026-12-22.

## Po co

Prośba właścicielki: „reklamacje muszą przychodzić na maila; zdjęcia tkanin w karcie produktu, aby można było powiększyć; jakiś formularz kontaktowy, bo ludzie składają reklamacje, jak nie mogą się skontaktować”.

Stan dziś:
- Reklamacja (`order_issues`) i zapytanie o produkt (`product_inquiries`) zapisują się tylko w panelu, bez maila. Zapytanie obiecuje przy tym odpowiedź w 24 h.
- „Zgłoś problem” jest tylko w koncie, przy zamówieniu. Kupujący bez konta nie mają formularza.
- Strona `/kontakt` nie ma formularza.
- Próbka tkaniny na karcie produktu ma 64 px, a klik tylko ją wybiera.

## Co powstaje

**1. Maile do właścicielki** przy reklamacji, zapytaniu o produkt i wiadomości z Kontaktu.
- Adresat: `MAIL_ADMIN_TO` (ten sam co przy zamówieniach). Reply-To: adres klienta.
- Treść: dane klienta, pełna wiadomość, link do panelu. Przy reklamacji też numer zamówienia, rodzaj problemu, pozycja i linki do zdjęć.
- Błąd wysyłki nie wpływa na klienta; zgłoszenie zostaje w panelu.

**2. Formularz na `/kontakt`**: imię, e-mail*, telefon, temat* (Pytanie o produkt / Zamówienie i dostawa / Reklamacja / Inne), numer zamówienia (wymagany przy reklamacji), wiadomość*.
- Zapis do `product_inquiries`, widoczny w panelu → Zapytania. Temat i numer zamówienia na początku treści. **Bez migracji.**
- Bez zdjęć. Przy temacie „Reklamacja” podpowiedź: z kontem zgłoś przez zamówienie i dodaj zdjęcia, bez konta poprosimy o nie mailem.
- Ochrona przed spamem.
- Linki do formularza: strona „Zwroty i reklamacje”, okno „Zgłoś problem” („Masz tylko pytanie? Napisz do nas”).

**3. Lupa na próbce tkaniny** na karcie produktu: duże zdjęcie, strzałki do kolejnych kolorów. Klik w próbkę nadal wybiera tkaninę.

**4. Skąd klient wie, gdzie złożyć reklamację** (dopisane i zaakceptowane 2026-12-22)
- **Mail „przekazane firmie transportowej”:** sekcja „Coś jest nie tak z zamówieniem?” z przyciskiem „Zgłoś problem”. Z konta otwiera zamówienie, bez konta formularz Kontakt z tematem „Reklamacja” i wpisanym numerem.
- **Mail z potwierdzeniem zamówienia:** samo zdanie z linkiem do „Zwrotów i reklamacji”. „Zgłoś problem” w koncie pojawia się dopiero od statusu opłacone, więc przycisk tutaj prowadziłby donikąd.
- **Strona „Zwroty i reklamacje”:** na górze dwa kafelki: „Zamawiałem z konta” i „Zamawiałem bez konta”.

## Poza zakresem

Czat, WhatsApp, zdjęcia w formularzu kontaktowym, mail z potwierdzeniem do klienta, lupa przy opcjach innych niż tkanina.

## Podejścia

- **Formularz (wybrany)** / przycisk WhatsApp / czat na żywo. Czat wymaga kogoś, kto odpisuje, oraz zmian w zgodach i polityce prywatności.
- **Zapis w `product_inquiries` (wybrany)** / osobna tabela. Osobna tabela to migracja i drugi ekran w panelu dla tych samych danych.

## Decyzje wykonawcze (moje)

- **Spam:** ukryte pole-pułapka oraz limit 5 wiadomości na godzinę z jednego adresu e-mail. Bez CAPTCHA.
- **Limit maili:** po 20 zapytaniach w ciągu godziny kolejne zapisują się w panelu bez maila. Inaczej spam zużyłby limit Resend i zablokował maile o zamówieniach.
- **Pułapka zwraca błąd z adresem e-mail sklepu**, nie fałszywy sukces: gdyby wypełnił ją autouzupełniacz, klient nie może myśleć, że wiadomość doszła.
- **Zdjęcia reklamacji w mailu jako linki**, nie osadzone.
- **Wiadomość z Kontaktu ma limit 1800 znaków**, bo baza dopuszcza 2000 razem z tematem i numerem.
- Strzałki lupy chodzą po kolorach tej samej tkaniny.
