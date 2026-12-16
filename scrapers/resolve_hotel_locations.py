"""
Find where the hotel in each live travel offer is (migration 014).

    python resolve_hotel_locations.py              # resolve new hotels, link offers
    python resolve_hotel_locations.py --dry-run    # print decisions, write nothing
    python resolve_hotel_locations.py --redo       # re-resolve hotels an admin has not confirmed

Each hotel is resolved once and reused by every offer for it, across banks and
future scrapes. With GOOGLE_PLACES_API_KEY set, hotel names are looked up with
Google Places Text Search (restricted to Sri Lanka); without it only the place
names in the offer text are used. See src/locations/hotel_locator.py for the rules.

Google's terms allow keeping place IDs but coordinates only for 30 days, so
Google-sourced coordinates older than that are re-read by place ID (cheap Place
Details call) on each run.
"""
from __future__ import annotations

import argparse
import os
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import requests
from dotenv import load_dotenv

from src.db.supabase_client import get_supabase_client
from src.locations.hotel_locator import (
    Decision, Destination, PlaceResult, classify, decide, google_query, hotel_name, name_key,
)

SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
DETAILS_URL = "https://places.googleapis.com/v1/places/{}"
SRI_LANKA = {"rectangle": {"low": {"latitude": 5.85, "longitude": 79.5},
                           "high": {"latitude": 9.9, "longitude": 81.95}}}
REFRESH_AFTER = timedelta(days=29)


class Google:
    def __init__(self, key: str) -> None:
        self.session = requests.Session()
        self.session.headers["X-Goog-Api-Key"] = key
        self.calls = 0

    def search(self, query: str, lodging_only: bool, size: int) -> list[PlaceResult]:
        body = {"textQuery": query, "regionCode": "lk", "pageSize": size,
                "locationRestriction": SRI_LANKA}
        if lodging_only:
            body["includedType"] = "lodging"
        self.calls += 1
        res = self.session.post(SEARCH_URL, json=body, timeout=20, headers={
            "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.types"})
        res.raise_for_status()
        return [PlaceResult(p["id"], p.get("displayName", {}).get("text", ""),
                            p["location"]["latitude"], p["location"]["longitude"],
                            p.get("formattedAddress", ""), tuple(p.get("types", ())))
                for p in res.json().get("places", [])]

    def refresh(self, place_id: str) -> dict | None:
        self.calls += 1
        res = self.session.get(DETAILS_URL.format(place_id), timeout=20,
                               headers={"X-Goog-FieldMask": "id,location,formattedAddress"})
        if res.status_code == 404:
            return None
        res.raise_for_status()
        return res.json()


def fetch_all(query) -> list[dict]:
    rows, start = [], 0
    while True:
        page = query.range(start, start + 999).execute().data or []
        rows += page
        if len(page) < 1000:
            return rows
        start += 1000


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dry-run", action="store_true", help="print decisions, write nothing")
    parser.add_argument("--redo", action="store_true", help="re-resolve hotels not confirmed by an admin")
    parser.add_argument("--limit", type=int, default=0, help="resolve at most N new hotels")
    args = parser.parse_args()

    load_dotenv()
    db = get_supabase_client()
    key = os.getenv("GOOGLE_PLACES_API_KEY", "").strip()
    google = Google(key) if key else None
    if not google:
        print("GOOGLE_PLACES_API_KEY not set: using place names in the offer text only.")

    destinations = [Destination(r["id"], r["slug"], r["name"], r["latitude"], r["longitude"], tuple(r["aliases"] or ()))
                    for r in db.table("destinations").select("*").eq("is_active", True).execute().data]
    travel = db.table("categories").select("id").eq("slug", "travel").single().execute().data
    offers = fetch_all(db.table("offers")
                       .select("id, title, description, hotel_id, merchant:merchants(name)")
                       .eq("category_id", travel["id"]).eq("status", "approved").eq("is_active", True)
                       .order("id"))
    hotels = fetch_all(db.table("hotels").select("id, name, name_keys, kind, review_status").order("id"))
    locations = fetch_all(db.table("hotel_locations").select("*").order("id"))

    hotel_by_key = {k: h for h in hotels for k in h["name_keys"]}
    hotel_by_place = {loc["google_place_id"]: loc["hotel_id"] for loc in locations if loc["google_place_id"]}

    # Group offers by the hotel name the bank used.
    groups: dict[str, dict] = defaultdict(lambda: {"names": [], "text": [], "offers": []})
    for o in offers:
        name = hotel_name(o["title"], (o.get("merchant") or {}).get("name"))
        group = groups[name_key(name)]
        group["names"].append(name)
        group["text"].append(f"{o['title']} {o.get('description') or ''}")
        group["offers"].append(o)

    stats = defaultdict(int)
    resolved = 0
    for nkey, group in sorted(groups.items()):
        if not nkey:
            continue
        existing = hotel_by_key.get(nkey)
        if existing and not (args.redo and existing["review_status"] != "confirmed"):
            hotel_id = existing["id"]
        else:
            if args.limit and resolved >= args.limit:
                continue
            resolved += 1
            name = max(group["names"], key=len)
            decision = resolve(name, " ".join(group["text"]), destinations, google)
            stats[f"{decision.kind}/{decision.review_status}"] += 1
            stats["placed" if decision.locations else "unplaced"] += 1
            print(f"{decision.review_status:12} {decision.kind:5} {name[:55]:55} → "
                  f"{', '.join(l.label or '?' for l in decision.locations)[:60] or '-'}  ({decision.note})")
            if args.dry_run:
                continue
            # The same hotel under another spelling: Google returns the same place.
            same = next((hotel_by_place[l.google_place_id] for l in decision.locations
                         if l.google_place_id in hotel_by_place), None)
            if existing:
                hotel_id = existing["id"]
                save_hotel(db, hotel_id, decision, replace=True)
            elif same and decision.kind == "hotel":
                hotel_id = same
                row = next(h for h in hotels if h["id"] == same)
                row["name_keys"] = sorted({*row["name_keys"], nkey})
                db.table("hotels").update({"name_keys": row["name_keys"]}).eq("id", same).execute()
                stats["merged spelling"] += 1
            else:
                row = db.table("hotels").insert({
                    "name": name, "name_keys": [nkey], "kind": decision.kind,
                    "review_status": decision.review_status, "review_note": decision.note or None,
                }).execute().data[0]
                hotels.append(row)
                hotel_id = row["id"]
                save_hotel(db, hotel_id, decision, replace=False)
                for loc in decision.locations:
                    if loc.google_place_id:
                        hotel_by_place[loc.google_place_id] = hotel_id
            hotel_by_key[nkey] = {"id": hotel_id, "review_status": decision.review_status, "name_keys": [nkey]}
        if args.dry_run:
            continue
        stale = [o["id"] for o in group["offers"] if o["hotel_id"] != hotel_id]
        if stale:
            db.table("offers").update({"hotel_id": hotel_id}).in_("id", stale).execute()
            stats["offers linked"] += len(stale)

    if google and not args.dry_run:
        stats["coordinates refreshed"] = refresh_google(db, google, locations)

    print("\nSummary:", ", ".join(f"{k} {v}" for k, v in sorted(stats.items())) or "nothing new")
    if google:
        print(f"Google Places calls: {google.calls}")
    return 0


def resolve(name: str, text: str, destinations: list[Destination], google: Google | None) -> Decision:
    kind = classify(name)
    results = None
    if google and kind != "other":
        try:
            results = google.search(google_query(name, kind), lodging_only=True, size=10 if kind == "chain" else 5)
        except requests.RequestException as exc:
            print(f"  Google lookup failed for {name!r}: {exc}", file=sys.stderr)
    return decide(name, text, destinations, results)


def save_hotel(db, hotel_id: str, decision: Decision, replace: bool) -> None:
    if replace:
        db.table("hotels").update({
            "kind": decision.kind, "review_status": decision.review_status,
            "review_note": decision.note or None, "updated_at": datetime.now(timezone.utc).isoformat(),
        }).eq("id", hotel_id).execute()
        db.table("hotel_locations").delete().eq("hotel_id", hotel_id).neq("source", "admin").execute()
    if decision.locations:
        db.table("hotel_locations").insert([{
            "hotel_id": hotel_id, "label": l.label, "google_place_id": l.google_place_id,
            "latitude": l.latitude, "longitude": l.longitude, "destination_id": l.destination_id,
            "address": l.address, "source": l.source, "confidence": l.confidence,
        } for l in decision.locations]).execute()


def refresh_google(db, google: Google, locations: list[dict]) -> int:
    cutoff = datetime.now(timezone.utc) - REFRESH_AFTER
    count = 0
    for loc in locations:
        if loc["source"] != "google" or not loc["google_place_id"]:
            continue
        if datetime.fromisoformat(loc["refreshed_at"].replace("Z", "+00:00")) > cutoff:
            continue
        try:
            place = google.refresh(loc["google_place_id"])
        except requests.RequestException as exc:
            print(f"  refresh failed for {loc['label']!r}: {exc}", file=sys.stderr)
            continue
        if place is None:
            continue  # closed or gone: the admin queue still has the old row
        db.table("hotel_locations").update({
            "latitude": place["location"]["latitude"], "longitude": place["location"]["longitude"],
            "address": place.get("formattedAddress") or loc["address"],
            "refreshed_at": datetime.now(timezone.utc).isoformat(),
        }).eq("id", loc["id"]).execute()
        count += 1
    return count


if __name__ == "__main__":
    sys.exit(main())
