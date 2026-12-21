"""
Union Bank of Colombo credit card offers scraper.

Target: https://www.unionb.com/credit-cards-offers/

WordPress site, server-rendered. Offer listing cards (checked against pages
saved from the site on 2026-12-21):

  <div class="single-offer">
    <div class="merchant-logo-wrap"><a href=".../offer/[slug]/"><img></a></div>
    <div class="offer-content">
      <a class="offer-btn-wrap" href="https://www.unionb.com/offer/[slug]/">
        <h3>Cargills Food City</h3>
        <span class="offer-val">10% off</span>
        <p>10th, 24th November & 8th, 29th December 2026</p>
      </a>
    </div>
    <div class="offer-footer">
      <a class="add-to-calendar" href="...&dates=20261105/20261231&...">
    </div>
  </div>

The date text is the reliable source. The calendar link's dates are often
wrong (day 32, the date the offer was posted, the wrong year), so they are
used only when the text gives no end date. The older layout
(div.offer-card with two <p>) is still read.

Individual offer detail pages (followed for full data):
  <h1>Merchant Name</h1>
  <p>30% off at Merchant with Union Bank Credit Cards</p>
  <p>Offer valid on 9th & 10th May 2026</p>   ← full date with year
  <h3>Terms & Conditions</h3>
  <ul><li>...</li></ul>

Strategy:
  1. Paginate the listing pages (/credit-cards-offers/ + /page/2/ etc.)
  2. Collect all unique offer detail page URLs from div.offer-card a[href].
  3. Fetch each detail page for the full date, description, and eligibility.
  4. No infinite pagination — stop when a page returns no new offer cards.
"""
import re
import time
from datetime import date, timedelta
from urllib.parse import parse_qs, urljoin, urlparse

from bs4 import BeautifulSoup, Tag

from src.extractors.date_extractor import extract_dates, extract_day_month_dates
from src.extractors.discount_extractor import extract_discount
from src.models.scraped_offer import ScrapedOffer
from src.scrapers.base_scraper import BaseScraper
from src.utils.hashing import generate_candidate_hash
from src.utils.logger import get_logger
from src.utils.text_cleaner import clean_text, truncate

logger = get_logger(__name__)

_BASE_URL  = "https://www.unionb.com"
_LIST_URL  = f"{_BASE_URL}/credit-cards-offers/"
# Listing cards give dates without a year; one guessed further ahead than
# this goes to admin review instead of publishing.
_INFERRED_YEAR_REVIEW_DAYS = 120
_CARD_SELECTOR = "div.single-offer, div.offer-card"
# A calendar end further past an ended text date than this is a typo
# (Singer: text 29 Nov 2026, calendar 30 Nov 2027), not an extension.
_CALENDAR_EXTENSION_MAX_DAYS = 120

# Paragraphs to skip on detail pages (phone, address, social, T&C headers)
_SKIP_DETAIL_RE = re.compile(
    r"^(?:terms?\s*&|t\s*&\s*c|address|phone|call|tel:|website:|promo\s*code|"
    r"maximum\s+discount|minimum\s+bill|one\s+transaction|valid\s+for\s+union)",
    re.IGNORECASE,
)


class UnionBankScraper(BaseScraper):

    # ── Entry point ───────────────────────────────────────────────────────

    def run(self) -> list[ScrapedOffer]:
        """Paginate listing pages, then scrape each individual offer page."""
        offer_urls = self._collect_offer_urls()
        logger.info("  UnionBank: found %d unique offer URL(s)", len(offer_urls))

        candidates: list[ScrapedOffer] = []
        seen_hashes: set[str] = set()

        for i, url in enumerate(offer_urls, 1):
            try:
                html = self.fetch_html(url)
                offer = self._parse_detail_page(html, url)
                if offer and offer.candidate_hash not in seen_hashes:
                    seen_hashes.add(offer.candidate_hash)
                    candidates.append(offer)
                logger.debug(
                    "  UnionBank: [%d/%d] %s → %s",
                    i, len(offer_urls),
                    url.rsplit("/", 2)[-2],
                    "OK" if offer else "skip",
                )
            except Exception as exc:
                self.flag_issue(f"Union Bank detail failed for {url}: {exc}")
            time.sleep(0.3)

        logger.info("  UnionBank: %d candidate(s) total", len(candidates))
        return candidates

    def parse(self, html: str) -> list[ScrapedOffer]:
        """Fallback — extracts from a listing page without following detail links."""
        soup = BeautifulSoup(html, "lxml")
        candidates: list[ScrapedOffer] = []
        seen: set[str] = set()
        for card in soup.select(_CARD_SELECTOR):
            offer = self._extract_from_listing_card(card)
            if offer and offer.candidate_hash not in seen:
                seen.add(offer.candidate_hash)
                candidates.append(offer)
        return candidates

    def parse_saved_page(self, html: str, page_url: str | None = None) -> list[ScrapedOffer]:
        """
        A Union page saved by a person: unionb.com shows an Imperva hCaptcha
        to automated visitors, so the daily run cannot fetch it. A listing
        page gives one offer per card (dates without a year are placed in
        the coming months); a single offer page gives that offer.
        """
        self.issues.clear()
        today = date.today()
        soup = BeautifulSoup(html, "lxml")
        cards = soup.select(_CARD_SELECTOR)
        if cards:
            offers: list[ScrapedOffer] = []
            seen: set[str] = set()
            for card in cards:
                offer = self._extract_from_listing_card(card, today)
                if offer and offer.candidate_hash not in seen:
                    seen.add(offer.candidate_hash)
                    offers.append(offer)
            if offers:
                return offers
        if page_url and "/offer/" in page_url:
            offer = self._parse_detail_page(html, page_url, today)
            if offer:
                return [offer]
        return self._generic_parse(html)

    # ── Listing pagination ────────────────────────────────────────────────

    def _collect_offer_urls(self) -> list[str]:
        """Paginate through all listing pages and return unique offer detail URLs."""
        seen: set[str] = set()
        urls: list[str] = []
        page_num = 1

        while True:
            page_url = (
                _LIST_URL
                if page_num == 1
                else f"{_LIST_URL}page/{page_num}/"
            )
            try:
                html = self.fetch_html(page_url)
            except Exception as exc:
                self.flag_issue(f"Union Bank listing page {page_num} failed: {exc}")
                break

            soup = BeautifulSoup(html, "lxml")
            cards = soup.select(_CARD_SELECTOR)
            if not cards:
                logger.debug("  UnionBank: no offer-cards on page %d — stopping", page_num)
                break

            new_on_page = 0
            for card in cards:
                a = card.find("a", href=True)
                if a:
                    href = a["href"]
                    full = href if href.startswith("http") else urljoin(_BASE_URL, href)
                    if full not in seen:
                        seen.add(full)
                        urls.append(full)
                        new_on_page += 1

            logger.debug("  UnionBank: listing page %d → %d new URL(s)", page_num, new_on_page)

            # Stop if no new URLs found on this page
            if new_on_page == 0:
                break

            # Check for next page link
            next_link = soup.find("a", string=re.compile(r"next", re.IGNORECASE))
            if not next_link:
                break

            page_num += 1
            time.sleep(0.3)

        return urls

    # ── Detail page parsing ───────────────────────────────────────────────

    def _parse_detail_page(self, html: str, source_url: str, today: date | None = None) -> ScrapedOffer | None:
        soup = BeautifulSoup(html, "lxml")
        # Site chrome first, so its headings are not taken for the offer's.
        for tag in soup(["nav", "header", "footer", "aside"]):
            tag.decompose()

        # ── Title: first <h1> in content ──────────────────────────────────
        h1 = soup.find("h1")
        title = clean_text(h1.get_text()) if h1 else None
        if not title or len(title) < 3:
            # fallback to <h2>
            h2 = soup.find("h2")
            title = clean_text(h2.get_text()) if h2 else None
        if not title or len(title) < 3:
            return None

        # ── Content paragraphs ────────────────────────────────────────────
        description: str | None = None
        date_text   = ""

        for p in soup.find_all("p"):
            text = clean_text(p.get_text())
            if not text or len(text) < 5:
                continue
            if _SKIP_DETAIL_RE.match(text):
                continue

            # Date paragraph — contains year or "valid on/till/until"
            if re.search(r"\b20[2-9]\d\b|valid\s+on|valid\s+till|till\s+\d|every\s+week", text, re.IGNORECASE):
                if not date_text:
                    date_text = text
                continue

            # First remaining paragraph = main offer description
            if not description and len(text) > 10:
                description = text

        # ── Dates ─────────────────────────────────────────────────────────
        dates      = extract_dates(date_text) if date_text else {}
        if date_text and not dates.get("valid_to"):
            dates = extract_day_month_dates(date_text, today or date.today())
        valid_from = dates.get("valid_from")
        valid_to   = dates.get("valid_to")

        # ── Discount ──────────────────────────────────────────────────────
        discount = extract_discount(description or title) or None

        # ── Build raw_text ────────────────────────────────────────────────
        raw_parts = [title]
        if description: raw_parts.append(description)
        if date_text:   raw_parts.append(date_text)
        raw_text = " | ".join(raw_parts)

        # ── Confidence ────────────────────────────────────────────────────
        score = 0.60
        if discount:    score += 0.15
        if valid_to:    score += 0.15
        if valid_from:  score += 0.05
        if description: score += 0.05

        ch = generate_candidate_hash(
            source_url, title, discount,
            valid_to.isoformat() if valid_to else None,
            raw_text,
        )

        return ScrapedOffer(
            title=title,
            description=description,
            raw_text=truncate(raw_text, 2000),
            source_url=source_url,
            detected_merchant=title,
            detected_discount=discount,
            detected_valid_from=valid_from,
            detected_valid_to=valid_to,
            confidence_score=round(min(score, 1.0), 2),
            candidate_hash=ch,
        )

    def _extract_from_listing_card(self, card: Tag, today: date | None = None) -> ScrapedOffer | None:
        """Extract from a listing card: merchant, benefit and the date text."""
        today = today or date.today()
        a = (card.select_one("a.offer-btn-wrap[href]")
             or card.find("a", href=re.compile(r"/offer/"))
             or card.find("a", href=True))
        if not a:
            return None
        href = a["href"]
        source_url = href if href.startswith("http") else urljoin(_BASE_URL, href)

        h = a.find(["h3", "h2"])
        name = clean_text(h.get_text()) if h else None
        if not name or len(name) < 3:
            return None

        paras = [clean_text(p.get_text()) for p in a.find_all("p") if p.get_text(strip=True)]
        value = a.select_one(".offer-val")
        if value:
            discount_raw = clean_text(value.get_text())
            date_text = paras[0] if paras else ""
        else:
            discount_raw = paras[0] if paras else ""
            date_text = paras[1] if len(paras) > 1 else ""
        discount = extract_discount(discount_raw) or (discount_raw or None)

        dates = extract_day_month_dates(date_text, today) if date_text else {}
        valid_from, valid_to = dates.get("valid_from"), dates.get("valid_to")
        year_given = bool(re.search(r"\b20\d{2}\b", date_text))
        stale_text = False
        calendar_end = _calendar_end(card)
        if not valid_to and calendar_end:
            valid_to = calendar_end
        elif valid_to and valid_to < today and calendar_end and calendar_end >= today \
                and (calendar_end - valid_to).days <= _CALENDAR_EXTENSION_MAX_DAYS:
            # The text says it has ended but the calendar runs on: the bank
            # probably extended it without updating the text.
            valid_to, valid_from, stale_text = calendar_end, None, True

        # "0% – Education" names a group of merchants, not one merchant.
        is_plan = name.startswith("0%")
        if is_plan:
            title = f"{name}: {discount_raw}" if discount_raw else name
        elif discount_raw and name.lower() not in discount_raw.lower():
            title = f"{discount_raw} at {name}"
        else:
            title = discount_raw or name

        raw_text = " | ".join(filter(None, [name, discount_raw, date_text]))
        ch = generate_candidate_hash(
            source_url, title, discount, valid_to.isoformat() if valid_to else None, raw_text,
        )

        score = 0.60
        if discount:   score += 0.15
        if valid_to:   score += 0.15 if year_given else 0.10
        if valid_from: score += 0.05
        # A guessed year far ahead may be a stale card for a date that has
        # passed ("9 & 10 May" still listed in December): send it to review.
        if valid_to and not year_given and (valid_to - today).days > _INFERRED_YEAR_REVIEW_DAYS:
            score = min(score, 0.75)
        if stale_text:
            score = min(score, 0.60)
        return ScrapedOffer(
            title=title, description=" ".join(filter(None, [discount_raw, date_text])) or None,
            raw_text=truncate(raw_text, 2000), source_url=source_url,
            detected_merchant=None if is_plan else name, detected_discount=discount,
            detected_valid_from=valid_from, detected_valid_to=valid_to,
            confidence_score=round(min(score, 1.0), 2),
            candidate_hash=ch,
        )


def _calendar_end(card: Tag) -> date | None:
    """
    Last day from the card's "Add to Calendar" link (dates=START/END, END
    exclusive). Union writes impossible days such as 20261232 for "until
    31 December", so the day before is built from the parts.
    """
    link = card.select_one("a.add-to-calendar[href]")
    if not link:
        return None
    dates = parse_qs(urlparse(link["href"]).query).get("dates", [""])[0]
    match = re.fullmatch(r"\d{8}/(\d{4})(\d{2})(\d{2})", dates.strip())
    if not match:
        return None
    year, month, day = (int(x) for x in match.groups())
    try:
        return date(year, month, day - 1) if day > 1 else date(year, month, 1) - timedelta(days=1)
    except ValueError:
        return None
