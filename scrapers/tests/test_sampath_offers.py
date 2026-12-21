from datetime import date

from src.scrapers.sampath_scraper import _item_to_offer, listed_offer_ids


def test_listed_offer_ids_keeps_page_order_and_drops_repeats():
    hrefs = [
        "/sampath-cards/credit-card-offer/1767",
        "/sampath-cards/credit-card-offer/3921?from=home",
        "/sampath-cards/credit-card-offer/1767",
        "/sampath-cards/credit-card-offer",
        "/sampath-cards/debit-card-offer/12",
        None,
    ]
    assert listed_offer_ids(hrefs) == ["1767", "3921"]


def test_detail_record_maps_headline_dates_and_url():
    # Shape of GET /api/card-promotions/3918 (Dec 2026).
    item = {
        "id": 3918,
        "company_name": "PickMe\n",
        "description": "<p>Enjoy 20% Discount on rides with PickMe Platinum &amp; more</p>",
        "short_discount": "Enjoy 20% Discount",
        "short_description": "For All Sampath Bank Visa Infinite Metal cardholders",
        "category": "Premium_Offers",
        "display_on": "1796581800000",   # 2026-12-07 00:00 Colombo
        "expire_on": "1798741740000",    # 2026-12-31 23:59 Colombo
        "promotion_period": "",
        "enable": True,
    }
    offer = _item_to_offer(item, item["category"])
    assert offer is not None
    assert offer.title == "PickMe"
    assert offer.detected_discount and "20%" in offer.detected_discount
    assert offer.detected_valid_from == date(2026, 12, 7)
    assert offer.detected_valid_to == date(2026, 12, 31)
    assert offer.source_url == "https://www.sampath.lk/sampath-cards/credit-card-offer/3918"
    assert "&amp;" not in (offer.description or "")
