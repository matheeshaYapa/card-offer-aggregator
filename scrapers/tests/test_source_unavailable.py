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
