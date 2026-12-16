import { useEffect, useState } from 'react'
import { getTravelData, type TravelData } from '@/lib/supabase/queries/travel'
import { usePublicSnapshot } from '@/lib/publicSnapshot'

// One live fetch per page load, shared by every travel page (like usePublicBrowseData).
let liveRequest: Promise<TravelData> | null = null
let liveData: TravelData | null = null

/**
 * Destinations and located hotels. Starts from the build snapshot so the
 * prerendered page hydrates without a flash, then refreshes from Supabase.
 * If the refresh fails (or the tables do not exist yet) the snapshot stays.
 */
export function useTravelData(): TravelData & { loading: boolean } {
  const snapshot = usePublicSnapshot()
  const initial = liveData ?? (snapshot?.destinations
    ? { destinations: snapshot.destinations, hotels: snapshot.hotels ?? [] }
    : null)
  const [data, setData] = useState<TravelData>(() => initial ?? { destinations: [], hotels: [] })
  const [loading, setLoading] = useState(!initial)

  useEffect(() => {
    let active = true
    liveRequest ??= getTravelData().then((fresh) => (liveData = fresh))
    liveRequest
      .then((fresh) => { if (active) setData(fresh) })
      .catch(() => { liveRequest = null })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return { ...data, loading }
}
