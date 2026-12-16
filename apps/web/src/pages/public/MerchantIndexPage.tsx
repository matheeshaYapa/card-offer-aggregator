import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import MetaTags from '@/components/seo/MetaTags'
import { BreadcrumbStructuredData } from '@/components/seo/StructuredData'
import { usePublicBrowseData } from '@/hooks/usePublicBrowseData'
import { usePublicSnapshot } from '@/lib/publicSnapshot'
import { merchantPages, merchantPath } from '@/utils/landingPages'
import { canonicalUrl, monthYear, SITE_URL } from '@/utils/seo'

/** A–Z list of every merchant with a page: crawlable links plus a quick filter. */
export default function MerchantIndexPage() {
  const snapshot = usePublicSnapshot()
  const { offers, loading } = usePublicBrowseData()
  const pages = useMemo(() => merchantPages(offers), [offers])
  const [query, setQuery] = useState('')
  const month = monthYear(snapshot?.generatedAt ?? new Date())
  const pageCanonical = canonicalUrl('/merchants')

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const byLetter = new Map<string, typeof pages>()
    for (const page of [...pages].sort((a, b) => a.name.localeCompare(b.name))) {
      if (q && !page.name.toLowerCase().includes(q)) continue
      const first = page.name[0]?.toUpperCase() ?? '#'
      const letter = /[A-Z]/.test(first) ? first : '#'
      byLetter.set(letter, [...(byLetter.get(letter) ?? []), page])
    }
    return [...byLetter.entries()]
  }, [pages, query])

  return (
    <>
      <MetaTags
        title={`Card Offers by Merchant: ${pages.length} Shops, Hotels & Restaurants (${month})`}
        description={`Find every bank's card offer at ${pages.length} Sri Lankan merchants, from supermarkets and restaurants to hotels and hospitals, and see which bank gives the best deal.`}
        canonical={pageCanonical}
        noIndex={!loading && pages.length === 0}
      />
      <BreadcrumbStructuredData items={[
        { name: 'Home', url: SITE_URL },
        { name: 'Merchants', url: pageCanonical },
      ]} />

      <div className="browse-shell">
        <header className="landing-hero">
          <div>
            <h1>Card offers by merchant</h1>
            <p className="landing-hero-intro">
              {pages.length} shops, hotels and restaurants with offers from more than one bank or card in {month}.
              Open one to see which bank gives the best deal.
            </p>
            <label className="guide-search merchant-filter">
              <Search size={18} aria-hidden="true" />
              <span className="sr-only">Filter merchants</span>
              <input type="search" placeholder="Keells, Abans, Hilton…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
        </header>

        {groups.length > 1 && !query && (
          <nav className="merchant-letters" aria-label="Jump to letter">
            {groups.map(([letter]) => <a key={letter} href={`#letter-${letter}`}>{letter}</a>)}
          </nav>
        )}

        {groups.map(([letter, list]) => (
          <section key={letter} id={`letter-${letter}`} className="bank-section scroll-mt-24" aria-label={letter}>
            <h2>{letter}</h2>
            <ul className="bank-merchants">
              {list.map((page) => (
                <li key={page.slug}>
                  <Link to={merchantPath(page.slug)}>
                    <span>{page.name}</span>
                    <small>{page.offers.length} offers</small>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {groups.length === 0 && !loading && <p className="travel-empty">No merchant matches &ldquo;{query}&rdquo;.</p>}
      </div>
    </>
  )
}
