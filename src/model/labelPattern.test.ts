import { describe, expect, it } from 'vitest'
import { LABEL_PATTERN_LIMITS, PatternWork, readPattern, readWildcards } from './labelPattern'
import { PatternRefused } from './labelPatternRead'
import { nameKey } from './shapeFilter'

/** Every step a walk may take in a case that holds no budget. */
const FREELY = Number.MAX_SAFE_INTEGER

function found(pattern: string, label: string): boolean | undefined {
  return readPattern(pattern).foundIn(label, FREELY)
}

/** Why a text is not taken as a pattern, and whether it is no pattern at all. */
function refusalOf(written: string): { why: string; unreadable: boolean } {
  try {
    readPattern(written)
  } catch (error) {
    if (error instanceof PatternRefused) return { why: error.message, unreadable: error.unreadable }
    throw error
  }
  throw new Error(`${JSON.stringify(written)} was taken as a pattern`)
}

/** What the language's own engine answers, with the flag the filter made its pattern with. For patterns of a case's own writing alone. */
function engineFinds(pattern: string, label: string): boolean {
  return new RegExp(pattern, 'i').test(label)
}

const LABELS = [
  '', 'a', 'A', 'b', 'e', 'q', 'y', 'xy', 'aa', 'aaa', 'aaab', 'ab', 'ac', 'bd', 'cd', 'abc', 'ABC', 'abcde', 'a.c', 'a b', 'a_b', 'a-b', 'a\nb', 'a\r\nb', 'a\u2028b',
  'queue', 'Work Queue', 'users-db', 'Users DB', 'Coder', 'planner', 'Reviewer', 'API gateway', 'apiary', 'bff', 'pi', 'api', 'colour', 'Color', 'v1.2.3', '42',
  ' ', '\t', '\u2028', 'x@y.z', 'user@example.com', '(', ')', '[', ']', '{', '}', 'a{', 'a{1', 'a{,2}', '\\', '$', '^', '|', '?', '*', '+', '/', '-',
  'é', 'É', 'ss', 'ß', 'ẞ', 'σ', 'ς', 'Σ', 'ſ', 's', 'S', 'k', 'K', '\u212a', 'i', 'I', 'İ', 'ı', 'ǆ', 'ǅ', 'Ǆ', '😀', '😀😀', '\ud83d', 'x'.repeat(50),
]

const PATTERNS = [
  // What the docs, the cases and the examples write.
  'queue', '^users', '^(coder|planner)$', '^(coder|reviewer)$', '^(api|bff)\\b', '^a',
  // Letters, as they are and escaped.
  '', 'QUEUE', 'db$', '\\.', '\\\\', '\\(', '\\$', '\\^', '\\|', '\\?', '\\*', '\\+', '\\{', '\\}', '\\[', '\\]', '\\/', '\\-', '-', 'a-b', '\\n', '\\t', 'a\\nb',
  '{', '}', ']', 'a{', 'a{1', 'a{,2}',
  // Any unit, and classes.
  '.', '^.$', '^.*$', 'a.c', 'a.b', '[abc]', '[a-z]', '[^a-z]', '[^]', '[]', '[.]', '[\\]]', '[\\b]', '[a\\-z]', '[-a]', '[a-]', '[+--]', '[\\d-x]', '[\\w.]+@', '[^\\W_]+', '[^\\d\\s]',
  '\\d', '\\d+', '\\D', '\\w+', '\\W', '\\s', '\\S+\\s\\S+', 'v\\d+(\\.\\d+)*', '^[^-]+-[^-]+$', '[a-z0-9_-]+', '[\u0100-\uffff]',
  // Groups and alternatives.
  'a|b', 'a||b', '(|x)y', '(?:ab)+', '(ab|cd)*e', '((a))', '(a|b)(c|d)', '(?:)', '()',
  // Repeats, with their lazy marks.
  'x*', 'x+', 'x?y', 'colou?r', 'a{2}', 'a{2,}', 'a{1,3}b', 'a{0}b', 'a{0,0}', '[A-Z]{2,}', 'x{2}?', 'a+?b', 'a*?', 'a??b', '(a*)*', '(a|aa)+', '(^)*a', '()+', '()*b',
  // The two ends and a word's edge.
  '^$', '^', '$', '$^', 'a$b', '(^a)', '(^a|b$)', '\\b', '\\bapi\\b', '\\Bpi', 'q\\b', '\\bq',
  // Case, for letters past the plain ones too.
  'é', 'É', 'ß', 'σ', 'ς', 'Σ', '[σ]', '[ς]', 'ſ', 's', 'K', '\u212a', 'k', '[k]', '[^k]', 'i', 'İ', 'ı', 'ǆ', 'ǅ', 'Ǆ', '[a-ǆ]',
  // A text is read by its 16-bit units.
  '\ud83d', '😀', '😀+', '[😀]',
]

describe('a pattern of a label', () => {
  it(`finds what the language's engine finds: ${PATTERNS.length} patterns in ${LABELS.length} labels`, () => {
    const differ = PATTERNS.flatMap((pattern) => LABELS.filter((label) => found(pattern, label) !== engineFinds(pattern, label)).map((label) => `${JSON.stringify(pattern)} in ${JSON.stringify(label)}`))
    expect(differ).toEqual([])
    expect(PATTERNS.length).toBeGreaterThanOrEqual(40)
  })

  it.each(['.', '[^]', '\\d', '\\D', '\\w', '\\W', '\\s', '\\S', '[a-z]', '[^a-z]', '[k-s]', '[\\W_]', '\\b.', '.\\B'])('takes the units the engine takes, of all there are: %s', (pattern) => {
    const mine = readPattern(pattern)
    const engine = new RegExp(pattern, 'i')
    const differ: number[] = []
    for (let unit = 0; unit < 0x10000; unit++) {
      const text = String.fromCharCode(unit)
      if (mine.foundIn(text, FREELY) !== engine.test(text)) differ.push(unit)
    }
    expect(differ).toEqual([])
  })

  it('takes a letter for the letters the engine takes it for: every unit against its upper and its lower case', () => {
    const differ: string[] = []
    for (let unit = 0; unit < 0x10000; unit++) {
      const letter = String.fromCharCode(unit)
      const written = '\\^$.|?*+()[]{}'.includes(letter) ? `\\${letter}` : letter
      const mine = readPattern(written)
      const engine = new RegExp(written, 'i')
      for (const other of new Set([...letter.toUpperCase(), ...letter.toLowerCase(), ...letter.toUpperCase().toLowerCase()])) {
        if (mine.foundIn(other, FREELY) !== engine.test(other)) differ.push(`${unit.toString(16)} in ${other.codePointAt(0)!.toString(16)}`)
      }
    }
    expect(differ).toEqual([])
  })

  it.each<[string, number]>([
    ['', 1],
    ['a', 2],
    ['a|b', 5],
    ['a*', 4],
    ['a+', 3],
    ['a?', 3],
    ['a{2,4}', 7],
    ['(ab|c){3}', 16],
    ['(a{50}){39}', 1951],
  ])('is as many states as were reckoned before one was made: %s', (pattern, states) => {
    expect(readPattern(pattern).states).toBe(states)
  })

  it.each<[string, string]>([
    ['(?=a)b', 'a look ahead ("(?=")'],
    ['a(?!b)', 'a look ahead ("(?!")'],
    ['(?<=a)b', 'a look behind ("(?<=")'],
    ['(?<!a)b', 'a look behind ("(?<!")'],
    ['(?<year>\\d+)', 'a named group ("(?<")'],
    ['(?i:a)', 'a group that begins "(?i"'],
    ['(a)\\1', 'a reference back to a group ("\\1")'],
    ['\\k<year>', 'a reference back to a named group ("\\k")'],
    ['\\p{L}+', 'a property of Unicode ("\\p")'],
    ['\\x41', 'the escape "\\x"'],
    ['\\u0041', 'the escape "\\u"'],
    ['\\cA', 'the escape "\\c"'],
    ['[\\B]', 'the escape "\\B"'],
    ['[\\1]', 'the escape "\\1"'],
    ['[\\k]', 'the escape "\\k"'],
    ['\\0', 'the escape "\\0"'],
    ['a{101}', 'a count past 100 ({101})'],
    ['a{1,101}', 'a count past 100 ({1,101})'],
    ['a{200,}', 'a count past 100 ({200,})'],
    ['(a{50}){40}', 'repeats that multiply to more than 2000 states'],
    ['((((a{100}){100}){100}){100}){100}', 'repeats that multiply to more than 2000 states'],
    ['a'.repeat(201), 'more than 200 characters'],
  ])('does not take %s, and says what it holds', (pattern, what) => {
    expect(refusalOf(pattern)).toEqual({ why: what, unreadable: false })
  })

  it.each<[string, string]>([
    ['(', 'a "(" is never closed'],
    ['(a|b', 'a "(" is never closed'],
    [')', 'a ")" closes nothing'],
    ['a)b', 'a ")" closes nothing'],
    ['[a', 'a "[" is never closed'],
    ['[a\\', 'it ends in "\\"'],
    ['a\\', 'it ends in "\\"'],
    ['*a', 'nothing stands before "*" to repeat'],
    ['a**', 'nothing stands before "*" to repeat'],
    ['a|+', 'nothing stands before "+" to repeat'],
    ['{2}', 'nothing stands before "{2}" to repeat'],
    ['a{2}{3}', 'nothing stands before "{3}" to repeat'],
    ['^*', 'nothing stands before "*" to repeat'],
    ['\\b+', 'nothing stands before "+" to repeat'],
    ['a{2,1}', 'the count {2,1} runs backwards'],
    ['a{200,150}', 'the count {200,150} runs backwards'],
    ['a{99999999999999999999,5}', 'the count {99999999999999999999,5} runs backwards'],
    ['[z-a]', 'the range z-a of a class runs backwards'],
  ])('reads no pattern in %s, as the engine reads none, and says why', (pattern, why) => {
    expect(refusalOf(pattern)).toEqual({ why, unreadable: true })
    expect(() => new RegExp(pattern, 'i')).toThrow(SyntaxError)
  })
})

describe('the work of a pattern', () => {
  /** The most a walk can take: at each place of the text every state is looked at once and reached from each of the others at the most. */
  const atMost = (states: number, letters: number): number => (letters + 1) * (4 * states + 1)

  it.each(['(a+)+$', '(a|aa)+$', '(a*)*b', '(.*)*x', 'a*'.repeat(20), `${'a*'.repeat(20)}b`, '(a|b|ab)*c', '^(\\w+\\s?)*$'])(
    'is counted, and grows by no more than its states with a letter: %s',
    (written) => {
      const pattern = readPattern(written)
      const steps = (letters: number): number => {
        expect(pattern.foundIn(`${'a'.repeat(letters)}!`, FREELY)).toBe(written === 'a*'.repeat(20))
        return pattern.took
      }
      expect(steps(29) - steps(28)).toBeLessThanOrEqual(4 * pattern.states + 1)
      expect(steps(28)).toBeLessThanOrEqual(atMost(pattern.states, 29))
      expect(steps(10_000)).toBeLessThanOrEqual(atMost(pattern.states, 10_001))
    },
  )

  it('stops where a walk has taken the steps it was allowed, and says so by no answer', () => {
    const pattern = readPattern('(a+)+$')
    expect(pattern.foundIn(`${'a'.repeat(10_000)}!`, 1_000)).toBeUndefined()
    expect(pattern.took).toBeLessThanOrEqual(1_000 + 4 * pattern.states + 1)
  })

  it('is one count for every text that one asking tests, whichever pattern', () => {
    const work = new PatternWork()
    const first = work.test(readPattern('queue'), 'labelMatches')
    const second = work.test(readWildcards('*db'), 'not.label')
    expect(first('Work Queue')).toBe(true)
    const after = work.steps
    expect(after).toBeGreaterThan(0)
    expect(second('users db')).toBe(true)
    expect(work.steps).toBeGreaterThan(after)
  })

  it('leaves an honest pattern over 20,000 labels far inside the budget', () => {
    const labels = Array.from({ length: 20_000 }, (_, n) => `Service ${n} of the order queue`)
    for (const pattern of [readPattern('queue'), readPattern('^(api|bff)\\b'), readPattern('v\\d+'), readWildcards('*queue*'), readWildcards('order*')]) {
      const work = new PatternWork()
      const test = work.test(pattern, 'labelMatches')
      labels.forEach(test)
      expect(work.steps).toBeLessThan(LABEL_PATTERN_LIMITS.steps / 10)
    }
  })

  it('refuses the asking whole past the budget, in a sentence that names the pattern', () => {
    const costly = `${'a'.repeat(10_000)}!`
    const said: string[] = []
    const work = new PatternWork((sentence) => {
      said.push(sentence)
      throw new Error(sentence)
    }, 'shapes.')
    const test = work.test(readPattern('(a|b|c|d|e|f|g|h){1,60}$'), 'not.labelMatches')
    const asked = (): number => Array.from({ length: 20 }, () => test(costly)).length
    expect(asked).toThrow('"shapes.not.labelMatches" "(a|b|c|d|e|f|g|h){1,60}$" is too costly for this drawing: write a simpler one.')
    expect(said).toHaveLength(1)
    expect(work.steps).toBeGreaterThan(LABEL_PATTERN_LIMITS.steps)
    expect(work.steps).toBeLessThan(LABEL_PATTERN_LIMITS.steps * 1.01)
  })

  it('refuses the asking past the budget where every text holds the pattern at its first place too', () => {
    // Every part may be nothing, so each walk ends "found" at once: its steps are counted as any other's.
    const pattern = readPattern(`${'(a?){100}'.repeat(9)}(a?){99}`)
    const work = new PatternWork()
    const test = work.test(pattern, 'labelMatches')
    let refused = ''
    try {
      for (let asked = 0; asked < 12_000; asked++) expect(test('b')).toBe(true)
    } catch (error) {
      refused = (error as Error).message
    }
    expect(work.steps).toBeLessThanOrEqual(LABEL_PATTERN_LIMITS.steps + 2 * pattern.states + 1)
    expect(refused).toContain('is too costly for this drawing: write a simpler one.')
  })

  it('says a long pattern by its beginning', () => {
    const work = new PatternWork()
    const test = work.test(readWildcards('*a'.repeat(200)), 'label')
    expect(() => Array.from({ length: 20 }, () => test('a'.repeat(10_000) + 'b'.repeat(190)))).toThrow(`"label" "${'*a'.repeat(30)}…" is too costly for this drawing: write a simpler one.`)
  })
})

describe('a whole label with wildcards', () => {
  /** The pattern that the filter handed to the language's engine before it had a matcher of its own. */
  const engineWhole = (written: string): RegExp => {
    const body = nameKey(written)
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.')
    return new RegExp(`^${body}$`, 'i')
  }

  const WILDCARDS = [
    '', '*', '**', '?', '??', '*?', '?*', '*db', 'order*', '*queue*', 'a*b', 'a?c', '*a*b*', 'a*a*a*b', 'Users DB', 'users  db', ' x ', 'a.c', 'a+b', '(x)', '[x]', 'a\\b', '*.*',
    '$', '^', 'a|b', '{2}', 'É*', 'σ', '*ς', '*K', 'ſ*', 'a**b', '*a', 'a*', '*a*', 'x'.repeat(50), '*x*x*', '😀', '?😀', '*\ud83d*', 'a b', 'a\tb', '-', '*-*', 'v?.?.?', '*@*.*',
  ]

  it(`matches what the engine matched: ${WILDCARDS.length} of them over ${LABELS.length} labels`, () => {
    const differ = WILDCARDS.flatMap((written) => {
      const mine = readWildcards(nameKey(written))
      const engine = engineWhole(written)
      return LABELS.filter((label) => mine.foundIn(nameKey(label), FREELY) !== engine.test(nameKey(label))).map((label) => `${JSON.stringify(written)} over ${JSON.stringify(label)}`)
    })
    expect(differ).toEqual([])
  })

  it('walks a label once however many wildcards there are', () => {
    for (const stars of [6, 20, 200]) {
      const pattern = readWildcards(`${'*a'.repeat(stars)}*b`)
      for (const letters of [60, 10_000]) {
        expect(pattern.foundIn('a'.repeat(letters), FREELY)).toBe(false)
        expect(pattern.took).toBeLessThanOrEqual((letters + 1) * (4 * pattern.states + 1))
      }
    }
  })

  it('is three states a unit at the most, whatever is written', () => {
    expect(readWildcards('*'.repeat(400)).states).toBeLessThanOrEqual(3 * 400)
    expect(readWildcards('*a'.repeat(200)).states).toBeLessThanOrEqual(3 * 400)
  })

  it('is refused where it would make more states than a pattern may, before one is made', () => {
    const taken = `${'a*'.repeat(499)}a`
    expect(readWildcards(taken).states).toBe(LABEL_PATTERN_LIMITS.states)
    for (const written of [`${taken}a`, 'a'.repeat(100_000)]) {
      expect(() => readWildcards(written)).toThrow(new PatternRefused('wildcards and characters that make more than 2000 states', false))
    }
  })
})
