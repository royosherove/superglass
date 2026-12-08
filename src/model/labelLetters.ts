/**
 * How the letters of a label compare where case is ignored, as the language's own pattern engine compares them
 * with its flag `i` and without its Unicode flag. A text is read by its 16-bit units. A unit stands for its upper
 * case where that is one unit, but a unit past 127 never stands for one under it ("ſ" is not "s"); two units are
 * one letter where they stand for the same unit. The tables are made once, when the first pattern is read.
 */

const UNITS = 0x10000
const PLAIN = 128

interface Letters {
  /** The unit that each unit stands for. */
  readonly stands: Uint16Array
  /** Where the units that are one letter with a unit begin in `alike` (their count, then each); 0 for a unit that is alone. */
  readonly group: Uint16Array
  readonly alike: Uint16Array
}

function standsFor(unit: number): number {
  const upper = String.fromCharCode(unit).toUpperCase()
  if (upper.length !== 1) return unit
  const stood = upper.charCodeAt(0)
  return unit >= PLAIN && stood < PLAIN ? unit : stood
}

function tables(): Letters {
  const stands = new Uint16Array(UNITS)
  const groups = new Map<number, number[]>()
  for (let unit = 0; unit < UNITS; unit++) {
    const stood = standsFor(unit)
    stands[unit] = stood
    if (stood === unit) continue
    const members = groups.get(stood)
    if (members) members.push(unit)
    else groups.set(stood, [unit])
  }
  const group = new Uint16Array(UNITS)
  const alike: number[] = [0]
  for (const [stood, others] of groups) {
    const members = stands[stood] === stood ? [stood, ...others] : others
    for (const member of members) group[member] = alike.length
    alike.push(members.length, ...members)
  }
  return { stands, group, alike: Uint16Array.from(alike) }
}

let made: Letters | undefined

function letters(): Letters {
  return (made ??= tables())
}

/** The unit that each unit stands for where case is ignored: two units are one letter where these are the same. */
export function lettersStoodFor(): Uint16Array {
  return letters().stands
}

/** Units as a class of a pattern names them: the pairs "from, to" in rising order, none touching the next. */
export interface LetterSet {
  readonly pairs: Uint16Array
  /** True for a class that says which units it does NOT take: `[^a-z]`. */
  readonly negated: boolean
}

/** The pairs "from, to" as a set reads them: in rising order, with those that meet made one. */
function joined(pairs: readonly number[]): number[] {
  const order = pairs.flatMap((from, at) => (at % 2 === 0 ? [[from, pairs[at + 1]]] : [])).sort((a, b) => a[0] - b[0])
  const out: number[] = []
  for (const [from, to] of order) {
    if (out.length > 0 && from <= out[out.length - 1] + 1) out[out.length - 1] = Math.max(out[out.length - 1], to)
    else out.push(from, to)
  }
  return out
}

/** Every unit that the pairs leave out, as pairs. */
export function allBut(pairs: readonly number[]): number[] {
  const out: number[] = []
  let next = 0
  for (let at = 0; at < pairs.length; at += 2) {
    if (pairs[at] > next) out.push(next, pairs[at] - 1)
    next = pairs[at + 1] + 1
  }
  if (next < UNITS) out.push(next, UNITS - 1)
  return out
}

export function letterSet(pairs: readonly number[], negated: boolean): LetterSet {
  return { pairs: Uint16Array.from(joined(pairs)), negated }
}

function within(pairs: Uint16Array, unit: number): boolean {
  let low = 0
  let high = pairs.length >> 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (unit < pairs[2 * middle]) high = middle
    else if (unit > pairs[2 * middle + 1]) low = middle + 1
    else return true
  }
  return false
}

/** Whether a class takes a unit, case ignored: it names the unit, or a unit that is one letter with it. */
export function setTakes(set: LetterSet, unit: number): boolean {
  if (within(set.pairs, unit)) return !set.negated
  const { group, alike } = letters()
  const from = group[unit]
  for (let at = from + 1; at <= from + alike[from]; at++) {
    if (within(set.pairs, alike[at])) return !set.negated
  }
  return set.negated
}
