import { useMemo } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, CalendarClock, CalendarPlus, ExternalLink, Flame, Hourglass, Sparkles } from 'lucide-react'
import MetaTags from '@/components/seo/MetaTags'
import { BreadcrumbStructuredData, OfferListStructuredData } from '@/components/seo/StructuredData'
import FaqSection from '@/components/seo/FaqSection'
import OfferBrowser from '@/components/offers/OfferBrowser'
import OfferRail from '@/components/offers/OfferRail'
import BankNav from '@/components/offers/BankNav'
import { usePublicBrowseData } from '@/hooks/usePublicBrowseData'
import { usePublicSnapshot } from '@/lib/publicSnapshot'
import { isEndingSoon, sortOffers } from '@/hooks/useOfferFilters'
import { isOfferMatchingBankSlug } from '@/utils/offerMatching'
import { getBenefitValue, getOfferDisplay } from '@/utils/offerDisplay'
import { getOfferStats, listJoin } from '@/utils/offerStats'
import { bankFullLabel, bankSearchName } from '@/utils/bankNames'
import { getCategoryMeta } from '@/utils/categoryMeta'
import { formatNetworkName } from '@/utils/normalization'
import { isUpcoming } from '@/utils/dateUtils'
import { canonicalUrl, monthYear, SITE_URL } from '@/utils/seo'
import { getBankTheme } from '@/utils/bankTheme'
import { bankCategoryPages, bankCategoryPath, merchantPageFor, merchantPages, merchantPath } from '@/utils/landingPages'
import type { Offer } from '@/types'

/** One paragraph about each bank's card programme. Natural language, no stuffing. */
const BANK_SEO_COPY: Record<string, string> = {
  'commercial-bank':
    'Commercial Bank of Ceylon (ComBank) runs credit and debit card promotions across dining, travel, supermarkets and online shopping, often with 0% installment plans at electronics and furniture stores.',
  hnb:
    'Hatton National Bank (HNB) has one of the largest card offer programmes in Sri Lanka, with hotel and travel deals, dining discounts and installment plans for its credit and debit cards.',
  'sampath-bank':
    'Sampath Bank card promotions cover hotels, restaurants, supermarkets and healthcare, with separate offers for Visa, Mastercard and premium cardholders.',
  boc:
    'Bank of Ceylon (BOC) card promotions include cashback, installment plans and discounts at fuel stations, supermarkets, hotels and retailers across Sri Lanka.',
  'peoples-bank':
    "People's Bank credit and debit card offers give savings at hotels, restaurants, supermarkets and online stores, with most promotions open to both credit and debit cards.",
  'amana-bank':
    'Amana Bank card offers are mostly for its Visa debit cards, with discounts at hotels, restaurants, fashion stores and hospitals across Sri Lanka.',
  'seylan-bank':
    'Seylan Bank card promotions focus on hotel stays, dining and lifestyle, with discounts that usually apply to both Seylan credit and debit cards.',
  'nations-trust-bank':
    'Nations Trust Bank (NTB) offers include American Express and Mastercard promotions at hotels, restaurants and retailers, plus installment plans.',
  'ndb-bank':
    'NDB Bank card offers cover dining, supermarkets, fashion and installment plans for NDB credit and debit cardholders.',
  'dfcc-bank':
    'DFCC Bank card promotions include dining, hotel and shopping discounts for DFCC credit and debit cardholders.',
}

const NEW_DAYS = 7

export default function BankPage() {
  const { bankSlug = '' } = useParams<{ bankSlug: string }>()
  const snapshot = usePublicSnapshot()
  const { offers, banks, categories, loading, error, reload } = usePublicBrowseData()
  const bank = banks.find(({ slug }) => slug === bankSlug)
  const bankOffers = useMemo(
    () => offers.filter((offer) => isOfferMatchingBankSlug(offer, bankSlug)),
    [offers, bankSlug],
  )
  const stats = useMemo(() => getOfferStats(bankOffers), [bankOffers])
  const landing = useMemo(() => ({
    categories: new Set(bankCategoryPages(offers).filter(({ bank: b }) => b.slug === bankSlug).map(({ category: c }) => c.slug)),
    merchants: merchantPages(offers),
  }), [offers, bankSlug])
  const allStats = useMemo(() => getOfferStats(offers), [offers])
  const bankCounts = Object.fromEntries(allStats.topBanks.map(({ item, count }) => [item.slug, count]))

  // Dates relative to the snapshot, so the prerendered HTML and the browser agree.
  const reference = Date.parse(snapshot?.generatedAt ?? '') || Date.now()
  const sections = useMemo(() => {
    const biggest = sortOffers(bankOffers.filter((offer) => getBenefitValue(offer) >= 10), 'value')
    const fresh = sortOffers(bankOffers.filter((offer) => {
      const published = offer.published_at ? Date.parse(offer.published_at) : 0
      return published && reference - published <= NEW_DAYS * 86400000
    }), 'newest')
    const ending = sortOffers(bankOffers.filter(isEndingSoon), 'ending')
    const upcoming = bankOffers.filter(isUpcoming).sort((a, b) => (a.valid_from ?? '').localeCompare(b.valid_from ?? ''))
    return { biggest, fresh, ending, upcoming, cards: cardBreakdown(bankOffers, bankSlug), merchants: topMerchants(biggest.length ? biggest : bankOffers) }
  }, [bankOffers, bankSlug, reference])

  if (!loading && !bank) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <MetaTags title="Bank Not Found" description="This bank page could not be found." noIndex />
        <h1 className="text-lg font-bold text-content mb-2">Bank not found</h1>
        <Link to="/" className="text-sm text-primary underline underline-offset-2">Browse all promotions</Link>
      </div>
    )
  }

  const { name, also } = bank ? bankSearchName(bank) : { name: 'Bank', also: undefined }
  const fullLabel = bank ? bankFullLabel(bank) : 'Bank'
  const count = bankOffers.length
  const month = monthYear(snapshot?.generatedAt ?? new Date())
  const theme = getBankTheme(bankSlug)
  const base = `/bank/${bankSlug}`
  const pageCanonical = canonicalUrl(base)
  const topCategories = stats.topCategories
  const topSaving = sections.biggest[0] ? getBenefitValue(sections.biggest[0]) : 0
  const seoCopy =
    BANK_SEO_COPY[bankSlug] ??
    `${fullLabel} runs credit and debit card promotions in Sri Lanka across dining, shopping, travel and supermarkets.`
  const intro = count
    ? `Every ${name} card offer running in ${month}: ${count} ${count === 1 ? 'promotion' : 'promotions'}` +
      (topCategories.length ? ` across ${topCategories.length} ${topCategories.length === 1 ? 'category' : 'categories'}` : '') +
      `, each with its discount, eligible cards and end date. Updated daily from ${name}'s own offer pages.`
    : `There are no live ${name} card offers right now. New promotions appear here as soon as ${name} publishes them.`
  const description = count
    ? (`${count} ${fullLabel} credit and debit card offers for ${month}` +
      (topSaving ? `, up to ${topSaving}% off` : '') +
      (topCategories.length ? `: ${listJoin(topCategories.slice(0, 4).map(({ item }) => item.name.toLowerCase()))}` : '') +
      '. Updated daily with end dates and eligible cards.').slice(0, 300)
    : seoCopy
  const otherBanks = allStats.topBanks.filter(({ item }) => item.slug !== bankSlug)

  const faq = count ? [
    {
      question: `What ${name} card offers are available right now?`,
      answer: `${name} has ${count} live card promotions in ${month}` +
        (topCategories.length ? `, mostly ${listJoin(topCategories.slice(0, 3).map(({ item, count: n }) => `${item.name.toLowerCase()} (${n})`))}` : '') +
        (stats.installmentCount ? `, plus ${stats.installmentCount} installment plans` : '') + '.',
    },
    ...(topSaving ? [{
      question: `What is the biggest ${name} card discount?`,
      answer: `The biggest current ${name} offer is ${topSaving}% at ${listJoin(sections.biggest.filter((o) => getBenefitValue(o) === topSaving).slice(0, 3).map((o) => getOfferDisplay(o).headline))}. ` +
        `${sections.biggest.length} ${name} offers give 10% or more.`,
    }] : []),
    {
      question: `Can I use ${name} debit cards for these offers?`,
      answer: `${stats.debitEligible} of ${name}'s ${count} current offers are open to debit cardholders and ${stats.creditOnly} are for credit cards only. ` +
        'Use the card type filter to see only the ones your card qualifies for.',
    },
    {
      question: `Which ${name} offers end soon?`,
      answer: sections.ending.length
        ? `${sections.ending.length} ${name} ${sections.ending.length === 1 ? 'offer ends' : 'offers end'} within the next 7 days, including ${listJoin(sections.ending.slice(0, 3).map((o) => getOfferDisplay(o).headline))}.`
        : `No ${name} offers end in the next 7 days.`,
    },
    {
      question: `How do I claim a discount with my ${name} card?`,
      answer: `Pay with an eligible ${name} card at the merchant during the offer period. Some offers need advance booking, a promo code or a minimum spend, so open the offer and check its terms with ${name} before you pay.`,
    },
    {
      question: `How often are ${name} offers updated?`,
      answer: `CardPromo LK checks ${name}'s offer pages every day. New offers are added and expired ones removed automatically, so this page always lists what is running now.`,
    },
  ] : []

  return (
    <>
      <MetaTags
        title={count
          ? `${name} Card Offers ${month}: ${count} Credit & Debit Card Promotions`
          : `${name} Credit & Debit Card Offers in Sri Lanka`}
        description={description}
        canonical={pageCanonical}
        noIndex={!loading && count === 0}
      />
      <BreadcrumbStructuredData
        items={[
          { name: 'Home', url: SITE_URL },
          { name: `${name} card offers`, url: pageCanonical },
        ]}
      />
      <OfferListStructuredData name={`${name} card offers`} url={pageCanonical} offers={bankOffers} />

      <div className="browse-shell">
        <Link to="/" className="back-link"><ArrowLeft size={15} aria-hidden="true" /> All promotions</Link>

        <header className={`landing-hero ${theme.tileBg}`}>
          <span className={`landing-hero-icon ${theme.stripe} text-white`}><Building2 size={26} aria-hidden="true" /></span>
          <div className={theme.tileText}>
            <h1>{name} card offers: {month}</h1>
            {also && <p className="landing-hero-meta">{also} credit &amp; debit card promotions</p>}
            <p className="landing-hero-intro">{intro}</p>
            {count > 0 && (
              <dl className="bank-glance">
                <div><dt>Live offers</dt><dd>{count}</dd></div>
                <div><dt>Categories</dt><dd>{topCategories.length}</dd></div>
                {topSaving > 0 && <div><dt>Top saving</dt><dd>{topSaving}%</dd></div>}
                <div><dt>New this week</dt><dd>{sections.fresh.length}</dd></div>
                <div><dt>Ending in 7 days</dt><dd>{sections.ending.length}</dd></div>
                {sections.upcoming.length > 0 && <div><dt>Starting soon</dt><dd>{sections.upcoming.length}</dd></div>}
              </dl>
            )}
            {bank?.website_url && (
              <p className="landing-hero-links">
                <a href={bank.website_url} target="_blank" rel="noopener noreferrer nofollow">
                  {bank.name} website <ExternalLink size={13} aria-hidden="true" className="inline" />
                </a>
              </p>
            )}
          </div>
        </header>

        <div className="mb-5">
          <BankNav banks={banks.filter((item) => bankCounts[item.slug])} variant="pills" activeSlug={bankSlug} />
        </div>

        {topCategories.length > 1 && (
          <section className="bank-section" aria-labelledby="by-category">
            <h2 id="by-category">{name} offers by category</h2>
            <ul className="bank-tiles">
              {topCategories.map(({ item, count: n }) => {
                const { icon: Icon, iconColor } = getCategoryMeta(item.slug)
                return (
                  <li key={item.slug}>
                    <Link
                      to={landing.categories.has(item.slug) ? bankCategoryPath(bankSlug, item.slug) : `${base}?category=${item.slug}#all-offers`}
                      onClick={landing.categories.has(item.slug) ? undefined : scrollToOffers}
                    >
                      <span className={`bank-tile-icon ${iconColor}`}><Icon size={18} aria-hidden="true" /></span>
                      <span>{item.name}<small>{n} {n === 1 ? 'offer' : 'offers'}</small></span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {sections.cards.length > 1 && (
          <section className="bank-section" aria-labelledby="by-card">
            <h2 id="by-card">{name} offers by card</h2>
            <ul className="bank-tiles">
              {sections.cards.map(({ label, query, count: n }) => (
                <li key={query}>
                  <Link to={`${base}?${query}#all-offers`} onClick={scrollToOffers}>
                    <span>{name} {label}<small>{n} {n === 1 ? 'offer' : 'offers'}</small></span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <OfferRail
          id="biggest"
          title={<><Flame size={22} aria-hidden="true" className="text-red-600" /> Biggest {name} discounts</>}
          offers={sections.biggest}
          viewAll={{ href: `${base}?sort=value#all-offers`, label: 'All by saving' }}
        />
        <OfferRail
          id="new-this-week"
          title={<><Sparkles size={22} aria-hidden="true" className="text-amber-500" /> New {name} offers this week</>}
          offers={sections.fresh}
          viewAll={{ href: `${base}?sort=newest#all-offers`, label: 'Newest first' }}
        />
        <OfferRail
          id="ending-soon"
          title={<><Hourglass size={22} aria-hidden="true" className="text-amber-600" /> {name} offers ending in 7 days</>}
          offers={sections.ending}
          viewAll={{ href: `${base}?ending=true#all-offers`, label: `See all ${sections.ending.length}` }}
        />

        <OfferRail
          id="starting-soon"
          title={<><CalendarPlus size={22} aria-hidden="true" className="text-sky-700" /> Coming up: {name} offers starting soon</>}
          offers={sections.upcoming}
        />

        <section id="all-offers" className="bank-section scroll-mt-24" aria-labelledby="all-offers-heading">
          <h2 id="all-offers-heading">All {count} {name} card offers</h2>
          <OfferBrowser
            offers={offers}
            banks={banks}
            categories={categories}
            loading={loading}
            error={error}
            reload={() => void reload()}
            lockedBank={bankSlug}
          />
        </section>

        {sections.merchants.length > 3 && (
          <section className="bank-section" aria-labelledby="top-merchants">
            <h2 id="top-merchants">Top merchants with {name} offers</h2>
            <ul className="bank-merchants">
              {sections.merchants.map(({ name: merchant, offer, benefit }) => {
                const page = merchantPageFor(offer, landing.merchants)
                return (
                <li key={offer.id}>
                  <Link to={page ? merchantPath(page.slug) : `/offer/${offer.slug}`}>
                    <span>{merchant}</span>
                    <small>{offer.discount_text || benefit}</small>
                  </Link>
                </li>
                )
              })}
            </ul>
          </section>
        )}

        <section className="seo-copy" aria-labelledby="about-bank">
          <h2 id="about-bank">About {fullLabel} card offers</h2>
          <p>{seoCopy}</p>
          {count > 0 && (
            <p>
              Right now {name} has {count} live offers
              {topCategories.length > 0 && <>, led by {listJoin(topCategories.slice(0, 3).map(({ item, count: n }) => `${item.name.toLowerCase()} (${n})`))}</>}
              . {stats.debitEligible} work with debit cards
              {stats.installmentCount > 0 && <> and {stats.installmentCount} are 0% installment plans</>}
              . Compare them with offers from{' '}
              {otherBanks.slice(0, 4).map(({ item }, index, list) => (
                <span key={item.slug}>
                  <Link to={`/bank/${item.slug}`}>{bankSearchName(item).name}</Link>
                  {index < list.length - 2 ? ', ' : index === list.length - 2 ? ' and ' : ''}
                </span>
              ))}
              , or browse <Link to="/travel">hotel offers by destination</Link>.
            </p>
          )}
        </section>

        {otherBanks.length > 0 && (
          <section className="bank-section" aria-labelledby="other-banks">
            <h2 id="other-banks">Card offers from other banks</h2>
            <ul className="bank-tiles">
              {otherBanks.map(({ item, count: n }) => (
                <li key={item.slug}>
                  <Link to={`/bank/${item.slug}`}>
                    <span>{bankSearchName(item).name}<small>{n} offers</small></span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {topCategories.length > 0 && (
          <p className="bank-related">
            <CalendarClock size={15} aria-hidden="true" /> Every bank&rsquo;s offers in one place:{' '}
            {topCategories.slice(0, 6).map(({ item }, index) => (
              <span key={item.slug}>{index > 0 && ' · '}<Link to={`/category/${item.slug}`}>{item.name} offers</Link></span>
            ))}
          </p>
        )}

        <FaqSection title={`${name} card offers: common questions`} items={faq} />
      </div>
    </>
  )
}

/** Let the filter apply, then bring the full list into view. */
function scrollToOffers() {
  setTimeout(() => document.getElementById('all-offers')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
}

/** Offers per card type and network, from this bank's eligibility rules. */
function cardBreakdown(offers: Offer[], bankSlug: string) {
  const count = (test: (rule: { card_type: string | null; network: string | null }) => boolean) =>
    offers.filter((offer) => (offer.offer_bank_rules ?? [])
      .filter((rule) => rule.bank?.slug === bankSlug || !rule.bank)
      .some((rule) => test(rule))).length
  const rows = [
    { label: 'credit cards', query: 'card=credit', count: count((r) => r.card_type === 'credit' || !r.card_type) },
    { label: 'debit cards', query: 'card=debit', count: count((r) => r.card_type === 'debit' || !r.card_type) },
    ...(['visa', 'mastercard', 'amex'] as const).map((network) => ({
      label: `${formatNetworkName(network)} cards`,
      query: `network=${network}`,
      count: count((r) => r.network === network),
    })),
  ]
  return rows.filter(({ count: n }) => n > 0)
}

/** One entry per merchant, best offer first. */
function topMerchants(offers: Offer[]) {
  const seen = new Set<string>()
  const out: { name: string; offer: Offer; benefit: string }[] = []
  for (const offer of sortOffers(offers, 'value')) {
    const name = getOfferDisplay(offer).headline
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name, offer, benefit: 'Card offer' })
    if (out.length >= 16) break
  }
  return out
}
