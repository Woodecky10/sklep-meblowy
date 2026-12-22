-- Migracja 89: parametry produktu pokazywane jako filtry na /sklep (2026-12-22).
-- Kolejność w tablicy = kolejność sekcji filtrów. Edycja w /admin/filtry.
-- Start = dotychczasowa stała w kodzie, więc po wdrożeniu sklep wygląda tak samo.
-- store_settings: publiczny odczyt, zapis tylko service role (migracja 33) — bez nowych polityk.
alter table public.store_settings
  add column if not exists filterable_feature_keys text[] not null
  default array['Powierzchnia spania','Pojemnik na pościel','Tył mebla tapicerowany','Wysokość nóżek','Producent']::text[];
