import { NavLink } from 'react-router-dom'
import { BedDouble, Compass, Search, Wallet } from 'lucide-react'
import { useSelectedCards } from '@/hooks/useSelectedCards'

export default function BottomNav() {
  const { selectedCards } = useSelectedCards()

  return (
    <nav aria-label="Mobile navigation" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-border pb-[env(safe-area-inset-bottom)]">
      <div className="flex h-16">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors ${
              isActive ? 'text-primary bg-primary/5' : 'text-muted'
            }`
          }
        >
          <Compass size={20} />
          <span>Discover</span>
        </NavLink>

        <NavLink to="/offers" className={({ isActive }) =>
          `flex-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium ${isActive ? 'text-primary bg-primary/5' : 'text-muted'}`
        }>
          <Search size={20} />
          <span>All offers</span>
        </NavLink>

        <NavLink to="/travel" className={({ isActive }) =>
          `flex-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium ${isActive ? 'text-primary bg-primary/5' : 'text-muted'}`
        }>
          <BedDouble size={20} />
          <span>Hotels</span>
        </NavLink>

        <NavLink
          to="/my-cards"
          className={({ isActive }) =>
            `flex-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors relative ${
              isActive ? 'text-primary bg-primary/5' : 'text-muted'
            }`
          }
        >
          <div className="relative">
            <Wallet size={20} />
            {selectedCards.length > 0 && (
              <span className="absolute -top-1.5 -right-2 w-4 h-4 bg-primary text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {selectedCards.length}
              </span>
            )}
          </div>
          <span>My Cards</span>
        </NavLink>
      </div>
    </nav>
  )
}
