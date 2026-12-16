import { supabase } from '../client'
import type { Destination, Hotel, HotelLocation } from '@/types'
import { publicLocations } from '@/utils/travel'

export interface TravelData {
  destinations: Destination[]
  hotels: Hotel[]
}

export const HOTEL_SELECT = 'id, name, kind, review_status, hotel_locations(id, hotel_id, label, latitude, longitude, destination_id, source, confidence)'

/**
 * Destinations and located hotels for the public travel pages. Hotels keep
 * only the locations good enough to show (see publicLocations). Throws if
 * migration 014 has not been applied; useTravelData treats that as no data.
 */
export async function getTravelData(): Promise<TravelData> {
  const [destinations, hotels] = await Promise.all([
    supabase.from('destinations').select('id, slug, name, region, latitude, longitude').eq('is_active', true).order('name'),
    supabase.from('hotels').select(HOTEL_SELECT).neq('kind', 'other').order('name'),
  ])
  if (destinations.error || hotels.error) throw destinations.error ?? hotels.error
  return {
    destinations: destinations.data as Destination[],
    hotels: publicLocations(hotels.data as Hotel[]),
  }
}

// ── Admin ───────────────────────────────────────────────────────────────────

export interface AdminHotel extends Hotel {
  offers: { id: string; title: string; slug: string }[]
}

export async function getHotelsForReview(): Promise<AdminHotel[]> {
  const { data, error } = await supabase
    .from('hotels')
    .select('id, name, name_keys, kind, review_status, review_note, hotel_locations(*), offers(id, title, slug)')
    .order('review_status', { ascending: false })
    .order('name')
  if (error) throw error
  return data as AdminHotel[]
}

export async function getAllDestinations(): Promise<Destination[]> {
  const { data, error } = await supabase.from('destinations').select('*').order('name')
  if (error) throw error
  return data as Destination[]
}

/** Admin decision: replace the hotel's locations with the chosen ones and mark it confirmed. */
export async function confirmHotel(
  hotelId: string,
  kind: Hotel['kind'],
  locations: Pick<HotelLocation, 'label' | 'latitude' | 'longitude' | 'destination_id'>[],
): Promise<void> {
  const del = await supabase.from('hotel_locations').delete().eq('hotel_id', hotelId)
  if (del.error) throw del.error
  if (kind !== 'other' && locations.length) {
    const ins = await supabase.from('hotel_locations').insert(
      locations.map((loc) => ({ ...loc, hotel_id: hotelId, source: 'admin', confidence: 1 })),
    )
    if (ins.error) throw ins.error
  }
  const upd = await supabase.from('hotels')
    .update({ kind, review_status: 'confirmed', updated_at: new Date().toISOString() })
    .eq('id', hotelId)
  if (upd.error) throw upd.error
}

/** Keep the resolver's locations as they are and mark the hotel confirmed. */
export async function acceptHotel(hotelId: string): Promise<void> {
  const { error } = await supabase.from('hotels')
    .update({ review_status: 'confirmed', updated_at: new Date().toISOString() })
    .eq('id', hotelId)
  if (error) throw error
}
