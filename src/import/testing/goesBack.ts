/**
 * WHETHER A PATTERN CAN GO BACK OVER THE LETTERS IT HAS TAKEN AGAIN AND AGAIN, read from its source and never
 * run. Two forms are found. A group that repeats without a bound and holds something that repeats without a
 * bound: the same letters can be shared out between the two in many ways. And a group that repeats without a
 * bound and holds a choice of which two branches can begin with the same letter, or of which one can be empty:
 * the same letters can be taken by either. A pattern that cannot be read is said so, and counts as one that goes back.
 */

/** One thing of a pattern with how often it stands: `unbounded` where nothing says the most. */
interface Piece {
  thing: Thing
  least: number
  unbounded: boolean
}

type Thing =
  | { kind: 'letter'; source: string } // takes one letter: a letter, an escape, a class or the dot
  | { kind: 'none' } // takes no letter: an anchor or a word boundary
  | { kind: 'unknown' } // a reference to what a group took: any letters
  | { kind: 'group'; branches: Piece[][]; looks: boolean } // `looks`: looks ahead or behind and takes no letter

/** The letters that a first letter is asked of: Latin with its marks, the blanks and line marks, and one letter each of further scripts and planes. */
const LETTERS = [...Array.from({ length: 0x250 }, (_, code) => code), 0x2028, 0x2029, 0x3000, 0xfeff, 0x4e2d, 0x1f600].map((code) => String.fromCodePoint(code))

/** What stands after a group's opening bracket and is no part of what it holds. */
const GROUP_HEAD = /^\?(?::|=|!|<=|<!|<[A-Za-z_$][\w$]*>)/
const REPEAT = /^\{(\d+)(?:(,)(\d*))?\}/
const ESCAPE = /^\\(?:u\{[0-9A-Fa-f]+\}|u[0-9A-Fa-f]{4}|x[0-9A-Fa-f]{2}|c[A-Za-z]|[pP]\{[^}]*\}|k<[^>]*>|[^])/u

/** Reads a pattern into its pieces. Throws where a bracket is left open or closes nothing. */
function read(source: string): Piece[][] {
  let at = 0
  const choice = (): Piece[][] => {
    const branches: Piece[][] = [[]]
    while (at < source.length && source[at] !== ')') {
      if (source[at] === '|') {
        at += 1
        branches.push([])
        continue
      }
      const thing = one()
      branches[branches.length - 1].push({ thing, ...often() })
    }
    return branches
  }
  const one = (): Thing => {
    const letter = source[at]
    if (letter === '(') {
      at += 1
      const head = GROUP_HEAD.exec(source.slice(at))?.[0] ?? ''
      at += head.length
      const branches = choice()
      if (source[at] !== ')') throw new Error('a group is left open')
      at += 1
      return { kind: 'group', branches, looks: /^\?<?[=!]/.test(head) }
    }
    if (letter === '[') {
      const from = at
      for (at += 1; at < source.length && source[at] !== ']'; at += 1) if (source[at] === '\\') at += 1
      if (at >= source.length) throw new Error('a class is left open')
      at += 1
      return { kind: 'letter', source: source.slice(from, at) }
    }
    if (letter === '\\') {
      const escape = ESCAPE.exec(source.slice(at))?.[0]
      if (!escape) throw new Error('an escape is cut')
      at += escape.length
      if (/^\\[bB]$/.test(escape)) return { kind: 'none' }
      return /^\\(?:[1-9]|k<)/.test(escape) ? { kind: 'unknown' } : { kind: 'letter', source: escape }
    }
    const whole = String.fromCodePoint(source.codePointAt(at) as number)
    at += whole.length
    if (letter === '^' || letter === '$') return { kind: 'none' }
    return { kind: 'letter', source: /[.]/.test(whole) ? whole : whole.replace(/[\\^$*+?()[\]{}|/-]/, '\\$&') }
  }
  const often = (): Pick<Piece, 'least' | 'unbounded'> => {
    const rest = source.slice(at)
    const counted = REPEAT.exec(rest)
    const sign = counted ? counted[0] : /^[*+?]/.exec(rest)?.[0]
    if (!sign) return { least: 1, unbounded: false }
    at += sign.length
    // A sign that takes as little as it can goes back as the greedy one does.
    if (source[at] === '?') at += 1
    if (counted) return { least: Number(counted[1]), unbounded: counted[2] === ',' && counted[3] === '' }
    return { least: sign === '+' ? 1 : 0, unbounded: sign !== '?' }
  }
  const branches = choice()
  if (at < source.length) throw new Error('a bracket closes nothing')
  return branches
}

/** Whether a thing holds, at any depth, something that repeats without a bound. */
const repeatsInside = (thing: Thing): boolean => thing.kind === 'group' && thing.branches.some((branch) => branch.some((piece) => piece.unbounded || repeatsInside(piece.thing)))

/** The letters that something can begin with, and whether it can take no letter at all. */
interface Begins {
  letters: Set<string>
  empty: boolean
}

/** How a pattern can begin, by its own flags: each letter is asked of the engine, one letter at a time. */
function beginnings(flags: string): (branch: readonly Piece[]) => Begins {
  const asked = new Map<string, Set<string>>()
  const lettersOf = (source: string): Set<string> => {
    const known = asked.get(source)
    if (known) return known
    const takes = new RegExp(`^(?:${source})$`, flags.replace(/[^isuv]/g, ''))
    const letters = new Set(LETTERS.filter((letter) => takes.test(letter)))
    asked.set(source, letters)
    return letters
  }
  const ofThing = (thing: Thing): Begins => {
    if (thing.kind === 'letter') return { letters: lettersOf(thing.source), empty: false }
    if (thing.kind === 'unknown') return { letters: new Set(LETTERS), empty: true }
    if (thing.kind === 'none' || thing.looks) return { letters: new Set(), empty: true }
    const each = thing.branches.map(ofBranch)
    return { letters: new Set(each.flatMap(({ letters }) => [...letters])), empty: each.some(({ empty }) => empty) }
  }
  const ofBranch = (branch: readonly Piece[]): Begins => {
    const letters = new Set<string>()
    for (const piece of branch) {
      const begins = ofThing(piece.thing)
      for (const letter of begins.letters) letters.add(letter)
      if (piece.least > 0 && !begins.empty) return { letters, empty: false }
    }
    return { letters, empty: true }
  }
  return ofBranch
}

/** Whether a choice, here or deeper inside, has a branch that can be empty or two branches that can begin with the same letter. */
function choiceBeginsAlike(thing: Thing, begins: (branch: readonly Piece[]) => Begins): boolean {
  if (thing.kind !== 'group') return false
  if (thing.branches.length > 1 && !thing.looks) {
    const seen = new Set<string>()
    for (const { letters, empty } of thing.branches.map(begins)) {
      if (empty || [...letters].some((letter) => seen.has(letter))) return true
      for (const letter of letters) seen.add(letter)
    }
  }
  return thing.branches.some((branch) => branch.some((piece) => choiceBeginsAlike(piece.thing, begins)))
}

/** The first form that is found in these branches or inside them, or null. */
function found(branches: readonly Piece[][], begins: (branch: readonly Piece[]) => Begins): string | null {
  for (const piece of branches.flat()) {
    const { thing } = piece
    if (thing.kind !== 'group') continue
    if (piece.unbounded && repeatsInside(thing)) return 'a repeat without a bound holds a repeat without a bound'
    if (piece.unbounded && choiceBeginsAlike(thing, begins)) return 'a repeat without a bound holds a choice whose branches can begin alike'
    const inside = found(thing.branches, begins)
    if (inside) return inside
  }
  return null
}

/**
 * Why the pattern of this source and these flags can go back without a bound, or null where neither form is in it.
 *
 * @param source what stands between the two strokes of the pattern
 */
export function goesBack(source: string, flags = ''): string | null {
  try {
    return found(read(source), beginnings(flags))
  } catch (error) {
    return `it cannot be read: ${error instanceof Error ? error.message : 'no reason'}`
  }
}
