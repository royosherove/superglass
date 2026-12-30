/**
 * A release's version, read strictly, and whether one release is newer than another.
 *
 * A version is three numbers with dots between them; then, where there is one, a dash and a pre-release part of
 * words with dots between them; then, where there is one, a plus sign and a build part. The build part says
 * nothing of the order of two releases and is dropped.
 */

/** The most letters a version may have. */
export const MOST_VERSION_LETTERS = 64

export interface Version {
  major: number
  minor: number
  patch: number
  /** The words of the pre-release part, in their order. A release has none. */
  pre: readonly string[]
}

/** A number without a leading zero. */
const NUMBER = '(0|[1-9][0-9]*)'

/** A pre-release word: a number without a leading zero, or letters, digits and dashes with a letter or a dash among them. */
const WORD = '(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)'

const BUILD_WORD = '[0-9A-Za-z-]+'

/** A whole version, with nothing before it and nothing after. */
const VERSION = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-(${WORD}(?:\\.${WORD})*))?(?:\\+${BUILD_WORD}(?:\\.${BUILD_WORD})*)?$`)

/** The version that a text is, or null: anything but a text, a text that is too long, and one in another shape. */
export function readVersion(text: unknown): Version | null {
  if (typeof text !== 'string' || text.length > MOST_VERSION_LETTERS) return null
  const found = VERSION.exec(text)
  if (found === null) return null
  const [major, minor, patch] = [found[1], found[2], found[3]].map(Number)
  // A number that cannot be held exactly would compare as another number than the one that was written.
  if (![major, minor, patch].every(Number.isSafeInteger)) return null
  return { major, minor, patch, pre: found[4]?.split('.') ?? [] }
}

/** The version as a text: the three numbers and the pre-release part, without a build part. */
export function writeVersion({ major, minor, patch, pre }: Version): string {
  return `${major}.${minor}.${patch}${pre.length > 0 ? `-${pre.join('.')}` : ''}`
}

const DIGITS = /^[0-9]+$/

/** Below zero where the first pre-release word stands before the second, above zero where after it. */
function wordOrder(first: string, second: string): number {
  const firstIsNumber = DIGITS.test(first)
  if (firstIsNumber !== DIGITS.test(second)) return firstIsNumber ? -1 : 1
  // Two numbers without leading zeros: the longer is the greater, so no number here needs to be held exactly.
  if (firstIsNumber && first.length !== second.length) return first.length - second.length
  return first < second ? -1 : first > second ? 1 : 0
}

/** A release stands after its pre-releases; two pre-releases go word by word, and the shorter stands before the longer. */
function preOrder(first: readonly string[], second: readonly string[]): number {
  if (first.length === 0 || second.length === 0) return second.length - first.length
  for (let at = 0; at < Math.min(first.length, second.length); at += 1) {
    const order = wordOrder(first[at], second[at])
    if (order !== 0) return order
  }
  return first.length - second.length
}

/** Below zero where the first version stands before the second, zero where they are the same, above zero where it stands after it. */
export function order(first: Version, second: Version): number {
  return first.major - second.major || first.minor - second.minor || first.patch - second.patch || preOrder(first.pre, second.pre)
}

/** What the latest release is to the installed one. */
export type Newer = 'newer' | 'current' | 'unknown'

/**
 * Newer only where the latest release is strictly greater than the installed one: a lower or an equal one is
 * current. A pre-release is newer only for someone who runs a pre-release. Where either is no version: unknown.
 */
export function newerThan({ installed, latest }: { installed: string; latest: string }): Newer {
  const has = readVersion(installed)
  const offered = readVersion(latest)
  if (has === null || offered === null) return 'unknown'
  if (offered.pre.length > 0 && has.pre.length === 0) return 'current'
  return order(offered, has) > 0 ? 'newer' : 'current'
}
