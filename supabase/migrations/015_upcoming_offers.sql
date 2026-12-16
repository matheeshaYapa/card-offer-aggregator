-- Let the public site show offers that start within the next 30 days, labelled
-- "Starts <date>" (e.g. Amana's 30-31 December sales, published weeks ahead).
-- Before this, offers were hidden until their first day.

alter policy "public_read_approved_offers" on public.offers using (
  status = 'approved' and is_active
  and (valid_from is null or valid_from <= (now() at time zone 'Asia/Colombo')::date + 30)
  and (valid_to is null or valid_to >= (now() at time zone 'Asia/Colombo')::date)
);

alter policy "public_read_offer_cards" on public.offer_cards using (
  exists (
    select 1 from public.offers offer where offer.id = offer_id and offer.status = 'approved' and offer.is_active
      and (offer.valid_from is null or offer.valid_from <= (now() at time zone 'Asia/Colombo')::date + 30)
      and (offer.valid_to is null or offer.valid_to >= (now() at time zone 'Asia/Colombo')::date)
  )
);

alter policy "public_read_offer_bank_rules" on public.offer_bank_rules using (
  exists (
    select 1 from public.offers offer where offer.id = offer_id and offer.status = 'approved' and offer.is_active
      and (offer.valid_from is null or offer.valid_from <= (now() at time zone 'Asia/Colombo')::date + 30)
      and (offer.valid_to is null or offer.valid_to >= (now() at time zone 'Asia/Colombo')::date)
  )
);
