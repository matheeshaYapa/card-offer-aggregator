-- 012_stable_offer_urls.sql
-- One URL per offer, for search engines (Dec 2026).
--
-- Search Console showed the same promotion published under several URLs
-- (Sampath lists one offer in up to 12 category tabs; a re-scraped offer with
-- an extended date became a new candidate and a new offer), and those URLs
-- died with the offer. Google then saw duplicates, thin pages and hundreds
-- of 404 / noindex URLs, and indexed little of the site.
--
-- After this migration:
--   * publish_scraped_candidate() updates the existing offer when the same
--     bank publishes the same title + description again, so its URL is kept
--     (also across seasons: expired offers are deactivated, not deleted).
--   * offers.last_seen_at records when a scrape last saw the offer, so offers
--     without an end date can be taken down once the bank stops listing them.
--   * offer_redirects maps retired duplicate URLs to the URL that was kept;
--     the /offer/* edge function answers them with a 301.
--   * Existing duplicates are merged into the oldest URL.
--
-- Requires 009 and 010 (helpers and candidate columns used below).

-- ── Columns and redirect table ─────────────────────────────────────────────

alter table public.offers add column if not exists last_seen_at timestamptz;
update public.offers set last_seen_at = coalesce(published_at, created_at) where last_seen_at is null;

create table if not exists public.offer_redirects (
  from_slug  text primary key,
  to_slug    text not null,
  created_at timestamptz not null default now()
);
alter table public.offer_redirects enable row level security;

drop policy if exists "public_read_offer_redirects" on public.offer_redirects;
create policy "public_read_offer_redirects"
  on public.offer_redirects for select using (true);

drop policy if exists "admin_all_offer_redirects" on public.offer_redirects;
create policy "admin_all_offer_redirects"
  on public.offer_redirects for all
  using (public.is_admin()) with check (public.is_admin());

-- Same text once case, punctuation and spacing are ignored.
create or replace function public.offer_text_key(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(lower(coalesce(value, '')), '[^a-z0-9]+', ' ', 'g'))
$$;

create index if not exists idx_offers_text_key
  on public.offers (public.offer_text_key(title), public.offer_text_key(description));

-- ── Merge existing duplicates ──────────────────────────────────────────────
-- Live offers from the same bank with the same title, description and benefit
-- are one promotion. Keep the oldest URL (the one search engines know best),
-- give it the latest end date, retire the rest behind a redirect.

with keyed as (
  select o.id, o.slug, o.valid_to, o.published_at, o.created_at,
    concat_ws('|',
      (select string_agg(r.bank_id::text, ',' order by r.bank_id) from public.offer_bank_rules r where r.offer_id = o.id),
      public.offer_text_key(o.title), public.offer_text_key(o.description), public.offer_text_key(o.discount_text)
    ) as offer_key
  from public.offers o
  where o.status = 'approved' and o.is_active
),
ranked as (
  select *,
    first_value(id) over w as keeper_id,
    first_value(slug) over w as keeper_slug,
    row_number() over w as position,
    case when bool_or(valid_to is null) over (partition by offer_key) then null
         else max(valid_to) over (partition by offer_key) end as group_valid_to
  from keyed
  window w as (partition by offer_key order by coalesce(published_at, created_at), slug)
),
redirected as (
  insert into public.offer_redirects (from_slug, to_slug)
  select slug, keeper_slug from ranked where position > 1
  on conflict (from_slug) do update set to_slug = excluded.to_slug
  returning from_slug
),
extended as (
  update public.offers o set valid_to = r.group_valid_to
  from ranked r
  where r.position = 1 and o.id = r.id and o.valid_to is distinct from r.group_valid_to
    and exists (select 1 from ranked d where d.keeper_id = r.id and d.position > 1)
  returning o.id
)
update public.offers o set is_active = false
from ranked r
where r.position > 1 and o.id = r.id;

-- Candidates that produced a retired duplicate now point at the kept offer.
update public.scraped_offer_candidates c
set offer_id = kept.id
from public.offers retired
join public.offer_redirects rd on rd.from_slug = retired.slug
join public.offers kept on kept.slug = rd.to_slug
where c.offer_id = retired.id;

-- ── Publisher: reuse the offer's URL ───────────────────────────────────────

create or replace function public.publish_scraped_candidate(candidate_id uuid, offer_slug text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  candidate public.scraped_offer_candidates%rowtype;
  issuer_id uuid;
  issuer_slug text;
  target_category uuid;
  target_merchant uuid;
  published_offer_id uuid;
  final_slug text;
begin
  select * into candidate from public.scraped_offer_candidates
  where id = candidate_id for update;

  if not found or candidate.status <> 'pending' or candidate.offer_id is not null
    or coalesce(candidate.confidence_score, 0) < 0.80
    or candidate.quality_flags && public.scraped_hard_flags()
    or nullif(btrim(candidate.title), '') is null
    or nullif(btrim(candidate.detected_discount), '') is null
    or candidate.detected_valid_to is null
    or candidate.detected_valid_to < (now() at time zone 'Asia/Colombo')::date
    or candidate.detected_valid_from > candidate.detected_valid_to
    or candidate.source_url is null or candidate.source_url !~ '^https://'
  then
    return false;
  end if;

  select bank.id, bank.slug into issuer_id, issuer_slug
  from public.scrape_sources source
  join public.banks bank on bank.id = source.bank_id
  where source.id = candidate.scrape_source_id and source.is_active and bank.is_active;

  if issuer_id is null then
    return false;
  end if;

  -- The scraper's classification first, then the bank's own label (009).
  select id into target_category from public.categories
  where id = candidate.detected_category_id and is_active;
  if target_category is null then
    select id into target_category from public.categories
    where slug = public.scraped_category_slug(candidate.raw_text) and is_active;
  end if;

  select merchant.id into target_merchant from public.merchants merchant
  where merchant.country_code = 'LK' and merchant.is_active
    and lower(merchant.name) = lower(candidate.detected_merchant)
  order by merchant.id
  limit 1;

  -- Same bank, same title and description: the promotion is already on the
  -- site (possibly expired, from an earlier season). Refresh it in place so
  -- its URL, and whatever ranking it has earned, carries over.
  select o.id into published_offer_id
  from public.offers o
  where o.source_type = 'scraped'
    and public.offer_text_key(o.title) = public.offer_text_key(candidate.title)
    and public.offer_text_key(o.description) = public.offer_text_key(candidate.description)
    and exists (select 1 from public.offer_bank_rules r where r.offer_id = o.id and r.bank_id = issuer_id)
    and not exists (select 1 from public.offer_redirects rd where rd.from_slug = o.slug)
  order by o.is_active desc, coalesce(o.published_at, o.created_at)
  limit 1;

  if published_offer_id is not null then
    update public.offers set
      discount_text = candidate.detected_discount,
      valid_from = candidate.detected_valid_from,
      valid_to = candidate.detected_valid_to,
      source_url = candidate.source_url,
      category_id = coalesce(category_id, target_category),
      merchant_id = coalesce(merchant_id, target_merchant),
      status = 'approved',
      is_active = true,
      published_at = coalesce(published_at, now()),
      last_seen_at = now(),
      updated_at = now()
    where id = published_offer_id;
  else
    final_slug := offer_slug;
    if exists (select 1 from public.offers where slug = final_slug)
      or exists (select 1 from public.offer_redirects where from_slug = final_slug) then
      final_slug := left(offer_slug, 72) || '-' || left(replace(candidate_id::text, '-', ''), 6);
    end if;

    insert into public.offers (
      country_code, title, slug, description, discount_text, merchant_id, category_id,
      valid_from, valid_to, source_url, source_type, status, is_active, published_at, last_seen_at
    ) values (
      'LK', candidate.title, final_slug, candidate.description, candidate.detected_discount,
      target_merchant, target_category, candidate.detected_valid_from, candidate.detected_valid_to,
      candidate.source_url, 'scraped', 'approved', true, now(), now()
    ) returning id into published_offer_id;

    insert into public.offer_bank_rules (offer_id, bank_id, card_type, network)
    values (
      published_offer_id, issuer_id, public.scraped_card_type(issuer_slug, candidate.raw_text),
      public.scraped_card_network(issuer_slug, candidate.raw_text)
    );

    if issuer_slug = 'dfcc-bank' then
      insert into public.offer_bank_rules (offer_id, bank_id, card_type, network)
      select published_offer_id, bank.id, eligibility.parts[1], null
      from public.banks bank
      cross join lateral regexp_match(
        lower(candidate.raw_text), 'standard chartered (credit|debit) cards now serviced by dfcc bank'
      ) as eligibility(parts)
      where bank.slug = 'standard-chartered' and bank.is_active;
    end if;
  end if;

  update public.scraped_offer_candidates
  set status = 'approved', offer_id = published_offer_id, review_source = 'auto'
  where id = candidate_id;
  return true;
end;
$$;

revoke all on function public.publish_scraped_candidate(uuid, text) from public, anon, authenticated;
grant execute on function public.publish_scraped_candidate(uuid, text) to service_role;

-- ── Offers the bank no longer lists ────────────────────────────────────────
-- Scraped offers without an end date stayed live forever, even after the bank
-- removed them. Retire those not seen for `unseen_days`, but only for banks
-- whose scrape succeeded recently: a blocked or broken scraper says nothing
-- about whether the offers are still running. Called by cleanup_expired.py.

create or replace function public.retire_unseen_offers(unseen_days integer default 21)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  retired integer;
begin
  update public.offers o set is_active = false, updated_at = now()
  where o.source_type = 'scraped'
    and o.is_active
    and o.valid_to is null
    and coalesce(o.last_seen_at, o.published_at, o.created_at) < now() - make_interval(days => unseen_days)
    and exists (
      select 1
      from public.offer_bank_rules r
      join public.scrape_sources s on s.bank_id = r.bank_id and s.is_active
      join public.scrape_runs run on run.scrape_source_id = s.id
      where r.offer_id = o.id
        and run.status in ('success', 'partial')
        and run.ended_at > now() - interval '3 days'
    );
  get diagnostics retired = row_count;
  return retired;
end;
$$;

revoke all on function public.retire_unseen_offers(integer) from public, anon, authenticated;
grant execute on function public.retire_unseen_offers(integer) to service_role;
