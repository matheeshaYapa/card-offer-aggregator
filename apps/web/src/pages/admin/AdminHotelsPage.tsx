import { useEffect, useMemo, useState } from 'react'
import { Check, ExternalLink, MapPin, X } from 'lucide-react'
import AdminPageHeader from '@/components/admin/AdminPageHeader'
import {
  acceptHotel, confirmHotel, getAllDestinations, getHotelsForReview, type AdminHotel,
} from '@/lib/supabase/queries/travel'
import type { Destination, Hotel } from '@/types'

type Tab = 'needs_review' | 'auto' | 'confirmed' | 'all'
const TABS: { value: Tab; label: string }[] = [
  { value: 'needs_review', label: 'Needs review' },
  { value: 'auto', label: 'Placed automatically' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'all', label: 'All' },
]
const KINDS: { value: Hotel['kind']; label: string }[] = [
  { value: 'hotel', label: 'Hotel' },
  { value: 'chain', label: 'Chain (several places)' },
  { value: 'other', label: 'Not a hotel' },
]
const SOURCE_LABEL = { text: 'offer text', google: 'Google', admin: 'admin' } as const

/**
 * Hotel locations found by scrapers/resolve_hotel_locations.py. Hotels the
 * resolver was unsure about wait here; an admin accepts them, corrects the
 * town(s), or marks them as not a hotel. Confirmed hotels are never changed
 * by later resolver runs.
 */
export default function AdminHotelsPage() {
  const [hotels, setHotels] = useState<AdminHotel[]>([])
  const [destinations, setDestinations] = useState<Destination[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('needs_review')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<string | null>(null)

  const load = async () => {
    try {
      const [h, d] = await Promise.all([getHotelsForReview(), getAllDestinations()])
      setHotels(h)
      setDestinations(d)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load hotels. Has migration 014 been applied?')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { void load() }, [])

  const destinationById = useMemo(() => new Map(destinations.map((d) => [d.id, d])), [destinations])
  const counts = useMemo(() => {
    const c: Record<Tab, number> = { needs_review: 0, auto: 0, confirmed: 0, all: hotels.length }
    for (const hotel of hotels) c[hotel.review_status ?? 'auto'] += 1
    return c
  }, [hotels])
  const q = search.trim().toLowerCase()
  const shown = hotels.filter((hotel) =>
    (tab === 'all' || hotel.review_status === tab) &&
    (!q || hotel.name.toLowerCase().includes(q) || hotel.offers.some(({ title }) => title.toLowerCase().includes(q))))

  const run = async (action: () => Promise<void>) => {
    try {
      await action()
      setEditing(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    }
  }

  return (
    <div className="admin-page">
      <AdminPageHeader
        title="Hotel locations"
        subtitle="Where each travel offer's hotel is, for the Hotels by place pages"
      />
      {error && <div className="admin-error mb-4">{error}</div>}

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="admin-tabs">
          {TABS.map(({ value, label }) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === value ? 'bg-primary text-white' : 'bg-white border border-border text-muted hover:text-content'}`}
            >
              {label} ({counts[value]})
            </button>
          ))}
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="admin-input max-w-xs"
          placeholder="Search hotel or offer"
          aria-label="Search hotels"
        />
      </div>

      <div className="bg-white rounded-2xl border border-border overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center"><div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted text-center py-16">
            {tab === 'needs_review' ? 'Nothing to review.' : 'No hotels here.'}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((hotel) => (
              <li key={hotel.id} className="p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="flex-1 min-w-[16rem]">
                    <p className="font-semibold text-content">
                      {hotel.name}
                      <span className="ml-2 text-xs font-medium text-muted">{KINDS.find(({ value }) => value === hotel.kind)?.label}</span>
                    </p>
                    {hotel.review_note && <p className="text-xs text-muted mt-0.5">{hotel.review_note}</p>}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {hotel.hotel_locations.length === 0 && <span className="text-xs text-amber-700 font-medium">No location</span>}
                      {hotel.hotel_locations.map((loc) => (
                        <a
                          key={loc.id}
                          href={`https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-content hover:bg-slate-200"
                          title={loc.address ?? `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`}
                        >
                          <MapPin size={11} />
                          {(loc.destination_id && destinationById.get(loc.destination_id)?.name) || loc.label || 'Unnamed'}
                          {loc.label && loc.source === 'google' && <span className="text-muted">· {loc.label}</span>}
                          <span className="text-muted">({SOURCE_LABEL[loc.source]}{loc.confidence != null && loc.source !== 'admin' ? ` ${Math.round(loc.confidence * 100)}%` : ''})</span>
                          <ExternalLink size={10} />
                        </a>
                      ))}
                    </div>
                    <details className="mt-2 text-xs text-muted">
                      <summary className="cursor-pointer">{hotel.offers.length} {hotel.offers.length === 1 ? 'offer' : 'offers'}</summary>
                      <ul className="mt-1 space-y-0.5">
                        {hotel.offers.map((offer) => (
                          <li key={offer.id}><a href={`/offer/${offer.slug}`} target="_blank" rel="noreferrer" className="hover:underline">{offer.title}</a></li>
                        ))}
                      </ul>
                    </details>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {hotel.review_status !== 'confirmed' && hotel.hotel_locations.length > 0 && (
                      <button onClick={() => void run(() => acceptHotel(hotel.id))} className="admin-btn-primary">
                        <Check size={14} /> Looks right
                      </button>
                    )}
                    <button onClick={() => setEditing(editing === hotel.id ? null : hotel.id)} className="admin-btn-ghost">
                      {editing === hotel.id ? 'Close' : 'Correct'}
                    </button>
                  </div>
                </div>
                {editing === hotel.id && (
                  <CorrectionForm
                    hotel={hotel}
                    destinations={destinations}
                    onSave={(kind, picked) => void run(() => confirmHotel(hotel.id, kind, picked.map((d) => ({
                      label: d.name, latitude: d.latitude, longitude: d.longitude, destination_id: d.id,
                    }))))}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** Pick the kind and the town(s): a hotel has one, a chain may have several. */
function CorrectionForm({ hotel, destinations, onSave }: {
  hotel: AdminHotel
  destinations: Destination[]
  onSave: (kind: Hotel['kind'], picked: Destination[]) => void
}) {
  const [kind, setKind] = useState<Hotel['kind']>(hotel.kind)
  const [picked, setPicked] = useState<Destination[]>(() => destinations.filter((d) =>
    hotel.hotel_locations.some((loc) => loc.destination_id === d.id)))
  const add = (id: string) => {
    const dest = destinations.find((d) => d.id === id)
    if (!dest || picked.some((d) => d.id === id)) return
    setPicked(kind === 'chain' ? [...picked, dest] : [dest])
  }
  const canSave = kind === 'other' || picked.length > 0

  return (
    <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-border flex flex-wrap items-end gap-3">
      <label className="text-xs font-medium text-muted">
        Kind
        <select value={kind} onChange={(e) => setKind(e.target.value as Hotel['kind'])} className="admin-input mt-1">
          {KINDS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {kind !== 'other' && (
        <label className="text-xs font-medium text-muted">
          {kind === 'chain' ? 'Add a town' : 'Town'}
          <select value="" onChange={(e) => add(e.target.value)} className="admin-input mt-1">
            <option value="">Choose…</option>
            {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
      )}
      {kind !== 'other' && picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picked.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setPicked(picked.filter(({ id }) => id !== d.id))}
              className="inline-flex items-center gap-1 rounded-full bg-white border border-border px-2.5 py-1 text-xs"
              aria-label={`Remove ${d.name}`}
            >
              {d.name} <X size={11} />
            </button>
          ))}
        </div>
      )}
      <button disabled={!canSave} onClick={() => onSave(kind, kind === 'other' ? [] : picked)} className="admin-btn-primary ml-auto">
        Save and confirm
      </button>
      <p className="basis-full text-xs text-muted">
        Saving places the hotel at the town centre. The town missing? Add it to the destinations table.
      </p>
    </div>
  )
}
