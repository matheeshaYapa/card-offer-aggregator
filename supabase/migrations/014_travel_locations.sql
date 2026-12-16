-- 014: hotel locations for the travel-by-destination feature.
--
-- destinations     Sri Lankan places a traveller picks (Ella, Sigiriya…), with
--                  map coordinates, a region and alternate spellings. Also the
--                  place-name list the scraper matches against offer text.
-- hotels           one row per hotel (or hotel chain, or non-hotel travel offer)
--                  so a hotel is located once and reused by every bank's offer.
-- hotel_locations  where a hotel is; a chain has several. Found by
--                  scrapers/resolve_hotel_locations.py (offer text + Google
--                  Places) or set by an admin.
-- offers.hotel_id  which hotel an offer is for.
--
-- Google Places terms: place IDs may be kept indefinitely, coordinates for up
-- to 30 days, so the resolver re-reads Google-sourced rows older than 30 days
-- (refreshed_at).

create table if not exists public.destinations (
  id         uuid primary key default gen_random_uuid(),
  slug       text unique not null,
  name       text not null,
  region     text not null check (region in (
               'colombo', 'south-coast', 'hill-country', 'cultural-triangle',
               'east-coast', 'deep-south', 'north-west')),
  latitude   double precision not null,
  longitude  double precision not null,
  aliases    text[] not null default '{}',
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.hotels (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  -- normalised spellings banks use for this hotel ("royal beach hotel",
  -- "royal beach hotel hikkaduwa"); the resolver matches offers on these
  name_keys     text[] not null default '{}',
  kind          text not null default 'hotel' check (kind in ('hotel', 'chain', 'other')),
  review_status text not null default 'auto' check (review_status in ('auto', 'needs_review', 'confirmed')),
  review_note   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.hotel_locations (
  id              uuid primary key default gen_random_uuid(),
  hotel_id        uuid not null references public.hotels(id) on delete cascade,
  label           text,
  google_place_id text,
  latitude        double precision not null,
  longitude       double precision not null,
  destination_id  uuid references public.destinations(id) on delete set null,
  address         text,
  source          text not null check (source in ('text', 'google', 'admin')),
  confidence      real,
  refreshed_at    timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

create index if not exists idx_hotel_locations_hotel on public.hotel_locations(hotel_id);
create unique index if not exists idx_hotel_locations_place
  on public.hotel_locations(hotel_id, google_place_id) where google_place_id is not null;
create index if not exists idx_hotels_review on public.hotels(review_status);
create index if not exists idx_hotels_name_keys on public.hotels using gin(name_keys);

alter table public.offers add column if not exists hotel_id uuid references public.hotels(id) on delete set null;
create index if not exists idx_offers_hotel on public.offers(hotel_id);

-- ── Access: anyone may read, admins may change ─────────────────────────────
alter table public.destinations    enable row level security;
alter table public.hotels          enable row level security;
alter table public.hotel_locations enable row level security;

drop policy if exists "public_read_destinations" on public.destinations;
create policy "public_read_destinations" on public.destinations for select using (is_active);
drop policy if exists "admin_all_destinations" on public.destinations;
create policy "admin_all_destinations" on public.destinations for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "public_read_hotels" on public.hotels;
create policy "public_read_hotels" on public.hotels for select using (true);
drop policy if exists "admin_all_hotels" on public.hotels;
create policy "admin_all_hotels" on public.hotels for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "public_read_hotel_locations" on public.hotel_locations;
create policy "public_read_hotel_locations" on public.hotel_locations for select using (true);
drop policy if exists "admin_all_hotel_locations" on public.hotel_locations;
create policy "admin_all_hotel_locations" on public.hotel_locations for all
  using (public.is_admin()) with check (public.is_admin());

-- ── Destinations ────────────────────────────────────────────────────────────
-- Town-centre coordinates. Aliases are lower-case spellings found in offer
-- text; "galle face" is deliberately not an alias of Galle (it is in Colombo).
insert into public.destinations (slug, name, region, latitude, longitude, aliases) values
  ('colombo',        'Colombo',         'colombo',           6.9271, 79.8612, '{colombo,kollupitiya,bambalapitiya,wellawatte,galle face,slave island,rajagiriya}'),
  ('mount-lavinia',  'Mount Lavinia',   'colombo',           6.8390, 79.8650, '{mount lavinia,mt lavinia,mt. lavinia,dehiwala}'),
  ('negombo',        'Negombo',         'colombo',           7.2083, 79.8358, '{negombo,katunayake,seeduwa,waikkal}'),
  ('kalutara',       'Kalutara',        'south-coast',       6.5854, 79.9607, '{kalutara,katukurunda}'),
  ('wadduwa',        'Wadduwa',         'south-coast',       6.6667, 79.9300, '{wadduwa,waskaduwa}'),
  ('beruwala',       'Beruwala',        'south-coast',       6.4788, 79.9828, '{beruwala,moragalla,aluthgama}'),
  ('bentota',        'Bentota',         'south-coast',       6.4210, 80.0000, '{bentota,induruwa}'),
  ('ahungalla',      'Ahungalla',       'south-coast',       6.3150, 80.0300, '{ahungalla,kosgoda,balapitiya,ambalangoda}'),
  ('hikkaduwa',      'Hikkaduwa',       'south-coast',       6.1395, 80.1063, '{hikkaduwa,dodanduwa,narigama}'),
  ('galle',          'Galle',           'south-coast',       6.0329, 80.2168, '{galle,galle fort}'),
  ('unawatuna',      'Unawatuna',       'south-coast',       6.0100, 80.2490, '{unawatuna,thalpe,dalawella,habaraduwa}'),
  ('koggala',        'Koggala',         'south-coast',       5.9930, 80.3240, '{koggala,ahangama,midigama}'),
  ('weligama',       'Weligama',        'south-coast',       5.9750, 80.4290, '{weligama,mirissa hills}'),
  ('mirissa',        'Mirissa',         'south-coast',       5.9467, 80.4686, '{mirissa}'),
  ('matara',         'Matara',          'south-coast',       5.9549, 80.5550, '{matara,polhena}'),
  ('dickwella',      'Dickwella',       'south-coast',       5.9667, 80.6833, '{dickwella,hiriketiya}'),
  ('tangalle',       'Tangalle',        'south-coast',       6.0243, 80.7941, '{tangalle,tangalla,rekawa,marakolliya}'),
  ('hambantota',     'Hambantota',      'deep-south',        6.1241, 81.1185, '{hambantota}'),
  ('tissamaharama',  'Tissamaharama',   'deep-south',        6.2833, 81.2833, '{tissamaharama,tissa,kirinda}'),
  ('yala',           'Yala',            'deep-south',        6.3300, 81.4500, '{yala,palatupana}'),
  ('kataragama',     'Kataragama',      'deep-south',        6.4134, 81.3346, '{kataragama}'),
  ('udawalawe',      'Udawalawe',       'deep-south',        6.4500, 80.8900, '{udawalawe,udawalawa,uda walawe}'),
  ('sinharaja',      'Sinharaja',       'deep-south',        6.4000, 80.5000, '{sinharaja,deniyaya}'),
  ('kandy',          'Kandy',           'hill-country',      7.2906, 80.6337, '{kandy,peradeniya,katugastota,digana}'),
  ('nuwara-eliya',   'Nuwara Eliya',    'hill-country',      6.9497, 80.7891, '{nuwara eliya,nuwaraeliya,n'' eliya}'),
  ('hatton',         'Hatton',          'hill-country',      6.8916, 80.5955, '{hatton,dickoya,bogawantalawa,castlereagh,norwood}'),
  ('ella',           'Ella',            'hill-country',      6.8667, 81.0466, '{ella}'),
  ('bandarawela',    'Bandarawela',     'hill-country',      6.8295, 80.9870, '{bandarawela}'),
  ('haputale',       'Haputale',        'hill-country',      6.7650, 80.9580, '{haputale}'),
  ('badulla',        'Badulla',         'hill-country',      6.9934, 81.0550, '{badulla}'),
  ('belihuloya',     'Belihuloya',      'hill-country',      6.7167, 80.7667, '{belihuloya}'),
  ('kitulgala',      'Kitulgala',       'hill-country',      6.9895, 80.4180, '{kitulgala}'),
  ('ratnapura',      'Ratnapura',       'hill-country',      6.6828, 80.3992, '{ratnapura}'),
  ('matale',         'Matale',          'cultural-triangle', 7.4675, 80.6234, '{matale}'),
  ('dambulla',       'Dambulla',        'cultural-triangle', 7.8731, 80.6518, '{dambulla,kandalama}'),
  ('sigiriya',       'Sigiriya',        'cultural-triangle', 7.9570, 80.7603, '{sigiriya,kimbissa}'),
  ('habarana',       'Habarana',        'cultural-triangle', 8.0360, 80.7480, '{habarana}'),
  ('polonnaruwa',    'Polonnaruwa',     'cultural-triangle', 7.9403, 81.0188, '{polonnaruwa,giritale,minneriya}'),
  ('anuradhapura',   'Anuradhapura',    'cultural-triangle', 8.3114, 80.4037, '{anuradhapura}'),
  ('kurunegala',     'Kurunegala',      'cultural-triangle', 7.4818, 80.3609, '{kurunegala}'),
  ('trincomalee',    'Trincomalee',     'east-coast',        8.5874, 81.2152, '{trincomalee,trinco,uppuveli,nilaveli}'),
  ('pasikudah',      'Pasikudah',       'east-coast',        7.9300, 81.5600, '{pasikudah,passikudah,pasikuda,passikuda,kalkudah}'),
  ('batticaloa',     'Batticaloa',      'east-coast',        7.7310, 81.6747, '{batticaloa}'),
  ('arugam-bay',     'Arugam Bay',      'east-coast',        6.8400, 81.8360, '{arugam bay,arugambay,pottuvil}'),
  ('jaffna',         'Jaffna',          'north-west',        9.6615, 80.0255, '{jaffna}'),
  ('mannar',         'Mannar',          'north-west',        8.9810, 79.9044, '{mannar}'),
  ('kalpitiya',      'Kalpitiya',       'north-west',        8.2333, 79.7667, '{kalpitiya}'),
  ('wilpattu',       'Wilpattu',        'north-west',        8.4500, 80.0500, '{wilpattu}'),
  ('chilaw',         'Chilaw',          'north-west',        7.5758, 79.7953, '{chilaw,marawila}'),
  ('puttalam',       'Puttalam',        'north-west',        8.0362, 79.8283, '{puttalam}')
on conflict (slug) do nothing;
