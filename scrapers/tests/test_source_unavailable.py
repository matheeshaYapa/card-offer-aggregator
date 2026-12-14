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
