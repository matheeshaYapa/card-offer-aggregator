"""
Cleanup expired offers + scraped candidates.

Deactivates offers whose valid_to is more than CLEANUP_DAYS days before today
(kept so a returning promotion reuses its URL), retires undated offers the
bank stopped listing, and deletes expired scraped candidates.

Runs daily after the scraper via GitHub Actions, or manually:
    python cleanup_expired.py

Uses SUPABASE_SERVICE_ROLE_KEY which bypasses RLS.
"""
from __future__ import annotations

import os
import sys
from datetime import date, timedelta

from dotenv import load_dotenv
from supabase import create_client


CLEANUP_DAYS = 7
UNSEEN_DAYS = 21


def main() -> int:
    load_dotenv()

    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        print("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required", file=sys.stderr)
        return 1

    client = create_client(url, key)
    cutoff = (date.today() - timedelta(days=CLEANUP_DAYS)).isoformat()

    print(f"=== Cleanup expired records (cutoff: < {cutoff}) ===")

    # ── 1. Offers ────────────────────────────────────────────────────────
    # Expired offers are deactivated, not deleted: when the bank runs the
    # same promotion again, publish_scraped_candidate() revives the same
    # offer, so its URL (and what it has earned in search) is kept.
    try:
        result = (
            client.table("offers")
            .update({"is_active": False})
            .eq("is_active", True)
            .not_.is_("valid_to", "null")
            .lt("valid_to", cutoff)
            .execute()
        )
        print(f"Deactivated {len(result.data or [])} expired offer(s)")
    except Exception as e:
        print(f"ERROR deactivating offers: {e}", file=sys.stderr)
        return 1

    # Offers without an end date that the bank stopped listing (migration 012).
    try:
        retired = client.rpc("retire_unseen_offers", {"unseen_days": UNSEEN_DAYS}).execute().data
        print(f"Retired {retired or 0} offer(s) not listed by their bank for {UNSEEN_DAYS} days")
    except Exception as e:
        if "retire_unseen_offers" not in str(e) and "PGRST202" not in str(e):
            print(f"ERROR retiring unseen offers: {e}", file=sys.stderr)
            return 1
        print("Skipped retiring unseen offers — apply migration 012_stable_offer_urls.sql")

    # ── 2. Scraped candidates ────────────────────────────────────────────
    try:
        result = (
            client.table("scraped_offer_candidates")
            .delete()
            .not_.is_("detected_valid_to", "null")
            .lt("detected_valid_to", cutoff)
            .execute()
        )
        deleted_candidates = len(result.data or [])
        print(f"Deleted {deleted_candidates} expired candidate(s)")
    except Exception as e:
        print(f"ERROR deleting candidates: {e}", file=sys.stderr)
        return 1

    print("=== Cleanup complete ===")
    return 0


if __name__ == "__main__":
    sys.exit(main())
