# Próbki: „Napisz do klienta” — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Właścicielka pisze do klienta próbek z panelu, bez Outlooka.

**Architecture:** Rozszerzenie wspólnego przebiegu odpowiedzi (`deliverReply` + `ReplyBox` + `customer_replies`) o trzeciego rodzica: `sample_orders`. Mail → zapis, bez zmiany statusu.

**Spec:** docs/superpowers/specs/2026-12-30-probki-napisz-do-klienta-design.md

## Global Constraints

- Panel i maile po polsku, cudzysłowy „”. Pliki CRLF, bez BOM.
- Testy i e2e nie zapisują do bazy (wspólna z produkcją) i nie wysyłają maili.
- Migracja 91 musi być na produkcji PRZED wdrożeniem kodu: bez kolumny lista próbek w panelu byłaby pusta.
- Migracja, push i merge tylko za zgodą użytkownika.

## Review Focus

- Zamówienie bez pozycji: mail wychodzi, bez pustej listy.
- `getSampleOrderById` (P24, maile, `/probki/sukces`) nie może zależeć od nowej kolumny.
- Teksty Zapytań i Reklamacji zostają takie jak dziś.
- Klient nie dostaje drugiego maila po błędzie zapisu.

### Task 1: Baza, mail, akcja

**Files:** Create `supabase/migrations/91_customer_replies_samples.sql`; Modify `app/_lib/customer-replies.ts`, `app/_lib/customer-replies-data.ts`, `app/_lib/samples.ts`, `app/_lib/mail/customer-reply.ts`, `app/_lib/mail/templates/CustomerReply.tsx`, `app/admin/_shared/deliver-reply.ts`, `app/admin/probki/actions.ts`; Test `app/_lib/__tests__/mail-customer-reply.test.ts`, `app/_lib/__tests__/customer-replies.test.ts`, `app/admin/probki/__tests__/actions.test.ts`.

**Produces:** `sendSampleMessage(order: SampleOrderWithItems, body: string): Promise<boolean>`; `writeToSampleCustomer(formData: FormData): Promise<ReplyResult>`; `getSampleOrders(): Promise<SampleOrderWithReplies[]>`.

- [ ] Migracja 91: kolumna `sample_order_id` (FK `on delete cascade`), `customer_replies_one_parent` na trzy kolumny, indeks, `notify pgrst`.
- [ ] Testy maila: temat `Wiadomość w sprawie zamówienia próbek A1B2C3D4`, nagłówek „Wiadomość w sprawie Twoich próbek”, `Zamówienie próbek A1B2C3D4 z 28.12.2026:` i lista „Riviera 16” (jak w pozostałych mailach próbek); bez pozycji brak dwukropka i pustej listy; `false` z sendMail i przy wyjątku. RED → GREEN.
- [ ] Testy akcji: kolejność mail → zapis z `{ sample_order_id }`, status nietknięty, brak uprawnień, brak zamówienia, mail nie wyszedł, zapis zawiódł (`sent: true`, bez rady o statusie). RED → GREEN.
- [ ] Błędy walidacji neutralne: „Wpisz treść (co najmniej 2 znaki).”, „Treść jest za długa (najwyżej 5000 znaków).”.
- [ ] Commit.

### Task 2: Karta w panelu

**Files:** Modify `app/admin/_shared/ReplyBox.tsx` (prop `texts`), `app/admin/probki/sample-groups.ts` (`replies` w `SampleOrderRow`), `app/admin/probki/SampleOrdersList.tsx`; Test `e2e/odpowiedzi-panel.spec.ts`, `app/admin/probki/__tests__/sample-groups.test.ts`.

- [ ] E-mail jako tekst + „Kopiuj”; `ReplyBox` pod danymi klienta z tekstami „Napisz do klienta” / „Napisz ponownie” / „Wiadomość do klienta” / „Wyślij wiadomość”.
- [ ] E2e: `/admin/probki` bez `mailto:`, pole się otwiera i zamyka.
- [ ] `npx vitest run`, `npx tsc --noEmit`, eslint, build, zrzut na przykładowych danych (1280 i 390 px).
- [ ] Commit.

### Task 3: Wdrożenie (za zgodą)

- [ ] Migracja 91 na produkcji + wpis w rejestrze, odczyt listy próbek przez REST, e2e na lokalnym buildzie, PR, merge, kontrola po wdrożeniu.

## STAN WYKONANIA (2026-12-30)

Taski 1 i 2 gotowe, recenzja końcowa bez uwag blokujących. Task 3 (migracja 91, PR, merge) czeka na zgodę.
Odłożone: brak testu, że `getSampleOrderById` nie czyta `customer_replies`.
