-- 016_page_imports.sql
-- Saved bank pages uploaded by an admin, for banks whose site shows a
-- CAPTCHA to automated visitors (Union Bank). A person opens the page in
-- their own browser, saves it, and uploads the file in /admin/page-imports.
-- The scraper (import_pages.py, run after each daily scrape) parses each
-- pending page with the bank's parser and adds the offers as candidates.

create table if not exists public.page_imports (
  id                uuid primary key default gen_random_uuid(),
  scrape_source_id  uuid not null references public.scrape_sources(id) on delete cascade,
  file_name         text,
  page_url          text,
  html              text not null,
  status            text not null default 'pending'
                    check (status in ('pending', 'processed', 'failed')),
  offers_found      integer,
  candidates_added  integer,
  message           text,
  scrape_run_id     uuid references public.scrape_runs(id) on delete set null,
  created_by        uuid default auth.uid() references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  processed_at      timestamptz
);

create index if not exists idx_page_imports_pending
  on public.page_imports (created_at) where status = 'pending';

alter table public.page_imports enable row level security;

drop policy if exists "admin_all_page_imports" on public.page_imports;
create policy "admin_all_page_imports"
  on public.page_imports for all
  using (public.is_admin()) with check (public.is_admin());
