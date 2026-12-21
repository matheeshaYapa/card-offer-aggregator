from datetime import date

from src.extractors.date_extractor import extract_day_month_dates
from src.scrapers.union_bank_scraper import UnionBankScraper

TODAY = date(2026, 12, 21)

LISTING = """
<html><body><nav><a href="/">Home</a></nav>
<div class="offer-card"><a href="https://www.unionb.com/offer/ministry-of-crab/">
  <img src="x.jpg"><h3>Ministry of Crab</h3><p>20% OFF</p><p>24 & 25 Dec</p></a></div>
<div class="offer-card"><a href="/offer/odel/">
  <img src="y.jpg"><h3>ODEL</h3><p>15% Off on Total Bill</p><p>Till 31st January</p></a></div>
</body></html>
"""

DETAIL = """
<html><body><header><h1>Union Bank</h1></header>
<main><h1>Ministry of Crab</h1>
<p>20% off at Ministry of Crab with Union Bank Credit Cards</p>
<p>Offer valid on 24th & 25th December 2026</p>
<h3>Terms &amp; Conditions</h3><ul><li>Dine-in only</li></ul></main></body></html>
"""


def test_day_month_dates_place_a_missing_year_ahead():
    assert extract_day_month_dates("9 & 10 May", TODAY) == {
        "valid_from": date(2027, 5, 9), "valid_to": date(2027, 5, 10),
    }
    assert extract_day_month_dates("Till 31st January", TODAY)["valid_to"] == date(2027, 1, 31)
    assert extract_day_month_dates("24 & 25 Dec", TODAY)["valid_to"] == date(2026, 12, 25)
    assert extract_day_month_dates("Every Friday", TODAY) == {"valid_from": None, "valid_to": None}


def test_union_saved_listing_page(monkeypatch):
    monkeypatch.setattr("src.scrapers.union_bank_scraper.date", _FixedDate)
    offers = UnionBankScraper({"bank_slug": "union-bank"}).parse_saved_page(LISTING, None)
    assert [o.title for o in offers] == ["Ministry of Crab", "ODEL"]
    crab, odel = offers
    assert crab.source_url == "https://www.unionb.com/offer/ministry-of-crab/"
    assert odel.source_url == "https://www.unionb.com/offer/odel/"
    assert "20%" in crab.detected_discount
    assert (crab.detected_valid_from, crab.detected_valid_to) == (date(2026, 12, 24), date(2026, 12, 25))
    assert odel.detected_valid_to == date(2027, 1, 31)


def test_union_saved_offer_page(monkeypatch):
    monkeypatch.setattr("src.scrapers.union_bank_scraper.date", _FixedDate)
    url = "https://www.unionb.com/offer/ministry-of-crab/"
    [offer] = UnionBankScraper({"bank_slug": "union-bank"}).parse_saved_page(DETAIL, url)
    assert offer.title == "Ministry of Crab"
    assert offer.detected_valid_to == date(2026, 12, 25)
    assert offer.source_url == url


class _FixedDate(date):
    @classmethod
    def today(cls):
        return TODAY


def test_union_far_future_guessed_year_goes_to_review(monkeypatch):
    monkeypatch.setattr("src.scrapers.union_bank_scraper.date", _FixedDate)
    page = '<div class="offer-card"><a href="/offer/x/"><h3>Kandy Hotel</h3><p>25% OFF</p><p>9 & 10 May</p></a></div>'
    [offer] = UnionBankScraper({"bank_slug": "union-bank"}).parse_saved_page(page, None)
    assert offer.detected_valid_to == date(2027, 5, 10)
    assert offer.confidence_score < 0.8
