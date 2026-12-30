# Odpowiadanie klientom z panelu — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Właścicielka odpowiada na zapytania i reklamacje z panelu, a klient z kontem widzi odpowiedź i znacznik „nieprzeczytane” przy zamówieniu.

**Architecture:** Nowa tabela `customer_replies` (migracja 90) wskazuje na zapytanie albo reklamację. Akcja panelu najpierw wysyła maila przez `sendMail`, potem zapisuje odpowiedź i status. Konto czyta odpowiedzi service-rolem po sprawdzeniu właściciela zamówienia, a znacznik dołącza do mechanizmu z migracji 88.

**Tech Stack:** Next.js 16 (App Router, server actions), Supabase/PostgREST, react-email + Resend, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-30-odpowiedzi-z-panelu-design.md`

## Global Constraints

- **Ścieżki** względem katalogu aplikacji `sklep-meblowy/` (korzeń gita jest piętro wyżej).
- **Pliki:** kopia robocza CRLF, index LF, bez BOM. Edytuj Edit/Write, bez `sed -i`. Po commicie `git ls-files --eol <plik>` = `i/lf`.
- **Baza wspólna z produkcją:** testy i e2e nic nie zapisują i nie wysyłają. E2e tylko z `E2E_BASE_URL=http://localhost:3000` na `npm run build && npm start -- -p 3000`, z `--no-deps`.
- **Migracja 90** idzie na produkcję ręcznie, za zgodą Mikołaja i PRZED wdrożeniem kodu. Robi to kontroler, nigdy podagent.
- **Adresy testowe** tylko `@example.com`.
- **Długość odpowiedzi:** 2–5000 znaków po `trim` i zamianie CRLF na LF.
- **Kolejność wysyłki:** odczyt wiersza → mail → zapis odpowiedzi → status `replied`. Bez odczytu nie ma maila.
- **Teksty dokładnie jak w zadaniach**, z cudzysłowami „”. Panel tylko PL, konto PL + DE.
- **Klient nigdy nie dostaje** `customer_email`, `customer_name` ani cudzych zgłoszeń. Każdy odczyt i zapis z konta filtruje `orders.user_id` z sesji.

## Review Focus

1. **Podwójne kliknięcie „Wyślij odpowiedź”** lub ponowienie po częściowym błędzie wysyła klientowi dwa maile. Przycisk jest zablokowany w trakcie, a wynik `sent: true` czyści pole. Test akcji: Task 2.
2. **Resend odrzuca adres albo nie ma klucza** (`sendMail` zwraca `false`). Nic się nie zapisuje, status bez zmian. Test: Task 2.
3. **Odpowiedź przychodzi, gdy klient ma otwartą stronę zamówienia.** Oznaczamy tylko odpowiedzi, które strona pokazała, więc nowa zostaje nieprzeczytana. Test: Task 3.
4. **Klient podaje cudze id zamówienia lub odpowiedzi** w akcji „przeczytane”. Nic się nie zmienia. Test: Task 3.
5. **Odczyt odpowiedzi zawodzi.** Nagłówek sklepu działa dalej z samymi zmianami statusu, strona zamówienia renderuje się bez sekcji. Test: Task 3.

---

### Task 1: Migracja 90, logika i mail do klienta

**Files:**
- Create: `supabase/migrations/90_customer_replies.sql`, `app/_lib/customer-replies.ts`, `app/_lib/mail/customer-reply.ts`, `app/_lib/mail/templates/CustomerReply.tsx`
- Modify: `app/_lib/contact-form.ts` (stała prefiksu)
- Test: `app/_lib/__tests__/customer-replies.test.ts`, `app/_lib/__tests__/mail-customer-reply.test.ts`

**Interfaces (Produces):**
- `app/_lib/customer-replies.ts` (czyste, bez `server-only`):
  - `type CustomerReply = { id: string; body: string; created_at: string }`
  - `REPLY_MIN = 2`, `REPLY_MAX = 5000`
  - `validateReplyBody(raw: unknown): { ok: true; value: string } | { ok: false; error: string }`
  - `sortReplies<T extends { created_at: string }>(replies: T[] | null | undefined): T[]` (od najstarszej, `[]` dla braku)
- `app/_lib/contact-form.ts`: `CONTACT_PRODUCT_PREFIX = "Kontakt: "`, użyta też w `buildContactInquiry`.
- `app/_lib/mail/customer-reply.ts` (`server-only`), obie zwracają wynik `sendMail` i nie rzucają (błąd = `false` + `console.error("[mail] …")`):
  - `sendInquiryReply(inquiry: Inquiry, body: string): Promise<boolean>`
  - `sendIssueReply(issue: AdminOrderIssue, body: string): Promise<boolean>`

- [ ] **Step 1: Migracja**

```sql
-- Migracja 90: odpowiedzi sklepu na zapytania i reklamacje (2026-12-30).
-- Wiersz powstaje dopiero PO przyjęciu maila przez Resend. `seen_at` = kiedy
-- klient zobaczył odpowiedź na koncie (tylko reklamacje; zapytań konto nie ma).
create table if not exists public.customer_replies (
  id          uuid primary key default uuid_generate_v4(),
  inquiry_id  uuid references public.product_inquiries(id) on delete cascade,
  issue_id    uuid references public.order_issues(id) on delete cascade,
  body        text not null check (char_length(body) between 2 and 5000),
  created_at  timestamptz not null default now(),
  seen_at     timestamptz,
  constraint customer_replies_one_parent check (num_nonnulls(inquiry_id, issue_id) = 1)
);
create index if not exists customer_replies_inquiry_idx on public.customer_replies (inquiry_id);
create index if not exists customer_replies_issue_idx   on public.customer_replies (issue_id);

-- Wyłącznie service role (omija RLS). Bez polityk i bez grantów dla klienta.
alter table public.customer_replies enable row level security;
revoke all on public.customer_replies from anon, authenticated;
notify pgrst, 'reload schema';
```

- [ ] **Step 2: Testy, które mają nie przejść**
  - `validateReplyBody`: `"  Tak\r\n\r\nPozdrawiam  "` → `"Tak\n\nPozdrawiam"`; `""`, `" a "`, `null` → błąd `"Wpisz odpowiedź (co najmniej 2 znaki)."`; 5000 znaków ok, 5001 → `"Odpowiedź jest za długa (najwyżej 5000 znaków)."`.
  - `sortReplies`: rosnąco po chwili (nie po napisie), `undefined` → `[]`, nie zmienia wejścia.
  - Mail (mock `sendMail` i `getMailBranding` jak w `mail-customer-message-notify.test.ts`):
    - produkt „Narożnik Fado” → `to` = adres klienta, temat `Odpowiedź na Twoją wiadomość: Narożnik Fado`;
    - `product_name` = `Kontakt: Reklamacja` albo pusty → temat `Odpowiedź na Twoją wiadomość`;
    - reklamacja nr 123 → temat `Odpowiedź na Twoje zgłoszenie — zamówienie #123`, a bez numeru `Odpowiedź na Twoje zgłoszenie`;
    - `html` reklamacji ma `/konto/zamowienia/<order_id>#zgloszenia`, `html` zapytania nie ma `/konto/`;
    - `html` zawiera odpowiedź i wiadomość klienta, a `<script>` z obu jest zakodowany;
    - nazwa produktu z `\n` daje temat w jednej linii;
    - `replyTo` nie jest ustawiane (zostaje domyślne `MAIL_REPLY_TO`);
    - `sendMail` → `false` daje `false`; `getMailBranding` rzuca → `false`.
- [ ] **Step 3:** `npx vitest run app/_lib/__tests__/customer-replies.test.ts app/_lib/__tests__/mail-customer-reply.test.ts` → FAIL (brak modułów).
- [ ] **Step 4: Implementacja.** Szablon `CustomerReply({ branding, heading, preview, body, quoteLabel, quote, orderUrl })` na `MailLayout` (`locale="pl"`), układ jak `AdminCustomerMessage`:
  - nagłówek „Odpowiedź na Twoją wiadomość” albo „Odpowiedź na Twoje zgłoszenie”;
  - treść odpowiedzi z `whiteSpace: "pre-wrap"`;
  - przy reklamacji `MailButton` „Zobacz w swoim koncie”;
  - zdanie „Masz jeszcze pytania? Odpowiedz na tego maila.”;
  - `Hr`, etykieta „Twoja wiadomość z 28.12.2026:” (data `pl-PL`, strefa `Europe/Warsaw`) i wiadomość klienta w kolorze `muted`.

  Adres konta z `NEXT_PUBLIC_APP_URL ?? "https://mollien.pl"`.
- [ ] **Step 5:** te same testy + `npx vitest run app/_lib/__tests__/contact` → PASS. `npx tsc --noEmit`, `npx eslint` na zmienionych plikach czyste.
- [ ] **Step 6:** commit `feat(odpowiedzi): tabela odpowiedzi i mail do klienta`.

### Task 2: Odpowiadanie w panelu i liczniki

**Files:**
- Create: `app/admin/_shared/ReplyBox.tsx`, `app/_lib/customer-replies-data.ts`, `e2e/odpowiedzi-panel.spec.ts`
- Modify: `app/admin/zapytania/{actions.ts,InquiriesList.tsx}`, `app/admin/reklamacje/{actions.ts,ReklamacjeList.tsx}`, `app/_lib/{inquiries.ts,order-issues.ts,order-issues-data.ts}`, `app/admin/{layout.tsx,AdminShell.tsx,page.tsx}`
- Test: `app/admin/_shared/__tests__/reply-actions.test.ts`

**Interfaces:**
- Consumes: wszystko z „Produces” w Task 1, `getInquiryForMail`, `getOrderIssueForMail`, `getNewInquiriesCount` (istnieje, dziś nieużywane).
- Produces:
  - `type InquiryWithReplies = Inquiry & { replies: CustomerReply[] }` i `type AdminOrderIssueWithReplies = AdminOrderIssue & { replies: CustomerReply[] }` (posortowane). Zwracają je tylko `getAllInquiries` i `getAllOrderIssues`, przez embed `replies:customer_replies(id, body, created_at)`. Przy błędzie logują go zamiast milczeć. `get*ForMail` bez zmian: powiadomienie o nowej reklamacji nie może zależeć od tabeli odpowiedzi.
  - `customer-replies-data.ts`: `saveReply(parent: { inquiry_id: string } | { issue_id: string }, body: string): Promise<CustomerReply>` (rzuca przy błędzie).
  - `type ReplyResult = { ok: true; message: string; reply: CustomerReply } | { ok: false; error: string; sent?: true }` w `customer-replies.ts`.
  - akcje `replyToInquiry(formData)` i `replyToOrderIssue(formData)` (`id`, `body`) → `ReplyResult`.

- [ ] **Step 1: Testy akcji** (`describe.each` po obu akcjach, mocki jak w `app/admin/probki/__tests__/actions.test.ts`):
  - sukces: kolejność mail → zapis → status `replied`, wynik `{ ok: true, message: "Odpowiedź wysłana do klienta", reply }`;
  - `requireAdmin` rzuca → brak odczytu i maila;
  - pusta treść → błąd z `validateReplyBody`, brak maila;
  - wiersza nie ma → `"Tej wiadomości już nie ma. Odśwież stronę."`, brak maila;
  - odczyt rzuca → `"Nie udało się wczytać wiadomości. Spróbuj ponownie."`, brak maila;
  - mail `false` → `"Mail nie został wysłany. Sprawdź adres klienta i spróbuj ponownie."`, bez zapisu i bez `sent`;
  - zapis albo status zawodzi po wysłaniu → `{ ok: false, sent: true, error: "Mail do klienta poszedł, ale nie zapisał się w panelu. Nie wysyłaj go drugi raz, tylko zmień status ręcznie." }`.
- [ ] **Step 2:** uruchom → FAIL.
- [ ] **Step 3: Akcje i odczyt.** Po sukcesie `revalidatePath` panelu, a przy reklamacji też `/konto/zamowienia/<order_id>`.
- [ ] **Step 4: `ReplyBox`** — `{ storageKey: string; replies: CustomerReply[]; send: (body: string) => Promise<ReplyResult>; onSent: (reply: CustomerReply) => void; onError: (message: string) => void }`:
  - lista wysłanych odpowiedzi nad przyciskiem: „Wysłano 30.12.2026, 14:20” i treść (`pre-wrap`);
  - przycisk „Odpowiedz” (gdy są odpowiedzi: „Odpowiedz ponownie”) rozwija pole z etykietą „Odpowiedź do klienta”, `maxLength` 5000, podpowiedzią „Klient dostanie ją mailem.” i przyciskami „Wyślij odpowiedź” / „Wysyłam...” oraz „Anuluj”;
  - pole i przyciski zablokowane w trakcie wysyłki;
  - szkic w `sessionStorage` pod `storageKey` (przeżywa zmianę filtra i odświeżenie), kasowany po wysłaniu, po `sent: true` i po „Anuluj”. Dostęp do `sessionStorage` w `try/catch`;
  - kontener ma `data-guard-ignore`: „Zapisz i wyjdź” ze strażnika zmian wysłałoby maila do klienta.
- [ ] **Step 5: Listy.** `ReplyBox` zamiast obu linków „Odpowiedz emailem”. Adres e-mail klienta jako zwykły tekst (`select-all`), bez `mailto:`. Po wysłaniu wiersz ma status `replied` i nową odpowiedź, a toast pokazuje `message`. Opis ekranu Zapytań: „Wiadomości z karty produktu i z formularza na stronie Kontakt. Odpowiedź wysyłasz stąd, a klient dostaje ją mailem.”
- [ ] **Step 6: Liczniki.** `newInquiries` w `layout.tsx` (w tym samym `Promise.all`) i `AdminShell` → `navBadge` dla `/admin/zapytania`, etykieta „nowe pytania od klientów”. Na Pulpicie pod zamówieniami karta w tym samym stylu: „Nowe od klientów: **3 pytania** — przejdź do zapytań” (`pluralForm`: pytanie/pytania/pytań), ukryta przy 0. `getNewInquiriesCount` przy błędzie loguje i zwraca 0.
- [ ] **Step 7: E2e tylko czytające:** `/admin/zapytania` i `/admin/reklamacje` nie mają `main a[href^="mailto:"]`; „Odpowiedz” w pierwszym wierszu pokazuje „Odpowiedź do klienta”, „Anuluj” je chowa. Test NIE klika „Wyślij odpowiedź”. Uruchamia go kontroler po migracji.
- [ ] **Step 8:** `npx vitest run`, `npx tsc --noEmit`, `npx eslint` czyste; commit `feat(panel): odpowiadanie na zapytania i reklamacje, licznik pytań`.

### Task 3: Podgląd i „nieprzeczytane” na koncie

**Files:**
- Create: `app/konto/zamowienia/OrderIssueHistory.tsx`, `app/konto/zamowienia/NewReplyNotice.tsx`
- Modify: `app/_lib/customer-replies.ts`, `app/_lib/customer-replies-data.ts`, `app/_lib/orders.ts`, `app/_components/layout/Navbar.tsx`, `app/konto/zamowienia/{page.tsx,OrdersList.tsx,actions.ts}`, `app/konto/zamowienia/[id]/page.tsx`, `app/_lib/dictionaries/{pl,de}.ts`
- Test: `app/_lib/__tests__/customer-replies-account.test.ts`

**Interfaces:**
- Consumes: `CustomerReply`, `sortReplies` (Task 1), `hasUnseenStatusChange`.
- Produces:
  - `type AccountIssue = { id: string; category: OrderIssueCategory; message: string; status: OrderIssueStatus; created_at: string; replies: (CustomerReply & { seen_at: string | null })[] }`
  - `customer-replies-data.ts`:
    - `getAccountIssues(orderId: string): Promise<AccountIssue[]>`: najnowsze pierwsze, tylko pola z typu, przy błędzie `[]` i log. Wołać wyłącznie po sprawdzeniu właściciela zamówienia.
    - `getOrderIdsWithUnseenReplies(userId: string): Promise<string[]>`: bez powtórzeń, nigdy nie rzuca, błąd = `[]`. Zapytanie na `customer_replies` z `order_issues!inner(order_id, orders!inner(user_id))`, `seen_at is null`.
  - `orders.ts`: `getOrdersWithNewsCount(userId: string): Promise<number>` zastępuje `getUnseenStatusChangesCount`. Liczy różne zamówienia z obu źródeł, pobranych równolegle. Awaria jednego nie zeruje drugiego.
  - akcja `markRepliesSeen(orderId: string, replyIds: string[]): Promise<boolean>`.

- [ ] **Step 1: Testy** (mock klienta Supabase):
  - `getOrdersWithNewsCount`: to samo zamówienie w obu źródłach → 1; dwa różne → 2; błąd odpowiedzi → sam status; błąd statusu → same odpowiedzi;
  - `markRepliesSeen`: bez sesji → `false`, bez zapytań; cudze zamówienie → `false`, bez zapisu; własne → zapis z filtrem po podanych id, po `issue_id` z tego zamówienia i `seen_at is null`; pusta lista → `false`;
  - `getAccountIssues`: `select` nie zawiera `customer_email` ani `*`; błąd → `[]`.
- [ ] **Step 2:** uruchom → FAIL.
- [ ] **Step 3: Dane i akcja** wg powyższego. `markRepliesSeen` bez `revalidatePath`, jak `markOrderStatusSeen`.
- [ ] **Step 4: `OrderIssueHistory`** (`{ issues: AccountIssue[]; locale: "pl" | "de" }`, bez pobierania danych, `null` przy pustej liście), karta z `id="zgloszenia"` i `scroll-mt` pod nagłówek, tuż nad kartą „Coś nie tak z zamówieniem?”, niezależnie od `canReportIssue`:
  - PL „Twoje zgłoszenia” / DE „Ihre Meldungen”; wiersz: `orderIssueCategoryLabel`, data, status, wiadomość, potem „Odpowiedź Mollien · data” / „Antwort von Mollien · …” i treść (`pre-wrap`);
  - statusy PL/DE: `new` „Wysłane”/„Gesendet”, `read` „Przeczytane”/„Gelesen”, `replied` „Odpowiedziane”/„Beantwortet”, `closed` „Zakończone”/„Abgeschlossen”;
  - `replied` bez zapisanej odpowiedzi (starsze sprawy): „Odpowiedź wysłaliśmy mailem.” / „Wir haben Ihnen per E-Mail geantwortet.”;
  - daty w strefie `Europe/Warsaw`.
- [ ] **Step 5: `NewReplyNotice`** (`{ orderId, replyIds, title, linkLabel }`): mechanika i wygląd jak `StatusChangeNotice` (stoi zawsze, zapis z efektu, potem `router.refresh()`), zaraz pod nim na stronie. Tytuł „Masz nową odpowiedź na swoje zgłoszenie” / „Sie haben eine neue Antwort auf Ihre Meldung”, link „Zobacz odpowiedź” / „Antwort ansehen” do `#zgloszenia`.
- [ ] **Step 6: Lista i nagłówek.** `OrdersList` dostaje `newReplyOrderIds: string[]`: złota ramka i „Nowa odpowiedź” / „Neue Antwort” obok „Nowy status”, tym samym stylem. `Navbar` woła `getOrdersWithNewsCount`. `t.nav.orderUpdates`: „nowości w zamówieniach” / „Neuigkeiten zu Bestellungen”.
- [ ] **Step 7:** `npx vitest run`, `npx tsc --noEmit`, `npx eslint` czyste; commit `feat(konto): odpowiedzi na zgłoszenia i znacznik nieprzeczytanej`.

### Task 4: Sprawdzenie i wdrożenie (tylko kontroler)

- [ ] **Step 1:** recenzja całej gałęzi, poprawki.
- [ ] **Step 2 (zgoda Mikołaja):** migracja 90 przez Management API + wpis w rejestrze migracji. Sprawdź: tabela pusta, `anon` dostaje odmowę przez REST, embed z obu tabel działa.
- [ ] **Step 3:** build lokalnie, e2e `odpowiedzi-panel`, `kontakt-formularz`, `admin-responsive`. Zrzuty (komputer i 390 px): panel z rozwiniętym polem, menu z licznikiem, Pulpit, mail, `OrderIssueHistory` i `NewReplyNotice` z danymi przykładowymi na tymczasowej, niezacommitowanej stronie.
- [ ] **Step 4 (zgoda Mikołaja):** PR, merge, status Vercela, strony 200.
- [ ] **Step 5 (zgoda Mikołaja):** próba na żywo: odpowiedź z panelu na testowe zapytanie, sprawdzenie dojścia maila.
- [ ] **Step 6:** uzupełnij „STAN WYKONANIA” i pamięć.

## STAN WYKONANIA

**2026-12-30:** Taski 1–3 gotowe na gałęzi `feat/odpowiedzi-z-panelu` (`ec358a6`, `df416d7`, `7d6381a`), poprawki po recenzji końcowej `7bfa417`. Vitest 2434/2434, tsc i eslint czyste. Wygląd i pole odpowiedzi sprawdzone na buildzie z danymi przykładowymi i zablokowaną siecią.

Zostało z Taska 4: migracja 90 na produkcji, sprawdzenie embedów kluczem service role przez REST, e2e `odpowiedzi-panel`, PR i merge, próba na żywo.

Świadomie odłożone:
- Klucz idempotencji Resend: gdy Resend przyjmie maila, ale jego odpowiedź zginie, panel powie „nie wysłano” i klient może dostać go dwa razy.
- Brak ostrzeżenia, gdy dwie osoby odpowiadają na tę samą wiadomość.
- Gdy zawiedzie sama zmiana statusu, komunikat mówi, że odpowiedź się nie zapisała, choć jest w bazie.
- Nieużywane `countUnseenStatusChanges`, ucięte emoji w podglądzie skrzynki.
- Adres `mailto:` w panelu próbek.
