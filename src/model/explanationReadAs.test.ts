import { describe, expect, it } from 'vitest'
import { SAMPLES, loadSample } from '../samples'
import { blocksOfMarks, marksOfBlocks, PICTURE_BY_ADDRESS } from './explanationMarks'
import { AS_EXPLANATION, AS_NOTE, EXPLAIN_LIMITS, PICTURES_AT_MOST, readExplanation } from './explanationRead'
import type { ExplanationBlock } from './types'
import { LIMITS } from './validate'

/**
 * The one reader of marks reads more than an explanation: whoever asks says what is read (`ReadAs`: its bounds
 * and the noun of the sentences about what was left out). Held here: a note is read with a note's bounds and
 * said as a note, and whoever does not say is answered as an explanation was before, to the letter.
 */

const LINE = 100
/** So many characters as lines of one paragraph: letters, with a line break at the end of every hundredth. */
const linesOf = (characters: number): string => Array.from({ length: characters }, (_, i) => (i % LINE === LINE - 1 && i < characters - 1 ? '\n' : 'a')).join('')
const paragraphs = (count: number): string => Array.from({ length: count }, (_, i) => `Paragraph ${i + 1}`).join('\n\n')
const list = (count: number): string => Array.from({ length: count }, (_, i) => `- item ${i + 1}`).join('\n')
/** A line of so many runs: every other word in code. */
const runs = (count: number): string => Array.from({ length: count }, (_, i) => (i % 2 === 0 ? 'w' : '`c`')).join('')
const picture = (n: number): string => `data:image/png;base64,iVBORw0KGgo${'A'.repeat(20 + n)}`

describe('a note read by the one reader of marks', () => {
  it('is read whole at the most characters a label holds, with nothing said', () => {
    const typed = linesOf(LIMITS.label)
    expect(typed).toHaveLength(10_000)
    expect(blocksOfMarks(typed, [], AS_NOTE)).toEqual({ blocks: [{ block: 'text', runs: [{ text: typed }] }], notes: [], unknown: [] })
  })

  it('holds as many characters as a label does', () => {
    expect(AS_NOTE.bounds.text).toBe(LIMITS.label)
  })

  it('is cut past that, and says so as a note', () => {
    const read = readExplanation([{ block: 'text', runs: 'a'.repeat(LIMITS.label + 1) }], AS_NOTE)
    expect(read.blocks).toEqual([{ block: 'text', runs: [{ text: 'a'.repeat(LIMITS.label) }] }])
    expect(read.notes).toEqual(['A note has 10,000 characters at most: the rest was left out.'])
  })

  it('shows 200 blocks, and of 201 the first 200 with one sentence', () => {
    expect(blocksOfMarks(paragraphs(200), [], AS_NOTE)).toMatchObject({ blocks: { length: 200 }, notes: [] })
    const read = blocksOfMarks(paragraphs(201), [], AS_NOTE)
    expect(read.blocks).toHaveLength(200)
    expect(read.blocks[199]).toEqual({ block: 'text', runs: [{ text: 'Paragraph 200' }] })
    expect(read.notes).toEqual(['A note has 200 blocks at most: the rest was left out.'])
  })

  it('shows 100 items of a list, and of 101 the first 100 with one sentence', () => {
    expect(blocksOfMarks(list(100), [], AS_NOTE)).toMatchObject({ blocks: [{ items: { length: 100 } }], notes: [] })
    const read = blocksOfMarks(list(101), [], AS_NOTE)
    expect(read.blocks).toMatchObject([{ block: 'list', items: { length: 100 } }])
    expect(read.notes).toEqual(['Block 1 has more than 100 items: the rest was left out.'])
  })

  it('shows 80 runs of a line, and of 81 the first 80 with one sentence', () => {
    expect(blocksOfMarks(runs(80), [], AS_NOTE)).toMatchObject({ blocks: [{ runs: { length: 80 } }], notes: [] })
    const read = blocksOfMarks(runs(81), [], AS_NOTE)
    expect(read.blocks).toMatchObject([{ block: 'text', runs: { length: 80 } }])
    expect(read.notes).toEqual(['Block 1 has more than 80 runs: the rest was left out.'])
  })

  it('holds four pictures, and says of a fifth that a note has no more', () => {
    const inHand = [1, 2, 3, 4, 5].map(picture)
    const read = blocksOfMarks(inHand.map((_, i) => `![p](picture ${i + 1})`).join('\n'), inHand, AS_NOTE)
    expect(read.blocks.map((block) => block.block)).toEqual(['picture', 'picture', 'picture', 'picture'])
    expect(read.notes).toEqual(['A note has 4 pictures at most: the rest were left out.'])
  })

  it('shows a picture by its address as a link, and says where nothing is loaded: when a note shows', () => {
    const read = blocksOfMarks('![A chart](https://charts.example/a.png)', [], AS_NOTE)
    expect(read.blocks).toEqual([{ block: 'text', runs: [{ text: 'A chart', link: 'https://charts.example/a.png' }] }])
    expect(read.notes).toEqual(['A picture by its address is shown as a link: nothing is loaded from elsewhere when a note shows.'])
  })

  it('answers what is no list of blocks as a note', () => {
    expect(readExplanation('words', AS_NOTE)).toEqual({ blocks: [], notes: ['A note is a list of blocks.'], unknown: [] })
  })

  it('names in no sentence an explanation or a card, whatever was left out', () => {
    const typed = [paragraphs(201), list(101), runs(81), '![A chart](https://charts.example/a.png)', '![p](picture 7)', 'words ![p](picture 1)', '[words](ftp://files.example/a)'].join('\n\n')
    const written: unknown[] = [{ block: 'table' }, 'words', { block: 'text' }, { block: 'list' }, { block: 'picture', src: 'https://charts.example/a.png' }, { block: 'text', runs: [{ text: 'a', strong: 1, link: 'ftp://files.example/a' }] }]
    const sentences = [
      ...blocksOfMarks(typed, [], AS_NOTE).notes,
      ...blocksOfMarks([linesOf(LIMITS.label + 1), ...[1, 2, 3, 4, 5].map((n) => `![p](picture ${n})`)].join('\n\n'), [1, 2, 3, 4, 5].map(picture), AS_NOTE).notes,
      ...readExplanation(written, AS_NOTE).notes,
      ...readExplanation(null, AS_NOTE).notes,
    ]
    expect(sentences.length).toBeGreaterThan(12)
    expect(sentences.filter((sentence) => /explanation|card/i.test(sentence))).toEqual([])
  })
})

describe('the sentences about one text of marks', () => {
  const lines = Array.from({ length: 99 }, (_, n) => `![p](picture ${n + 1})`).join('\n')

  it.each([['a note', AS_NOTE], ['an explanation', AS_EXPLANATION]] as const)('are twenty at the most, those of the marks among them: read as %s', (_name, as) => {
    const notes = blocksOfMarks(lines, [], as).notes
    expect(notes).toHaveLength(EXPLAIN_LIMITS.notes)
    expect(notes[0]).toBe('There is no picture 1: that line is kept as words.')
    expect(new Set(notes).size).toBe(EXPLAIN_LIMITS.notes)
  })

  it('begin with those of the reader of words, where both speak', () => {
    const notes = blocksOfMarks(`${paragraphs(201)}\n\n${lines}`, [], AS_NOTE).notes
    expect(notes).toHaveLength(EXPLAIN_LIMITS.notes)
    expect(notes[0]).toBe('A note has 200 blocks at most: the rest was left out.')
  })
})

describe('what the reader is asked to read', () => {
  it.each([['a note', AS_NOTE], ['an explanation', AS_EXPLANATION]] as const)('cannot be changed while the app runs: %s', (_name, as) => {
    expect(Object.isFrozen(as)).toBe(true)
    expect(Object.isFrozen(as.bounds)).toBe(true)
    expect(() => Object.assign(as.bounds, { text: 5 })).toThrow(TypeError)
  })
})

describe('the name of a property that the reader does not know', () => {
  const of = (...codes: number[]): string => String.fromCharCode(...codes)
  const run = (more: object): unknown => [{ block: 'text', runs: [{ text: 'words', ...more }] }]

  it.each([['a note', AS_NOTE], ['an explanation', AS_EXPLANATION]] as const)('is said with what carried it, in the noun of what is read: %s', (noun, as) => {
    const raw = { id: 'x', owner: 1, blocks: [{ block: 'text', shade: 2, runs: [{ text: 'words', colour: 3 }] }] }
    expect(readExplanation(raw, as).unknown).toEqual([
      { on: noun, key: 'owner' },
      { on: `a block of ${noun}`, key: 'shade' },
      { on: `a run of ${noun}`, key: 'colour' },
    ])
  })

  it('is said in 60 characters at the most, however long it is', () => {
    const [{ key }] = readExplanation(run({ [`colour${'z'.repeat(100_000)}`]: 1 }), AS_NOTE).unknown
    expect(key).toBe(`colour${'z'.repeat(54)}`)
    expect(EXPLAIN_LIMITS.key).toBe(60)
  })

  it('is said with a space where a control or a mark that turns the text stood', () => {
    const name = `k${of(0x1b)}[31m${of(0x202e)}${of(0x2066)}colour${of(0x7)}${of(0x200f)}`
    expect(readExplanation(run({ [name]: 1 })).unknown).toEqual([{ on: 'a run of an explanation', key: 'k [31m colour' }])
  })

  it('is said once where two names are said the same', () => {
    const long = `colour${'z'.repeat(60)}`
    expect(readExplanation(run({ [`${long}a`]: 1, [`${long}b`]: 2, [`colour${of(0x200b)}`]: 3, colour: 4 }), AS_NOTE).unknown).toEqual([
      { on: 'a run of a note', key: `colour${'z'.repeat(54)}` },
      { on: 'a run of a note', key: 'colour' },
    ])
  })

  it('never ends in half of a pair', () => {
    const [{ key }] = readExplanation(run({ [`${'z'.repeat(59)}${of(0xd83d, 0xde00)}z`]: 1 })).unknown
    expect(key).toBe('z'.repeat(59))
  })
})

describe('whoever does not say what is read', () => {
  const written: unknown[] = [
    ...Array.from({ length: 41 }, () => ({ block: 'text', runs: 'a'.repeat(100) })),
    { block: 'list', items: Array.from({ length: 31 }, () => 'item') },
  ]

  it('is answered as an explanation is', () => {
    expect(readExplanation(written)).toEqual(readExplanation(written, AS_EXPLANATION))
    expect(blocksOfMarks(paragraphs(41))).toEqual(blocksOfMarks(paragraphs(41), [], AS_EXPLANATION))
  })

  it('meets the bounds of an explanation as they were', () => {
    expect(AS_EXPLANATION.bounds).toMatchObject({ text: 4_000, blocks: 40, items: 30, runs: 80 })
    expect(AS_EXPLANATION.bounds).toMatchObject({ text: EXPLAIN_LIMITS.text, blocks: EXPLAIN_LIMITS.blocks, items: EXPLAIN_LIMITS.items, runs: EXPLAIN_LIMITS.runs })
    expect(Object.keys(AS_EXPLANATION.bounds).sort()).toEqual(['blocks', 'items', 'runs', 'text', 'typed'])
  })

  it('reads the sentences of an explanation, to the letter', () => {
    expect(readExplanation(written).notes).toEqual(['An explanation has 40 blocks at most: the rest was left out.'])
    expect(readExplanation([{ block: 'text', runs: 'a'.repeat(4_001) }]).notes).toEqual(['An explanation has 4,000 characters at most: the rest was left out.'])
    expect(readExplanation([written[41]]).notes).toEqual(['Block 1 has more than 30 items: the rest was left out.'])
    expect(readExplanation('words').notes).toEqual(['An explanation is a list of blocks.'])
    expect(PICTURES_AT_MOST).toBe('An explanation has 4 pictures at most: the rest were left out.')
    expect(PICTURE_BY_ADDRESS).toBe('A picture by its address is shown as a link: nothing is loaded from elsewhere when a card shows. To show the picture itself, use "Add a picture".')
    expect(blocksOfMarks('![A chart](https://charts.example/a.png)').notes).toEqual([PICTURE_BY_ADDRESS])
  })
})

describe('the explanations of the examples', () => {
  const shipped: Array<[example: string, id: string, blocks: ExplanationBlock[]]> = SAMPLES.flatMap(({ id }) =>
    Object.values(loadSample(id)?.explanations ?? {}).map((explanation): [string, string, ExplanationBlock[]] => [id, explanation.id, explanation.blocks]),
  )

  it('are read as they are written, byte for byte, with nothing said', () => {
    expect(shipped.length).toBeGreaterThan(20)
    for (const [example, id, blocks] of shipped) {
      const read = readExplanation(blocks)
      expect(JSON.stringify(read.blocks), `${example}: ${id}`).toBe(JSON.stringify(blocks))
      expect([read.notes, read.unknown], `${example}: ${id}`).toEqual([[], []])
    }
  })

  it('are typed, each of them, with a tenth of the bound of what is typed at the most', () => {
    const longest = Math.max(...shipped.map(([, , blocks]) => marksOfBlocks(blocks).length))
    expect(longest).toBeGreaterThan(0)
    expect(longest).toBeLessThanOrEqual(AS_EXPLANATION.bounds.typed / 10)
  })
})
