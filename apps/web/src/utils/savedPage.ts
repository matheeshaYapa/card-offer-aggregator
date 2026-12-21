/**
 * Why a saved page can't be imported, or null when it looks usable.
 * Catches the two usual mistakes: saving the bank's security-check page,
 * and saving before the offers had loaded.
 */
export function savedPageProblem(html: string): string | null {
  const lower = html.toLowerCase()
  // Firewalls add their script to real pages too, so their markers only
  // count when the page shows no offers (no percentages at all).
  const challenge =
    lower.includes('additional security check is required') ||
    ((lower.includes('_incapsula_resource') || lower.includes('hcaptcha')) && !/\d\s*%/.test(html))
  if (challenge) {
    return 'This is the bank’s security-check page, not its offers. Pass the check in your browser, wait until the offers show, then save the page again.'
  }
  if (html.length < 2_000) return 'This file is almost empty. Save the page after the offers have loaded.'
  if (!/<html|<body|<div/i.test(html)) return 'This doesn’t look like a saved web page (.html).'
  return null
}
