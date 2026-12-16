import type { Bank } from '@/types'

/**
 * The names people type into Google for each bank ("amana bank card offers",
 * "hnb card offers"), which are often neither the legal name ("Amana Bank PLC")
 * nor our short label ("Amana"). `also` is the other common name, shown once
 * next to the main one so both searches match.
 */
const SEARCH_NAMES: Record<string, { name: string; also?: string }> = {
  'amana-bank': { name: 'Amana Bank' },
  boc: { name: 'BOC', also: 'Bank of Ceylon' },
  'commercial-bank': { name: 'Commercial Bank', also: 'ComBank' },
  'dfcc-bank': { name: 'DFCC Bank' },
  hnb: { name: 'HNB', also: 'Hatton National Bank' },
  'nations-trust-bank': { name: 'NTB', also: 'Nations Trust Bank' },
  'ndb-bank': { name: 'NDB Bank' },
  'peoples-bank': { name: "People's Bank" },
  'sampath-bank': { name: 'Sampath Bank' },
  'seylan-bank': { name: 'Seylan Bank' },
  'standard-chartered': { name: 'Standard Chartered' },
  'union-bank': { name: 'Union Bank', also: 'Union Bank of Colombo' },
}

export function bankSearchName(bank: Pick<Bank, 'slug' | 'name'>): { name: string; also?: string } {
  return SEARCH_NAMES[bank.slug] ?? { name: bank.name.replace(/\s+PLC$/i, '') }
}

/** "HNB (Hatton National Bank)" or "Amana Bank". */
export function bankFullLabel(bank: Pick<Bank, 'slug' | 'name'>): string {
  const { name, also } = bankSearchName(bank)
  return also ? `${name} (${also})` : name
}
