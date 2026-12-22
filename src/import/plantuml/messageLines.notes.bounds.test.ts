import { describe, expect, it, vi } from 'vitest'
import { timesAsked } from '../../fromFile/testing/asked'
import type { ArchDocument } from '../../model/types'
import { FACTORY_LIMITS, parseDocument } from '../../model/validate'
import { IMPORT_LIMITS } from '../limits'
import type { Imported } from '../result'
import { SEQUENCE_LIMITS } from '../sequence/sequenceLimits'
import type { SequenceEvent } from '../sequence/sequenceRead'
import { importer } from './index'
import { PLANTUML_LIMITS } from './limits'
import { messageReader } from './messageLines'
import { diagramOf, sequenceOf } from './testing/text'

/** How many signs the walk took as the first signs of a text: the words that it gathers and keeps go that way alone. */
const taken = vi.hoisted(() => ({ signs: 0 }))

vi.mock('./label', async (original) => {
  const real = await original<typeof import('./label')>()
  const counting: typeof real.firstSigns = (text, most) => {
    const first = real.firstSigns(text, most)
    taken.signs += first.length
    return first
  }
  return { ...real, firstSigns: counting }
})

type Note = Extract<SequenceEvent, { kind: 'note' }>
type Opened = Extract<Imported, { doc: ArchDocument }>

const MOST = SEQUENCE_LIMITS.drawnOfEach
const STEPS = FACTORY_LIMITS.steps
const LABEL = IMPORT_LIMITS.labelCharacters
const FIRST = 'Typesetter -> Press'
/** The signs of the two names of the first message, which the walk takes too. */
const NAMES = 'Typesetter'.length + 'Press'.length

/** The notes that the walk hands on of these lines, with what it counted and how many signs it took on the way. */
function read(lines: readonly string[]) {
  taken.signs = 0
  const { sequence, leftOut } = sequenceOf(diagramOf(...lines))
  return { notes: sequence.events.filter((event): event is Note => event.kind === 'note'), labels: sequence.participants.map((one) => one.label), leftOut, signs: taken.signs }
}

/** What the reader answers to a file. */
const answered = (...lines: string[]): Promise<Imported> => importer.read(diagramOf(...lines), 'press.puml')

/** What the reader makes of a file that it opens. It throws where the file is refused. */
async function opened(...lines: string[]): Promise<Opened> {
  const made = await answered(...lines)
  if ('refused' in made) throw new Error(`refused: ${JSON.stringify(made.refused)}`)
  return made
}

/** The captions of the story of a diagram that was opened, in their order. */
const captions = (made: Opened): string[] => (made.doc.factory?.scenarios?.[0]?.steps ?? []).map((step) => step.say ?? '')
const readBack = (made: Opened): unknown => parseDocument(JSON.parse(JSON.stringify(made.doc)))
/** What the sentence after opening says as left out: the count of each kind. */
const leftOut = (made: Opened): Record<string, number> => Object.fromEntries(made.leftOut.map((one) => [one.kind, one.count]))
const sign = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('the bounds of the notes of a PlantUML sequence diagram', () => {
  it('counts no note twice and loses none: the steps of the story and what is said as left out add up to the messages, the notes and the dividers of the file', async () => {
    const lines: string[] = []
    for (let at = 0; at < 450; at++) {
      lines.push(at % 2 === 0 ? 'Typesetter -> Press' : 'Press --> Typesetter')
      if (at % 7 === 0 && at < 420) lines.push(`note over Press: Sheet ${at}`)
      if (at % 22 === 0 && at < 440) lines.push(`== Run ${at} ==`)
    }
    const kinds = lines.map((line) => (line.startsWith('note') ? 'notes' : line.startsWith('==') ? 'dividers' : 'untold'))
    const count = (among: readonly string[], kind: string): number => among.filter((one) => one === kind).length
    expect([count(kinds, 'untold'), count(kinds, 'notes'), count(kinds, 'dividers')]).toEqual([450, 60, 20])
    const made = await opened(...lines)
    const after = kinds.slice(STEPS)
    expect(made.storySteps).toBe(STEPS)
    expect(leftOut(made)).toEqual({ untold: count(after, 'untold'), notes: count(after, 'notes'), dividers: count(after, 'dividers') })
    // Each note among the first lines has a step of its own.
    expect(captions(made).filter((say) => say.startsWith('Note at Press: Sheet ')).length).toBe(count(kinds.slice(0, STEPS), 'notes'))
    expect(readBack(made)).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('copies of a note of 49,000 lines no more signs than one label holds, with its end word and with none', () => {
    const lines = Array.from({ length: 49_000 }, () => 'w'.repeat(40))
    const closed = read([FIRST, 'note over Press', ...lines, 'end note'])
    expect(closed.notes.map((note) => [note.at, note.words.length])).toEqual([[[1], LABEL]])
    expect(closed.leftOut).toEqual({})
    // Once as the lines are gathered and once as the words of the label are kept.
    expect(closed.signs).toBeLessThanOrEqual(2 * LABEL + NAMES)
    const open = read([FIRST, 'note over Press', ...lines])
    expect([open.notes, open.leftOut]).toEqual([[], { notes: 1, notRead: 1 }])
    expect(open.signs).toBeLessThanOrEqual(LABEL + NAMES)
  })

  it.each([
    ['colons', 'over ', 0x3a, { notes: 1 }],
    ['quotes', 'over ', 0x22, { notes: 1, notRead: 1 }],
    ['commas', 'over ', 0x2c, { notes: 1, notRead: 1 }],
    ['the sign of a colour', 'over ', 0x23, { notes: 1, notRead: 1 }],
    ['the sign of a colour after a side', 'left ', 0x23, { styles: 1, notes: 1, notRead: 1 }],
  ])('reads the line of a note that is as long as a line may be and holds %s alone without asking a pattern, and keeps nothing of it', (_, side, code, leftOut) => {
    const head = `note ${side}`
    const line = `${head}${String.fromCodePoint(code).repeat(PLANTUML_LIMITS.lineCharacters - head.length)}`
    /** How often the walk of these lines asks a pattern: the first message asks for its arrow and for the cleaning of its two names. */
    const asks = (lines: readonly string[]): number =>
      timesAsked(() => {
        const reader = messageReader(new Map())
        for (const one of lines) reader.take(one)
        reader.end()
      })
    expect(asks([FIRST, line])).toBe(asks([FIRST]))
    const made = read([FIRST, line])
    expect([made.notes, made.labels, made.leftOut]).toEqual([[], ['Typesetter', 'Press'], leftOut])
  })

  it('ends at the bound of the participants where each note names a new one, and such a file is refused as too many', async () => {
    const notes = (count: number): string[] => Array.from({ length: count }, (_, at) => `note over Hand${at}: Ready`)
    expect((await opened(FIRST, ...notes(MOST - 2))).counts).toEqual({ parts: 1, shapes: MOST, connectors: 1 })
    expect(await answered(FIRST, ...notes(MOST - 1))).toEqual({ refused: { kind: 'tooMany', shapes: MOST + 1, connectors: 0, most: MOST } })
    const reader = messageReader(new Map())
    for (const line of [FIRST, ...notes(MOST + 500)]) reader.take(line)
    expect(reader.drawn()).toEqual({ shapes: MOST + 1, connectors: 1 })
  })

  it('takes names that read as keys of an object as the names of participants like any other', () => {
    const made = read([FIRST, 'note over __proto__, constructor: One', 'note left of toString: Two', 'note right of hasOwnProperty', 'Three', 'end note', 'note over constructor: Four'])
    expect(made.labels).toEqual(['Typesetter', 'Press', 'proto', 'constructor', 'toString', 'hasOwnProperty'])
    expect(made.notes.map((note) => note.at)).toEqual([[2, 3], [4], [5], [3]])
  })

  it('keeps the words of the notes up to the most of all labels: a note past it is handed on with no word and counted as not read', () => {
    const words = 'w'.repeat(LABEL)
    const room = Math.floor(IMPORT_LIMITS.labelCharactersInAll / LABEL)
    const made = read([FIRST, ...Array.from({ length: room + 20 }, () => `note over Press: ${words}x`)])
    const kept = made.notes.map((note) => note.words.length)
    expect(kept.length).toBe(room + 20)
    expect(kept.filter((length) => length === LABEL).length).toBe(room - 1)
    expect(kept.filter((length) => length === 0).length).toBe(21)
    expect(made.leftOut).toEqual({ notRead: 21 })
  })
})

describe('the words of a note, of the head of a block and of a divider that a stranger wrote', () => {
  it('keeps no address of a link or of a picture that stands in them, and no mark of text', async () => {
    const link = '[[http://127.0.0.1:9/a the page]]'
    const picture = `${sign(0x3c)}img:http://127.0.0.1:9/b.png${sign(0x3e)}`
    const made = await opened(FIRST, `note over Press: see ${link} ${picture} <b>bold</b>`, `alt ${link} ${picture}`, 'Press --> Typesetter', 'end', `== ${link} ${picture} ==`, 'note left', link, picture, 'end note', FIRST)
    expect(captions(made)).toEqual(['Typesetter to Press', 'Note at Press: see the page  bold', 'If the page:', 'Press to Typesetter', 'the page', 'Note at Press and Typesetter: the page', 'Typesetter to Press'])
    expect(JSON.stringify(made.doc)).not.toContain('127.0.0.1')
    expect(leftOut(made)).toMatchObject({ links: 4, pictures: 4 })
  })

  it('keeps in a caption no mark that turns or hides text, a line separator as a line break and a tag as its letters, and the app reads the diagram back whole', async () => {
    const tag = `${sign(0x3c)}script${sign(0x3e)}`
    const marks = `back${sign(0x202e)}wards${sign(0x2028)}next${sign(0x1b)}[31m${tag}`
    const kept = `backwards\nnext[31m${tag}`
    const made = await opened(FIRST, `note over Press: ${marks}`, `alt ${marks}`, 'Press --> Typesetter', 'end', `== ${marks} ==`, 'note left', marks, 'end note')
    expect(captions(made)).toEqual(['Typesetter to Press', `Note at Press: ${kept}`, `If ${kept}:`, 'Press to Typesetter', kept, `Note at Press and Typesetter: ${kept}`])
    expect(readBack(made)).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('tells the notes over names that read as keys of an object like any other, and the app reads the diagram back whole', async () => {
    const made = await opened(FIRST, 'note over __proto__, constructor: One', 'note left of toString: Two', 'note right of hasOwnProperty', 'Three', 'end note')
    expect(captions(made)).toEqual(['Typesetter to Press', 'Note at proto and constructor: One', 'Note at toString: Two', 'Note at hasOwnProperty: Three'])
    expect(readBack(made)).toMatchObject({ doc: made.doc, warnings: [] })
  })
})
