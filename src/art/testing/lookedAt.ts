/**
 * The units of texts that a piece of work looks at: one for each unit it asks for by its place, and for a search
 * every unit from where it begins to where it finds, or to the end where it finds nothing. So a case holds a
 * walk of a text to the text's length by a count, not by a clock.
 */
export function unitsLookedAt(work: () => void): number {
  let looked = 0
  const real = { charCodeAt: String.prototype.charCodeAt, indexOf: String.prototype.indexOf, startsWith: String.prototype.startsWith }
  String.prototype.charCodeAt = function (this: string, at: number): number {
    looked += 1
    return real.charCodeAt.call(this, at)
  }
  String.prototype.indexOf = function (this: string, sought: string, from = 0): number {
    const found = real.indexOf.call(this, sought, from)
    looked += (found < 0 ? this.length : found + sought.length) - from
    return found
  }
  String.prototype.startsWith = function (this: string, sought: string, from = 0): boolean {
    looked += sought.length
    return real.startsWith.call(this, sought, from)
  }
  try {
    work()
  } finally {
    Object.assign(String.prototype, real)
  }
  return looked
}
