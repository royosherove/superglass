import { describe, expect, it } from 'vitest'
import { random } from '../persistence/testing/documents'
import { blocksOfMarks, marksOfBlocks, readsBack, runsOfMarks } from './explanationMarks'
import { AS_EXPLANATION, AS_NOTE, EXPLAIN_LIMITS, tooLong, typedTooLong } from './explanationRead'
import { askingsOf, MOST_STEPS_A_CHARACTER, stepsOf } from './testing/readingSteps'

/**
 * What a text of marks costs the one reader, where its work could grow faster than the text: the look of a
 * dialog is read again after every key. No time is judged here. What is counted (`stepsOf`) is the characters
 * the reader cuts out of the text, the characters it passes over looking for the partner of a mark, and how
 * often it asks a pattern. A reader in step with its text takes twice the steps for twice the text.
 */

const of = (...codes: number[]): string => String.fromCharCode(...codes)
/** A unit over and over, to so many characters. */
const filled = (unit: string, characters: number): string => unit.repeat(Math.ceil(characters / unit.length)).slice(0, characters)
/** The most that the pattern of a link reads at one bracket, over and over. */
const brackets = (n: number): string => filled(`${'['.repeat(199)}a](${'h'.repeat(2048)}`, n)

/** Lines of backticks, each one sign shorter than the line before, down to three and then from the longest again, to so many characters. */
function shorterFences(characters: number): string {
  const longest = Math.floor(Math.sqrt(2 * characters))
  const lines = Array.from({ length: longest - 2 }, (_, i) => '`'.repeat(longest - i))
  return filled(`${lines.join('\n')}\n`, characters)
}

const TEXTS: ReadonlyArray<[name: string, of: (characters: number) => string]> = [
  ['opening brackets', (n) => '['.repeat(n)],
  ['stars', (n) => '*'.repeat(n)],
  ['backticks', (n) => '`'.repeat(n)],
  ['lines of one dash', (n) => Array.from({ length: n }, () => '-').join('\n')],
  ['one line of letters', (n) => 'a'.repeat(n)],
  ['list marks inside each other, half as many', (n) => '- '.repeat(n / 2)],
  ['brackets that open a picture', (n) => '!['.repeat(n / 2)],
  ['a star before strong words, over and over', (n) => `*a${' **b**'.repeat(n / 6)}`],
  ['links without their last bracket', (n) => '[a](https://x.example/'.repeat(n / 22)],
  ['three stars before strong words, over and over', (n) => filled('***p** ', n)],
  ['a letter, three stars and strong words, over and over', (n) => filled('x***p** ', n)],
  ['three stars and strong words against a letter, over and over', (n) => filled('***p**q', n)],
  ['lines of three stars before strong words', (n) => filled('x***p** x***p** x***p**\n', n)],
  ['a letter and a star before strong words, over and over', (n) => `a*${filled('**p** ', n - 2)}`],
  ['underscores', (n) => filled('_', n)],
  ['signs of a tag', (n) => filled(of(60, 62), n)],
  ['lines of a number and a dot', (n) => filled('1. \n', n)],
  ['words of numbers and dots', (n) => filled('1.5 2.) 3. ', n)],
  ['tabs', (n) => filled('\t', n)],
  ['lines of one letter', (n) => filled('a\n', n)],
  ['marks one after the other', (n) => filled(`*\`[_]()|${of(60)}`, n)],
  ['a star and a letter, over and over', (n) => filled('*a', n)],
  ['a star between letters, over and over', (n) => filled('a*a ', n)],
  ['two stars and a space, over and over', (n) => filled('** ', n)],
  ['two stars and a letter, over and over', (n) => filled('**a', n)],
  ['marks without their partners', (n) => filled('**a `b [c](d *e ![f](', n)],
  ['marks inside marks', (n) => filled('***a **b *c `d` [e](https://x.example) c* b** a*** ', n)],
  ['links inside the words of links', (n) => filled('[a [b [c](https://x.example)](https://y.example)](https://z.example)', n)],
  ['links with an address of 9,000 letters', (n) => filled(`[a](https://${'a'.repeat(9000)})`, n)],
  ['letters from right to left with marks above them', (n) => filled(`${of(0x5d0, 0x301, 0x202e, 0x627, 0x302, 0x200f)}*`, n)],
  ['lone halves between marks', (n) => filled(of(0xd800, 0x2a, 0xdc00, 0x5b), n)],
  ['the first control between marks', (n) => filled(`${of(0)}*${of(0)}[`, n)],
  ['the most that a link reads at a bracket', brackets],
  ['the same inside one star', (n) => `*${brackets(n - 2)}*`],
  ['the same inside two stars', (n) => `**${brackets(n - 4)}**`],
  ['the same inside three stars', (n) => `***${brackets(n - 6)}***`],
  ['ends of a picture mark', (n) => filled('](picture 1', n)],
  ['the end of a picture mark with a long number', (n) => `](picture ${filled('1', n - 10)}`],
  ['hashes', (n) => filled('#', n)],
  ['lines of a dash and a space', (n) => filled('- \n', n)],
  ['lines of three backticks', (n) => filled('```\n', n)],
  ['opening fences with a word after them and no closing line', (n) => filled('```crate\n', n)],
  ['one fence of that many signs', (n) => '`'.repeat(n)],
  ['one fence of that many tildes and a letter', (n) => `${'~'.repeat(n - 1)}a`],
  ['fences of backticks and of tildes in turn', (n) => filled('```\n~~~\n', n)],
  ['opening fences, each one sign shorter than the one before', (n) => shorterFences(n)],
  ['fences after three blanks with blanks behind them', (n) => filled('   ````   \n', n)],
]

const READ_AS = [
  ['a note', AS_NOTE],
  ['an explanation', AS_EXPLANATION],
] as const

const MOST = 10_000

describe.each(READ_AS)('what a text of marks costs the reader, read as %s', (_name, as) => {
  it.each(TEXTS)('takes steps in step with the text: 10,000 %s', (_text, of) => {
    const half = stepsOf(() => blocksOfMarks(of(MOST / 2), [], as))
    const whole = stepsOf(() => blocksOfMarks(of(MOST), [], as))
    expect(whole).toBeLessThanOrEqual(MOST_STEPS_A_CHARACTER * MOST)
    // Twice the text, twice the steps, and once more the words that are cut at the bound; four times would be the square.
    expect(whole / half).toBeLessThan(3)
  })
})

/** What a unit is made of: the marks in every length, what a link is written with, letters. */
const PIECES = ['*', '**', '***', '[', ']', '(', ')', '](', 'a', ' ', '`', '![', 'p', 'https://e.x', '!', '_', '\\']
const UNITS_A_ROW = 500

describe('units of one to six marks, over and over, read as a note', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('take steps in step with the text: five hundred units %i', (row) => {
    const r = random(4155 + row)
    const over: string[] = []
    for (let n = 0; n < UNITS_A_ROW; n++) {
      const unit = Array.from({ length: 1 + r.int(6) }, () => r.pick(PIECES)).join('')
      const half = stepsOf(() => blocksOfMarks(filled(unit, MOST / 2), [], AS_NOTE))
      const whole = stepsOf(() => blocksOfMarks(filled(unit, MOST), [], AS_NOTE))
      if (whole > MOST_STEPS_A_CHARACTER * MOST || whole >= 3 * Math.max(half, MOST / 2)) over.push(`${JSON.stringify(unit)}: ${half} steps, then ${whole}`)
    }
    expect(over).toEqual([])
  })
})

describe('one line of 140,000 runs', () => {
  const line = `**${'a`b`'.repeat(70_000)}**`

  it('is read as its runs', () => {
    expect(runsOfMarks(line)).toHaveLength(140_000)
  })

  it.each(READ_AS)('is answered, read as %s', (_name, as) => {
    expect(blocksOfMarks(line, [], as).blocks).toHaveLength(1)
  })
})

describe.each(READ_AS)('a text far past the bound of what is typed, read as %s', (_name, as) => {
  const most = as.bounds.typed
  const unit = 'word *more* [a](https://x.example/a) `c`\n'
  const [kept, far] = [filled(unit, most), filled(unit, 5_000_000)]

  it('costs what its characters within the bound cost, and the cut', () => {
    const within = stepsOf(() => blocksOfMarks(kept, [], as))
    expect(stepsOf(() => blocksOfMarks(far, [], as))).toBeLessThanOrEqual(within + most)
  })

  it('is read as its characters within the bound are read', () => {
    expect(blocksOfMarks(far, [], as).blocks).toEqual(blocksOfMarks(kept, [], as).blocks)
  })
})

describe('what is typed in a note past its bound', () => {
  const as = AS_NOTE
  const most = as.bounds.typed
  const words = 'words and more words\n'
  const SAID = `A note has ${most.toLocaleString('en-US')} characters at most: the rest was left out.`

  it('is bounded by the number that bounds its words: a label holds both', () => {
    expect(most).toBe(as.bounds.text)
    expect(typedTooLong(as)).toBe(SAID)
  })

  it('says the bound in its one sentence, once', () => {
    expect(blocksOfMarks('W'.repeat(3 * most), [], as).notes).toEqual([SAID])
    expect(blocksOfMarks(filled(words, most + 1), [], as).notes).toEqual([SAID])
    expect(blocksOfMarks(filled(words, most), [], as).notes).toEqual([])
  })

  it('counts what is typed, the marks too', () => {
    const read = blocksOfMarks(`**${'w'.repeat(most)}**`, [], as)
    expect(read.notes).toEqual([SAID])
    expect(read.blocks).toEqual([{ block: 'text', runs: [{ text: `**${'w'.repeat(most - 2)}` }] }])
  })

  it('is cut before a pair that the bound would cut in two', () => {
    const read = blocksOfMarks(`${'a'.repeat(most - 1)}${of(0xd83d, 0xde00)}zzz`, [], as)
    expect(read.blocks).toEqual([{ block: 'text', runs: [{ text: 'a'.repeat(most - 1) }] }])
    expect(read.notes).toEqual([SAID])
  })
})

describe('what is typed as an explanation', () => {
  const as = AS_EXPLANATION
  const words = as.bounds.text
  const WORDS_SAID = tooLong(as)
  /** A link of one letter with the longest address a link may have, the n-th of its kind. */
  const longLink = (n: number): string => {
    const head = `https://x.example/${n}/`
    return `[a](${head}${'p'.repeat(EXPLAIN_LIMITS.address - head.length)})`
  }

  it('is whole with its words under their bound and long addresses beside them', () => {
    const text = `${'w'.repeat(words - 100)}\n\n${[1, 2, 3].map(longLink).join(' and ')}`
    expect(text.length).toBeGreaterThan(words + 3 * EXPLAIN_LIMITS.address - 100)
    const read = blocksOfMarks(text, [], as)
    expect(read.notes).toEqual([])
    expect(read.blocks).toHaveLength(2)
    expect(read.blocks.flatMap((block) => (block.block === 'text' ? block.runs : [])).filter((run) => run.link !== undefined)).toHaveLength(3)
    expect(readsBack(read.blocks)).toBe(true)
  })

  it('is cut by its words alone: the marks around them are not counted', () => {
    expect(blocksOfMarks(`**${'w'.repeat(words)}**`, [], as)).toMatchObject({ notes: [], blocks: [{ block: 'text', runs: [{ text: 'w'.repeat(words), strong: true }] }] })
    expect(blocksOfMarks(`**${'w'.repeat(words + 1)}**`, [], as)).toMatchObject({ notes: [WORDS_SAID], blocks: [{ block: 'text', runs: [{ text: 'w'.repeat(words), strong: true }] }] })
  })

  it('is cut at the bound of what is typed where addresses alone pass it: forty-nine of the longest kind and more', () => {
    const SAID = 'An explanation is read up to 100,000 typed characters: the rest was left out.'
    const links = (count: number): string => Array.from({ length: count }, (_, n) => longLink(n)).join('')
    const under = blocksOfMarks(links(48), [], as)
    expect(links(48).length).toBeLessThanOrEqual(as.bounds.typed)
    expect(under.notes).toEqual([])
    const past = blocksOfMarks(links(60), [], as)
    expect(typedTooLong(as)).toBe(SAID)
    expect(past.notes).toEqual([SAID])
    expect(past.blocks).toEqual(blocksOfMarks(links(60).slice(0, as.bounds.typed), [], as).blocks)
    expect(past.blocks.flatMap((block) => (block.block === 'text' ? block.runs : [])).filter((run) => run.link !== undefined)).toHaveLength(48)
  })

  it('says the sentence of the words where the words fill before what is typed does', () => {
    expect(blocksOfMarks('W'.repeat(as.bounds.typed + 1), [], as).notes).toEqual([WORDS_SAID])
  })
})

/** Brackets that no closing bracket follows: the pattern of a link has nothing to find at any of them. */
const BRACKETS = [
  ['opening brackets', '['],
  ['brackets that open a picture', '!['],
] as const
/** The askings of a text that is one line: the patterns of a row and of the cleaners, however long the line is. */
const ASKINGS_OF_ONE_LINE = 100

describe.each(READ_AS)('brackets with no closing bracket after them, read as %s', (_name, as) => {
  it.each(BRACKETS)('ask the pattern of a link at none of 10,000 %s', (_text, unit) => {
    const text = filled(unit, MOST)
    expect(askingsOf(() => blocksOfMarks(text, [], as))).toBeLessThanOrEqual(ASKINGS_OF_ONE_LINE)
  })
})

describe('the way back to the field, of what was read as a note', () => {
  const back = (blocks: Parameters<typeof marksOfBlocks>[0]) => (): unknown => [marksOfBlocks(blocks), readsBack(blocks)]

  it.each(TEXTS)('takes steps in step with the text: 10,000 %s', (_text, of) => {
    const half = stepsOf(back(blocksOfMarks(of(MOST / 2), [], AS_NOTE).blocks))
    const whole = stepsOf(back(blocksOfMarks(of(MOST), [], AS_NOTE).blocks))
    expect(whole).toBeLessThanOrEqual(MOST_STEPS_A_CHARACTER * MOST)
    expect(whole).toBeLessThan(3 * Math.max(half, MOST / 2))
  })

  it.each(BRACKETS)('asks the pattern of a link at none of 10,000 %s', (_text, unit) => {
    const blocks = blocksOfMarks(filled(unit, MOST), [], AS_NOTE).blocks
    expect(askingsOf(back(blocks))).toBeLessThanOrEqual(3 * ASKINGS_OF_ONE_LINE)
  })
})

describe('the words of a link', () => {
  const link = (words: string): string => `[${words}](https://x.example/a)`

  it('are 200 characters at the most, with a closing bracket and a round one after them', () => {
    expect(runsOfMarks(link('w'.repeat(200)))).toEqual([{ text: 'w'.repeat(200), link: 'https://x.example/a' }])
    expect(runsOfMarks(link('w'.repeat(201)))).toEqual([{ text: link('w'.repeat(201)) }])
    expect(runsOfMarks(`[${link('w')}`)).toEqual([{ text: '[w', link: 'https://x.example/a' }])
    expect(runsOfMarks(`[a] ${link('w')} [b]`)).toEqual([{ text: '[a] ' }, { text: 'w', link: 'https://x.example/a' }, { text: ' [b]' }])
    expect(runsOfMarks('[](https://x.example/a)')).toEqual([{ text: '[](https://x.example/a)' }])
  })
})
