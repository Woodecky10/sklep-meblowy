# Reklamacje na maila, formularz kontaktowy, lupa — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Właścicielka dostaje mailem każdą reklamację i wiadomość, klient bez konta może napisać z `/kontakt`, a próbki tkanin da się powiększyć.

**Architecture:** Jeden szablon maila i dwie funkcje `notifyAdmin*`, wołane przez `after()` z akcji zapisu. Formularz kontaktowy zapisuje do istniejącej `product_inquiries`. Lupa używa istniejącego `ImageLightbox`.

**Tech Stack:** Next.js 16, React 19, Supabase, Resend + react-email, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-reklamacje-mail-kontakt-lupa-design.md`

## Global Constraints

- Bez migracji. `product_inquiries` ma CHECK: `message` 5–2000 znaków, `product_name` ≤ 300, `customer_name` ≤ 200, `customer_email` 3–200, `customer_phone` ≤ 50.
- Baza jest wspólna z produkcją: testy niczego nie zapisują i nie wysyłają formularzy.
- Funkcje `notify*` nigdy nie rzucają. Błąd maila nie zmienia odpowiedzi dla klienta.
- Mail i panel tylko po polsku. Teksty dla klienta PL i DE.
- Next.js 16: przed kodem sprawdź `node_modules/next/dist/docs/`.
- CRLF w kopii roboczej, LF w indeksie, bez BOM. Polskie cudzysłowy „ ”.
- W testach adresy `@example.com`, nigdy prawdziwe.
- Playwright tylko z `E2E_BASE_URL=http://localhost:3000` i `--no-deps`, na `npm run build` + `npm start`.

## Review Focus

1. Klient wpisuje wiadomość na granicy limitu: temat i numer nie mogą przekroczyć 2000 znaków w bazie (Task 2).
2. Lupa otwarta w oknie zestawu: Escape zamyka tylko lupę, nie całe okno z wyborem (Task 3).
3. Fala spamu: maile o zamówieniach nadal wychodzą (Task 1).
4. Klient wpisuje znaki HTML lub nową linię w imieniu: mail pokazuje tekst, temat maila ma jedną linię (Task 1).
5. Błąd walidacji nie czyści wpisanej wiadomości (Task 2).

---

### Task 1: Maile o reklamacjach i zapytaniach

**Files:**
- Create: `app/_lib/mail/templates/AdminCustomerMessage.tsx`, `app/_lib/mail/customer-message-notify.ts`
- Modify: `app/_lib/mail/send.ts`, `app/_lib/order-issues-data.ts`, `app/_lib/inquiries.ts`, `app/konto/zamowienia/actions.ts` (`submitOrderIssue`), `app/produkt/actions.ts` (`submitInquiry`)
- Test: `app/_lib/__tests__/mail-customer-message-notify.test.ts`, `app/_lib/__tests__/mail-send.test.ts`

**Interfaces (Produces):**
- `MailPayload.replyTo?: string` — ma pierwszeństwo przed `MAIL_REPLY_TO`.
- `getOrderIssueForMail(id: string): Promise<AdminOrderIssue | null>` w `order-issues-data.ts` (wspólne mapowanie wiersza z `getAllOrderIssues`).
- `getInquiryForMail(id: string): Promise<Inquiry | null>` i `countRecentInquiries(sinceIso: string, email?: string): Promise<number>` w `inquiries.ts`. Obie rzucają przy błędzie bazy.
- `notifyAdminOrderIssue(id: string): Promise<void>`, `notifyAdminInquiry(id: string): Promise<void>`, `MAX_INQUIRY_MAILS_PER_HOUR = 20` w `customer-message-notify.ts`.
- `AdminCustomerMessage({ branding, heading, preview, rows, message, photos, panelUrl, panelLabel })`, gdzie `rows: { label: string; value: string }[]`, `photos: string[]`.

- [x] **Step 1: Testy (padają).** Mocki jak w `mail-review-notify.test.ts`. Przypadki:
  - `sendMail` z `replyTo: "klient@example.com"` przekazuje ten adres do Resend mimo ustawionego `MAIL_REPLY_TO`; bez pola zostaje `MAIL_REPLY_TO`.
  - reklamacja: `to` = `MAIL_ADMIN_TO`, `replyTo` = e-mail klienta, `subject` = `Reklamacja — zamówienie #123: Uszkodzenie / wada`; html zawiera treść, nazwę pozycji, oba adresy zdjęć jako `href` i `/admin/reklamacje`.
  - reklamacja bez pozycji: html zawiera `Całe zamówienie`.
  - zapytanie: `subject` = `Nowa wiadomość: <product_name>`; html zawiera telefon i `/admin/zapytania`.
  - `product_name` z `\r\n` daje temat bez znaków nowej linii; `customer_name` = `<b>x</b>` jest w html zakodowane.
  - `countRecentInquiries` zwraca 20 → mail wychodzi; 21 → nie wychodzi (licznik obejmuje bieżące zapytanie).
  - licznik rzuca → mail wychodzi.
  - brak `MAIL_ADMIN_TO`, brak wiersza, błąd odczytu → brak wysyłki, `resolves.toBeUndefined()`.
- [x] **Step 2:** `npx vitest run app/_lib/__tests__/mail-customer-message-notify.test.ts app/_lib/__tests__/mail-send.test.ts` → FAIL.
- [x] **Step 3: Implementacja** według interfejsów. Szablon na `MailLayout`/`MailButton` jak `AdminNewReview`; wiadomość z `whiteSpace: "pre-wrap"`; zdjęcia jako linki „Zdjęcie 1”, „Zdjęcie 2”.
- [x] **Step 4: Podpięcie.** W obu akcjach `.insert(...).select("id").single()`, po sukcesie `after(() => notifyAdminOrderIssue(data.id))` / `after(() => notifyAdminInquiry(data.id))`.
- [x] **Step 5:** testy z kroku 2 → PASS; `npx tsc --noEmit` czysto.
- [x] **Step 6: Commit** `feat(mail): reklamacje i zapytania przychodzą na maila właścicielki`

---

### Task 2: Formularz na `/kontakt`

**Files:**
- Create: `app/_lib/contact-form.ts` (czysta logika), `app/(legal)/kontakt/actions.ts`, `app/(legal)/kontakt/ContactForm.tsx`, `e2e/kontakt-formularz.spec.ts`
- Modify: `app/(legal)/kontakt/page.tsx`, `app/(legal)/zwroty/page.tsx`, `app/_components/ui/OrderIssueModal.tsx`, `app/_lib/dictionaries/pl.ts`, `app/_lib/dictionaries/de.ts`, `app/admin/zapytania/InquiriesList.tsx`
- Test: `app/_lib/__tests__/contact-form.test.ts`, `app/_lib/__tests__/contact-action.test.ts`

**Interfaces:**
- Consumes: `notifyAdminInquiry(id)`, `countRecentInquiries(sinceIso, email)` z Task 1.
- Produces:
  - `CONTACT_TOPICS = ["produkt", "zamowienie", "reklamacja", "inne"] as const`, `ContactTopic`, `contactTopicLabel(topic, locale)`, `parseContactTopic(raw: unknown): ContactTopic | null`.
  - `CONTACT_MESSAGE_MAX = 1800`, `MAX_CONTACT_PER_EMAIL_PER_HOUR = 5`.
  - `validateContactInput(raw): { ok: true; value: { name; email; phone; topic; orderNumber; message } } | { ok: false; error: "email" | "topic" | "orderNumber" | "message" }`.
  - `buildContactInquiry(value): { product_name: string; message: string }`.
  - `submitContact(formData: FormData): Promise<{ ok: true; message: string } | { ok: false; error: string }>`.

- [x] **Step 1: Testy logiki (padają).**
  - `buildContactInquiry` dla reklamacji #123: `product_name` = `Kontakt: Reklamacja`, `message` = `Temat: Reklamacja\nNumer zamówienia: 123\n\n<treść>`. Bez numeru nie ma linii z numerem.
  - treść 1800 znaków i numer 50 znaków → `message.length <= 2000`.
  - reklamacja bez numeru → `orderNumber`; inne tematy bez numeru → ok.
  - treść 4 znaki lub 1801 → `message`; nieznany temat → `topic`; zły e-mail → `email`.
  - numer przycinany do 50 znaków, imię do 200, telefon do 50; e-mail dłuższy niż 200 → `email`.
- [x] **Step 2: Testy akcji (padają).** Mock `createAdminClient`, `getLocale`, `after` i powiadomienia.
  - poprawne dane → insert z `product_id: null` i jedno `notifyAdminInquiry("id")`.
  - wypełnione pole-pułapka `strona_www` → `ok: false`, komunikat zawiera e-mail sklepu, brak insertu.
  - 5 wiadomości z adresu w ostatniej godzinie → `ok: false`, brak insertu; 4 → zapis.
  - licznik rzuca → zapis przechodzi; błąd insertu → `ok: false` z e-mailem sklepu, brak powiadomienia.
- [x] **Step 3:** `npx vitest run app/_lib/__tests__/contact-form.test.ts app/_lib/__tests__/contact-action.test.ts` → FAIL, potem implementacja `contact-form.ts` i `actions.ts` → PASS. E-mail sklepu z `getContactInfo()`.
- [x] **Step 4: `ContactForm({ initialTopic, initialOrderNumber }: { initialTopic: ContactTopic | null; initialOrderNumber: string })`.** Klocki `Field` i `inputCls` z `Modal.tsx`, wysyłka przez `onSubmit` + `preventDefault` + `useTransition` (akcja w `action={}` w React 19 czyści pola także po błędzie). Pole `strona_www` ukryte poza ekranem, `tabIndex={-1}`, `aria-hidden`, `autoComplete="off"`. Błąd z `role="alert"`, sukces z `role="status"` w miejscu formularza. Numer zamówienia ma `required` tylko przy reklamacji. Teksty w słowniku pod `contactForm`; PL:
  - nagłówek „Napisz do nas”, przycisk „Wyślij wiadomość”, sukces „Dziękujemy! Wiadomość dotarła — odpowiemy na podany adres e-mail.”
  - podpowiedź przy reklamacji: „Masz konto w sklepie? Zgłoś problem w Moich zamówieniach — tam dodasz zdjęcia. Nie masz konta? Napisz tutaj, a o zdjęcia poprosimy mailem.” („Moich zamówieniach” linkuje do `/konto/zamowienia`).
  - pod przyciskiem: „Twoje dane wykorzystamy wyłącznie do odpowiedzi na tę wiadomość.”
- [x] **Step 5: Strona i linki.** `/kontakt` renderuje formularz pod kafelkami danych, w `<section id="formularz">`, temat z `searchParams.temat` przez `parseContactTopic`, numer z `searchParams.zamowienie` przez `parseOrderNumberParam(raw: unknown): string` (w `contact-form.ts`: same cyfry, 1–10 znaków, inaczej `""`; test: `"123"` → `"123"`, `"<b>"`, tablica i `undefined` → `""`). `/zwroty`, krok 1 reklamacji: dopisek z linkiem „formularz kontaktowy” do `/kontakt?temat=reklamacja#formularz`. `OrderIssueModal`: nad przyciskami „Masz tylko pytanie? Napisz do nas” z linkiem do `/kontakt?temat=zamowienie#formularz`. Punkt „Reklamacja” na `/kontakt` też linkuje do formularza. Opis w `InquiriesList`: „Wiadomości z karty produktu i z formularza na stronie Kontakt. Zmień status po odpowiedzi, żeby śledzić, co już załatwione.”
- [x] **Step 6: e2e bez wysyłki** (`page.route` przerywa każdy POST): `/kontakt?temat=reklamacja` ma wybraną Reklamację, wymagany numer i widoczną podpowiedź; po zmianie na „Inne” numer nie jest wymagany, a podpowiedź znika; pole-pułapka nie jest widoczne; `/zwroty` ma link do formularza. Sprawdź też szerokość 390 px bez poziomego przewijania.
- [x] **Step 7:** `npx vitest run`, `npx tsc --noEmit`, `npx eslint` na zmienionych plikach → czysto.
- [x] **Step 8: Commit** `feat(kontakt): formularz kontaktowy, także dla reklamacji bez konta`

---

### Task 3: Lupa na próbkach tkanin

**Files:**
- Modify: `app/_components/ui/VariantSelector.tsx` (`FabricSwatchGroup`), `app/_lib/useModal.ts`
- Create: `e2e/lupa-tkaniny.spec.ts`

- [x] **Step 1: e2e (pada), tylko czyta.** Produkt z tkaninami znajdź jak w `e2e/fabric-group-cards.spec.ts`.
  - rozwiń grupę i tkaninę, kliknij przycisk `Powiększ zdjęcie: <kolor>` → widać `role="dialog"` ze zdjęciem i podpisem koloru, a `aria-pressed` próbek się nie zmienia.
  - strzałka w prawo zmienia podpis na kolejny kolor tej tkaniny; Escape zamyka.
  - klik w samą próbkę nadal ustawia `aria-pressed="true"`.
  - okno zestawu: lupa w środku, Escape zamyka lupę, okno zestawu zostaje; drugi Escape zamyka okno.
- [x] **Step 2: Lupa.** `swatch(v, siblings: string[])` zwraca `<div className="relative">` z `SwatchButton` i, gdy jest zdjęcie, **rodzeństwem** `<button>` (nie dzieckiem, przycisk w przycisku psuje hydrację). Przycisk 28 px w prawym dolnym rogu kółka, `aria-label` = `${t.a11y.zoomImage}: ${label}`. Jeden `ImageLightbox` na `FabricSwatchGroup`, w obu widokach (zwiniętym i rozwiniętym); obrazy to `siblings` mające zdjęcie, `caption` = etykieta koloru. Dla tkanin z katalogu `siblings` = `entry.values`, w widoku zwiniętym `values`.
- [x] **Step 3: `useModal`.** Stos aktywnych modali na poziomie modułu; Escape i Tab obsługuje tylko ostatnio otwarty.
- [x] **Step 4:** `npm run build`, `npm start`, potem `E2E_BASE_URL=http://localhost:3000 npx playwright test e2e/lupa-tkaniny.spec.ts e2e/fabric-group-cards.spec.ts e2e/zestaw-kup-teraz.spec.ts --no-deps` → PASS. Zrzuty karty produktu na 1280 i 390 px.
- [x] **Step 5: Commit** `feat(produkt): powiększanie zdjęć tkanin z próbki`

---

### Task 4: Wskazanie klientowi, gdzie złożyć reklamację

**Files:**
- Create: `app/_lib/complaint-links.ts`
- Modify: `app/_lib/mail/templates/OrderShipped.tsx`, `app/_lib/mail/templates/OrderConfirmation.tsx`, `app/_lib/mail/notify-order.ts`, `app/(legal)/zwroty/page.tsx`
- Test: `app/_lib/__tests__/complaint-links.test.ts`, `app/_lib/__tests__/mail-complaint-info.test.ts`, `e2e/kontakt-formularz.spec.ts`

**Interfaces:**
- Consumes: parametry `temat` i `zamowienie` strony `/kontakt` oraz kotwica `#formularz` z Task 2.
- Produces: `contactComplaintPath(orderNumber?: number): string` → `/kontakt?temat=reklamacja#formularz` lub `/kontakt?temat=reklamacja&zamowienie=123#formularz`. Użyj jej też w linkach do reklamacji dodanych w Task 2.

- [x] **Step 1: Testy (padają).**
  - `contactComplaintPath()` i `contactComplaintPath(123)` jak wyżej.
  - `OrderShipped` z kontem: html ma „Coś jest nie tak z zamówieniem?” i „Zgłoś problem” z href równym `orderUrl`. Bez konta: href zawiera `/kontakt?temat=reklamacja` i `zamowienie=123` (w html `&` jest zapisane jako `&amp;`), a `/konto/zamowienia/` nie występuje.
  - `OrderConfirmation` (`placed` i `updated`, z kontem i bez): zdanie z linkiem do `/zwroty`, bez „Zgłoś problem”.
  - `locale: "de"`: linki z przedrostkiem `/de`, teksty niemieckie.
- [x] **Step 2: Maile.** Nowe propsy: `OrderShipped` dostaje `complaintUrl: string`, `OrderConfirmation` dostaje `returnsUrl: string`; pełne adresy składa `notify-order.ts` z istniejących `base` i `prefix`. Teksty:
  - wysyłka PL: „Coś jest nie tak z zamówieniem?”, przycisk „Zgłoś problem”; DE: „Stimmt etwas mit Ihrer Bestellung nicht?”, „Problem melden”.
  - potwierdzenie PL: „Gdyby po dostawie coś było nie tak, sprawdź, jak zgłosić reklamację: Zwroty i reklamacje.”; DE: „Falls nach der Lieferung etwas nicht stimmt, erfahren Sie hier, wie Sie reklamieren: Rückgabe und Reklamation.” Linkiem jest nazwa strony.
- [x] **Step 3: `/zwroty`.** Zaraz pod nagłówkiem strony `<section id="reklamacja">` z nagłówkiem „Chcesz złożyć reklamację?” i dwoma kafelkami (styl kafelków z `/kontakt`, siatka `repeat(auto-fit, minmax(240px, 1fr))`):
  - „Zamawiałem z konta”: „Wejdź w Moje zamówienia, wybierz zamówienie i kliknij „Zgłoś problem”. Możesz dodać zdjęcia.” → link „Moje zamówienia” do `/konto/zamowienia`.
  - „Zamawiałem bez konta”: „Wypełnij formularz i podaj numer zamówienia z maila z potwierdzeniem. O zdjęcia poprosimy mailem.” → link „Wypełnij formularz” do `contactComplaintPath()`.
  - Wersja DE tak samo. Reszta strony bez zmian.
- [x] **Step 4: e2e (bez wysyłki, bez logowania):** `/zwroty` ma oba kafelki, a „Wypełnij formularz” prowadzi do formularza z wybraną Reklamacją; `/kontakt?temat=reklamacja&zamowienie=123` ma wpisany numer 123. Szerokość 390 px bez poziomego przewijania.
- [x] **Step 5:** testy z kroku 1, pełne `npx vitest run`, `npx tsc --noEmit`, eslint → czysto.
- [x] **Step 6: Commit** `feat(reklamacje): klient z kontem i bez konta widzi, gdzie zgłosić problem`

---

### Task 5: Sprawdzenie i wdrożenie (tylko kontroler)

- [ ] Pełne `npx vitest run`, `tsc`, `eslint`, build, e2e z Tasków 2–4; recenzja całej gałęzi.
- [ ] Za zgodą Mikołaja: PR i merge (= wdrożenie na Vercelu).
- [ ] Za zgodą Mikołaja: jedna próbna wiadomość z `/kontakt` na produkcji. Właścicielka potwierdza maila, wpis usuwamy z panelu.

## STAN WYKONANIA

**2026-12-22: kod gotowy i zrecenzowany, niewdrożony.**

| Zadanie | Commit |
|---|---|
| 1. Maile | b045924 |
| 2. Formularz | 631bba3 |
| 3. Lupa | 0550e5b |
| 4. Gdzie złożyć reklamację | 18d74f1 |
| Poprawki po recenzji całości | 3335759 |

Dołożone po recenzji, poza projektem: powrót do zamówienia po zalogowaniu (`?next=` dla `/konto/*`), limit 40 maili na dobę i jedno ostrzeżenie po przekroczeniu limitu, lupa przez `next/image`, kafelki „Zamówienie z konta / bez konta”.

**Niesprawdzone na żywo:** prawdziwa wysyłka maili, zapis z formularza, reklamacja z konta, link „Napisz do nas” w oknie „Zgłoś problem”.

**Na później:**
- konto klienta pokazuje początek id zamówienia zamiast `order_number`, którym posługują się maile i właścicielka;
- `submitOrderIssue` nie ma limitu zgłoszeń;
- ostrzeżenie o limicie może przyjść więcej niż raz (okna kroczące) albo przepaść przy jednoczesnych wiadomościach;
- polityka prywatności nie wspomina o formularzach.
