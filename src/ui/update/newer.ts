/**
 * Whether one version is newer than another, as the page reckons it itself.
 *
 * A version is three numbers with dots between them, none with a nought before it; then, where there is one, a
 * hyphen and a tail of words with dots between them, which makes it a pre-release; then, where there is one, a
 * plus sign and a second tail, which says nothing of the order. The three numbers go first. A pre-release stands
 * before the same three numbers without a tail. Two tails go word by word: two numbers by their size, a number
 * before a word, two words by their letters; where one tail begins as the other, the shorter stands first. A
 * pre-release is newer only for a copy that itself runs a pre-release.
 *
 * A copy of `newerThan` of `cli/update/version.ts`, since the page imports nothing of the command line;
 * `cli/update/pageReads.test.ts` holds the two equal on a table of versions.
 */

/** The most letters a version may have. */
const MOST_LETTERS = 64

interface Version {
  numbers: readonly number[]
  /** The words of the tail after the hyphen, in their order. A release has none. */
  pre: readonly string[]
}

const NUMBER = '(0|[1-9][0-9]*)'
/** A word of the tail: a number without a nought before it, or letters, digits and hyphens with a letter or a hyphen among them. */
const WORD = '(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)'
const BUILD_WORD = '[0-9A-Za-z-]+'
const VERSION = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-(${WORD}(?:\\.${WORD})*))?(?:\\+${BUILD_WORD}(?:\\.${BUILD_WORD})*)?$`)
const DIGITS = /^[0-9]+$/

/** The version that a text is, or null: anything but a text, a text that is too long, and one in another shape. */
function readVersion(said: unknown): Version | null {
  if (typeof said !== 'string' || said.length > MOST_LETTERS) return null
  const found = VERSION.exec(said)
  if (found === null) return null
  const numbers = [found[1], found[2], found[3]].map(Number)
  // A number that cannot be held exactly would compare as another number than the one that was written.
  if (!numbers.every(Number.isSafeInteger)) return null
  return { numbers, pre: found[4]?.split('.') ?? [] }
}

/** Below zero where the first word of a tail stands before the second, above zero where after it. */
function wordOrder(first: string, second: string): number {
  const firstIsNumber = DIGITS.test(first)
  if (firstIsNumber !== DIGITS.test(second)) return firstIsNumber ? -1 : 1
  // Two numbers without a nought before them: the longer is the greater.
  if (firstIsNumber && first.length !== second.length) return first.length - second.length
  return first < second ? -1 : first > second ? 1 : 0
}

function tailOrder(first: readonly string[], second: readonly string[]): number {
  if (first.length === 0 || second.length === 0) return second.length - first.length
  for (let at = 0; at < Math.min(first.length, second.length); at += 1) {
    const order = wordOrder(first[at], second[at])
    if (order !== 0) return order
  }
  return first.length - second.length
}

/** Below zero where the first version stands before the second, above zero where after it. */
function versionOrder(first: Version, second: Version): number {
  const [major, minor, patch] = first.numbers.map((number, at) => number - second.numbers[at])
  return major || minor || patch || tailOrder(first.pre, second.pre)
}

export const isVersion = (said: unknown): boolean => readVersion(said) !== null

/** Whether one version stands after another, a pre-release among them for whoever runs it. False where either is no version. */
export function isAfter(one: unknown, other: unknown): boolean {
  const [first, second] = [readVersion(one), readVersion(other)]
  return first !== null && second !== null && versionOrder(first, second) > 0
}

/** Whether `latest` is a version that is newer than the version `runs`. False where either is no version. */
export function isNewer(latest: unknown, runs: unknown): boolean {
  const offered = readVersion(latest)
  const has = readVersion(runs)
  if (offered === null || has === null) return false
  if (offered.pre.length > 0 && has.pre.length === 0) return false
  return versionOrder(offered, has) > 0
}
