import { Link, NavLink } from 'react-router-dom'
import { TicketPercent, Wallet } from 'lucide-react'
import { useSelectedCards } from '@/hooks/useSelectedCards'

export default function Header() {
  const { selectedCards } = useSelectedCards()
  return (
    <header className="guide-header">
      <div className="guide-masthead">
        <Link to="/" className="guide-brand" aria-label="CardPromo LK home">
          <span className="guide-mark"><TicketPercent size={23} aria-hidden="true" /></span>
          CardPromo <small>LK</small>
        </Link>
        <nav aria-label="Main navigation" className="guide-nav">
          <NavLink to="/" end>Discover</NavLink>
          <NavLink to="/offers">All offers</NavLink>
          <NavLink to="/travel">Hotels by place</NavLink>
        </nav>
        <NavLink to="/my-cards" className="guide-wallet">
          <Wallet size={16} aria-hidden="true" /> My cards
          {selectedCards.length > 0 && <span>{selectedCards.length}</span>}
        </NavLink>
      </div>
    </header>
  )
}
