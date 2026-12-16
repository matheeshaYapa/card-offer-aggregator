import type { Offer } from '../types'

const sriLankaCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Colombo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function sriLankaDate(now = new Date()): string {
  const parts = new Map(sriLankaCalendar.formatToParts(now).map(({ type, value }) => [type, value]))
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`
}

/** Offers are shown this many days before their first day, labelled "Starts <date>". Matches migration 015. */
export const UPCOMING_DAYS = 30

/** The latest start date the public site loads: today + UPCOMING_DAYS, in Sri Lanka. */
export function latestPublicStart(now = new Date()): string {
  const today = Date.parse(sriLankaDate(now))
  return new Date(today + UPCOMING_DAYS * 86_400_000).toISOString().slice(0, 10)
}

/** True when the offer has not started yet. */
export function isUpcoming(offer: Pick<Offer, 'valid_from'>): boolean {
  return Boolean(offer.valid_from && offer.valid_from > sriLankaDate())
}

export function isOfferExpired(offer: Pick<Offer, 'valid_to'>): boolean {
  if (!offer.valid_to) return false
  return offer.valid_to < sriLankaDate()
}

export function formatDate(dateString?: string | null): string {
  if (!dateString) return 'Ongoing'
  return new Date(dateString).toLocaleDateString('en-LK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Colombo',
  })
}

/** "30 Dec" */
export function formatShortDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-LK', { day: 'numeric', month: 'short', timeZone: 'Asia/Colombo' })
}

export function getDaysRemaining(validTo?: string | null): number | null {
  if (!validTo) return null
  const diff = Date.parse(validTo) - Date.parse(sriLankaDate())
  return diff / 86_400_000
}

export function getExpiryLabel(offer: Pick<Offer, 'valid_to'> & Partial<Pick<Offer, 'valid_from'>>): string {
  if (offer.valid_from && isUpcoming({ valid_from: offer.valid_from })) {
    const days = getDaysRemaining(offer.valid_from)
    return days === 1 ? 'Starts tomorrow' : `Starts ${formatShortDate(offer.valid_from)}`
  }
  if (!offer.valid_to) return 'End date unlisted'
  const days = getDaysRemaining(offer.valid_to)
  if (days === null) return 'End date unlisted'
  if (days < 0) return 'Expired'
  if (days === 0) return 'Expires today'
  if (days === 1) return 'Expires tomorrow'
  if (days <= 7) return `Expires in ${days} days`
  return `Valid until ${formatDate(offer.valid_to)}`
}
