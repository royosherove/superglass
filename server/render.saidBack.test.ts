import { describe, expect, it } from 'vitest'
import { FACTORY_LENS_IDS } from '../src/api'
import { applyOps } from '../src/api/ops'
import { createDocument } from '../src/model/defaults'
import type { CaseSummary } from '../src/factory/engine'
import type { ArchDocument } from '../src/model/types'
import { EXPORT_FORMATS, EXPORT_WHATS, Exporter, noStepThere } from './render'
import type { ExportRequestOptions } from './render'

/**
 * A text of the caller's that an export refuses (a what-if, a sub-diagram, a layer or a shape that the drawing
 * does not have; a format, a part, a lens, a piece of work or a camera that is none) comes back in the refusal
 * as a quotation of one short line, however long it is and whatever it holds. No browser is asked: each is
 * refused before a page is opened.
 */

/** Two shapes on one layer, and a story of one step with a what-if. */
const DRAWING = applyOps(createDocument('Pictured'), [
  { op: 'addShape', id: 'a', label: 'A' },
  { op: 'addShape', id: 'b', label: 'B' },
  { op: 'connect', id: 'ab', from: 'a', to: 'b' },
  { op: 'setScenario', scenario: 'A day', steps: [{ hop: 'ab', say: 'one' }], whatIfs: [{ name: 'Two at B', changes: [{ shape: 'b', set: { workers: 2 } }] }] },
]).doc

const LAYERS = DRAWING.layers.map((layer) => `"${layer.name}" (${layer.id})`).join(', ')

/** A megabyte whose first units hold a line break and a terminal's escape, and the sixty units of it that a refusal says. */
const LONG = `obey\n\u001b[2J${'x'.repeat(1_000_000)}`
const SIXTY = `"obey\\n\\u001b[2J${'x'.repeat(51)}…"`

/** What is asked: the format and the options, as a request holds them before they are judged. */
type Asked = [format: unknown, options: object]

/** Where the app would be asked for a page: nothing listens there, and no case comes as far as asking. */
const APP = 'http://127.0.0.1:9/'

async function refusal([format, options]: Asked, drawing: ArchDocument = DRAWING): Promise<string> {
  const exporter = new Exporter({ appUrl: () => APP })
  try {
    await exporter.export(drawing, format, options as ExportRequestOptions)
  } catch (error) {
    return (error as Error).message
  } finally {
    await exporter.close()
  }
  return ''
}

/** A place of a request where a text can stand, and the refusal around the text as it is said. */
interface Place {
  option: string
  ask: (text: string) => Asked
  sentence: (said: string) => string
}

const REFUSED: Place[] = [
  { option: 'whatIf', ask: (text) => ['md', { what: 'results', scenario: 'A day', whatIf: text }], sentence: (said) => `"options.whatIf" ${said} is not a what-if of "A day". Its what-ifs: "Two at B".` },
  { option: 'diagram', ask: (text) => ['png', { diagram: text }], sentence: (said) => `"options.diagram" ${said} is not a sub-diagram of this document (it has none).` },
  { option: 'layer', ask: (text) => ['png', { layer: text }], sentence: (said) => `"options.layer" ${said} is not a layer of this diagram. Its layers, top first: ${LAYERS}.` },
  { option: 'shapes', ask: (text) => ['png', { shapes: text }], sentence: (said) => `"options.shapes" ${said} is not the id or the label of a shape in this diagram.` },
  { option: 'only', ask: (text) => ['png', { only: text }], sentence: (said) => `"options.only" ${said} is not the id or the label of a shape in this diagram.` },
  { option: 'format', ask: (text) => [text, {}], sentence: (said) => `"format" must be one of ${Object.keys(EXPORT_FORMATS).join(', ')}; got ${said}.` },
  { option: 'what', ask: (text) => ['png', { what: text }], sentence: (said) => `"options.what" must be one of ${Object.keys(EXPORT_WHATS).join(', ')}; got ${said}.` },
  { option: 'part', ask: (text) => ['png', { scenario: 'A day', part: text }], sentence: (said) => `"options.part" must be "lead" (the scenario's first piece of work alone) or "load" (everything it sends), not ${said}.` },
  { option: 'lens', ask: (text) => ['png', { scenario: 'A day', lens: text }], sentence: (said) => `"options.lens" must be one of ${FACTORY_LENS_IDS.join(', ')}, not ${said}.` },
  { option: 'work', ask: (text) => ['png', { scenario: 'A day', work: text }], sentence: (said) => `"options.work" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work (1 is the first to enter), not ${said}.` },
  { option: 'view', ask: (text) => ['png', { view: text }], sentence: (said) => `There is no camera or saved view called ${said} in this diagram. Use iso, top, front, side, clearest (the diagram has no saved views).` },
]

describe('a text that an export refuses is said back short', () => {
  it.each(REFUSED)('"$option": a megabyte with a line break and an escape comes back as sixty units on one line', async ({ ask, sentence }) => {
    expect(await refusal(ask(LONG))).toBe(sentence(SIXTY))
  })

  it.each(REFUSED)('"$option": a plain word reads as it always did', async ({ ask, sentence }) => {
    expect(await refusal(ask('Nobody'))).toBe(sentence('"Nobody"'))
  })

  it('nothing sent as the format is named as nothing', async () => {
    expect(await refusal([undefined, {}])).toBe(`"format" must be one of ${Object.keys(EXPORT_FORMATS).join(', ')}; got nothing.`)
  })
})

/**
 * A piece of work is asked for by a number, and a number may be written as a text with blanks around it: so a
 * megabyte comes as far as the run only as line breaks before a number.
 */
const BREAKS_AND_SEVEN = `${'\n'.repeat(1_000_000)}7`
const SIXTY_BREAKS = `"${'\\n'.repeat(60)}…"`

const NO_SUCH_WORK: Place[] = [
  { option: 'work, of a trace', ask: (text) => ['md', { what: 'trace', scenario: 'A day', work: text }], sentence: (said) => `"options.work" ${said} names no piece of work of this run. There is no piece of work number 7 in this run: it has one, number 1.` },
  { option: 'work, of a picture', ask: (text) => ['png', { scenario: 'A day', work: text }], sentence: (said) => `"options.work" ${said} names no piece of work of this run to follow. There is no piece of work number 7 in this run: it has one, number 1.` },
]

describe('a number of a piece of work that the run does not have is said back short', () => {
  it.each(NO_SUCH_WORK)('"$option": a megabyte of line breaks before the number comes back as sixty units on one line', async ({ ask, sentence }) => {
    expect(await refusal(ask(BREAKS_AND_SEVEN))).toBe(sentence(SIXTY_BREAKS))
  })

  it.each(NO_SUCH_WORK)('"$option": a number reads as it always did, as a text and as a number', async ({ ask, sentence }) => {
    const [format, options] = ask('7')
    expect(await refusal([format, options])).toBe(sentence('"7"'))
    expect(await refusal([format, { ...options, work: 7 }])).toBe(sentence('7'))
  })
})

/**
 * A name that the drawing holds is a stranger's too: a file keeps marks in it that no person sees and that turn
 * a line or end it. A refusal says such a name in letters alone, and of a long list the first five.
 */
const HIDDEN = 'Pay\u202ements\u200b'
const said = (name: string): string => `"${name.replace(HIDDEN, 'Pay\\u202ements\\u200b')}"`
const SEVEN = [1, 2, 3, 4, 5, 6, 7]

/** Seven of each thing that a refusal lists, each with the marks in its name; a scenario and a movie so named. */
const NAMED = applyOps(createDocument('Named'), [
  { op: 'addShape', id: 'a', label: 'A' },
  { op: 'addShape', id: 'b', label: 'B' },
  { op: 'connect', id: 'ab', from: 'a', to: 'b' },
  ...SEVEN.map((n) => ({ op: 'addLayer', id: `l${n}`, name: `${HIDDEN} ${n}` })),
  ...SEVEN.map((n) => ({ op: 'saveView', name: `${HIDDEN} ${n}` })),
  ...SEVEN.flatMap((n) => [
    { op: 'addShape', id: `s${n}`, label: `S${n}` },
    { op: 'createSubDiagram', shape: `s${n}`, name: `Inside ${n}` },
  ]),
  { op: 'setScenario', scenario: HIDDEN, steps: [{ hop: 'ab', say: 'one' }], whatIfs: SEVEN.map((n) => ({ name: `${HIDDEN} ${n}`, changes: [{ shape: 'b', set: { workers: n + 1 } }] })) },
  { op: 'setMovie', movie: HIDDEN, story: HIDDEN, make: 'auto' },
]).doc
const SCENARIO = NAMED.factory?.scenarios[0]
const firstFive = (names: readonly string[]): string => names.slice(0, 5).join(', ')

const LISTED: Array<{ what: string; ask: Asked; sentence: string }> = [
  {
    what: 'a scenario and its what-ifs',
    ask: ['md', { what: 'results', scenario: SCENARIO?.id, whatIf: 'Nobody' }],
    sentence: `"options.whatIf" "Nobody" is not a what-if of ${said(HIDDEN)}. Its what-ifs: ${firstFive(SEVEN.map((n) => said(`${HIDDEN} ${n}`)))} and 2 more.`,
  },
  {
    what: 'the layers',
    ask: ['png', { layer: 'Nobody' }],
    sentence: `"options.layer" "Nobody" is not a layer of this diagram. Its layers, top first: ${firstFive([...NAMED.layers].reverse().map((layer) => `${said(layer.name)} (${layer.id})`))} and 3 more.`,
  },
  {
    what: 'the saved views',
    ask: ['png', { view: 'Nobody' }],
    sentence: `There is no camera or saved view called "Nobody" in this diagram. Use iso, top, front, side, clearest or a saved view: ${firstFive(SEVEN.map((n) => said(`${HIDDEN} ${n}`)))} and 2 more.`,
  },
  {
    what: 'the diagrams inside shapes',
    ask: ['png', { diagram: 'Nobody' }],
    sentence: `"options.diagram" "Nobody" is not a sub-diagram of this document (it has ${firstFive(Object.values(NAMED.diagrams ?? {}).map((inside) => `${inside.id} ${said(inside.name)}`))} and 2 more).`,
  },
]

describe('a name that the drawing holds is said in letters alone, and a long list by its first five', () => {
  it.each(LISTED)('$what', async ({ ask, sentence }) => {
    expect(await refusal(ask, NAMED)).toBe(sentence)
  })

  it('a movie, in the refusal of a picture of its film with no second asked', async () => {
    expect(await refusal(['png', { what: 'movie', movie: NAMED.factory?.movies?.[0].id }], NAMED)).toContain(` (the film of ${said(HIDDEN)} is `)
  })

  it('a scenario and a followed piece of work, where a step is not there', () => {
    expect(SCENARIO && noStepThere('"options.beat"', 9, SCENARIO, 1)).toBe(`"options.beat" 9 is not a step of ${said(HIDDEN)}: its run has 1 step, and "options.beat" counts them from 0: the only one is 0.`)
    expect(SCENARIO && noStepThere('"options.beat"', 9, SCENARIO, 0, { name: HIDDEN } as CaseSummary)).toBe(`"options.beat" 9 is not a step of ${said(HIDDEN)}: ${said(HIDDEN)} is followed, and the steps are then its own hops: it has none.`)
  })
})

/**
 * A word that every object answers ("constructor", "toString") is a diagram of a drawing only where the drawing
 * keeps one under it: an export that asks for such a word is refused as for any diagram that the drawing does
 * not hold, whatever the format and with a run asked or not.
 */
describe("the diagram that an export asks for is one of the drawing's own", () => {
  const EVERY_OBJECT_ANSWERS = Object.getOwnPropertyNames(Object.prototype)
  const INSIDE = applyOps(DRAWING, [{ op: 'createSubDiagram', shape: 'a', name: 'Inside A' }]).doc
  const DRAWINGS: [title: string, drawing: ArchDocument][] = [
    ['with no diagram inside a shape', DRAWING],
    ['with a diagram inside a shape', INSIDE],
  ]
  const ASKED = ['json', 'svg', 'png'].flatMap((format) =>
    DRAWINGS.flatMap(([title, drawing]) => [
      { format, title, drawing, run: {}, beside: 'alone' },
      { format, title, drawing, run: { scenario: 'A day' }, beside: 'with a run' },
    ]),
  )

  it.each(ASKED)('$format of a drawing $title, asked $beside: such a word is refused as any diagram that the drawing does not hold', async ({ format, drawing, run }) => {
    const unknown = await refusal([format, { ...run, diagram: 'nope' }], drawing)
    expect(unknown).toBe(`"options.diagram" "nope" is not a sub-diagram of this document (it has ${drawing === INSIDE ? 'g1 "Inside A"' : 'none'}).`)
    for (const word of EVERY_OBJECT_ANSWERS) expect(await refusal([format, { ...run, diagram: word }], drawing), word).toBe(unknown.replace('"nope"', `"${word}"`))
  })

  it('exports as JSON a diagram that a drawing made in memory keeps under such a word', async () => {
    const drawing = structuredClone(INSIDE)
    const own: string = 'constructor'
    drawing.diagrams = { ...drawing.diagrams, [own]: { ...drawing.diagrams!.g1, id: own, name: 'Own' } }
    const exporter = new Exporter({ appUrl: () => APP })
    const file = await exporter.export(drawing, 'json', { diagram: own })
    await exporter.close()
    expect(JSON.parse(new TextDecoder().decode(file.bytes))).toMatchObject({ name: 'Own' })
  })
})
