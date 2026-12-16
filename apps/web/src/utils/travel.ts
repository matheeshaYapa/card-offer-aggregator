/**
 * Travel offers by destination: which hotel offers are near a place.
 *
 * Hotels and their locations come from scrapers/resolve_hotel_locations.py
 * (migration 014). A chain has several locations, so its offer appears at every
 * destination near one of its properties. Kept free of React so the build
 * scripts (prerender, sitemap) can use it.
 */
import type { Destination, Hotel, HotelLocation, Offer, TravelRegion } from '@/types'

export const DEFAULT_RADIUS_KM = 15
export const RADIUS_OPTIONS = [
  { km: 5, label: 'In town' },
  { km: 15, label: 'Nearby' },
  { km: 40, label: 'Day trip' },
] as const

export const REGIONS: { id: TravelRegion; name: string; blurb: string }[] = [
  { id: 'south-coast', name: 'South coast', blurb: 'Beaches from Kalutara to Tangalle' },
  { id: 'hill-country', name: 'Hill country', blurb: 'Tea country, Kandy and Ella' },
  { id: 'cultural-triangle', name: 'Cultural triangle', blurb: 'Sigiriya, Dambulla and the ancient cities' },
  { id: 'east-coast', name: 'East coast', blurb: 'Trincomalee, Pasikudah and Arugam Bay' },
  { id: 'deep-south', name: 'Safari & deep south', blurb: 'Yala, Udawalawe and Hambantota' },
  { id: 'colombo', name: 'Colombo & Negombo', blurb: 'City hotels and airport stays' },
  { id: 'north-west', name: 'North & west', blurb: 'Jaffna, Kalpitiya and Wilpattu' },
]

export function regionName(id: TravelRegion): string {
  return REGIONS.find((region) => region.id === id)?.name ?? id
}

/** Locations fit to show the public: set by an admin, confirmed, or found with confidence. */
export function publicLocations(hotels: Hotel[]): Hotel[] {
  return hotels
    .map((hotel) => ({
      ...hotel,
      hotel_locations: (hotel.hotel_locations ?? []).filter((loc) =>
        loc.source === 'admin' || hotel.review_status === 'confirmed' || (loc.confidence ?? 1) >= 0.6),
    }))
    .filter((hotel) => hotel.kind !== 'other' && hotel.hotel_locations.length > 0)
}

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

export interface NearbyOffer {
  offer: Offer
  hotel: Hotel
  /** The hotel's property nearest the destination. */
  location: HotelLocation
  km: number
}

/** Travel offers whose hotel (any of a chain's properties) is within radiusKm, nearest first. */
export function offersNear(
  destination: Pick<Destination, 'latitude' | 'longitude'>,
  offers: Offer[],
  hotels: Hotel[],
  radiusKm = DEFAULT_RADIUS_KM,
): NearbyOffer[] {
  const byId = new Map(hotels.map((hotel) => [hotel.id, hotel]))
  const near: NearbyOffer[] = []
  for (const offer of offers) {
    const hotel = offer.hotel_id ? byId.get(offer.hotel_id) : undefined
    if (!hotel) continue
    let best: { location: HotelLocation; km: number } | null = null
    for (const location of hotel.hotel_locations) {
      const km = distanceKm(destination.latitude, destination.longitude, location.latitude, location.longitude)
      if (km <= radiusKm && (!best || km < best.km)) best = { location, km }
    }
    if (best) near.push({ offer, hotel, ...best })
  }
  return near.sort((a, b) => a.km - b.km || a.hotel.name.localeCompare(b.hotel.name))
}

export interface DestinationSummary {
  destination: Destination
  offerCount: number
  hotelCount: number
}

/** Offer and hotel counts for every destination, busiest first. */
export function summariseDestinations(
  destinations: Destination[],
  offers: Offer[],
  hotels: Hotel[],
  radiusKm = DEFAULT_RADIUS_KM,
): DestinationSummary[] {
  return destinations
    .map((destination) => {
      const near = offersNear(destination, offers, hotels, radiusKm)
      return { destination, offerCount: near.length, hotelCount: new Set(near.map(({ hotel }) => hotel.id)).size }
    })
    .filter(({ offerCount }) => offerCount > 0)
    .sort((a, b) => b.offerCount - a.offerCount || a.destination.name.localeCompare(b.destination.name))
}

/** The busiest destinations, skipping any within minKm of one already picked, so map labels don't collide. */
export function spacedOut(summaries: DestinationSummary[], minKm = 30, max = 9): Set<string> {
  const picked: Destination[] = []
  for (const { destination } of summaries) {
    if (picked.length >= max) break
    if (picked.every((other) => distanceKm(destination.latitude, destination.longitude, other.latitude, other.longitude) >= minKm)) {
      picked.push(destination)
    }
  }
  return new Set(picked.map(({ id }) => id))
}

/** Other destinations within reach, for "also near" links. */
export function nearbyDestinations(destination: Destination, all: Destination[], withinKm = 60): Destination[] {
  return all
    .filter((other) => other.id !== destination.id)
    .map((other) => ({ other, km: distanceKm(destination.latitude, destination.longitude, other.latitude, other.longitude) }))
    .filter(({ km }) => km <= withinKm)
    .sort((a, b) => a.km - b.km)
    .map(({ other }) => other)
}

export function formatKm(km: number): string {
  return km < 1.5 ? 'in town' : `${Math.round(km)} km away`
}

/** Travel pages worth building and listing in the sitemap: /travel and each destination with offers. */
export function travelPaths(offers: Offer[], destinations: Destination[] = [], hotels: Hotel[] = []): string[] {
  const travelOffers = offers.filter((offer) => offer.category?.slug === 'travel')
  const summaries = summariseDestinations(destinations, travelOffers, hotels)
  return summaries.length ? ['/travel', ...summaries.map(({ destination }) => `/travel/${destination.slug}`)] : []
}
