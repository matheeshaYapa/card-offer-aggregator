/**
 * Landing pages built from the offer list: one per bank + category pair
 * ("Amana Bank travel offers") and one per merchant with offers from several
 * places ("Keells card offers"). Each matches a phrase people search for.
 *
 * Pages need enough offers to be useful on their own, so thin pairs and
 * one-offer merchants get no page (the offer page already covers those).
 * Kept free of React so the prerender and sitemap scripts can use it.
 */
import type { Bank, Category, Offer } from '@/types'
import { getOfferBanks } from './offerMatching'
import { getOfferDisplay } from './offerDisplay'
import { slugify } from './slugUtils'

export const MIN_BANK_CATEGORY_OFFERS = 3
export const MIN_MERCHANT_OFFERS = 2

// ── Bank + category ─────────────────────────────────────────────────────────

export interface BankCategoryPage {
  bank: Bank
  category: Category
  offers: Offer[]
}

/** Every bank + category pair with enough offers for its own page. */
export function bankCategoryPages(offers: Offer[]): BankCategoryPage[] {
  const pages = new Map<string, BankCategoryPage>()
  for (const offer of offers) {
    if (!offer.category) continue
    for (const bank of getOfferBanks(offer)) {
      const key = `${bank.slug}/${offer.category.slug}`
      const page = pages.get(key) ?? { bank, category: offer.category, offers: [] }
      page.offers.push(offer)
      pages.set(key, page)
    }
  }
  return [...pages.values()]
    .filter(({ offers: list }) => list.length >= MIN_BANK_CATEGORY_OFFERS)
    .sort((a, b) => b.offers.length - a.offers.length)
}

export function bankCategoryPath(bankSlug: string, categorySlug: string): string {
  return `/bank/${bankSlug}/${categorySlug}`
}

// ── Merchants ───────────────────────────────────────────────────────────────

export interface MerchantPage {
  slug: string
  name: string
  offers: Offer[]
}

/**
 * The merchant's name without what banks add around it: branch or town after
 * " - " or ",", notes in brackets ("(Every Friday)", "(Bentota)"), company
 * suffixes, "with ComBank Credit Cards", and web addresses ("www.singer.lk").
 */
export function merchantName(offer: Offer): string {
  const name = getOfferDisplay(offer).headline
    .replace(/\s+with\s+.*\bcards?\b.*$/i, '')
    .replace(/\((?:pvt|private)\)\s*(?:ltd|limited)\.?|\b(?:pvt|private)\.?\s*(?:ltd|limited)\b\.?|\s+(?:plc|ltd\.?|limited)$/gi, '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+[-–|]\s+.*$/, '')
    .replace(/,.*$/, '')
    .replace(/^(?:https?:\/\/)?www\./i, '')
    .replace(/\.(?:lk|com)(?:\/.*)?$/i, (tld, index, whole) => (whole.slice(0, index).includes(' ') ? tld : ''))
    .trim()
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : ''
}

/** The same merchant however banks spell it: "Trio Lodge - Habarana", "TRIO LODGE" → "trio lodge". */
export function merchantKey(offer: Offer): string {
  return merchantName(offer)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Merchants with enough offers for their own page, most offers first. */
export function merchantPages(offers: Offer[]): MerchantPage[] {
  const groups = new Map<string, { names: Map<string, number>; offers: Offer[] }>()
  for (const offer of offers) {
    const key = merchantKey(offer)
    if (key.length < 3) continue
    const group = groups.get(key) ?? { names: new Map<string, number>(), offers: [] as Offer[] }
    const name = merchantName(offer)
    group.names.set(name, (group.names.get(name) ?? 0) + 1)
    group.offers.push(offer)
    groups.set(key, group)
  }
  const pages: MerchantPage[] = []
  const usedSlugs = new Set<string>()
  for (const [key, group] of groups) {
    if (group.offers.length < MIN_MERCHANT_OFFERS) continue
    const slug = slugify(key).slice(0, 70).replace(/-+$/, '')
    if (!slug || usedSlugs.has(slug)) continue
    usedSlugs.add(slug)
    // The spelling used most often, preferring one that isn't all capitals.
    const name = [...group.names.entries()]
      .sort((a, b) => Number(a[0] === a[0].toUpperCase()) - Number(b[0] === b[0].toUpperCase()) || b[1] - a[1])[0][0]
    pages.push({ slug, name, offers: group.offers })
  }
  return pages.sort((a, b) => b.offers.length - a.offers.length || a.name.localeCompare(b.name))
}

export function merchantPath(slug: string): string {
  return `/merchant/${slug}`
}

/** The merchant page an offer belongs to, if it has one. */
export function merchantPageFor(offer: Offer, pages: MerchantPage[]): MerchantPage | undefined {
  const slug = slugify(merchantKey(offer)).slice(0, 70).replace(/-+$/, '')
  return pages.find((page) => page.slug === slug)
}

/** Every landing page path, for prerender and the sitemap. */
export function landingPaths(offers: Offer[]): string[] {
  const merchants = merchantPages(offers)
  return [
    ...bankCategoryPages(offers).map(({ bank, category }) => bankCategoryPath(bank.slug, category.slug)),
    ...(merchants.length ? ['/merchants'] : []),
    ...merchants.map(({ slug }) => merchantPath(slug)),
  ]
}
