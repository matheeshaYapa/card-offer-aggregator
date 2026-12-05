from datetime import date

from src.db.supabase_client import offer_slug
from src.models.scraped_offer import ScrapedOffer


def _offer(title, merchant=None):
    return ScrapedOffer(
        title=title, description=None, raw_text=title, source_url="https://bank.example/offer",
        detected_merchant=merchant, detected_discount="20% off",
        detected_valid_from=None, detected_valid_to=date(2027, 1, 31),
        confidence_score=0.9, candidate_hash="h",
    )


def test_slug_is_stable_and_has_no_random_suffix():
    offer = _offer("50% off on total bill above LKR 4000", "Pizza Hut")
    assert offer_slug(offer, "hnb") == "pizza-hut-50-off-on-total-bill-above-lkr-4000-hnb"
    assert offer_slug(offer, "hnb") == offer_slug(offer, "hnb")


def test_merchant_already_in_title_is_not_repeated():
    assert offer_slug(_offer("Pizza Hut 50% off", "Pizza Hut"), "boc") == "pizza-hut-50-off-boc"


def test_no_merchant_or_bank():
    assert offer_slug(_offer("Card member dines free"), "") == "card-member-dines-free"
