"""
Work out where the hotel in a travel offer is.

Pure logic, no network or database: resolve_hotel_locations.py feeds it offers,
destinations and Google Places results, and stores what it decides.

Per hotel:
  1. hotel_name()      the hotel's name from the offer title ("… at Meena Ella Bungalow")
  2. classify()        hotel, chain (many properties) or other (tours, airlines, courses)
  3. match_places()    Sri Lankan places named in the text, from the destinations list
  4. decide()          combine the text match with the Google Places result:
                       agree → automatic; disagree, weak or missing → admin review
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from difflib import SequenceMatcher

# ── Names ────────────────────────────────────────────────────────────────────

# Bank names that contain a place ("Hatton National Bank") must not place a hotel.
_BANK_NOISE = re.compile(r"hatton national bank|nations trust|people'?s bank", re.I)
_WITH_CARDS = re.compile(r"\s+(?:with|for|using|on)\s+(?:your\s+)?[\w&' -]*?(?:cards?|credit|debit)\b.*$", re.I)
_LEADING_OFFER = re.compile(
    r"^(?:enjoy|stay|book|get|save|special|exclusive|relax|unwind|experience|discover|escape|"
    r"celebrate|treat|dine|indulge|up to|upto|\d)", re.I)


def hotel_name(title: str, merchant: str | None = None) -> str:
    """The hotel (or business) an offer is for, as written by the bank."""
    if merchant and merchant.strip():
        return _tidy(merchant)
    text = title.split("|")[0].replace("@", " at ").strip()
    # "10% off on BB, HB and FB basis at Meena Ella Bungalow"
    at = list(re.finditer(r"\bat\s+", text, re.I))
    if at and (_LEADING_OFFER.match(text) or "%" in text[: at[-1].start()]):
        text = text[at[-1].end():]
    return _tidy(_WITH_CARDS.sub("", text))


def _tidy(text: str) -> str:
    text = re.sub(r"\s+", " ", text.replace("\ufffd", " ")).strip(" -–,.:;")
    return text


def name_key(name: str) -> str:
    """Normalised spelling used to recognise the same hotel across offers."""
    text = name.lower().replace("&", " and ")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


# ── Kind ─────────────────────────────────────────────────────────────────────

_STAY_WORDS = re.compile(
    r"\b(hotels?|resorts?|villas?|lodges?|bungalows?|inns?|retreats?|cabanas?|chalets?|"
    r"suites?|hostels?|glamping|camps?|safari|residenc[ey]s?|guest ?house|homestay|"
    r"manor|mansion|estate|eco|spa|beach house|boutique|reach|palace|cottages?|"
    r"wild|sanctuary|stays?)\b", re.I)
_CHAIN = re.compile(r"\bhotels\b|resorts (?:and|&) spas|group of hotels|^(?!.*\bby\b).*\bcollection\b", re.I)
_PLURAL_RESORTS = re.compile(r"\bresorts\b", re.I)
# Not a hotel name at all: a slogan or a payment plan the parser took as the title.
_NOT_A_NAME = re.compile(
    r"%|\b(?:months?|instal+ments?|interest|settlement|transactions?|getaway|destination|"
    r"off on|discount)\b|^(?:tap|visit|pay|enjoy|book)\b", re.I)
_OTHER = re.compile(
    r"\b(tours?|travels?|airlines?|airways|air ?ticket|flights?|holidays|cpa|acca|cima|"
    r"visa fee|passport|insurance|tickets?|booking\.com|agoda|expedia|cruise|dmc|"
    r"duty free|holiday packages?|fares?|jets)\b|\.com\b|\bwww\.", re.I)


def classify(name: str) -> str:
    """'hotel', 'chain' (many properties) or 'other' (not somewhere to stay)."""
    if _OTHER.search(name) and not _STAY_WORDS.search(name) or _NOT_A_NAME.search(name):
        return "other"
    if _CHAIN.search(name):
        return "chain"
    if _STAY_WORDS.search(name):
        return "hotel"
    if _OTHER.search(name):
        return "other"
    return "hotel"   # a bare name ("GR Plaza"); Google decides whether it is lodging


# ── Places named in the text ─────────────────────────────────────────────────

@dataclass(frozen=True)
class Destination:
    id: str
    slug: str
    name: str
    latitude: float
    longitude: float
    aliases: tuple[str, ...] = ()


def match_places(text: str, destinations: list[Destination]) -> list[Destination]:
    """Destinations named in text, longest spelling first ("galle face" beats "galle")."""
    # Split words a scraper glued together: "ThalpeEra Beach" → "Thalpe Era Beach".
    text = _BANK_NOISE.sub(" ", re.sub(r"([a-z])([A-Z])", r"\1 \2", text).lower())
    spans: list[tuple[int, int, Destination]] = []
    for dest in destinations:
        for alias in {dest.name.lower(), *dest.aliases}:
            for m in re.finditer(rf"(?<![a-z]){re.escape(alias)}(?![a-z])", text):
                spans.append((m.start(), m.end(), dest))
    spans.sort(key=lambda s: (-(s[1] - s[0]), s[0]))
    taken: list[tuple[int, int]] = []
    found: list[Destination] = []
    for start, end, dest in spans:
        if any(start < e and end > s for s, e in taken):
            continue
        taken.append((start, end))
        if dest not in found:
            found.append(dest)
    return found


# ── Geometry ─────────────────────────────────────────────────────────────────

def distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


def nearest_destination(lat: float, lng: float, destinations: list[Destination],
                        within_km: float = 40) -> Destination | None:
    best = min(destinations, key=lambda d: distance_km(lat, lng, d.latitude, d.longitude), default=None)
    if best and distance_km(lat, lng, best.latitude, best.longitude) <= within_km:
        return best
    return None


# ── Name similarity ──────────────────────────────────────────────────────────

_GENERIC = {"hotel", "hotels", "resort", "resorts", "and", "the", "spa", "by", "sri", "lanka",
            "villa", "villas", "boutique", "a", "of", "at", "in", "lodge", "bungalow"}


def name_similarity(offer_name: str, place_name: str, place_words: set[str] = frozenset()) -> float:
    """0–1: how well a Google result's name matches the bank's hotel name."""
    a = name_key(offer_name)
    b = name_key(place_name)
    if not a or not b:
        return 0.0
    distinctive = [w for w in a.split() if w not in _GENERIC and w not in place_words]
    b_words = set(b.split())
    overlap = (sum(1 for w in distinctive if w in b_words) / len(distinctive)) if distinctive else 0.0
    return max(overlap, SequenceMatcher(None, a, b).ratio())


# ── Decision ─────────────────────────────────────────────────────────────────

@dataclass
class PlaceResult:
    """One Google Places Text Search result."""
    place_id: str
    name: str
    latitude: float
    longitude: float
    address: str = ""
    types: tuple[str, ...] = ()


@dataclass
class Location:
    latitude: float
    longitude: float
    destination_id: str | None
    source: str                    # 'text' | 'google'
    confidence: float
    label: str | None = None
    google_place_id: str | None = None
    address: str | None = None


@dataclass
class Decision:
    name: str
    kind: str
    review_status: str             # 'auto' | 'needs_review'
    locations: list[Location] = field(default_factory=list)
    note: str = ""


AGREE_KM = 30        # Google's hotel within this of the town in the title → they agree
STRONG_NAME = 0.75
WEAK_NAME = 0.55


def _from_place(p: PlaceResult, destinations: list[Destination], confidence: float) -> Location:
    near = nearest_destination(p.latitude, p.longitude, destinations)
    return Location(p.latitude, p.longitude, near.id if near else None, "google", confidence,
                    label=p.name, google_place_id=p.place_id, address=p.address or None)


def _from_text(d: Destination, confidence: float) -> Location:
    return Location(d.latitude, d.longitude, d.id, "text", confidence, label=d.name)


def decide(name: str, text: str, destinations: list[Destination],
           results: list[PlaceResult] | None) -> Decision:
    """
    Where the hotel is. results is None when Google was not asked (no API key),
    [] when it found nothing.
    """
    kind = classify(name)
    in_name = match_places(name, destinations)
    # A place in the hotel's own name beats one mentioned elsewhere in the offer.
    named = in_name or match_places(text, destinations)
    if kind == "hotel" and (len(in_name) > 1 or (_PLURAL_RESORTS.search(name) and not in_name)):
        kind = "chain"   # "Apa Villa Thalpe … Lotus Estate Colombo", "Uga Resorts"
    place_words = {w for d in named for alias in (d.name.lower(), *d.aliases) for w in alias.split()}

    if kind == "other":
        return Decision(name, kind, "auto", note="not a place to stay")

    if kind == "chain":
        brand = next((w for w in name_key(name).split() if w not in _GENERIC), "")
        props = [p for p in (results or []) if brand and brand in name_key(p.name)]
        if props:
            locs = [_from_place(p, destinations, 0.8) for p in props]
            return Decision(name, kind, "needs_review" if len(props) < 2 else "auto", locs,
                            note=f"{len(props)} properties found on Google")
        if named:
            return Decision(name, kind, "needs_review", [_from_text(d, 0.6) for d in named],
                            note="chain: places from the offer text only")
        return Decision(name, kind, "needs_review", note="chain: no properties found")

    town = named[0] if named else None
    scored = sorted(((name_similarity(name, p.name, place_words), p) for p in results or []),
                    key=lambda s: -s[0])
    best_score, best = scored[0] if scored else (0.0, None)

    if town and best and best_score >= WEAK_NAME:
        km = distance_km(best.latitude, best.longitude, town.latitude, town.longitude)
        if km <= AGREE_KM:
            return Decision(name, kind, "auto", [_from_place(best, destinations, 0.95)],
                            note=f"Google and the offer text agree ({km:.0f} km)")
        return Decision(name, kind, "needs_review", [_from_text(town, 0.6)],
                        note=f"offer text says {town.name}; Google's {best.name!r} is {km:.0f} km away")
    if town:
        why = "Google not asked" if results is None else "no matching hotel on Google"
        return Decision(name, kind, "auto", [_from_text(town, 0.8)], note=f"from the offer text; {why}")
    if best and best_score >= STRONG_NAME:
        return Decision(name, kind, "auto", [_from_place(best, destinations, 0.85)],
                        note=f"Google match {best_score:.2f}")
    if best and best_score >= WEAK_NAME:
        return Decision(name, kind, "needs_review", [_from_place(best, destinations, 0.5)],
                        note=f"weak Google match {best_score:.2f}: {best.name!r}")
    why = "Google not asked" if results is None else "nothing found"
    return Decision(name, kind, "needs_review", note=f"no place in the offer text; {why}")


def google_query(name: str, kind: str) -> str:
    return f"{name}, Sri Lanka" if kind != "chain" else f"{name} Sri Lanka hotels"
