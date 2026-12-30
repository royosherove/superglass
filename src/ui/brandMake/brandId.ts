/** The most letters of an id that is made of a name. */
const LONGEST = 60

/** The id of a new brand, out of its name: letters and digits, dashes for the rest, and a number behind it where another brand has it. No brand has the id "none", which takes a brand off a drawing. */
export function brandIdFor(name: string, taken: readonly string[]): string {
  const made = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, LONGEST).replace(/^-+|-+$/g, '') || 'brand'
  const plain = made === 'none' ? 'brand-none' : made
  if (!taken.includes(plain)) return plain
  let at = 2
  while (taken.includes(`${plain}-${at}`)) at += 1
  return `${plain}-${at}`
}
