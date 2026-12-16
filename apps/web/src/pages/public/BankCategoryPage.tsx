import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Flame } from 'lucide-react'
import MetaTags from '@/components/seo/MetaTags'
import { BreadcrumbStructuredData, OfferListStructuredData } from '@/components/seo/StructuredData'
import FaqSection from '@/components/seo/FaqSection'
import OfferBrowser from '@/components/offers/OfferBrowser'
import OfferRail from '@/components/offers/OfferRail'
import { usePublicBrowseData } from '@/hooks/usePublicBrowseData'
import { usePublicSnapshot } from '@/lib/publicSnapshot'
import { isEndingSoon, sortOffers } from '@/hooks/useOfferFilters'
import { getBenefitValue, getOfferDisplay } from '@/utils/offerDisplay'
import { getOfferStats, listJoin } from '@/utils/offerStats'
import { bankSearchName } from '@/utils/bankNames'
import { getCategoryMeta } from '@/utils/categoryMeta'
import { bankCategoryPages, bankCategoryPath, MIN_BANK_CATEGORY_OFFERS } from '@/utils/landingPages'
import { canonicalUrl, monthYear, SITE_URL } from '@/utils/seo'
import { getBankTheme } from '@/utils/bankTheme'

/** One bank's offers in one category: "Amana Bank travel offers". */
export default function BankCategoryPage() {
  const { bankSlug = '', categorySlug = '' } = useParams<{ bankSlug: string; categorySlug: string }>()
  const snapshot = usePublicSnapshot()
  const { offers, banks, categories, loading, error, reload } = usePublicBrowseData()
  const pages = useMemo(() => bankCategoryPages(offers), [offers])
  const page = pages.find(({ bank, category }) => bank.slug === bankSlug && category.slug === categorySlug)
  const bank = page?.bank ?? banks.find(({ slug }) => slug === bankSlug)
  const category = page?.category ?? categories.find(({ slug }) => slug === categorySlug)
  const list = useMemo(() => page?.offers ?? [], [page])
  const stats = useMemo(() => getOfferStats(list), [list])
  const biggest = useMemo(() => sortOffers(list.filter((offer) => getBenefitValue(offer) >= 10), 'value'), [list])

  if (!loading && (!bank || !category)) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <MetaTags title="Page Not Found" description="This page could not be found." noIndex />
        <h1 className="text-lg font-bold text-content mb-2">Page not found</h1>
        <Link to="/" className="text-sm text-primary underline underline-offset-2">Browse all promotions</Link>
      </div>
    )
  }

  const name = bank ? bankSearchName(bank).name : 'Bank'
  const catName = category?.name ?? 'Category'
  const lower = catName.toLowerCase()
  const count = list.length
  const month = monthYear(snapshot?.generatedAt ?? new Date())
  const path = bankCategoryPath(bankSlug, categorySlug)
  const pageCanonical = canonicalUrl(path)
  const theme = getBankTheme(bankSlug)
  const { icon: Icon } = getCategoryMeta(categorySlug)
  const topSaving = biggest[0] ? getBenefitValue(biggest[0]) : 0
  const ending = list.filter(isEndingSoon).length
  const sameCategory = pages.filter(({ bank: b, category: c }) => c.slug === categorySlug && b.slug !== bankSlug)
  const sameBank = pages.filter(({ bank: b, category: c }) => b.slug === bankSlug && c.slug !== categorySlug)
  const merchants = listJoin(sortOffers(list, 'value').slice(0, 4).map((offer) => getOfferDisplay(offer).headline))

  const intro = count
    ? `${count} ${name} ${lower} ${count === 1 ? 'offer' : 'offers'} running in ${month}` +
      (topSaving ? `, up to ${topSaving}% off` : '') +
      (merchants ? `, at places like ${merchants}` : '') + '. Updated daily with end dates and eligible cards.'
    : `There are no live ${name} ${lower} offers right now.`

  const faq = count ? [
    {
      question: `What ${lower} offers does ${name} have right now?`,
      answer: `${name} has ${count} ${lower} card offers in ${month}, including ${merchants}.`,
    },
    ...(topSaving ? [{
      question: `What is the best ${name} ${lower} discount?`,
      answer: `The biggest is ${topSaving}% at ${getOfferDisplay(biggest[0]).headline}. ${biggest.length} ${name} ${lower} offers give 10% or more.`,
    }] : []),
    {
      question: `Do ${name} ${lower} offers work with debit cards?`,
      answer: `${stats.debitEligible} of the ${count} offers are open to ${name} debit cards and ${stats.creditOnly} are for credit cards only. Filter by card type below to see yours.`,
    },
    ...(sameCategory.length ? [{
      question: `Which other banks have ${lower} card offers?`,
      answer: `${listJoin(sameCategory.slice(0, 5).map(({ bank: b, offers: o }) => `${bankSearchName(b).name} (${o.length})`))} also have ${lower} offers this month.`,
    }] : []),
  ] : []

  return (
    <>
      <MetaTags
        title={`${name} ${catName} Offers ${month}${count ? `: ${count} Card Promotions` : ''}`}
        description={`${count} ${name} ${lower} card offers for ${month}${topSaving ? `, up to ${topSaving}% off` : ''}${merchants ? `: ${merchants}` : ''}. Compare with other banks and see end dates.`.slice(0, 300)}
        canonical={pageCanonical}
        noIndex={!loading && count < MIN_BANK_CATEGORY_OFFERS}
      />
      <BreadcrumbStructuredData items={[
        { name: 'Home', url: SITE_URL },
        { name: `${name} card offers`, url: canonicalUrl(`/bank/${bankSlug}`) },
        { name: `${catName} offers`, url: pageCanonical },
      ]} />
      <OfferListStructuredData name={`${name} ${lower} card offers`} url={pageCanonical} offers={list} />

      <div className="browse-shell">
        <Link to={`/bank/${bankSlug}`} className="back-link"><ArrowLeft size={15} aria-hidden="true" /> All {name} offers</Link>

        <header className={`landing-hero ${theme.tileBg}`}>
          <span className={`landing-hero-icon ${theme.stripe} text-white`}><Icon size={26} aria-hidden="true" /></span>
          <div className={theme.tileText}>
            <h1>{name} {lower} offers: {month}</h1>
            <p className="landing-hero-intro">{intro}</p>
            {count > 0 && (
              <dl className="bank-glance">
                <div><dt>Live offers</dt><dd>{count}</dd></div>
                {topSaving > 0 && <div><dt>Top saving</dt><dd>{topSaving}%</dd></div>}
                <div><dt>Debit card offers</dt><dd>{stats.debitEligible}</dd></div>
                <div><dt>Ending in 7 days</dt><dd>{ending}</dd></div>
              </dl>
            )}
          </div>
        </header>

        <OfferRail
          id="biggest"
          title={<><Flame size={22} aria-hidden="true" className="text-red-600" /> Biggest {name} {lower} discounts</>}
          offers={biggest}
        />

        <section id="all-offers" className="bank-section" aria-labelledby="all-offers-heading">
          <h2 id="all-offers-heading">All {count} {name} {lower} offers</h2>
          <OfferBrowser
            offers={offers}
            banks={banks}
            categories={categories}
            loading={loading}
            error={error}
            reload={() => void reload()}
            lockedBank={bankSlug}
            lockedCategory={categorySlug}
          />
        </section>

        {sameCategory.length > 0 && (
          <section className="bank-section" aria-labelledby="other-banks">
            <h2 id="other-banks">{catName} offers from other banks</h2>
            <ul className="bank-tiles">
              {sameCategory.map(({ bank: b, offers: o }) => (
                <li key={b.slug}>
                  <Link to={bankCategoryPath(b.slug, categorySlug)}>
                    <span>{bankSearchName(b).name} {lower} offers<small>{o.length} offers</small></span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </li>
              ))}
              <li>
                <Link to={`/category/${categorySlug}`}>
                  <span>All banks<small>Every {lower} offer</small></span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </li>
            </ul>
          </section>
        )}

        {sameBank.length > 0 && (
          <section className="bank-section" aria-labelledby="more-from-bank">
            <h2 id="more-from-bank">More {name} offers</h2>
            <ul className="bank-tiles">
              {sameBank.map(({ category: c, offers: o }) => {
                const { icon: CatIcon, iconColor } = getCategoryMeta(c.slug)
                return (
                  <li key={c.slug}>
                    <Link to={bankCategoryPath(bankSlug, c.slug)}>
                      <span className={`bank-tile-icon ${iconColor}`}><CatIcon size={18} aria-hidden="true" /></span>
                      <span>{c.name}<small>{o.length} offers</small></span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <FaqSection title={`${name} ${lower} offers: common questions`} items={faq} />
      </div>
    </>
  )
}
