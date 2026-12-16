import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { Offer } from '@/types'
import OfferCard from './OfferCard'

interface OfferRailProps {
  id: string
  title: ReactNode
  offers: Offer[]
  /** "See all" link, e.g. the same list sorted or filtered in the full grid. */
  viewAll?: { href: string; label: string }
  max?: number
}

/** A titled, horizontally scrolling row of offer cards. Renders nothing for fewer than 2 offers. */
export default function OfferRail({ id, title, offers, viewAll, max = 10 }: OfferRailProps) {
  if (offers.length < 2) return null
  return (
    <section className="rail-section" aria-labelledby={id}>
      <div className="section-heading">
        <h2 id={id}>{title}</h2>
        {viewAll && (
          <Link to={viewAll.href} className="section-link">
            {viewAll.label} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>
      <ul className="offer-rail scrollbar-hide">
        {offers.slice(0, max).map((offer) => (
          <li key={offer.id}><OfferCard offer={offer} /></li>
        ))}
      </ul>
    </section>
  )
}
