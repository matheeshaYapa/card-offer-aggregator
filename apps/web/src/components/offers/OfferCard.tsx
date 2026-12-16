import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, MapPin, Tag } from 'lucide-react'
import type { Offer } from '@/types'
import { getDaysRemaining, getExpiryLabel, isUpcoming } from '@/utils/dateUtils'
import { getBankTheme } from '@/utils/bankTheme'
import { getOfferDisplay, getOfferTypes, OFFER_TYPES, parseDiscount } from '@/utils/offerDisplay'
import { getOfferBanks } from '@/utils/offerMatching'
import { formatNetworkName } from '@/utils/normalization'
import { OFFER_TYPE_ICONS } from './OfferToolbar'

interface OfferCardProps {
  offer: Offer
  note?: string
}

export default function OfferCard({ offer, note }: OfferCardProps) {
  const { pathname, search } = useLocation()
  const category = offer.category
  const uniqueBanks = getOfferBanks(offer)
  const networks = [...new Set([
    ...(offer.offer_bank_rules ?? []).map(({ network }) => network),
    ...(offer.offer_cards ?? []).map(({ card }) => card?.network),
  ])].filter((network) => network != null)

  const { headline, detail } = getOfferDisplay(offer)
  const { big, small } = parseDiscount(offer.discount_text)
  const primaryType = getOfferTypes(offer)[0]
  const typeLabel = OFFER_TYPES.find(({ id }) => id === primaryType)?.short
  const TypeIcon = primaryType ? OFFER_TYPE_ICONS[primaryType] : Tag

  const daysLeft = getDaysRemaining(offer.valid_to)
  const upcoming = isUpcoming(offer)
  const urgentExpiry = !upcoming && daysLeft !== null && daysLeft >= 0 && daysLeft <= 7

  return (
    <Link
      to={`/offer/${offer.slug}`}
      state={{ browsePath: pathname + search }}
      className="offer-ticket group"
    >
      <div className="ticket-top">
        <span><TypeIcon size={15} aria-hidden="true" />{category?.name || typeLabel || 'Card offer'}</span>
        <ArrowUpRight size={17} aria-hidden="true" />
      </div>
      <div className="ticket-body">
        <h3>{headline}</h3>
        {note && <p className="ticket-place"><MapPin size={13} aria-hidden="true" />{note}</p>}
        <p className="ticket-benefit">{big} {small}</p>
        {detail && detail.toLowerCase() !== offer.discount_text?.toLowerCase() && (
          <p className="ticket-detail line-clamp-2">{detail}</p>
        )}
        <div className="ticket-banks flex flex-wrap gap-1.5">
          {uniqueBanks.slice(0, 2).map((bank) => {
            const t = getBankTheme(bank.slug)
            return (
              <span
                key={bank.id}
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${t.badge}`}
              >
                {bank.short_name ?? bank.name}
              </span>
            )
          })}
          {uniqueBanks.length > 2 && (
            <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-slate-100 text-muted">
              +{uniqueBanks.length - 2} more
            </span>
          )}
          {networks.map((n) => (
            <span
              key={n}
              className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-slate-100 text-slate-600"
            >
              {formatNetworkName(n)}
            </span>
          ))}
        </div>

        {/* Footer */}
        <div className="ticket-stub">
          <span
            className={`flex items-center gap-1.5 text-xs ${
              upcoming ? 'text-sky-700 font-semibold' : urgentExpiry ? 'text-amber-700 font-semibold' : 'text-muted'
            }`}
          >
            <CalendarDays size={14} aria-hidden="true" />
            {getExpiryLabel(offer)}
          </span>
          <span className="text-xs font-bold text-primary">Details</span>
        </div>
      </div>
    </Link>
  )
}
