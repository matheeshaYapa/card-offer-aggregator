import { useId, useMemo, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, BedDouble, LocateFixed, MapPin, Search } from 'lucide-react'
import MetaTags from '@/components/seo/MetaTags'
import { BreadcrumbStructuredData } from '@/components/seo/StructuredData'
import SriLankaMap from '@/components/travel/SriLankaMap'
import { usePublicBrowseData } from '@/hooks/usePublicBrowseData'
import { useTravelData } from '@/hooks/useTravelData'
import { usePublicSnapshot } from '@/lib/publicSnapshot'
import { canonicalUrl, monthYear, SITE_URL } from '@/utils/seo'
import { distanceKm, REGIONS, regionName, spacedOut, summariseDestinations, type DestinationSummary } from '@/utils/travel'
import type { TravelRegion } from '@/types'

/** Destination search: type a place or pick it on the map. */
export default function TravelPage() {
  const snapshot = usePublicSnapshot()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { offers, loading: offersLoading } = usePublicBrowseData()
  const { destinations, hotels, loading: travelLoading } = useTravelData()
  const loading = offersLoading || travelLoading

  const travelOffers = useMemo(() => offers.filter((offer) => offer.category?.slug === 'travel'), [offers])
  const summaries = useMemo(
    () => summariseDestinations(destinations, travelOffers, hotels),
    [destinations, travelOffers, hotels],
  )
  const region = REGIONS.find(({ id }) => id === params.get('region'))?.id ?? null
  const shown = region ? summaries.filter(({ destination }) => destination.region === region) : summaries
  const regionCounts = useMemo(() => {
    const counts = new Map<TravelRegion, number>()
    for (const { destination } of summaries) counts.set(destination.region, (counts.get(destination.region) ?? 0) + 1)
    return counts
  }, [summaries])

  const placedOffers = useMemo(() => {
    const located = new Set(hotels.map(({ id }) => id))
    return travelOffers.filter((offer) => offer.hotel_id && located.has(offer.hotel_id)).length
  }, [hotels, travelOffers])
  const month = monthYear(snapshot?.generatedAt ?? new Date())
  const pageCanonical = canonicalUrl('/travel')
  const labelled = useMemo(() => spacedOut(region ? shown : summaries, region ? 12 : 30), [region, shown, summaries])

  const setRegion = (next: TravelRegion | null) => {
    const updated = new URLSearchParams(params)
    if (next) updated.set('region', next)
    else updated.delete('region')
    setParams(updated, { replace: true, preventScrollReset: true })
  }

  return (
    <>
      <MetaTags
        title={`Hotel Card Offers by Destination in Sri Lanka${placedOffers ? `: ${placedOffers} Deals` : ''}`}
        description={`Planning a trip? Pick where you're going and see every hotel credit and debit card offer nearby, from Galle to Ella and Trincomalee. ${summaries.length ? `${summaries.length} destinations, updated ${month}.` : ''}`.trim()}
        canonical={pageCanonical}
        noIndex={!loading && summaries.length === 0}
      />
      <BreadcrumbStructuredData items={[
        { name: 'Home', url: SITE_URL },
        { name: 'Hotel offers by destination', url: pageCanonical },
      ]} />

      <div className="browse-shell travel-shell">
        <header className="travel-hero">
          <p className="guide-edition"><BedDouble size={15} aria-hidden="true" /> Travel <span>· {month}</span></p>
          <h1>Where are you <em>staying?</em></h1>
          <p className="travel-hero-intro">
            Pick a town or area and see every hotel card offer near it, from all Sri Lankan banks.
            {!loading && placedOffers > 0 && <> <strong>{placedOffers}</strong> hotel offers across <strong>{summaries.length}</strong> destinations.</>}
          </p>
          <DestinationSearch summaries={summaries} onPick={(slug) => navigate(`/travel/${slug}`)} />
        </header>

        {summaries.length > 0 && (
          <div className="travel-regions" role="group" aria-label="Filter destinations by region">
            <button type="button" aria-pressed={!region} onClick={() => setRegion(null)}>
              All areas <span>{summaries.length}</span>
            </button>
            {REGIONS.filter(({ id }) => regionCounts.get(id)).map(({ id, name }) => (
              <button key={id} type="button" aria-pressed={region === id} onClick={() => setRegion(id)}>
                {name} <span>{regionCounts.get(id)}</span>
              </button>
            ))}
          </div>
        )}

        {loading && summaries.length === 0 ? (
          <p className="travel-empty">Loading destinations…</p>
        ) : summaries.length === 0 ? (
          <div className="travel-empty">
            <h2>Destination search is getting ready</h2>
            <p>We are still placing hotels on the map. Meanwhile, browse every travel offer.</p>
            <Link to="/category/travel" className="browse-action">All travel offers</Link>
          </div>
        ) : (
          <div className="travel-layout">
            <figure className="travel-map-panel">
              <SriLankaMap
                className="travel-map"
                label={`Map of Sri Lanka with hotel card offers at ${summaries.length} destinations`}
                bubbles={shown.map(({ destination, offerCount }) => ({
                  key: destination.id,
                  name: destination.name,
                  latitude: destination.latitude,
                  longitude: destination.longitude,
                  count: offerCount,
                  href: `/travel/${destination.slug}`,
                  showLabel: labelled.has(destination.id),
                }))}
              />
              <figcaption>Bigger circles have more offers. Tap one to see its hotels.</figcaption>
            </figure>

            <section aria-labelledby="destinations-heading">
              <h2 id="destinations-heading" className="travel-list-heading">
                {region ? regionName(region) : 'All destinations'}
                <span>{REGIONS.find(({ id }) => id === region)?.blurb ?? 'Busiest first'}</span>
              </h2>
              <ul className="travel-destinations">
                {shown.map(({ destination, offerCount, hotelCount }) => (
                  <li key={destination.id}>
                    <Link to={`/travel/${destination.slug}`}>
                      <MapPin size={18} aria-hidden="true" />
                      <span className="travel-destination-name">
                        {destination.name}
                        <small>{regionName(destination.region)}</small>
                      </span>
                      <span className="travel-destination-count">
                        {offerCount} {offerCount === 1 ? 'offer' : 'offers'}
                        <small>{hotelCount} {hotelCount === 1 ? 'hotel' : 'hotels'}</small>
                      </span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        <section className="seo-copy" aria-labelledby="travel-about">
          <h2 id="travel-about">How hotel offers are placed</h2>
          <p>
            Banks list hotel promotions by hotel name, not by town. We place each hotel from the town in its
            offer and from map data, check that the two agree, and review the ones that don&rsquo;t. Offers from
            hotel chains appear at every destination where the chain has a property. Always check the offer&rsquo;s
            terms with the bank before you book.
          </p>
        </section>
      </div>
    </>
  )
}

/** Accessible combobox over destinations, plus "near me". */
function DestinationSearch({ summaries, onPick }: { summaries: DestinationSummary[]; onPick: (slug: string) => void }) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle')

  const q = query.trim().toLowerCase()
  const matches = q
    ? summaries
      .filter(({ destination }) => destination.name.toLowerCase().includes(q) || regionName(destination.region).toLowerCase().includes(q))
      .sort((a, b) => Number(b.destination.name.toLowerCase().startsWith(q)) - Number(a.destination.name.toLowerCase().startsWith(q)))
      .slice(0, 8)
    : summaries.slice(0, 8)

  const pick = (summary?: DestinationSummary) => {
    if (!summary) return
    setOpen(false)
    onPick(summary.destination.slug)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, matches.length - 1)) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (event.key === 'Enter') { event.preventDefault(); pick(matches[active]) }
    else if (event.key === 'Escape') setOpen(false)
  }

  const nearMe = () => {
    if (!('geolocation' in navigator)) { setLocating('failed'); return }
    setLocating('busy')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const nearest = [...summaries].sort((a, b) =>
          distanceKm(coords.latitude, coords.longitude, a.destination.latitude, a.destination.longitude) -
          distanceKm(coords.latitude, coords.longitude, b.destination.latitude, b.destination.longitude))[0]
        setLocating('idle')
        pick(nearest)
      },
      () => setLocating('failed'),
      { timeout: 10000, maximumAge: 600000 },
    )
  }

  return (
    <div className="travel-search-wrap">
      <form className="guide-search travel-search" role="search" onSubmit={(event) => { event.preventDefault(); pick(matches[active]) }}>
        <Search size={19} aria-hidden="true" />
        <label htmlFor={`${id}-input`} className="sr-only">Destination</label>
        <input
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={open && matches.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${id}-${matches[active].destination.slug}` : undefined}
          placeholder="Ella, Galle, Sigiriya…"
          autoComplete="off"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0) }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        <button type="submit">Find hotels</button>
      </form>
      {open && matches.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="travel-suggestions">
          {matches.map((summary, index) => (
            <li
              key={summary.destination.id}
              id={`${id}-${summary.destination.slug}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => { event.preventDefault(); pick(summary) }}
              onMouseEnter={() => setActive(index)}
            >
              <MapPin size={15} aria-hidden="true" />
              <span>{summary.destination.name}<small>{regionName(summary.destination.region)}</small></span>
              <em>{summary.offerCount} offers</em>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="travel-near-me" onClick={nearMe} disabled={locating === 'busy' || summaries.length === 0}>
        <LocateFixed size={15} aria-hidden="true" />
        {locating === 'busy' ? 'Finding you…' : locating === 'failed' ? 'Location unavailable, pick a place' : 'Offers near me'}
      </button>
    </div>
  )
}
