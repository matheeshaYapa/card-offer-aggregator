import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, MapPin } from 'lucide-react'
import MetaTags from '@/components/seo/MetaTags'
import { BreadcrumbStructuredData, OfferListStructuredData } from '@/components/seo/StructuredData'
import FaqSection from '@/components/seo/FaqSection'
import OfferBrowser from '@/components/offers/OfferBrowser'
import SriLankaMap from '@/components/travel/SriLankaMap'
import { usePublicBrowseData } from '@/hooks/usePublicBrowseData'
import { useTravelData } from '@/hooks/useTravelData'
import { usePublicSnapshot } from '@/lib/publicSnapshot'
import { bankLabel, getOfferStats, listJoin } from '@/utils/offerStats'
import { canonicalUrl, monthYear, SITE_URL } from '@/utils/seo'
import {
  DEFAULT_RADIUS_KM, formatKm, nearbyDestinations, offersNear, RADIUS_OPTIONS, regionName,
} from '@/utils/travel'
import type { Offer } from '@/types'

/** Every hotel card offer within a chosen distance of one destination. */
export default function TravelDestinationPage() {
  const { destinationSlug = '' } = useParams<{ destinationSlug: string }>()
  const [params, setParams] = useSearchParams()
  const snapshot = usePublicSnapshot()
  const { offers, banks, categories, loading: offersLoading, error, reload } = usePublicBrowseData()
  const { destinations, hotels, loading: travelLoading } = useTravelData()
  const loading = offersLoading || travelLoading

  const destination = destinations.find(({ slug }) => slug === destinationSlug)
  const radius = RADIUS_OPTIONS.find(({ km }) => String(km) === params.get('km'))?.km ?? DEFAULT_RADIUS_KM
  const travelOffers = useMemo(() => offers.filter((offer) => offer.category?.slug === 'travel'), [offers])
  const near = useMemo(
    () => (destination ? offersNear(destination, travelOffers, hotels, radius) : []),
    [destination, travelOffers, hotels, radius],
  )
  const nearOffers = useMemo(() => near.map(({ offer }) => offer), [near])
  const stats = useMemo(() => getOfferStats(nearOffers), [nearOffers])
  const destinationById = useMemo(() => new Map(destinations.map((d) => [d.id, d])), [destinations])
  const noteByOffer = useMemo(() => new Map(near.map(({ offer, location, km }) => {
    const town = (location.destination_id && destinationById.get(location.destination_id)?.name) || location.label
    return [offer.id, `${town ?? 'Nearby'} · ${formatKm(km)}`]
  })), [near, destinationById])
  const pins = useMemo(() => {
    const seen = new Map<string, { key: string; name: string; latitude: number; longitude: number }>()
    for (const { hotel, location } of near) {
      seen.set(location.id, { key: location.id, name: hotel.name, latitude: location.latitude, longitude: location.longitude })
    }
    return [...seen.values()]
  }, [near])

  if (!loading && !destination) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <MetaTags title="Destination Not Found" description="This destination page could not be found." noIndex />
        <h1 className="text-lg font-bold text-content mb-2">Destination not found</h1>
        <Link to="/travel" className="text-sm text-primary underline underline-offset-2">Choose a destination</Link>
      </div>
    )
  }

  const name = destination?.name ?? 'Destination'
  const count = near.length
  const hotelCount = new Set(near.map(({ hotel }) => hotel.id)).size
  const month = monthYear(snapshot?.generatedAt ?? new Date())
  const pageCanonical = canonicalUrl(`/travel/${destinationSlug}`)
  const topBanks = stats.topBanks.slice(0, 4)
  const closeBy = destination ? nearbyDestinations(destination, destinations).slice(0, 6) : []

  const setRadius = (km: number) => {
    const next = new URLSearchParams(params)
    if (km === DEFAULT_RADIUS_KM) next.delete('km')
    else next.set('km', String(km))
    setParams(next, { replace: true, preventScrollReset: true })
  }

  const faq = count ? [
    {
      question: `Which banks have hotel offers in ${name}?`,
      answer: `In ${month}, ${listJoin(stats.topBanks.map(({ item, count: n }) => `${bankLabel(item)} (${n})`))} have card offers at hotels within ${radius} km of ${name}.`,
    },
    {
      question: `How many hotels near ${name} have card offers?`,
      answer: `${hotelCount} ${hotelCount === 1 ? 'hotel has' : 'hotels have'} ${count} live credit and debit card ${count === 1 ? 'offer' : 'offers'} within ${radius} km of ${name}. Check each offer's dates and terms before you book.`,
    },
  ] : []

  return (
    <>
      <MetaTags
        title={`Hotel Card Offers in ${name}${count ? `: ${count} Credit & Debit Card Deals` : ''}`}
        description={count
          ? `${count} hotel card offers at ${hotelCount} hotels near ${name}, Sri Lanka for ${month}${topBanks.length ? ` from ${listJoin(topBanks.map(({ item }) => bankLabel(item)))}` : ''}. Compare discounts and find the ones your cards get.`
          : `Hotel credit and debit card offers near ${name}, Sri Lanka.`}
        canonical={pageCanonical}
        noIndex={!loading && count === 0}
      />
      <BreadcrumbStructuredData items={[
        { name: 'Home', url: SITE_URL },
        { name: 'Hotel offers by destination', url: canonicalUrl('/travel') },
        { name, url: pageCanonical },
      ]} />
      <OfferListStructuredData name={`Hotel card offers in ${name}`} url={pageCanonical} offers={nearOffers} />

      <div className="browse-shell">
        <Link to="/travel" className="back-link"><ArrowLeft size={15} aria-hidden="true" /> All destinations</Link>

        <header className="travel-place">
          <div className="travel-place-text">
            <p className="guide-edition"><MapPin size={15} aria-hidden="true" />{destination ? regionName(destination.region) : 'Sri Lanka'}<span>· {month}</span></p>
            <h1>Hotel card offers in {name}</h1>
            <p className="landing-hero-meta">
              {loading ? 'Loading offers…' : `${count} ${count === 1 ? 'offer' : 'offers'} at ${hotelCount} ${hotelCount === 1 ? 'hotel' : 'hotels'} within ${radius} km`}
            </p>
            <div className="travel-radius" role="group" aria-label="Distance from the town centre">
              {RADIUS_OPTIONS.map(({ km, label }) => (
                <button key={km} type="button" aria-pressed={radius === km} onClick={() => setRadius(km)}>
                  {label} <small>{km} km</small>
                </button>
              ))}
            </div>
            {closeBy.length > 0 && (
              <p className="landing-hero-links">
                Also nearby:{' '}
                {closeBy.map((other, index) => (
                  <span key={other.id}>{index > 0 && ' · '}<Link to={`/travel/${other.slug}`}>{other.name}</Link></span>
                ))}
              </p>
            )}
          </div>
          {destination && (
            <SriLankaMap
              className="travel-place-map"
              label={`Map of hotels with card offers within ${radius} km of ${name}`}
              radius={{ latitude: destination.latitude, longitude: destination.longitude, km: radius }}
              zoomToRadius
              pins={pins}
              bubbles={[{ key: destination.id, name, latitude: destination.latitude, longitude: destination.longitude, count: 1, active: true, showLabel: true }]}
            />
          )}
        </header>

        {!loading && count === 0 ? (
          <div className="travel-empty">
            <h2>No hotel offers within {radius} km of {name} right now</h2>
            {radius < 40
              ? <button type="button" className="browse-action" onClick={() => setRadius(40)}>Look within 40 km</button>
              : <Link to="/travel" className="browse-action">Choose another destination</Link>}
          </div>
        ) : (
          <OfferBrowser
            offers={nearOffers}
            banks={banks}
            categories={categories}
            loading={loading}
            error={error}
            reload={() => void reload()}
            lockedCategory="travel"
            cardNote={(offer: Offer) => noteByOffer.get(offer.id)}
          />
        )}

        <FaqSection title={`Hotel offers in ${name}: common questions`} items={faq} />
      </div>
    </>
  )
}
