from src.locations.hotel_locator import (
    Destination, PlaceResult, classify, decide, hotel_name, match_places, name_key,
)

DESTS = [
    Destination("c", "colombo", "Colombo", 6.9271, 79.8612, ("colombo", "galle face")),
    Destination("g", "galle", "Galle", 6.0329, 80.2168, ("galle", "galle fort")),
    Destination("e", "ella", "Ella", 6.8667, 81.0466, ("ella",)),
    Destination("s", "sigiriya", "Sigiriya", 7.9570, 80.7603, ("sigiriya",)),
    Destination("h", "habarana", "Habarana", 8.0360, 80.7480, ("habarana",)),
    Destination("k", "kandy", "Kandy", 7.2906, 80.6337, ("kandy",)),
    Destination("ha", "hatton", "Hatton", 6.8916, 80.5955, ("hatton",)),
    Destination("w", "weligama", "Weligama", 5.9750, 80.4290, ("weligama",)),
]


def test_hotel_name_from_discount_titles():
    assert hotel_name("10% off on BB, HB and FB basis at Meena Ella Bungalow") == "Meena Ella Bungalow"
    assert hotel_name("Enjoy your stay at Aadya Tea Bungalows with ComBank Mastercards") == "Aadya Tea Bungalows"
    assert hotel_name("Enjoy the art of dining at Galle Face Hotel with ComBank Premium Credit Cards") == "Galle Face Hotel"
    assert hotel_name("35% Savings on double & triple room bookings on full board basis stays at Trio Lodge - Hab") == "Trio Lodge - Hab"
    assert hotel_name("Hotel Sudu Araliya- Polonnaruwa") == "Hotel Sudu Araliya- Polonnaruwa"
    assert hotel_name("Amaara Forest Hotel, Sigiriya") == "Amaara Forest Hotel, Sigiriya"
    assert hotel_name("Anything", merchant="Jetwing Lake") == "Jetwing Lake"


def test_name_key():
    assert name_key("EKHO Hotels & Resorts") == "ekho hotels and resorts"
    assert name_key("Hotel Sudu Araliya- Polonnaruwa") == "hotel sudu araliya polonnaruwa"


def test_classify():
    assert classify("CINNAMON HOTELS & RESORTS") == "chain"
    assert classify("EKHO Hotels,Hotel Suisse & SaltHouse Weligama") == "chain"
    assert classify("Meena Ella Bungalow") == "hotel"
    assert classify("CPA Australia") == "other"
    assert classify("Hayleys Travels") == "other"
    assert classify("GR Plaza") == "hotel"


def test_places_prefer_longest_spelling_and_ignore_bank_names():
    assert [d.slug for d in match_places("Galle Face Hotel", DESTS)] == ["colombo"]
    assert [d.slug for d in match_places("Jetwing Lighthouse, Galle", DESTS)] == ["galle"]
    assert [d.slug for d in match_places("Meena Ella Bungalow", DESTS)] == ["ella"]
    assert match_places("Kandyan Reach Hotel", DESTS) == []
    assert match_places("Offer for Hatton National Bank cards", DESTS) == []


def test_text_and_google_agree():
    place = PlaceResult("p1", "Amaara Forest Hotel Sigiriya", 7.93, 80.73)
    d = decide("Amaara Forest Hotel, Sigiriya", "Amaara Forest Hotel, Sigiriya", DESTS, [place])
    assert d.review_status == "auto" and d.locations[0].source == "google"
    assert d.locations[0].destination_id == "s"


def test_text_and_google_disagree_goes_to_review():
    far = PlaceResult("p2", "Amaara Forest Hotel", 6.03, 80.21)
    d = decide("Amaara Forest Hotel, Sigiriya", "Amaara Forest Hotel, Sigiriya", DESTS, [far])
    assert d.review_status == "needs_review" and d.locations[0].destination_id == "s"


def test_text_only_without_google_key():
    d = decide("Royal Beach Hotel Hikkaduwa", "Royal Beach Hotel Ella", DESTS, None)
    assert d.review_status == "auto" and d.locations[0].source == "text"


def test_name_only_hotel_uses_strong_google_match():
    d = decide("Hotel Tamarind Tree", "Hotel Tamarind Tree", DESTS,
               [PlaceResult("p3", "Hotel Tamarind Tree", 7.17, 79.88)])
    assert d.review_status == "auto" and d.locations[0].source == "google"


def test_unrelated_google_result_is_not_used():
    d = decide("Flameback Eco Lodge", "Flameback Eco Lodge", DESTS,
               [PlaceResult("p4", "Cinnamon Grand Colombo", 6.92, 79.85)])
    assert d.review_status == "needs_review" and not d.locations


def test_chain_keeps_every_property():
    results = [PlaceResult("a", "Cinnamon Grand Colombo", 6.92, 79.85),
               PlaceResult("b", "Cinnamon Lodge Habarana", 8.03, 80.75),
               PlaceResult("x", "Jetwing Yala", 6.37, 81.5)]
    d = decide("CINNAMON HOTELS & RESORTS", "CINNAMON HOTELS & RESORTS", DESTS, results)
    assert d.kind == "chain" and d.review_status == "auto"
    assert {l.google_place_id for l in d.locations} == {"a", "b"}


def test_other_travel_has_no_location():
    d = decide("CPA Australia", "Up to 12 months 0% installments at CPA Australia", DESTS, None)
    assert d.kind == "other" and not d.locations


def test_names_that_are_not_hotels():
    assert classify("24 Months 0% interest Extended Settlement Plan for Any two transactions") == "other"
    assert classify("Tap into your next getaway") == "other"
    assert classify("www.findmyfare.com") == "other"
    assert classify("Crazyjets.com") == "other"
    assert classify("The Villa Bentota by KK Collection") == "hotel"
    assert classify("Epic Collection") == "chain"
    assert hotel_name("Up to 25% off for dine-in @ Hilton Colombo") == "Hilton Colombo"
    assert hotel_name("Relax at Anantaya Resorts and Spa") == "Anantaya Resorts and Spa"


def test_several_places_in_one_name_is_a_chain():
    d = decide("Apa Villa GalleEra Beach ThalpeLotus Estate ColomboJoe", "", DESTS, None)
    assert d.kind == "chain" and d.review_status == "needs_review"
    assert {l.destination_id for l in d.locations} == {"g", "c"}


def test_plural_resorts_without_a_place_is_a_chain():
    assert decide("Uga Resorts", "Uga Resorts in Weligama", DESTS, None).kind == "chain"
    assert decide("Joes Resorts Galle", "", DESTS, None).kind == "hotel"


def test_place_in_the_name_beats_the_description():
    d = decide("Amaara Sky Hotel - Kandy", "Amaara Sky Hotel - Kandy. Also try Ella", DESTS, None)
    assert d.locations[0].destination_id == "k"
