import { describe, expect, it, vi } from 'vitest'
import { random } from '../persistence/testing/documents'
import type { Random } from '../persistence/testing/documents'
import { createDocument, createNode } from './defaults'
import { linesOf, orderedExplanation, wordsOf } from './explanation'
import { blocksOfMarks, marksOfBlocks, readsBack } from './explanationMarks'
import { AS_EXPLANATION, AS_NOTE, AS_WRITTEN_BY_OPERATION, EXPLAIN_LIMITS, notArrivedWhole, readExplanation, readHeld } from './explanationRead'
import { videoOfAddress } from './explanationVideo'
import { explanationHtml, explanationLines, explanationMarkdown } from './explanationWords'
import { PNG } from './testing/pictures'
import type { ExplanationBlock } from './types'
import { parseDocument, serializeDocument } from './validate'

// The cleaner of words is counted by the letters it is handed, and cleans as it cleans.
const handed = vi.hoisted(() => ({ letters: [] as number[] }))
vi.mock('./line', async (original) => {
  const actual = await original<typeof import('./line')>()
  const cleanerOf: typeof actual.cleanerOf = (cleaning) => {
    const clean = actual.cleanerOf(cleaning)
    return (text) => {
      handed.letters.push(text.length)
      return clean(text)
    }
  }
  return { ...actual, cleanerOf }
})

// The reader of an address is counted, and reads as it reads.
vi.mock('./explanationVideo', async (original) => {
  const actual = await original<typeof import('./explanationVideo')>()
  return { ...actual, videoOfAddress: vi.fn(actual.videoOfAddress) }
})

/**
 * A video in an explanation: the block as the one reader keeps it, the words that say it where words alone are
 * shown, and the line a person types for it. Every name of a video here is made up.
 */

const ID = 'k3_Zq-7Lm0p'
const OTHER = 'Tn5-_xR2wE8'
const of = (...codes: number[]): string => String.fromCharCode(...codes)
const KEPT: ExplanationBlock = { block: 'text', runs: [{ text: 'kept' }] }
const VIDEO: ExplanationBlock = { block: 'video', id: ID, name: 'How the line drains', start: 90 }
const NO_VIDEO = 'Block 1 names no video: its "id" is the eleven letters that name a video on YouTube. It was left out.'
const TWO_AT_MOST = 'An explanation has 2 videos at most: the rest were left out.'
const UNSEEN_READ = 'A line break or a mark that is not seen was read as a space.'
const NAME_CUT = 'The name of a video has 120 characters at most: the rest was left out.'
const named = (name: unknown, id = ID): Record<string, unknown> => ({ block: 'video', id, name })

describe('a video as the one reader keeps it', () => {
  it('keeps the letters, the name and the start, in the order a file writes them', () => {
    const { blocks, notes, unknown } = readExplanation([{ start: 90, name: 'How the line drains', id: ID, block: 'video' }])
    expect({ blocks, notes, unknown }).toEqual({ blocks: [VIDEO], notes: [], unknown: [] })
    expect(Object.keys(blocks[0])).toEqual(['block', 'id', 'name', 'start'])
    expect(readExplanation([{ block: 'video', id: ID }]).blocks).toEqual([{ block: 'video', id: ID, name: '' }])
    expect(readHeld([VIDEO]).blocks).toEqual([VIDEO])
    expect(Object.keys(orderedExplanation({ id: 'x_1', blocks: [{ start: 90, name: 'n', id: ID, block: 'video' }] }).blocks[0])).toEqual(['block', 'id', 'name', 'start'])
  })

  it('leaves out, and says, a video whose id is not the eleven letters; the rest stays', () => {
    const ill = [ID.slice(0, 10), `${ID}x`, `https://youtu.be/${ID}`, `${ID.slice(0, 8)}%70`, `${ID.slice(0, 10)}\n`, '', 7, null, [ID], { id: ID }]
    for (const id of ill) expect(readExplanation([{ block: 'video', id, name: 'A talk' }, KEPT]), String(id)).toEqual({ blocks: [KEPT], notes: [NO_VIDEO], unknown: [] })
    expect(readExplanation([{ block: 'video', name: 'A talk' }, KEPT]).notes).toEqual([NO_VIDEO])
  })

  it('keeps a start that is whole seconds from 1 to 86,400, and reads any other as left out, with a sentence', () => {
    for (const start of [1, 90, 86_400]) expect(readExplanation([{ block: 'video', id: ID, name: '', start }]), String(start)).toEqual({ blocks: [{ block: 'video', id: ID, name: '', start }], notes: [], unknown: [] })
    for (const start of ['90&autoplay=1', '90', -0, 0, -1, 1.5, 1e308, 86_401, true, [90]]) {
      expect(readExplanation([{ block: 'video', id: ID, name: '', start }]), String(start)).toEqual({
        blocks: [{ block: 'video', id: ID, name: '' }],
        notes: ['Block 1: "start" is a whole number of seconds from 1 to 86,400, or left out. It was read as left out.'],
        unknown: [],
      })
    }
  })

  it('keeps 120 letters of a name and says that it left the rest out, on one line, with nothing unseen in it', () => {
    expect(EXPLAIN_LIMITS.videoName).toBe(120)
    expect(readExplanation([named('n'.repeat(121))])).toEqual({ blocks: [named('n'.repeat(120))], notes: [NAME_CUT], unknown: [] })
    const turned = readExplanation([{ block: 'video', id: ID, name: `A talk${of(0x202e)}gnp.exe\nsecond line` }])
    expect(turned).toEqual({ blocks: [{ block: 'video', id: ID, name: 'A talk gnp.exe second line' }], notes: [UNSEEN_READ], unknown: [] })
    expect(readExplanation([{ block: 'video', id: ID, name: 7 }])).toEqual({ blocks: [{ block: 'video', id: ID, name: '' }], notes: ['Block 1 does not name the video in words: it is kept without a name.'], unknown: [] })
  })

  it('says every property it does not know, and keeps none', () => {
    const raw = JSON.parse(`[{"block":"video","id":"${ID}","name":"A talk","host":"evil.example","src":"https://evil.example/","__proto__":{"start":5}}]`)
    const { blocks, notes, unknown } = readExplanation(raw)
    expect(blocks).toEqual([{ block: 'video', id: ID, name: 'A talk' }])
    expect(Object.keys(blocks[0])).toEqual(['block', 'id', 'name'])
    expect(notes).toEqual([])
    expect(unknown).toEqual(['host', 'src', '__proto__'].map((key) => ({ on: 'a block of an explanation', key })))
    // What stands on a prototype makes no video.
    expect(readExplanation(JSON.parse(`[{"__proto__":{"block":"video","id":"${ID}"}}]`)).blocks).toEqual([])
  })

  it('keeps two videos of an explanation and leaves the others out with one sentence', () => {
    const four = [ID, OTHER, ID, OTHER].map((id) => ({ block: 'video', id, name: '' }))
    expect(readExplanation([...four, KEPT])).toEqual({ blocks: [{ block: 'video', id: ID, name: '' }, { block: 'video', id: OTHER, name: '' }, KEPT], notes: [TWO_AT_MOST], unknown: [] })
  })

  it('stops at its bound of blocks where it is handed 5,000 videos, and keeps two', () => {
    const { blocks, notes } = readExplanation(Array.from({ length: 5_000 }, () => ({ block: 'video', id: ID, name: 'again' })))
    expect(blocks).toHaveLength(2)
    expect(notes).toEqual(['An explanation has 40 blocks at most: the rest was left out.', TWO_AT_MOST])
  })

  it('is of a kind that is not known where a note is read, and where an operation writes', () => {
    for (const as of [AS_NOTE, AS_WRITTEN_BY_OPERATION]) expect(readExplanation([VIDEO, KEPT], as), as.named).toEqual({ blocks: [KEPT], notes: ['Block 1 is of a kind this app does not know: it was left out.'], unknown: [] })
  })
})

describe('the name of a video that is longer than a name may be', () => {
  const LONG = 'n'.repeat(121)
  const typed = (name: string): string => `![${name}](https://youtu.be/${ID})`

  it('says nothing of a name of 120 letters, nor of blanks behind them', () => {
    for (const name of ['n'.repeat(120), `${'n'.repeat(120)}   `, `${'n'.repeat(120)}${of(0xa0, 0xa0)}`]) expect(readExplanation([named(name)]), `${name.length} letters`).toEqual({ blocks: [named('n'.repeat(120))], notes: [], unknown: [] })
  })

  it('is said once however many names are cut', () => {
    expect(readExplanation([named(LONG), KEPT, named(`${LONG} again`, OTHER)]).notes).toEqual([NAME_CUT])
    expect(readExplanation([named(LONG), named(LONG, OTHER), named(LONG), named(LONG, OTHER)]).notes).toEqual([NAME_CUT, TWO_AT_MOST])
  })

  it('is said once of a name of 100,000 letters, which the cleaner of words is handed once, and holds no letter of the name', () => {
    handed.letters.length = 0
    const { blocks, notes } = readExplanation([named('q'.repeat(100_000))])
    expect(handed.letters).toEqual([100_000])
    expect(blocks).toEqual([named('q'.repeat(120))])
    expect(notes).toEqual([NAME_CUT])
    expect(NAME_CUT).not.toContain('q')
    // Markup and a mark that turns the direction of text: the sentences are the reader's own, to the letter.
    const hostile = `${of(60)}b${of(62)}${of(0x202e)}${'z'.repeat(300)}`
    expect(readExplanation([named(hostile)]).notes).toEqual([UNSEEN_READ, NAME_CUT])
  })

  it('is not said of a name that is no text: that says what it said', () => {
    for (const name of [7, ['n'.repeat(500)], { length: 500 }]) expect(readExplanation([named(name)]).notes, JSON.stringify(name).slice(0, 20)).toEqual(['Block 1 does not name the video in words: it is kept without a name.'])
  })

  it('is among the sentences of a typed line whose name has 121 letters, and not of one of 120', () => {
    expect(blocksOfMarks(typed(LONG))).toEqual({ blocks: [named('n'.repeat(120))], notes: [NAME_CUT], unknown: [] })
    expect(blocksOfMarks(typed('n'.repeat(120)))).toEqual({ blocks: [named('n'.repeat(120))], notes: [], unknown: [] })
  })

  it('opens a file with such a name as the blocks it had, with one repair more', () => {
    const file = (name: string): unknown => {
      const doc = createDocument()
      doc.nodes.a = { ...createNode({ layerId: doc.layers[0].id, id: 'a' }), explainedBy: 'x_1' }
      doc.explanations = { x_1: { id: 'x_1', blocks: [KEPT, { block: 'video', id: ID, name: '' }] } }
      const raw = JSON.parse(serializeDocument(doc))
      raw.explanations.x_1.blocks[1].name = name
      return raw
    }
    const fits = parseDocument(file('n'.repeat(120)))
    const long = parseDocument(file(LONG))
    expect([fits.repairs, fits.warnings]).toEqual([0, []])
    expect([long.repairs, long.warnings]).toEqual([1, [`Explanation "x_1": ${NAME_CUT}`]])
    expect(long.doc.explanations).toEqual({ x_1: { id: 'x_1', blocks: [KEPT, named('n'.repeat(120))] } })
    expect(long.doc.explanations).toEqual(fits.doc.explanations)
  })

  it('counts a pasted explanation with such a name as one that did not come along whole', () => {
    const came = (name: string) => ({ x_1: { id: 'x_1', blocks: [KEPT, named(name)] } })
    const arrived = { x_1: { id: 'x_1', blocks: [KEPT, { block: 'video', id: ID, name: 'n'.repeat(120) }] as ExplanationBlock[] } }
    expect([notArrivedWhole(came('n'.repeat(120)), arrived), notArrivedWhole(came(LONG), arrived)]).toEqual([0, 1])
  })

  it('is said of nothing else: what a picture shows, a sticky note and the text of an operation read as they read', () => {
    // What a picture shows is cut at its own bound, and no sentence says so.
    expect(readExplanation([{ block: 'picture', src: PNG, alt: 'a'.repeat(EXPLAIN_LIMITS.alt + 1) }])).toEqual({ blocks: [{ block: 'picture', src: PNG, alt: 'a'.repeat(EXPLAIN_LIMITS.alt) }], notes: [], unknown: [] })
    for (const as of [AS_NOTE, AS_WRITTEN_BY_OPERATION]) {
      expect(readExplanation([named(LONG), KEPT], as).notes, as.named).toEqual(['Block 1 is of a kind this app does not know: it was left out.'])
      const read = blocksOfMarks(typed(LONG), [], as)
      expect(read.blocks.some((block) => block.block === 'video'), as.named).toBe(false)
      expect(read.notes, as.named).not.toContain(NAME_CUT)
    }
  })
})

describe('a video where words alone are shown', () => {
  const NAMED: ExplanationBlock[] = [KEPT, VIDEO, { block: 'video', id: OTHER, name: '' }]

  it('is (video: its name), and (video) with no name', () => {
    expect(wordsOf(NAMED)).toBe('kept (video: How the line drains) (video)')
    expect(linesOf(VIDEO)).toEqual([])
  })

  it('is the same words as Markdown, as HTML and as plain lines, and no format writes an address or the letters', () => {
    const plain = (words: string): string => words
    const written = [explanationMarkdown(NAMED, { level: 2, text: plain }), explanationHtml(NAMED, { level: 2, text: plain }), explanationLines(NAMED)]
    expect(written[0]).toEqual(['kept', '(video: How the line drains)', '(video)'])
    expect(written[1]).toEqual(['<p>kept</p>', '<p>(video: How the line drains)</p>', '<p>(video)</p>'])
    expect(written[2]).toEqual(['kept', '(video: How the line drains)', '(video)'])
    expect(written.flat().join(' ')).not.toMatch(/youtu|https|k3_Zq|Tn5-_x/)
  })
})

const LINE = `![How the line drains](https://youtu.be/${ID}?t=90)`
const WRITTEN = `![How the line drains](https://www.youtube.com/watch?v=${ID}&t=90s)`

describe('the line of a video as it is typed', () => {
  it('is the video where the line is only its mark, among the lines of a paragraph too', () => {
    expect(blocksOfMarks(LINE)).toEqual({ blocks: [VIDEO], notes: [], unknown: [] })
    expect(blocksOfMarks(`  ${LINE}  `).blocks).toEqual([VIDEO])
    expect(blocksOfMarks(`before\n${LINE}\nafter`).blocks).toEqual([{ block: 'text', runs: [{ text: 'before' }] }, VIDEO, { block: 'text', runs: [{ text: 'after' }] }])
    expect(blocksOfMarks(`![](https://www.youtube.com/watch?v=${OTHER}&list=PLmadeUp0001)`).blocks).toEqual([{ block: 'video', id: OTHER, name: '' }])
  })

  it('is written back by the address the app makes, and reads back as itself', () => {
    expect(marksOfBlocks([KEPT, VIDEO])).toBe(`kept\n\n${WRITTEN}`)
    expect(blocksOfMarks(WRITTEN).blocks).toEqual([VIDEO])
    expect(readsBack([KEPT, VIDEO, { block: 'video', id: OTHER, name: '' }])).toBe(true)
    // A bracket would end the name: it is written as a round one, and the marks then say another name.
    expect(readsBack([{ block: 'video', id: ID, name: 'Part [2]' }])).toBe(false)
  })

  it('keeps two typed videos and leaves a third out with the one sentence', () => {
    const { blocks, notes } = blocksOfMarks([LINE, 'words', LINE, LINE].join('\n'))
    expect(blocks.map((block) => block.block)).toEqual(['video', 'text', 'video'])
    expect(notes).toEqual([TWO_AT_MOST])
  })

  /** Lines that are no line of a video: each reads with videos as it reads without them. */
  const AS_BEFORE = [
    `[How the line drains](https://youtu.be/${ID})`,
    `https://youtu.be/${ID}`,
    `See ![How the line drains](https://youtu.be/${ID})`,
    `![How the line drains](https://youtu.be/${ID}) and words`,
    `- ![How the line drains](https://youtu.be/${ID})`,
    `# ![How the line drains](https://youtu.be/${ID})`,
    `!![How the line drains](https://youtu.be/${ID})`,
    `![How the line drains](http://youtu.be/${ID})`,
    `![How the line drains](https://youtu.be/${ID.slice(0, 10)})`,
    `![How the line drains](https://www.youtube.com.evil.example/watch?v=${ID})`,
    `![a chart](https://x.example/chart.png)`,
    `![${'n'.repeat(201)}](https://youtu.be/${ID})`,
    `![How the line drains](picture 1)`,
    `![How the line drains] (https://youtu.be/${ID})`,
  ]

  it('reads every other line to the letter as it reads without videos', () => {
    for (const line of AS_BEFORE) {
      const read = blocksOfMarks(line)
      expect(read, line).toEqual(blocksOfMarks(line, [], AS_WRITTEN_BY_OPERATION))
      expect(read.blocks.some((block) => block.block === 'video'), line).toBe(false)
    }
  })

  it('is the link it was in a note, with the sentence of a picture by its address', () => {
    expect(blocksOfMarks(LINE, [], AS_NOTE)).toEqual({
      blocks: [{ block: 'text', runs: [{ text: 'How the line drains', link: `https://youtu.be/${ID}?t=90` }] }],
      notes: ['A picture by its address is shown as a link: nothing is loaded from elsewhere when a note shows.'],
      unknown: [],
    })
  })

  it('leaves what a file holds as it is: a link to a video, its bare address, and a mark before a link', () => {
    const link = `https://www.youtube.com/watch?v=${ID}`
    const linked: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'Watch the talk', link }] }]
    const bare: ExplanationBlock[] = [{ block: 'text', runs: [{ text: link }] }]
    for (const blocks of [linked, bare]) {
      expect(readExplanation(blocks).blocks).toEqual(blocks)
      expect(blocksOfMarks(marksOfBlocks(blocks)).blocks).toEqual(blocks)
      expect(readsBack(blocks)).toBe(true)
    }
    // A mark and then a link: the card draws the two runs; the marks cannot say them, and the dialog is told so.
    const marked: ExplanationBlock[] = [{ block: 'text', runs: [{ text: '!' }, { text: 'Watch the talk', link }] }]
    expect(readExplanation(marked).blocks).toEqual(marked)
    expect(readsBack(marked)).toBe(false)
  })

  it('keeps an explanation that is a video and nothing else', () => {
    expect(readExplanation({ id: 'x_1', blocks: [VIDEO] })).toEqual({ blocks: [VIDEO], notes: [], unknown: [] })
  })
})

const NAME_PIECES = ['How', 'the', 'line', 'drains', 'part', '2', 'a', '(live)', 'Q&A', '`code`', '*star*', 'x_y', '#', '-', '1.', '!', '?']
const WORD_PIECES = ['Reads', 'the', 'ticket', 'and', 'writes', 'a', 'change', '7']

function seededBlocks(r: Random): ExplanationBlock[] {
  const words = (): string => Array.from({ length: 1 + r.int(5) }, () => r.pick(WORD_PIECES)).join(' ')
  const video = (): ExplanationBlock => {
    const name = Array.from({ length: r.int(6) }, () => r.pick(NAME_PIECES)).join(' ')
    const id = Array.from({ length: 11 }, () => r.pick([...'abcXYZ019_-'])).join('')
    return r.int(2) === 0 ? { block: 'video', id, name } : { block: 'video', id, name, start: 1 + r.int(86_400) }
  }
  const other = (): ExplanationBlock => r.pick<() => ExplanationBlock>([() => ({ block: 'text', runs: [{ text: words() }] }), () => ({ block: 'heading', runs: [{ text: words() }] }), () => ({ block: 'list', ordered: r.int(2) === 0, items: [[{ text: words() }]] })])()
  const videos = r.int(3)
  const blocks = Array.from({ length: 1 + r.int(5) }, other)
  for (let n = 0; n < videos; n++) blocks.splice(r.int(blocks.length + 1), 0, video())
  // Two lists of one kind with nothing between them are one list when typed: a paragraph parts them.
  return blocks.flatMap((block, i) => (i > 0 && block.block === 'list' && blocks[i - 1].block === 'list' ? [{ block: 'text', runs: [{ text: 'and' }] } as ExplanationBlock, block] : [block]))
}

describe('explanations with videos, made from a number', () => {
  it('500 are written as marks and read back as the same blocks', () => {
    const r = random(2_745)
    let videos = 0
    for (let n = 0; n < 500; n++) {
      const blocks = seededBlocks(r)
      videos += blocks.filter((block) => block.block === 'video').length
      const marks = marksOfBlocks(blocks)
      expect(blocksOfMarks(marks), marks).toEqual({ blocks, notes: [], unknown: [] })
    }
    expect(videos).toBeGreaterThan(300)
  })
})

describe('what the line of a video costs', () => {
  it('reads one address a line at the most: a text of 100,000 typed letters of such lines, by a count', () => {
    const line = `![n](https://youtu.be/${ID})`
    const text = `${line}\n`.repeat(Math.ceil(150_000 / (line.length + 1)))
    const whole = Math.floor(AS_EXPLANATION.bounds.typed / (line.length + 1))
    expect(AS_EXPLANATION.bounds.typed % (line.length + 1)).not.toBe(line.length)
    const counted = vi.mocked(videoOfAddress)
    counted.mockClear()
    const { blocks } = blocksOfMarks(text)
    expect(counted).toHaveBeenCalledTimes(whole)
    expect(whole).toBe(2_857)
    expect(blocks.filter((block) => block.block === 'video')).toHaveLength(2)
  })
})
