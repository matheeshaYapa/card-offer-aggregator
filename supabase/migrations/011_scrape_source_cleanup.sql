-- 011_scrape_source_cleanup.sql
-- Source rows that no longer match the banks' websites (Dec 2026).

-- Standard Chartered Sri Lanka's site is now corporate-only: the Good Life
-- Privileges page returns 404 and the retail card portfolio moved to DFCC.
UPDATE public.scrape_sources
SET is_active = false
WHERE source_url LIKE 'https://www.sc.com/lk/%';

-- NTB's "what's new" listing now 301-redirects to the full promotions page.
UPDATE public.scrape_sources
SET source_url = 'https://www.nationstrust.com/promotions'
WHERE source_url = 'https://www.nationstrust.com/promotions/what-s-new';
