import { useState, useEffect, useMemo } from 'react'
import { useParams, Link, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  Calendar,
  Building2,
  ExternalLink,
  Tag,
  CreditCard,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import MetaTags from '@/components/seo/MetaTags'
import { OfferStructuredData, BreadcrumbStructuredData } from '@/components/seo/StructuredData'
import Badge from '@/components/common/Badge'
import { formatDate, getExpiryLabel, isUpcoming } from '@/utils/dateUtils'
import { formatNetworkName, formatCardTypeName } from '@/utils/normalization'
import { getOfferBySlug } from '@/lib/supabase/queries/offers'
import type { Offer } from '@/types'
import { canonicalUrl, SITE_URL } from '@/utils/seo'
import { getBankTheme } from '@/utils/bankTheme'
import { getOfferDisplay, parseDiscount } from '@/utils/offerDisplay'
import { getOfferBanks } from '@/utils/offerMatching'
import { usePublicSnapshot } from '@/lib/publicSnapshot'
import { usePublicBrowseData } from '@/hooks/usePublicBrowseData'
import OfferCard from '@/components/offers/OfferCard'
import { bankCategoryPages, bankCategoryPath, merchantKey, merchantName, merchantPageFor, merchantPages, merchantPath } from '@/utils/landingPages'
import { bankSearchName } from '@/utils/bankNames'
import { listJoin } from '@/utils/offerStats'

/** A stable number from a string, so each offer page picks its own neighbours. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  return (hash ^ (hash >>> 16)) >>> 0
}

/**
 * Up to `limit` other offers: same merchant first (by id or by name, since
 * scraped offers rarely have a merchant id), then same category and bank, then
 * same category. Offers with no category or merchant are topped up from the
 * same bank in an order shuffled per offer, so these pages do not all show
 * the same six cards.
 */
function relatedOffers(offer: Offer, all: Offer[], limit = 6): Offer[] {
  const bankSlugs = new Set(getOfferBanks(offer).map(({ slug }) => slug))
  const ownMerchant = merchantKey(offer)
  const sameBank = (other: Offer) => getOfferBanks(other).some(({ slug }) => bankSlugs.has(slug))
  const score = (other: Offer) =>
    ((offer.merchant_id && other.merchant_id === offer.merchant_id) || (ownMerchant && merchantKey(other) === ownMerchant) ? 4 : 0) +
    (offer.category && other.category?.slug === offer.category.slug ? 2 : 0) +
    (sameBank(other) ? 1 : 0)
  const others = all.filter((other) => other.id !== offer.id)
  const picked = others
    .map((other) => ({ other, score: score(other) }))
    .filter(({ score }) => score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ other }) => other)
  if (picked.length >= limit) return picked
  const chosen = new Set(picked.map(({ id }) => id))
  const shuffled = others
    .filter((other) => !chosen.has(other.id) && sameBank(other))
    .map((other) => ({ other, key: hashOf(`${offer.id}:${other.id}`) }))
    .sort((a, b) => a.key - b.key)
    .map(({ other }) => other)
  return [...picked, ...shuffled.slice(0, limit - picked.length)]
}

/** A few plain sentences from the offer's own facts, so each page says something specific. */
function offerSummary(
  offer: Offer,
  bankName: string,
  place: string,
  cards: string[],
): string[] {
  const sentences: string[] = []
  const at = place && !offer.title.toLowerCase().includes(place.toLowerCase()) ? ` at ${place}` : ''
  const category = offer.category ? ` in ${offer.category.name.toLowerCase()}` : ''
  // "an HNB", "an NDB", "an Amana Bank"; "a BOC", "a Seylan Bank".
  const firstWord = bankName.split(' ')[0]
  const article = /^[AEIOU]/i.test(firstWord) || (/^[A-Z]{2,}$/.test(firstWord) && /^[FHLMNRSX]/.test(firstWord)) ? 'an' : 'a'
  sentences.push(`“${offer.title}” is ${article} ${bankName} card offer${at}${category}.`)
  if (offer.discount_text) {
    const benefit = offer.discount_text.replace(/[.\s]+$/, '')
    sentences.push(`The benefit is ${/^[A-Z][a-z]/.test(benefit) ? benefit.charAt(0).toLowerCase() + benefit.slice(1) : benefit}.`)
  }
  if (offer.valid_from && offer.valid_to) {
    sentences.push(`It runs from ${formatDate(offer.valid_from)} to ${formatDate(offer.valid_to)}.`)
  } else if (offer.valid_to) {
    sentences.push(`It is valid until ${formatDate(offer.valid_to)}.`)
  } else {
    sentences.push('The bank has not published an end date, so check that it is still running before you pay.')
  }
  sentences.push(
    cards.length
      ? `It applies to ${listJoin(cards)}.`
      : `The bank’s own page lists which ${bankName} cards qualify.`,
  )
  return sentences
}

export default function OfferDetailsPage() {
  const { offerSlug } = useParams<{ offerSlug: string }>()
  const { state } = useLocation()
  const browsePath = typeof state?.browsePath === 'string' && /^\/(?!\/)/.test(state.browsePath) ? state.browsePath : '/'
  // Start from the build-time snapshot (server HTML has the full offer), then
  // confirm against Supabase — that also catches offers that ended since.
  const snapshot = usePublicSnapshot()
  const { offers: allOffers } = usePublicBrowseData()
  const snapshotOffer = snapshot?.offers.find(({ slug }) => slug === offerSlug)
  const [loaded, setLoaded] = useState<{ slug: string | undefined; offer: Offer | null }>()
  const [fetchError, setFetchError] = useState<string | null>(null)
  const offer: Offer | null | undefined =
    loaded && loaded.slug === offerSlug ? loaded.offer : (snapshotOffer ?? undefined)

  useEffect(() => {
    if (!offerSlug) return
    let current = true
    setFetchError(null)
    getOfferBySlug(offerSlug)
      .then((result) => { if (current) setLoaded({ slug: offerSlug, offer: result }) })
      .catch((error) => { if (current) setFetchError(error instanceof Error ? error.message : 'Failed to load') })
    return () => { current = false }
  }, [offerSlug])

  const related = useMemo(() => (offer ? relatedOffers(offer, allOffers) : []), [offer, allOffers])
  const landing = useMemo(() => {
    if (!offer) return []
    const links: { to: string; label: string }[] = []
    const merchant = merchantPageFor(offer, merchantPages(allOffers))
    if (merchant) links.push({ to: merchantPath(merchant.slug), label: `All ${merchant.offers.length} ${merchant.name} offers` })
    const pairs = bankCategoryPages(allOffers)
    for (const bank of getOfferBanks(offer)) {
      const pair = pairs.find((p) => p.bank.slug === bank.slug && p.category.slug === offer.category?.slug)
      if (pair) links.push({ to: bankCategoryPath(bank.slug, pair.category.slug), label: `${bankSearchName(bank).name} ${pair.category.name.toLowerCase()} offers` })
    }
    return links
  }, [offer, allOffers])

  if (offer === undefined && !fetchError) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 flex justify-center">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  const notFound = !offer

  if (notFound || (fetchError && !offer)) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <MetaTags title="Offer Not Found" description="This promotion could not be found." noIndex />
        <h1 className="text-lg font-bold text-content mb-2">Offer not found</h1>
        <p className="text-sm text-muted mb-4">
          {fetchError ?? 'This promotion may have expired or been removed.'}
        </p>
        <Link to="/" className="text-sm text-primary underline underline-offset-2">
          Browse all promotions
        </Link>
      </div>
    )
  }

  // offer is guaranteed non-null here
  const banks = getOfferBanks(offer!)
  const networks = Array.from(new Set(
    (offer!.offer_bank_rules ?? []).map((r) => r.network).filter(Boolean) as string[]
  ))
  const cardTypes = Array.from(new Set(
    (offer!.offer_bank_rules ?? []).map((r) => r.card_type).filter(Boolean) as string[]
  ))
  const explicitCards = Array.from(
    new Map(
      (offer!.offer_cards ?? [])
        .filter((offerCard) => offerCard.card)
        .map((offerCard) => [offerCard.card!.id, offerCard.card!]),
    ).values(),
  )
  const terms = offer!.terms_text ? offer!.terms_text.split('\n').filter(Boolean) : []
  const expiryLabel = getExpiryLabel(offer!)

  const primaryBankName = banks[0]?.short_name ?? banks[0]?.name ?? 'Sri Lanka'
  const headerTheme = getBankTheme(banks[0]?.slug)
  const merchantLabel = offer!.merchant?.name ?? getOfferDisplay(offer!).headline
  const { big: discountBig, small: discountSmall } = parseDiscount(offer!.discount_text)
  const pageCanonical = canonicalUrl(`/offer/${offer!.slug}`)
  const bankName = banks[0] ? bankSearchName(banks[0]).name : 'bank'
  const cardWords = [
    ...cardTypes.map((t) => `${formatCardTypeName(t as 'credit' | 'debit').toLowerCase()} cards`),
    ...networks.map((n) => `${formatNetworkName(n as 'visa' | 'mastercard' | 'amex' | 'other')} cards`),
    ...explicitCards.map((card) => card.name),
  ]
  const summary = offerSummary(offer!, bankName, merchantName(offer!), cardWords)
  const bankOfferCount = banks[0]
    ? allOffers.filter((other) => getOfferBanks(other).some(({ slug }) => slug === banks[0].slug)).length
    : 0
  const metaDescription =
    offer!.description ??
    `${offer!.title}. ${offer!.discount_text ? `Discount: ${offer!.discount_text}. ` : ''}Valid for ${primaryBankName} cardholders in Sri Lanka.`

  return (
    <>
      <MetaTags
        title={`${offer!.title} – ${primaryBankName}`}
        description={metaDescription}
        canonical={pageCanonical}
        ogType="article"
      />
      <OfferStructuredData offer={offer!} />
      <BreadcrumbStructuredData
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Offers', url: `${SITE_URL}/offers` },
          { name: offer!.title, url: pageCanonical },
        ]}
      />

      <div className="max-w-2xl mx-auto px-4 py-6">
        <Link
          to={browsePath}
          className="flex items-center gap-1.5 text-sm text-muted hover:text-content transition-colors mb-5"
        >
          <ArrowLeft size={15} />
          Back to offers
        </Link>

        <div className={`${headerTheme.tileBg} ${headerTheme.tileText} rounded-[18px] p-6 sm:p-8 mb-5`}>
          <div className="flex flex-col sm:flex-row sm:justify-between items-start gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold mb-2">
                {merchantLabel}
              </p>
              <h1 className="text-content font-extrabold text-2xl sm:text-3xl tracking-tight leading-snug [text-wrap:pretty]">
                {offer!.title}
              </h1>
            </div>
            {offer!.discount_text && (
              <div className="sm:max-w-[38%] bg-white/65 rounded-[14px] px-4 py-3">
                <span className="font-black text-[1.45rem] leading-tight block">
                  {discountBig}
                </span>
                {discountSmall && (
                  <span className="text-sm">{discountSmall}</span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-border rounded-2xl divide-y divide-border">
          {offer!.description && (
            <div className="p-4">
              <p className="text-sm text-content leading-relaxed">{offer!.description}</p>
            </div>
          )}

          <section className="p-4" aria-labelledby="about-offer-heading">
            <h2 id="about-offer-heading" className="text-xs font-semibold text-content mb-1.5">About this offer</h2>
            <p className="text-sm text-content leading-relaxed">
              {summary.join(' ')}
              {banks[0] && bankOfferCount > 1 && (
                <>
                  {' '}See all <Link to={`/bank/${banks[0].slug}`} className="text-primary underline underline-offset-2">{bankOfferCount} {bankName} card offers</Link>.
                </>
              )}
            </p>
          </section>

          <div className="p-4 flex flex-wrap gap-4">
            {offer!.category && (
              <div className="flex items-start gap-2">
                <Tag size={14} className="text-muted mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-muted">Category</p>
                  <p className="text-sm font-medium text-content">{offer!.category.name}</p>
                </div>
              </div>
            )}
            <div className="flex items-start gap-2">
              <Calendar size={14} className="text-muted mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-muted">Validity</p>
                <p className="text-sm font-medium text-content">{expiryLabel}</p>
                {offer!.valid_from && isUpcoming(offer!) ? (
                  <p className="text-xs text-sky-700 font-semibold">
                    Not started yet: valid {formatDate(offer!.valid_from)} to {formatDate(offer!.valid_to)}
                  </p>
                ) : offer!.valid_from && (
                  <p className="text-xs text-muted">From {formatDate(offer!.valid_from)}</p>
                )}
              </div>
            </div>
          </div>

          {banks.length > 0 && (
            <div className="p-4">
              <div className="flex items-center gap-1.5 mb-2">
                <Building2 size={13} className="text-muted" />
                <span className="text-xs font-semibold text-content">Eligible Banks</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {banks.map((bank) => {
                  const t = getBankTheme(bank.slug)
                  return (
                    <Link
                      key={bank.id}
                      to={`/bank/${bank.slug}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${t.badge} hover:opacity-80 transition-opacity`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${t.stripe}`} />
                      {bank.name}
                    </Link>
                  )
                })}
              </div>
            </div>
          )}

          {(cardTypes.length > 0 || networks.length > 0 || explicitCards.length > 0) && (
            <div className="p-4">
              <div className="flex items-center gap-1.5 mb-2">
                <CreditCard size={13} className="text-muted" />
                <span className="text-xs font-semibold text-content">Eligible Cards</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {cardTypes.map((t) => (
                  <Badge key={t} variant={t === 'credit' ? 'credit' : 'debit'} size="md">
                    {formatCardTypeName(t as 'credit' | 'debit')}
                  </Badge>
                ))}
                {networks.map((n) => (
                  <Badge key={n} variant={n as 'visa' | 'mastercard' | 'amex'} size="md">
                    {formatNetworkName(n as 'visa' | 'mastercard' | 'amex' | 'other')}
                  </Badge>
                ))}
                {explicitCards.map((card) => (
                  <Badge key={card.id} variant="muted" size="md">
                    {card.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {terms.length > 0 && (
            <div className="p-4">
              <p className="text-xs font-semibold text-content mb-2">Terms &amp; Conditions</p>
              <ul className="space-y-1.5">
                {terms.map((term, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-muted">
                    <CheckCircle2 size={12} className="text-primary mt-0.5 shrink-0" />
                    {term}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {offer!.source_url && /^https?:\/\//i.test(offer!.source_url) && (
            <div className="p-4">
              <a
                href={offer!.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="browse-action"
              >
                <ExternalLink size={15} className="mr-2" aria-hidden="true" />
                View on bank website
              </a>
            </div>
          )}
        </div>

        {landing.length > 0 && (
          <nav className="bank-related mt-6" aria-label="More offers like this">
            {landing.map(({ to, label }, index) => (
              <span key={to}>{index > 0 && ' · '}<Link to={to}>{label}</Link></span>
            ))}
          </nav>
        )}

        {related.length > 0 && (
          <section className="mt-8" aria-labelledby="related-heading">
            <h2 id="related-heading" className="text-lg font-extrabold tracking-tight mb-3">
              {offer!.category ? `Similar offers in ${offer!.category.name.toLowerCase()}` : `More ${bankName} card offers`}
            </h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {related.map((item) => <li key={item.id}><OfferCard offer={item} /></li>)}
            </ul>
          </section>
        )}

        <div className="mt-4 flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl">
          <AlertCircle size={13} className="text-amber-600 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-800 leading-relaxed">
            Promotion information is collected from public sources and may change without notice.
            Please verify the final offer details with the relevant bank or merchant before making a purchase.
          </p>
        </div>
      </div>
    </>
  )
}
