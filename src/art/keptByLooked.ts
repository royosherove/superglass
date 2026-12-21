/**
 * What is read off the body of a picture's address, kept by the letters that the reading looked at and not by
 * the address. An address is megabytes long and a reading rests on its first letters: the table holds a copy of
 * those letters, and lets the address go with whoever held it.
 *
 * WHY AN ANSWER THAT IS FOUND IS THE ANSWER OF THE ADDRESS THAT IS ASKED. A reading walks forward from where the
 * body begins and rests on nothing but the letters it walked over and on where the address ends. So an address
 * of the same length, read from the same place in the same way, whose letters there are the kept ones, is read
 * to the same answer letter for letter: it is handed that answer. An address that differs in one of those
 * letters, in its length, in where its body begins or in how it is read finds nothing and is read itself.
 *
 * WHICH KEPT ANSWERS AN ASKING COMPARES. A few of one length are compared as they are. Beside more, the address
 * is walked once and a sum of its letters is made on the way: an answer is compared where the sum of its letters
 * is the sum of as many letters of the address. The sum chooses and proves nothing: the letters are compared as
 * they are, so two addresses whose sums agree are still told apart. It is the text as a polynomial modulo a prime,
 * at a point that each table draws anew: two texts of as many letters agree in it at fewer points of the
 * sixty-seven million than they have letters, whatever they hold.
 */

/** What a reading answers, and how many letters of the address it walked over from where the body begins. */
export interface ReadOfLetters<Answer> {
  answer: Answer
  looked: number
}

/** A table of answers that are kept by the letters they were read off. */
export interface KeptByLooked<Answer> {
  /** `countedAlready`: the address is asked a second way and counts under its first: this answer counts nothing. */
  (address: string, from: number, base64: boolean, countedAlready?: boolean): Answer
  /** Lets every kept answer go: each is read again when it is asked for. */
  empty: () => void
  /** How many answers are kept, what the addresses they were read off count together, and how many letters the table itself holds. */
  holds: () => { addresses: number; counted: number; letters: number }
}

interface Kept<Answer> {
  /** The length of the address, where its body begins and how it is read: what an address shares with this one before a letter is compared. */
  alike: string
  /** The letters that the reading walked over, as a text of their own. */
  letters: string
  /** The sum of those letters; null until an asking first walks beside this answer. */
  sum: number | null
  answer: Answer
  counted: number
}

/** The kept answers of one `alike`. */
interface Beside<Answer> {
  all: Set<Kept<Answer>>
  /** Those whose letters are summed: by how many letters each holds, and under that by their sum. */
  bySum: Map<number, Map<number, Set<Kept<Answer>>>>
  /** How many letters those hold, the fewest first: null until an asking walks, and after a count of letters came or went. */
  counts: number[] | null
  /** How many of them are not summed. */
  unsummed: number
}

/** As many kept answers of one `alike` as are compared as they are: beside more, the sum chooses. */
const COMPARED_AS_THEY_ARE = 4

/**
 * The prime that a sum is reckoned modulo: the largest under 2^26, so that a sum times a power of the point,
 * with four letters more, is a whole number that is held exactly.
 */
const PRIME = 67_108_859

/** A point for the sums of one table: any number under the prime but nought, by the page's own source of chance. */
const pointAnew = (): number => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % (PRIME - 1))

/**
 * How a sum goes on over the units of `text` from `from` to `to`, at that point. For each unit: the sum times
 * the point, and the unit, modulo the prime. Four units at once where four are left, which is the same number.
 */
function sumsAt(point: number): (sum: number, text: string, from: number, to: number) => number {
  const squared = (point * point) % PRIME
  const cubed = (squared * point) % PRIME
  const fourth = (cubed * point) % PRIME
  return (sum, text, from, to) => {
    let at = from
    for (; at + 4 <= to; at += 4) {
      sum = (sum * fourth + text.charCodeAt(at) * cubed + text.charCodeAt(at + 1) * squared + text.charCodeAt(at + 2) * point + text.charCodeAt(at + 3)) % PRIME
    }
    for (; at < to; at += 1) sum = (sum * point + text.charCodeAt(at)) % PRIME
    return sum
  }
}

/** As many letters as are written anew at once. */
const ANEW_AT_ONCE = 4_096

/**
 * Those letters of an address as a text of its own. A part cut out of a long text may stand in the page's
 * memory as a window onto that text, and would hold every megabyte of the address for as long as it is kept:
 * the letters are written anew, a few thousand at a time.
 */
function lettersAnew(address: string, from: number, to: number): string {
  let anew = ''
  for (let at = from; at < to; at += ANEW_AT_ONCE) anew += Array.from(address.slice(at, Math.min(to, at + ANEW_AT_ONCE))).join('')
  return anew
}

/**
 * `read`, asked once for the letters it looks at: its answer is kept by a copy of them, and found again by an
 * address of the same length that holds them at the same place and is read in the same way. Past `bounds.counted`
 * of what the addresses count together (`counted`), past `bounds.addresses` kept answers and past `bounds.letters`
 * letters that the table holds itself, the one that was asked for longest ago goes: it is read again when it is
 * asked for. An answer that was read off more letters than `bounds.letters` is kept by nothing: that is for a
 * reader that looks further than the bound. The reader of photographs (./photoSize.ts) looks at a head alone,
 * far fewer letters than its bound, so each of its answers is kept. `point`: where the sums are reckoned; a
 * table draws its own.
 */
export function keptByLooked<Answer>(
  read: (address: string, from: number, base64: boolean) => ReadOfLetters<Answer>,
  bounds: { addresses: number; counted: number; letters: number },
  counted: (address: string) => number,
  point = pointAnew(),
): KeptByLooked<Answer> {
  /** Every kept answer, the one asked for longest ago first. */
  const kept = new Set<Kept<Answer>>()
  const byAlike = new Map<string, Beside<Answer>>()
  let held = 0
  let letters = 0
  const sumOn = sumsAt(point)
  /** Sums the letters of an answer and lays it where a walk finds it. */
  const summed = (beside: Beside<Answer>, one: Kept<Answer>): void => {
    const sum = sumOn(0, one.letters, 0, one.letters.length)
    let sums = beside.bySum.get(one.letters.length)
    if (!sums) {
      sums = new Map()
      beside.bySum.set(one.letters.length, sums)
      beside.counts = null
    }
    sums.set(sum, (sums.get(sum) ?? new Set<Kept<Answer>>()).add(one))
    one.sum = sum
    beside.unsummed -= 1
  }
  const letGo = (one: Kept<Answer>): void => {
    kept.delete(one)
    held -= one.counted
    letters -= one.letters.length
    const beside = byAlike.get(one.alike)
    if (!beside) return
    beside.all.delete(one)
    if (beside.all.size === 0) byAlike.delete(one.alike)
    if (one.sum === null) {
      beside.unsummed -= 1
      return
    }
    const sums = beside.bySum.get(one.letters.length)
    const same = sums?.get(one.sum)
    same?.delete(one)
    if (same?.size === 0) sums?.delete(one.sum)
    if (sums?.size !== 0) return
    beside.bySum.delete(one.letters.length)
    beside.counts = null
  }
  /** The kept answer of those that the address is read to: its letters stand in the address from `from`. */
  const found = (address: string, from: number, beside: Beside<Answer>): Kept<Answer> | undefined => {
    if (beside.all.size <= COMPARED_AS_THEY_ARE) {
      for (const known of beside.all) if (address.startsWith(known.letters, from)) return known
      return undefined
    }
    if (beside.unsummed > 0) for (const one of beside.all) if (one.sum === null) summed(beside, one)
    beside.counts ??= [...beside.bySum.keys()].sort((fewer, more) => fewer - more)
    // One walk of the address: its sum so far is asked for at each count of letters that an answer holds.
    let sum = 0
    let at = from
    for (const count of beside.counts) {
      sum = sumOn(sum, address, at, from + count)
      at = from + count
      for (const known of beside.bySum.get(count)?.get(sum) ?? []) if (address.startsWith(known.letters, from)) return known
    }
    return undefined
  }
  const ask = (address: string, from: number, base64: boolean, countedAlready = false): Answer => {
    const alike = `${address.length} ${from}${base64 ? ' as base64' : ''}`
    const beside = byAlike.get(alike)
    const known = beside && found(address, from, beside)
    if (known) {
      kept.delete(known)
      kept.add(known)
      return known.answer
    }
    const { answer, looked } = read(address, from, base64)
    if (looked > bounds.letters) return answer
    const one: Kept<Answer> = { alike, letters: lettersAnew(address, from, from + Math.max(0, looked)), sum: null, answer, counted: countedAlready ? 0 : counted(address) }
    const among = beside ?? { all: new Set<Kept<Answer>>(), bySum: new Map<number, Map<number, Set<Kept<Answer>>>>(), counts: null, unsummed: 0 }
    among.all.add(one)
    among.unsummed += 1
    byAlike.set(alike, among)
    kept.add(one)
    held += one.counted
    letters += one.letters.length
    for (const longestAgo of kept) {
      if (held <= bounds.counted && kept.size <= bounds.addresses && letters <= bounds.letters) break
      letGo(longestAgo)
    }
    return answer
  }
  const empty = (): void => {
    kept.clear()
    byAlike.clear()
    held = 0
    letters = 0
  }
  return Object.assign(ask, { empty, holds: () => ({ addresses: kept.size, counted: held, letters }) })
}
