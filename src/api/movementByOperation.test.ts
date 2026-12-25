import { describe, expect, it } from 'vitest'
import { DOTS_UP_TO } from '../hoverFlow/large'
import { DRAWN_WORDS } from '../look/dashesTravel'
import { MOVEMENT_WORDS } from '../look/fields'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { show } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { refusal } from './testing/refusal'

/**
 * An operation sets how the line of a connector moves by one word of its style, `animate`: "march" or "pulse",
 * to the letter; "still" or null takes the word off. The answer says in counted lines which lines now move and
 * which keep the word and stand, as the drawing is when the batch ends.
 */

type Op = Record<string, unknown>

/** A greenhouse of four boxes: `duct` dashed, `pipe` solid, `hose` dotted and `wire` dashed. */
function greenhouse(): ArchDocument {
  return applyOps(createDocument('Greenhouse'), [
    { op: 'addShape', id: 'vent', kind: 'box', label: 'Vent' },
    { op: 'addShape', id: 'fan', kind: 'box', label: 'Fan', position: { x: 400, z: 0 } },
    { op: 'addShape', id: 'tap', kind: 'box', label: 'Tap', position: { x: 800, z: 0 } },
    { op: 'addShape', id: 'bed', kind: 'box', label: 'Bed', position: { x: 1200, z: 0 } },
    { op: 'connect', id: 'duct', from: 'vent', to: 'fan', style: { dash: 'dashed' } },
    { op: 'connect', id: 'pipe', from: 'fan', to: 'tap' },
    { op: 'connect', id: 'hose', from: 'tap', to: 'bed', style: { dash: 'dotted' } },
    { op: 'connect', id: 'wire', from: 'vent', to: 'bed', style: { dash: 'dashed' } },
  ]).doc
}

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)
const moved = (connector: string, animate: unknown): Op => ({ op: 'updateConnector', connector, style: { animate } })
const bytes = (doc: ArchDocument): string => serializeDocument(doc)
const throughAFile = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(bytes(doc))).doc

/** What stands between the brackets of the line of a connector in the outline, by its id. */
function looksOf(doc: ArchDocument, id: string): string {
  const line = describeDocument(doc).split('\n').find((candidate) => candidate.includes(`(${id},`) || candidate.endsWith(`(${id})`)) ?? ''
  return line.slice(line.lastIndexOf(`(${id}`))
}

/** The drawing with a word typed into its file on a connector, as no operation lays it. */
function typed(doc: ArchDocument, connector: string, word: string): ArchDocument {
  const file = JSON.parse(bytes(doc)) as { edges: Record<string, { style: Record<string, unknown> }> }
  file.edges[connector].style.animate = word
  return parseDocument(file).doc
}

/** The greenhouse with this many dashed connectors more from the vent to the fan, `row0` and so on, labelled "Row": in the main diagram, or in a diagram inside the fan. */
function rows(count: number, inside = false): ArchDocument {
  const base = inside ? run(greenhouse(), { op: 'createSubDiagram', shape: 'fan', name: 'Inside the fan' }, { op: 'addShape', id: 'coil', kind: 'box', label: 'Coil', diagram: 'g1' }, { op: 'addShape', id: 'blade', kind: 'box', label: 'Blade', diagram: 'g1', position: { x: 400, z: 0 } }, { op: 'connect', id: 'row0', from: 'coil', to: 'blade', label: 'Row', diagram: 'g1', style: { dash: 'dashed' } }).doc : run(greenhouse(), { op: 'connect', id: 'row0', from: 'vent', to: 'fan', label: 'Row', style: { dash: 'dashed' } }).doc
  const file = JSON.parse(bytes(base)) as { edges: Record<string, { id: string }>; diagrams?: Record<string, { edges: Record<string, { id: string }> }> }
  const content = inside ? Object.values(file.diagrams ?? {})[0] : file
  const first = content.edges.row0
  for (let at = 1; at < count; at++) content.edges[`row${at}`] = { ...first, id: `row${at}` }
  return parseDocument(file).doc
}

const ROWS = { label: 'Row' }

/** The four lines of the answer, to the letter. */
const TRAVEL = (n: number): string => `${n} ${n === 1 ? 'connector now has' : 'connectors now have'} dashes that travel while the drawing is open in the app; a picture, a film, a saved file and an embedded page show ${n === 1 ? 'it' : 'them'} still.`
const SOLID = (n: number): string => `${n} ${n === 1 ? 'connector keeps the word and stands still: its line is solid and has' : 'connectors keep the word and stand still: their lines are solid and have'} no dashes to move ("dash": "dashed" or "dotted" makes ${n === 1 ? 'it' : 'them'} move).`
const NOT_DRAWN = (n: number, word: string): string => `${n} ${n === 1 ? 'connector keeps' : 'connectors keep'} "${word}", which this copy of the app does not draw yet: ${n === 1 ? 'its line stands' : 'their lines stand'} still.`
const LARGE = (n: number): string => `${n} ${n === 1 ? 'connector keeps the word and stands still: it is' : 'connectors keep the word and stand still: they are'} in a diagram of more than 500 connectors, where no line moves.`

/** The one sentence of the refusal, with the field as the operation names it and the value as any value is shown. */
const refused = (value: unknown, field = 'style.animate'): string => `"${field}" must be one of "march", "pulse", "still", not ${show(value)}.`

describe('updateConnector sets how the line of a connector moves', () => {
  const still = greenhouse()

  it('lays march on a dashed connector: the outline says it, a save and a read give it back and the comparison says one line', () => {
    const { doc, warnings } = run(still, moved('duct', 'march'))
    expect(doc.edges.duct.style.animate).toBe('march')
    expect(looksOf(doc, 'duct')).toBe('(duct, dashed, movement march)')
    expect(bytes(throughAFile(doc))).toBe(bytes(doc))
    expect(throughAFile(doc).edges.duct.style.animate).toBe('march')
    expect(describeChanges(still, doc)).toEqual(['changed the movement of connector duct to march'])
    expect(warnings).toEqual([TRAVEL(1)])
  })

  it.each([['still', 'still'], ['null', null]])('%s takes the word off: the file holds no key, the comparison says to still and the answer says no line', (_what, word) => {
    const moving = run(still, moved('duct', 'march')).doc
    const { doc, warnings } = run(moving, moved('duct', word))
    expect('animate' in doc.edges.duct.style).toBe(false)
    expect(bytes(doc)).not.toContain('animate')
    expect(bytes(doc)).toBe(bytes(still))
    expect(describeChanges(moving, doc)).toEqual(['changed the movement of connector duct to still'])
    expect(warnings).toEqual([])
  })

  it.each([['still', 'still'], ['null', null]])('%s on a connector that says no word changes nothing and is not refused', (_what, word) => {
    const { doc, warnings } = run(still, moved('duct', word))
    expect(bytes(doc)).toBe(bytes(still))
    expect(warnings).toEqual([])
  })

  it('keeps pulse, says it between quotation marks in the outline and counts it among those that stand', () => {
    const { doc, warnings } = run(still, moved('duct', 'pulse'))
    expect(doc.edges.duct.style.animate).toBe('pulse')
    expect(looksOf(doc, 'duct')).toBe('(duct, dashed, movement "pulse")')
    expect(warnings).toEqual([NOT_DRAWN(1, 'pulse')])
  })

  it('never refuses a solid line: it keeps the word and the answer says why it stands', () => {
    const { doc, warnings } = run(still, moved('pipe', 'march'))
    expect(looksOf(doc, 'pipe')).toBe('(pipe, movement march)')
    expect(warnings).toEqual([SOLID(1)])
  })

  it('answers by the list of the words that this build draws, for each word that is laid', () => {
    const laid = MOVEMENT_WORDS.filter((word) => run(still, moved('duct', word)).doc.edges.duct.style.animate === word)
    expect(laid).toHaveLength(MOVEMENT_WORDS.length - 1)
    for (const word of laid) expect(run(still, moved('duct', word)).warnings).toEqual([DRAWN_WORDS.includes(word) ? TRAVEL(1) : NOT_DRAWN(1, word)])
  })
})

describe('connect makes a connector that says how its line moves', () => {
  const still = greenhouse()
  const joined = (style: Op, more: Op = {}) => run(still, { op: 'connect', id: 'cord', from: 'fan', to: 'bed', style, ...more })

  it('says march on the new connector and counts it', () => {
    const { doc, warnings } = joined({ dash: 'dashed', animate: 'march' })
    expect(looksOf(doc, 'cord')).toBe('(cord, dashed, movement march)')
    expect(warnings).toEqual([TRAVEL(1)])
  })

  it.each([['still', 'still'], ['null', null]])('lays nothing for %s, is not refused and says no line', (_what, word) => {
    const { doc, warnings } = joined({ dash: 'dashed', animate: word })
    expect('animate' in doc.edges.cord.style).toBe(false)
    expect(bytes(doc)).toBe(bytes(joined({ dash: 'dashed' }).doc))
    expect(warnings).toEqual([])
  })

  it.each(['call', 'uses'])('keeps the word beside the look that the role %s lays', (role) => {
    const plain = applyOps(still, [{ op: 'connect', id: 'cord', from: 'fan', to: 'bed', factory: { role } }], { interface: 'basic' }).doc
    const { doc } = applyOps(still, [{ op: 'connect', id: 'cord', from: 'fan', to: 'bed', factory: { role }, style: { animate: 'march' } }], { interface: 'basic' })
    expect(doc.edges.cord.style).toEqual({ ...plain.edges.cord.style, animate: 'march' })
  })
})

describe('updateWhere sets how the lines of the connectors that its rule finds move', () => {
  const still = greenhouse()
  const all = (animate: unknown): Op => ({ op: 'updateWhere', connectors: { touches: { kind: 'box' } }, set: { style: { animate } } })

  it('lays the word on every connector that the rule finds and counts the dashed and the solid ones apart', () => {
    const { doc, warnings } = run(still, all('march'))
    expect(Object.values(doc.edges).map((edge) => edge.style.animate)).toEqual(['march', 'march', 'march', 'march'])
    expect(warnings).toEqual([TRAVEL(3), SOLID(1)])
  })

  it('says the lines in their order, each connector in one line, by the first reason that holds', () => {
    const { warnings } = run(still, moved('pipe', 'pulse'), moved('hose', 'pulse'), moved('wire', 'march'), { op: 'updateConnector', connector: 'duct', style: { animate: 'march', dash: 'solid' } })
    expect(warnings).toEqual([TRAVEL(1), SOLID(1), NOT_DRAWN(2, 'pulse')])
  })

  it('counts a connector as it stands when the batch ends: one that was stilled in no line, one that got dashes among those that travel', () => {
    expect(run(still, all('march'), moved('duct', 'still')).warnings).toEqual([TRAVEL(2), SOLID(1)])
    expect(run(still, all('march'), all(null)).warnings).toEqual([])
    expect(run(still, moved('pipe', 'march'), { op: 'updateConnector', connector: 'pipe', style: { dash: 'dashed' } }).warnings).toEqual([TRAVEL(1)])
    expect(run(still, moved('duct', 'march'), { op: 'removeConnector', connector: 'duct' }).warnings).toEqual([])
  })

  it.each([['the main diagram', false], ['a diagram inside a shape', true]])(`counts as the stage counts in %s: at ${DOTS_UP_TO} connectors the lines travel, at one more they stand`, (_where, inside) => {
    const turn: Op = { op: 'updateWhere', connectors: ROWS, set: { style: { animate: 'march' } }, ...(inside ? { diagram: 'g1' } : {}) }
    const own = inside ? 0 : Object.keys(greenhouse().edges).length
    expect(run(rows(DOTS_UP_TO - own, inside), turn).warnings).toEqual([TRAVEL(DOTS_UP_TO - own)])
    expect(run(rows(DOTS_UP_TO - own + 1, inside), turn).warnings).toEqual([LARGE(DOTS_UP_TO - own + 1)])
    expect(DOTS_UP_TO).toBe(500)
  })

  it('turns 2,000 dashed connectors of one diagram in one line of the answer', () => {
    const { doc, warnings } = run(rows(2000), { op: 'updateWhere', connectors: ROWS, set: { style: { animate: 'march' } } })
    expect(Object.values(doc.edges).filter((edge) => edge.style.animate === 'march')).toHaveLength(2000)
    expect(warnings).toEqual([LARGE(2000)])
    expect(warnings[0].length).toBeLessThanOrEqual(300)
  })

  it('says four lines at the most, 1,200 letters together, however many operations name the field', () => {
    const many = rows(40)
    const each = Array.from({ length: 40 }, (_, at) => moved(`row${at}`, at % 2 === 0 ? 'march' : 'pulse'))
    const { warnings } = run(many, ...each, moved('pipe', 'march'))
    expect(warnings).toEqual([TRAVEL(20), SOLID(1), NOT_DRAWN(20, 'pulse')])
    const longest = [TRAVEL(40000), SOLID(40000), NOT_DRAWN(40000, 'pulse'), LARGE(40000)]
    expect(longest.filter((line) => line.length > 300)).toEqual([])
    expect(longest.join('\n').length).toBeLessThanOrEqual(1200)
  })

  it('keeps the word on a band of a Sankey, does not refuse it and counts it in no line', () => {
    const sankey = run(createDocument('Canal'), { op: 'setSankey', links: [{ from: 'Lock', to: 'Basin', value: 4 }, { from: 'Basin', to: 'Mill', value: 3 }] }).doc
    const [band] = Object.keys(sankey.edges)
    const { doc, warnings } = run(sankey, moved(band, 'march'))
    expect(doc.edges[band].style.animate).toBe('march')
    expect(warnings).toEqual(run(sankey, { op: 'updateConnector', connector: band, style: { opacity: 0.9 } }).warnings)
  })
})

describe('a value that is none of the three words', () => {
  const still = greenhouse()
  /** A mark that is not seen is made from its number. */
  const mark = (point: number): string => String.fromCodePoint(point)
  const chained = [String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95), String.fromCodePoint(99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114)]

  const VALUES: Array<[what: string, value: unknown]> = [
    ['the word in capitals', 'MARCH'],
    ['the word with a capital', 'March'],
    ['pulse with a capital', 'Pulse'],
    ['still in capitals', 'STILL'],
    ['a blank before the word', ' march'],
    ['a blank after the word', 'march '],
    ['none', 'none'],
    ['off', 'off'],
    ['on', 'on'],
    ['true', true],
    ['false', false],
    ['a number', 7],
    ['a list', ['march']],
    ['an object', { march: true }],
    ['an empty text', ''],
    ['a text of 41 letters', 'm'.repeat(41)],
    ['a text of 100,000 letters', 'm'.repeat(100_000)],
    ['a text with a line break', `mar${mark(0x0a)}ch`],
    ['a text with marks that are not seen', `ma${mark(0x202e)}rch${mark(0x200b)}`],
    ['the first name of the chain', chained[0]],
    ['the second name of the chain', chained[1]],
  ]

  it.each(VALUES)('%s is refused by the three operations in one sentence that names the three, and nothing changes', (_what, value) => {
    const before = bytes(still)
    const sent: Array<[Op, string]> = [
      [moved('duct', value), refused(value)],
      [{ op: 'connect', from: 'fan', to: 'bed', style: { animate: value } }, refused(value)],
      [{ op: 'updateWhere', connectors: { dash: 'dashed' }, set: { style: { animate: value } } }, refused(value, 'set.style.animate')],
    ]
    for (const [op, sentence] of sent) {
      const said = refusal(still, op)
      expect(said).toContain(sentence)
      expect(said.length).toBeLessThan(700)
      expect(said).not.toMatch(/[\n\u202e\u200b]/)
    }
    expect(bytes(still)).toBe(before)
  })

  it.each(['MARCH', 'March', 'marc'])('%s is asked whether march was meant, after the sentence', (value) => {
    expect(refusal(still, moved('duct', value))).toContain(`${refused(value)} Did you mean "march"?`)
  })

  it('a text of 100,000 letters is asked no question', () => {
    expect(refusal(still, moved('duct', 'm'.repeat(100_000)))).not.toContain('Did you mean')
  })

  it.each([...chained, 'Animate', 'movement'])('the key %s under style is refused as any unknown field', (key) => {
    const style = Object.fromEntries([[key, 'march']])
    for (const op of [{ op: 'updateConnector', connector: 'duct', style }, { op: 'connect', from: 'fan', to: 'bed', style }, { op: 'updateWhere', connectors: { dash: 'dashed' }, set: { style } }]) expect(refusal(still, op)).toMatch(/unknown field/)
  })

  it('Animate with a capital letter is told the word that the field has', () => {
    expect(refusal(still, { op: 'updateConnector', connector: 'duct', style: { Animate: 'march' } })).toMatch(/"animate"/)
  })

  it('animate beside style at the top of updateConnector is refused as an unknown field', () => {
    expect(refusal(still, { op: 'updateConnector', connector: 'duct', animate: 'march' })).toMatch(/unknown field "animate"/)
  })
})

describe('an operation that does not name the field', () => {
  const still = greenhouse()

  it.each(['glide', 'MARCH'])('keeps the word %s of a file byte for byte and says no line', (word) => {
    const held = typed(still, 'duct', word)
    const relabel: Op = { op: 'updateConnector', connector: 'duct', label: 'Air', style: { width: 3 } }
    const { doc, warnings } = run(held, relabel)
    expect(doc.edges.duct.style.animate).toBe(word)
    expect(bytes(doc)).toBe(bytes(typed(run(still, relabel).doc, 'duct', word)))
    expect(warnings).toEqual(run(still, relabel).warnings)
  })

  it('answers a script that never names the field as it answers on a drawing with no word', () => {
    const script: Op[] = [{ op: 'addShape', id: 'pot', kind: 'box', label: 'Pot' }, { op: 'connect', from: 'bed', to: 'pot', style: { dash: 'dashed', glow: 0.4 } }, { op: 'updateWhere', connectors: { dash: 'dashed' }, set: { style: { width: 4 } } }]
    const [plain, moving] = [run(still, ...script), run(typed(still, 'duct', 'march'), ...script)]
    expect(moving.warnings).toEqual(plain.warnings)
    expect(moving.results).toEqual(plain.results)
  })
})
