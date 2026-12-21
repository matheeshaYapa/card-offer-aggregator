#!/usr/bin/env python3
"""
Import bank pages that a person saved in their own browser.

Some banks (Union Bank) show a CAPTCHA to automated visitors, so the daily
scrape cannot read them. An admin opens the offers page, passes the check,
saves the page (Ctrl+S, "Webpage, HTML only") and uploads the file in
/admin/page-imports. This script parses every pending upload with that
bank's parser and stores the offers exactly as a scrape would: confident
offers are published, the rest wait in /admin/scraped-candidates.

Usage:
    python import_pages.py                         # process pending uploads
    python import_pages.py --file page.html --bank union-bank   # dry run, no database
"""
import sys
from argparse import ArgumentParser
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from dotenv import load_dotenv

load_dotenv()

from main import SCRAPER_MAP, get_scraper, load_fallback_sources, score_batch, store_offers  # noqa: E402
from src.scrape_quality import auto_publish_blockers  # noqa: E402
from src.utils.logger import get_logger  # noqa: E402

logger = get_logger("import_pages")


def parse_page(source: dict, html: str, page_url: str | None):
    scraper = get_scraper(source)
    offers = scraper.parse_saved_page(html, page_url)
    return scraper, score_batch(scraper, offers)


def dry_run(path: str, bank_slug: str) -> int:
    html = Path(path).read_text(encoding="utf-8", errors="replace")
    source = next(
        (s for s in load_fallback_sources() if s.get("bank_slug") == bank_slug),
        {"bank_slug": bank_slug, "source_url": "", "name": bank_slug},
    )
    scraper, offers = parse_page(source, html, None)
    for offer in offers:
        reasons = auto_publish_blockers(offer, source)
        logger.info(
            "  %.2f %-12s %-50.50s %s → %s  %s",
            offer.confidence_score, offer.detected_category or "-", offer.title,
            offer.detected_valid_from or "", offer.detected_valid_to or "",
            "; ".join(reasons) or "auto-publish",
        )
    logger.info("%d offer(s) found%s", len(offers), f"; issues: {scraper.issues}" if scraper.issues else "")
    return 0 if offers else 1


def process_pending() -> int:
    from src.db.supabase_client import SupabaseDB

    db = SupabaseDB()
    try:
        pending = (
            db.client.table("page_imports")
            .select("id, scrape_source_id, file_name, page_url, html")
            .eq("status", "pending")
            .order("created_at")
            .execute()
            .data
            or []
        )
    except Exception as exc:
        if "page_imports" in str(exc):
            logger.warning("Page imports are not set up yet (run migration 016): %s", exc)
            return 0
        raise
    if not pending:
        logger.info("No uploaded pages waiting.")
        return 0

    failures = 0
    for item in pending:
        label = item.get("file_name") or item["id"]
        logger.info("→ Uploaded page: %s", label)
        source = (
            db.client.table("scrape_sources")
            .select("*, bank:banks(slug)")
            .eq("id", item["scrape_source_id"])
            .single()
            .execute()
            .data
        )
        source["bank_slug"] = (source.pop("bank", None) or {}).get("slug", "")
        run_id = db.create_scrape_run(source["id"])
        update = {"processed_at": datetime.now(timezone.utc).isoformat(), "scrape_run_id": run_id}
        try:
            scraper, offers = parse_page(source, item["html"], item.get("page_url"))
            if not offers:
                raise RuntimeError("No offers found in this page. Was it the bank's offers page, saved after it loaded?")
            new, duplicates, expired, published = store_offers(db, offers, run_id, source["id"], source)
            note = f"[import] {label}: {len(offers)} offers, {new} new, {duplicates} already known, {expired} expired, {published} published"
            if scraper.issues:
                note += "\n" + "\n".join(scraper.issues)
            db.update_scrape_run(run_id, "partial" if scraper.issues else "success", len(offers), note)
            update.update(status="processed", offers_found=len(offers), candidates_added=new, message=note)
            logger.info("  ✓ %s", note)
        except Exception as exc:
            failures += 1
            logger.error("  ✗ %s", exc)
            db.update_scrape_run(run_id, "failed", 0, f"[import] {label}: {exc}")
            update.update(status="failed", message=str(exc)[:2000])
        db.client.table("page_imports").update(update).eq("id", item["id"]).execute()
    return 1 if failures else 0


def main() -> int:
    parser = ArgumentParser(description="Import bank pages saved by a person")
    parser.add_argument("--file", help="Parse this saved page without touching the database")
    parser.add_argument("--bank", choices=sorted(SCRAPER_MAP), help="Bank of --file")
    args = parser.parse_args()
    if args.file:
        if not args.bank:
            parser.error("--file needs --bank")
        return dry_run(args.file, args.bank)
    return process_pending()


if __name__ == "__main__":
    sys.exit(main())
