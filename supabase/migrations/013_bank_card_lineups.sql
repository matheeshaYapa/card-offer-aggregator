-- 013: each bank's real card range for the My Cards picker.
--
-- Until now six banks (Amana, NTB, NDB, Seylan, Union, Standard Chartered)
-- had no cards at all and the rest had one generic card per network.
-- Lineups come from each bank's own card pages (checked 2026-12-05).
-- The generic cards stay: they are still valid choices and people may
-- already have them saved. Standard Chartered is left out: its retail card
-- business moved to DFCC on 31 July 2026 and it has no offer source.
--
-- Matching uses bank + card type + network only, so the tier is for display.
-- Safe to run again: existing slugs are skipped.

insert into public.cards (bank_id, name, slug, card_type, network, tier, is_active)
select bank.id, card.name, bank.slug || '-' || card.key, card.card_type, card.network, card.tier, true
from (values
  -- Amana Bank (Visa debit only)
  ('amana-bank', 'Visa Debit Card',                         'visa-debit',                'debit',  'visa',       'standard'),
  ('amana-bank', 'Ladies Visa Debit Card',                  'ladies-visa-debit',         'debit',  'visa',       'standard'),
  ('amana-bank', 'Vantage Visa Debit Card',                 'vantage-visa-debit',        'debit',  'visa',       'premium'),
  ('amana-bank', 'Prestige Visa Debit Card',                'prestige-visa-debit',       'debit',  'visa',       'premium'),

  -- Seylan Bank
  ('seylan-bank', 'Visa Infinite Credit Card',              'visa-infinite-credit',      'credit', 'visa',       'infinite'),
  ('seylan-bank', 'Visa Signature Credit Card',             'visa-signature-credit',     'credit', 'visa',       'signature'),
  ('seylan-bank', 'Visa Platinum Credit Card',              'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('seylan-bank', 'Visa Gold Credit Card',                  'visa-gold-credit',          'credit', 'visa',       'gold'),
  ('seylan-bank', 'World Mastercard Credit Card',           'world-mastercard-credit',   'credit', 'mastercard', 'world'),
  ('seylan-bank', 'Mastercard Platinum Credit Card',        'mastercard-platinum-credit','credit', 'mastercard', 'platinum'),
  ('seylan-bank', 'Mastercard Titanium Credit Card',        'mastercard-titanium-credit','credit', 'mastercard', 'titanium'),
  ('seylan-bank', 'Visa Classic Debit Card',                'visa-classic-debit',        'debit',  'visa',       'classic'),
  ('seylan-bank', 'Visa Platinum Debit Card',               'visa-platinum-debit',       'debit',  'visa',       'platinum'),
  ('seylan-bank', 'Mastercard Platinum Debit Card',         'mastercard-platinum-debit', 'debit',  'mastercard', 'platinum'),

  -- Nations Trust Bank (sole American Express issuer in Sri Lanka)
  ('nations-trust-bank', 'American Express Platinum Reserve Credit Card',  'amex-platinum-reserve-credit', 'credit', 'amex', 'platinum'),
  ('nations-trust-bank', 'American Express Centurion Platinum Credit Card','amex-centurion-platinum-credit','credit','amex', 'platinum'),
  ('nations-trust-bank', 'SriLankan Airlines American Express Platinum Credit Card', 'amex-srilankan-platinum-credit', 'credit', 'amex', 'platinum'),
  ('nations-trust-bank', 'American Express Gold Credit Card',     'amex-gold-credit',          'credit', 'amex',       'gold'),
  ('nations-trust-bank', 'American Express Blue Credit Card',     'amex-blue-credit',          'credit', 'amex',       'standard'),
  ('nations-trust-bank', 'American Express Explorer Credit Card', 'amex-explorer-credit',      'credit', 'amex',       'standard'),
  ('nations-trust-bank', 'World Mastercard Credit Card',          'world-mastercard-credit',   'credit', 'mastercard', 'world'),
  ('nations-trust-bank', 'Platinum Mastercard Credit Card',       'mastercard-platinum-credit','credit', 'mastercard', 'platinum'),
  ('nations-trust-bank', 'Private Banking Mastercard Credit Card','private-mastercard-credit', 'credit', 'mastercard', 'world'),
  ('nations-trust-bank', 'World Debit Mastercard',                'world-mastercard-debit',    'debit',  'mastercard', 'world'),
  ('nations-trust-bank', 'Platinum Debit Mastercard',             'mastercard-platinum-debit', 'debit',  'mastercard', 'platinum'),

  -- NDB Bank
  ('ndb-bank', 'Visa Infinite Credit Card',                 'visa-infinite-credit',      'credit', 'visa',       'infinite'),
  ('ndb-bank', 'Visa Signature Credit Card',                'visa-signature-credit',     'credit', 'visa',       'signature'),
  ('ndb-bank', 'Visa Platinum Credit Card',                 'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('ndb-bank', 'Visa Gold Credit Card',                     'visa-gold-credit',          'credit', 'visa',       'gold'),
  ('ndb-bank', 'Mastercard Debit Card',                     'mastercard-debit',          'debit',  'mastercard', 'standard'),

  -- Union Bank
  ('union-bank', 'Visa Signature Credit Card',              'visa-signature-credit',     'credit', 'visa',       'signature'),
  ('union-bank', 'Visa Platinum Credit Card',               'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('union-bank', 'Visa Gold Credit Card',                   'visa-gold-credit',          'credit', 'visa',       'gold'),
  ('union-bank', 'Visa Platinum Debit Card',                'visa-platinum-debit',       'debit',  'visa',       'platinum'),
  ('union-bank', 'Visa Classic Debit Card',                 'visa-classic-debit',        'debit',  'visa',       'classic'),

  -- HNB
  ('hnb', 'Visa Infinite Credit Card',                      'visa-infinite-credit',      'credit', 'visa',       'infinite'),
  ('hnb', 'Visa Signature Credit Card',                     'visa-signature-credit',     'credit', 'visa',       'signature'),
  ('hnb', 'Visa Platinum Credit Card',                      'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('hnb', 'Visa Gold Credit Card',                          'visa-gold-credit',          'credit', 'visa',       'gold'),
  ('hnb', 'Visa Classic Credit Card',                       'visa-classic-credit',       'credit', 'visa',       'classic'),
  ('hnb', 'World Elite Mastercard Credit Card (Club Elite)','world-elite-mastercard-credit','credit','mastercard','world-elite'),
  ('hnb', 'World Mastercard Credit Card',                   'world-mastercard-credit',   'credit', 'mastercard', 'world'),
  ('hnb', 'Mastercard Platinum Credit Card',                'mastercard-platinum-credit','credit', 'mastercard', 'platinum'),
  ('hnb', 'Mastercard Gold Credit Card',                    'mastercard-gold-credit',    'credit', 'mastercard', 'gold'),

  -- Commercial Bank
  ('commercial-bank', 'Visa Infinite Credit Card',          'visa-infinite-credit',      'credit', 'visa',       'infinite'),
  ('commercial-bank', 'Visa Signature Credit Card',         'visa-signature-credit',     'credit', 'visa',       'signature'),
  ('commercial-bank', 'Visa Platinum Credit Card',          'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('commercial-bank', 'Visa Gold Credit Card',              'visa-gold-credit',          'credit', 'visa',       'gold'),
  ('commercial-bank', 'World Mastercard Credit Card',       'world-mastercard-credit',   'credit', 'mastercard', 'world'),
  ('commercial-bank', 'Mastercard Platinum Credit Card',    'mastercard-platinum-credit','credit', 'mastercard', 'platinum'),
  ('commercial-bank', 'Mastercard Gold Credit Card',        'mastercard-gold-credit',    'credit', 'mastercard', 'gold'),

  -- Sampath Bank
  ('sampath-bank', 'Visa Infinite Metal Credit Card',       'visa-infinite-credit',      'credit', 'visa',       'infinite'),
  ('sampath-bank', 'Visa Signature Credit Card',            'visa-signature-credit',     'credit', 'visa',       'signature'),
  ('sampath-bank', 'Visa Platinum Credit Card',             'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('sampath-bank', 'World Mastercard Credit Card',          'world-mastercard-credit',   'credit', 'mastercard', 'world'),
  ('sampath-bank', 'American Express Platinum Ultramiles Credit Card', 'amex-platinum-ultramiles-credit', 'credit', 'amex', 'platinum'),

  -- Bank of Ceylon
  ('boc', 'Visa Platinum Credit Card',                      'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('boc', 'Visa Gold Credit Card',                          'visa-gold-credit',          'credit', 'visa',       'gold'),
  ('boc', 'Visa Classic Credit Card',                       'visa-classic-credit',       'credit', 'visa',       'classic'),
  ('boc', 'World Mastercard Credit Card',                   'world-mastercard-credit',   'credit', 'mastercard', 'world'),
  ('boc', 'Mastercard Titanium Credit Card',                'mastercard-titanium-credit','credit', 'mastercard', 'titanium'),

  -- People's Bank
  ('peoples-bank', 'Elegance Visa Infinite Credit Card',    'visa-infinite-credit',      'credit', 'visa',       'infinite'),
  ('peoples-bank', 'Visa Signature Credit Card',            'visa-signature-credit',     'credit', 'visa',       'signature'),
  ('peoples-bank', 'Visa Platinum Credit Card',             'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('peoples-bank', 'Visa Gold Credit Card',                 'visa-gold-credit',          'credit', 'visa',       'gold'),
  ('peoples-bank', 'Visa Classic Credit Card',              'visa-classic-credit',       'credit', 'visa',       'classic'),
  ('peoples-bank', 'World Mastercard Credit Card',          'world-mastercard-credit',   'credit', 'mastercard', 'world'),
  ('peoples-bank', 'Mastercard Platinum Credit Card',       'mastercard-platinum-credit','credit', 'mastercard', 'platinum'),
  ('peoples-bank', 'Mastercard Gold Credit Card',           'mastercard-gold-credit',    'credit', 'mastercard', 'gold'),
  ('peoples-bank', 'Mastercard Classic Credit Card',        'mastercard-classic-credit', 'credit', 'mastercard', 'classic'),
  ('peoples-bank', 'Visa Debit Card',                       'visa-debit',                'debit',  'visa',       'standard'),

  -- DFCC Bank
  ('dfcc-bank', 'Visa Infinite Credit Card',                'visa-infinite-credit',      'credit', 'visa',       'infinite'),
  ('dfcc-bank', 'Visa Signature Credit Card',               'visa-signature-credit',     'credit', 'visa',       'signature'),
  ('dfcc-bank', 'Visa Platinum Credit Card',                'visa-platinum-credit',      'credit', 'visa',       'platinum'),
  ('dfcc-bank', 'World Mastercard Credit Card',             'world-mastercard-credit',   'credit', 'mastercard', 'world')
) as card(bank_slug, name, key, card_type, network, tier)
join public.banks bank on bank.slug = card.bank_slug
on conflict (slug) do nothing;
