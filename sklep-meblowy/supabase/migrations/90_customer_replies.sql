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

-- Wyłącznie service role. Bez polityk i bez grantów dla klienta. Grant dla
-- service_role jest jawny: Supabase nie nadaje już domyślnie praw rolom API do
-- nowych tabel, a ominięcie RLS grantu nie zastępuje.
alter table public.customer_replies enable row level security;
revoke all on public.customer_replies from anon, authenticated;
grant select, insert, update, delete on public.customer_replies to service_role;
notify pgrst, 'reload schema';
