-- Migracja 91: wiadomości sklepu do zamówień próbek (2026-12-30).
-- Trzeci rodzic w `customer_replies` (migracja 90). `seen_at` zostaje tu puste:
-- zamówień próbek konto klienta nie pokazuje.
alter table public.customer_replies
  add column if not exists sample_order_id uuid references public.sample_orders(id) on delete cascade;

alter table public.customer_replies drop constraint if exists customer_replies_one_parent;
alter table public.customer_replies
  add constraint customer_replies_one_parent
  check (num_nonnulls(inquiry_id, issue_id, sample_order_id) = 1);

create index if not exists customer_replies_sample_order_idx
  on public.customer_replies (sample_order_id);

notify pgrst, 'reload schema';
