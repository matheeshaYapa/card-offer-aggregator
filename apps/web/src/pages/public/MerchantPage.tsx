import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Store, Trophy } from 'lucide-react'
import MetaTags from '@/components/seo/MetaTags'
import { BreadcrumbStructuredData, OfferListStructuredData } from '@/components/seo/StructuredData'
import FaqSection from '@/components/seo/FaqSection'
import OfferGrid from '@/components/offers/OfferGrid'
import { usePublicBrowseData } from '@/hooks/usePublicBrowseData'
import { usePublicSnapshot } from '@/lib/publicSnapshot'
import { sortOffers } from '@/hooks/useOfferFilters'
import { getOfferBanks } from '@/utils/offerMatching'
import { getBenefitValue } from '@/utils/offerDisplay'
import { getOfferStats, listJoin } from '@/utils/offerStats'
import { bankSearchName } from '@/utils/bankNames'
import { getBankTheme } from '@/utils/bankTheme'
import { formatDate } from '@/utils/dateUtils'
import { merchantPages, merchantPath, MIN_MERCHANT_OFFERS } from '@/utils/landingPages'
import { canonicalUrl, monthYear, SITE_URL } from '@/utils/seo'
import type { Offer } from '@/types'

function cardTypeLabel(offer: Offer): string {
  const types = new Set((offer.offer_bank_rules ?? []).map((rule) => rule.card_type ?? 'any'))
  if (types.has('any') || (types.has('credit') && types.has('debit'))) return 'Credit & debit'
  if (types.has('debit')) return 'Debit'
  return 'Credit'
}

/** Every bank's offer at one merchant, compared: "Keells card offers". */
export default function MerchantPage() {
  const { merchantSlug = '' } = useParams<{ merchantSlug: string }>()
  const snapshot = usePublicSnapshot()
  const { offers, loading } = usePublicBrowseData()
  const pages = useMemo(() => merchantPages(offers), [offers])
  const page = pages.find(({ slug }) => slug === merchantSlug)
  const list = useMemo(() => sortOffers(page?.offers ?? [], 'value'), [page])
  const stats = useMemo(() => getOfferStats(list), [list])

  if (!loading && !page) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <MetaTags title="Merchant Not Found" description="This merchant has no live card offers." noIndex />
        <h1 className="text-lg font-bold text-content mb-2">No live offers for this merchant</h1>
        <Link to="/merchants" className="text-sm text-primary underline underline-offset-2">See all merchants</Link>
      </div>
    )
  }

  const name = page?.name ?? 'Merchant'
  const count = list.length
  const month = monthYear(snapshot?.generatedAt ?? new Date())
  const pageCanonical = canonicalUrl(merchantPath(merchantSlug))
  const bankNames = stats.topBanks.map(({ item }) => bankSearchName(item).name)
  const best = list[0]
  const bestBanks = best ? getOfferBanks(best).map((bank) => bankSearchName(bank).name) : []
  const category = stats.topCategories[0]?.item
  const related = category
    ? pages.filter((other) => other.slug !== merchantSlug && other.offers.some((offer) => offer.category?.slug === category.slug)).slice(0, 12)
    : []

  const intro = count
    ? `${count} card ${count === 1 ? 'offer' : 'offers'} at ${name} in ${month}` +
      (bankNames.length ? ` from ${listJoin(bankNames)}` : '') +
      (best?.discount_text ? `. The best is ${best.discount_text} with ${listJoin(bestBanks)} cards` : '') + '.'
    : `There are no live card offers at ${name} right now.`

  const faq = count ? [
    {
      question: `Which bank has the best ${name} card offer?`,
      answer: best ? `${listJoin(bestBanks)}: ${best.discount_text ?? best.title}${best.valid_to ? `, until ${formatDate(best.valid_to)}` : ''}. Compare all ${count} offers in the table above.` : '',
    },
    {
      question: `Which banks have card offers at ${name}?`,
      answer: `${listJoin(stats.topBanks.map(({ item, count: n }) => `${bankSearchName(item).name} (${n})`))} have offers at ${name} in ${month}.`,
    },
    {
      question: `Can I use a debit card for ${name} offers?`,
      answer: `${stats.debitEligible} of the ${count} ${name} offers accept debit cards; ${stats.creditOnly} are for credit cards only.`,
    },
  ] : []

  return (
    <>
      <MetaTags
        title={`${name} Card Offers ${month}${count ? `: ${count} Bank Promotions Compared` : ''}`}
        description={`${intro} See which bank gives the biggest ${name} discount and when each offer ends.`.slice(0, 300)}
        canonical={pageCanonical}
        noIndex={!loading && count < MIN_MERCHANT_OFFERS}
      />
      <BreadcrumbStructuredData items={[
        { name: 'Home', url: SITE_URL },
        { name: 'Merchants', url: canonicalUrl('/merchants') },
        { name, url: pageCanonical },
      ]} />
      <OfferListStructuredData name={`${name} card offers`} url={pageCanonical} offers={list} />

      <div className="browse-shell">
        <Link to="/merchants" className="back-link"><ArrowLeft size={15} aria-hidden="true" /> All merchants</Link>

        <header className="landing-hero">
          <span className="landing-hero-icon bg-amber-100 text-amber-800"><Store size={26} aria-hidden="true" /></span>
          <div>
            <h1>{name} card offers: {month}</h1>
            <p className="landing-hero-intro">{intro}</p>
            {category && (
              <p className="landing-hero-links">
                More <Link to={`/category/${category.slug}`}>{category.name.toLowerCase()} offers</Link>
              </p>
            )}
          </div>
        </header>

        {count > 0 && (
          <section className="bank-section" aria-labelledby="compare">
            <h2 id="compare">Which bank gives the best {name} offer?</h2>
            <div className="merchant-compare-wrap">
              <table className="merchant-compare">
                <thead>
                  <tr><th scope="col">Bank</th><th scope="col">Offer</th><th scope="col">Cards</th><th scope="col">Ends</th><th scope="col"><span className="sr-only">Details</span></th></tr>
                </thead>
                <tbody>
                  {list.map((offer, index) => (
                    <tr key={offer.id}>
                      <td>
                        {getOfferBanks(offer).map((bank) => (
                          <span key={bank.id} className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold mr-1 ${getBankTheme(bank.slug).badge}`}>
                            {bankSearchName(bank).name}
                          </span>
                        ))}
                      </td>
                      <td>
                        {index === 0 && getBenefitValue(offer) > 0 && <Trophy size={14} aria-label="Best offer" className="inline mr-1 text-amber-600" />}
                        <strong>{offer.discount_text || 'Card offer'}</strong>
                      </td>
                      <td>{cardTypeLabel(offer)}</td>
                      <td>{offer.valid_to ? formatDate(offer.valid_to) : 'Not stated'}</td>
                      <td><Link to={`/offer/${offer.slug}`} className="section-link">Details <ArrowRight size={14} aria-hidden="true" /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="bank-section" aria-labelledby="all-offers-heading">
          <h2 id="all-offers-heading">All {name} offers</h2>
          <OfferGrid offers={list} loading={loading} showCount={false} compact />
        </section>

        {related.length > 0 && (
          <section className="bank-section" aria-labelledby="related">
            <h2 id="related">Similar places with card offers</h2>
            <ul className="bank-merchants">
              {related.map((other) => (
                <li key={other.slug}>
                  <Link to={merchantPath(other.slug)}>
                    <span>{other.name}</span>
                    <small>{other.offers.length} offers</small>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <FaqSection title={`${name} card offers: common questions`} items={faq} />
      </div>
    </>
  )
}
