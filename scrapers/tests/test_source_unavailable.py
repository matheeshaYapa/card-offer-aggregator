import pytest

from src.scrapers.base_scraper import BaseScraper, SourceUnavailableError


class _Scraper(BaseScraper):
    def __init__(self, responses):
        super().__init__({"source_url": "https://bank.example/offers", "bank_slug": "x"})
        self.responses = responses

    def run(self):
        for status, body in self.responses:
            try:
                self.check_blocked("https://bank.example/offers", status, body)
            except Exception as exc:
                self.flag_issue(f"listing failed: {exc}")
        return []

    def parse(self, html):
        return []


@pytest.mark.parametrize("status, body", [
    (403, "Forbidden"),
    (429, "slow down"),
    (200, '<script src="/_Incapsula_Resource?SWJIYLWA=1"></script>'),
    (200, "<html><head><title>Request Rejected</title></head></html>"),
])
def test_firewall_responses_are_reported_as_unavailable(status, body):
    with pytest.raises(SourceUnavailableError, match="refused automated access"):
        _Scraper([(status, body)]).run_checked()


def test_real_page_with_no_offers_is_still_a_failure():
    with pytest.raises(RuntimeError) as info:
        _Scraper([(200, "<html>offers</html>")]).run_checked()
    assert not isinstance(info.value, SourceUnavailableError)


def _seylan(html):
    from src.scrapers.seylan_scraper import SeylanScraper

    scraper = SeylanScraper({"source_url": "https://www.seylan.lk/promotions/cards", "bank_slug": "seylan-bank"})
    scraper._safe_fetch = lambda url: html
    return scraper


def test_seylan_page_that_is_not_seylans_is_unavailable():
    page = "<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>"
    with pytest.raises(SourceUnavailableError, match="Just a moment"):
        _seylan(page).run_checked()


def test_seylan_own_page_without_cards_is_a_failure():
    page = "<html><head><title>Promotions</title></head><body><main>New layout</main>" \
           "<footer>© Seylan Bank PLC. All Rights Reserved</footer></body></html>"
    with pytest.raises(RuntimeError) as info:
        _seylan(page).run_checked()
    assert not isinstance(info.value, SourceUnavailableError)
    assert "layout may have changed" in str(info.value)


class _Response:
    def __init__(self, status, body="Forbidden"):
        self.status_code, self.text, self.url = status, body, "https://venus.hnb.lk/api/get_all_web_card_promos"

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"{self.status_code} Client Error")

    def json(self):
        return {}


def test_hnb_api_refusal_is_unavailable(monkeypatch):
    from src.scrapers import hnb_scraper

    monkeypatch.setattr(hnb_scraper.requests, "get", lambda *a, **k: _Response(403))
    scraper = hnb_scraper.HNBScraper({"source_url": "https://www.hnb.lk", "bank_slug": "hnb"})
    with pytest.raises(SourceUnavailableError, match="HTTP 403"):
        scraper.run_checked()


@pytest.mark.parametrize("issue, expected", [
    ("Sampath category hotels page 1 returned no JSON", True),
    ("Sampath category online page 1 was empty despite a reported total", True),
    ("Sampath category dining failed: boom", False),
])
def test_sampath_empty_api_answers(issue, expected):
    from src.scrapers.sampath_scraper import _is_empty_api_answer

    assert _is_empty_api_answer(issue) is expected


def test_fetch_html_retries_a_dropped_connection_once(monkeypatch):
    import requests
    from src.scrapers import base_scraper

    calls = []

    def flaky_get(*args, **kwargs):
        calls.append(1)
        if len(calls) == 1:
            raise requests.ConnectionError("Remote end closed connection without response")
        response = _Response(200, "<html>ok</html>")
        response.url = "https://bank.example/offers"
        return response

    monkeypatch.setattr(base_scraper.requests, "get", flaky_get)
    monkeypatch.setattr(base_scraper, "_RETRY_DELAY_SECONDS", 0)
    assert _Scraper([]).fetch_html("https://bank.example/offers") == "<html>ok</html>"
    assert len(calls) == 2


def test_real_page_with_incapsula_script_is_not_a_block():
    body = "<html><title>Card Offers - NDB Bank</title>" + "<a href='/cards/card-offers/x'>offer</a>" * 2000 \
        + '<script src="/_Incapsula_Resource?SWJIYLWA=1" async></script></html>'
    _Scraper([]).check_blocked("https://www.ndbbank.com/cards/card-offers", 200, body)  # no exception
