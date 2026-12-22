/** A part of an address that a parser of addresses folds away: one dot or two, each written out or as `%2e`. */
const FOLDED_PART = /^(?:\.|%2e){1,2}$/i

/**
 * The parts of the path of an address as they were written, where one of them is a part of dots. A parser of
 * addresses folds such a part away ("/api/diagrams/./ops" is read as "/api/diagrams/ops"); read as it was
 * written, the part stays the name that it is. None for an address without such a part, which is every
 * address that a browser or a client of the app sends: they fold before they send.
 */
export function partsWithDotsAsWritten(address: string): string[] | undefined {
  // As the parser reads: a tab and a line break count for nothing, the path ends at the first ? or #, and a backslash parts it as a slash does.
  const parts = address
    .replace(/[\t\n\r]/g, '')
    .split(/[?#]/, 1)[0]
    .split(/[\\/]/)
  return parts.some((part) => FOLDED_PART.test(part)) ? parts : undefined
}
