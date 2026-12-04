-- Migracja 88: powiadomienia klienta o zmianie statusu zamówienia (2026-12-04).
-- `status_seen_at` = kiedy klient ostatnio otworzył kartę zamówienia w koncie.
-- Zmiana jest „nieobejrzana", gdy status_updated_at > status_seen_at
-- (patrz app/_lib/order-status-notice.ts).
alter table public.orders add column if not exists status_seen_at timestamptz;

-- Dotychczasowe zmiany statusu uznajemy za obejrzane — inaczej każdy klient
-- z kontem dostałby na start powiadomienia o dawno dostarczonych zamówieniach.
update public.orders
   set status_seen_at = now()
 where status_updated_at is not null
   and status_seen_at is null;
