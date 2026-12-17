import { describe, expect, it } from 'vitest'
import type { ArchDocument, ArrowHead } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { checkDiagram } from './check'
import { applyOps, createFromOps } from './ops'
import { describeDocument } from './outline'

/** A connector as a batch says it: its two shapes by label and both its heads. */
interface Said {
  what: string
  from: string
  to: string
  start: ArrowHead
  end: ArrowHead
  label?: string
  /** For a connector from a shape to itself: what it says of its logic. */
  logic?: 'while'
}

/** A drawing whose connectors point against every rule of the pages, each with both its heads said. */
const SAID: readonly Said[] = [
  { what: 'from a lower layer up to a higher one', from: 'Orders', to: 'Customer', start: 'none', end: 'arrow' },
  { what: 'past the layer in between', from: 'Customer', to: 'Cache', start: 'none', end: 'arrow' },
  { what: 'along its row', from: 'Coding agent', to: 'Orders', start: 'none', end: 'arrow' },
  { what: 'against the flow of its row', from: 'Billing', to: 'Coding agent', start: 'none', end: 'arrow' },
  { what: 'one way round a ring', from: 'Orders', to: 'Billing', start: 'none', end: 'arrow' },
  { what: 'the other way round the ring', from: 'Billing', to: 'Orders', start: 'none', end: 'arrow' },
  { what: 'out of a database into a service', from: 'Orders DB', to: 'Orders', start: 'none', end: 'arrow', label: 'reads' },
  { what: 'from a tool into an agent', from: 'Sandbox', to: 'Coding agent', start: 'none', end: 'arrow' },
  { what: 'into a trigger', from: 'Orders', to: 'Nightly', start: 'none', end: 'arrow' },
  { what: 'with two heads', from: 'Coding agent', to: 'Laptop', start: 'arrow', end: 'arrow' },
  { what: 'with no head', from: 'Cache', to: 'Billing', start: 'none', end: 'none' },
  { what: 'with its only head at its start', from: 'Orders DB', to: 'Cache', start: 'arrow', end: 'none' },
  { what: 'from a shape to itself, going round while, with no head', from: 'Coding agent', to: 'Coding agent', start: 'none', end: 'none', logic: 'while' },
  { what: 'from a shape to itself, going round while, with two heads', from: 'Billing', to: 'Billing', start: 'arrow', end: 'arrow', logic: 'while' },
]

const SHAPES: readonly unknown[] = [
  { op: 'addLayer', name: 'People' },
  { op: 'addLayer', name: 'Services' },
  { op: 'addLayer', name: 'Data' },
  { op: 'addShape', concept: 'user', label: 'Customer', layer: 'People' },
  { op: 'addShape', concept: 'schedule', label: 'Nightly', layer: 'People' },
  { op: 'addShape', concept: 'agent', label: 'Coding agent', layer: 'Services' },
  { op: 'addShape', concept: 'sandbox', label: 'Sandbox', layer: 'Services' },
  { op: 'addShape', concept: 'computer', label: 'Laptop', layer: 'Services' },
  { op: 'addShape', concept: 'service', label: 'Orders', layer: 'Services' },
  { op: 'addShape', concept: 'service', label: 'Billing', layer: 'Services' },
  { op: 'addShape', concept: 'database', label: 'Orders DB', layer: 'Data' },
  { op: 'addShape', concept: 'database', label: 'Cache', layer: 'Data' },
]
const CONNECTORS: readonly unknown[] = SAID.map(({ from, to, start, end, label, logic }) => ({ op: 'connect', from, to, ...(label ? { label } : {}), ...(logic ? { logic } : {}), style: { arrowStart: start, arrowEnd: end } }))
/** The drawing is made by two batches: the shapes with the first half of the connectors, then the other half. */
const HALF = SAID.length / 2

/** What may follow the drawing: each alone, on the drawing as the batch left it. */
const LATER: readonly { what: string; ops: readonly unknown[] }[] = [
  { what: 'nothing more', ops: [] },
  { what: 'a layout to the right', ops: [{ op: 'layout', force: true, direction: 'right' }] },
  { what: 'a layout down the page', ops: [{ op: 'layout', force: true, direction: 'down' }] },
  { what: 'a layout by the connectors', ops: [{ op: 'layout', force: true, strategy: 'flow' }] },
  { what: 'a layout on a grid', ops: [{ op: 'layout', force: true, strategy: 'grid' }] },
  { what: 'a layout of one layer alone', ops: [{ op: 'layout', force: true, layer: 'Services' }] },
  { what: 'shapes lined up', ops: [{ op: 'alignShapes', shapes: ['Orders', 'Billing', 'Coding agent'], how: 'top' }] },
  { what: 'one more connector between two of its shapes', ops: [{ op: 'connect', from: 'Customer', to: 'Coding agent' }] },
  { what: 'a layout, shapes lined up and one more connector', ops: [{ op: 'layout', force: true }, { op: 'alignShapes', shapes: ['Orders DB', 'Cache'], how: 'middle' }, { op: 'connect', from: 'Nightly', to: 'Billing' }] },
]

const idOf = (doc: ArchDocument, label: string): string => Object.values(doc.nodes).find((node) => node.label === label)!.id

/** The connectors of the drawing as it stands, each as the batch would say it, in the order they were made. */
function stands(doc: ArchDocument): Pick<Said, 'from' | 'to' | 'start' | 'end'>[] {
  const label = (id: string): string => doc.nodes[id].label
  return Object.values(doc.edges)
    .slice(0, SAID.length)
    .map((edge) => ({ from: label(edge.source.nodeId), to: label(edge.target.nodeId), start: edge.style.arrowStart, end: edge.style.arrowEnd }))
}

/** The words of the outline for the heads of a connector, where they are not an arrow at the end alone. */
const HEADS_SAID: Partial<Record<string, string>> = { 'arrow/arrow': 'arrows both ways', 'none/none': 'no arrowheads', 'arrow/none': 'arrow at its start, none at its end' }

describe.each(['factory', 'basic'] as const)('a drawing whose connectors point against every rule of the pages, in the interface %s', (face) => {
  const begun = createFromOps('From a picture', [...SHAPES, ...CONNECTORS.slice(0, HALF)], { interface: face }).doc
  const drawn = applyOps(begun, CONNECTORS.slice(HALF), { interface: face }).doc

  describe.each(LATER)('after $what', ({ ops }) => {
    const { doc } = applyOps(drawn, ops, { interface: face })
    const after = stands(doc)

    it.each(SAID.map((said, at) => ({ ...said, at })))('the connector $what still leaves "$from" for "$to" with the heads the batch said', ({ at, from, to, start, end }) => {
      expect(after[at]).toEqual({ from, to, start, end })
    })

    it('the check reads the drawing and changes no connector', () => {
      const before = structuredClone(doc.edges)
      checkDiagram(doc)
      expect(doc.edges).toEqual(before)
    })

    it('the outline says every connector under the shape it leaves, with its heads', () => {
      const lines = describeDocument(doc).split('\n')
      for (const { what, from, to, start, end } of SAID) {
        const at = lines.findIndex((line) => line.trimStart().startsWith(`${idOf(doc, from)} "${from}"`))
        const next = lines.findIndex((line, index) => index > at && !line.trimStart().startsWith('->'))
        const own = lines.slice(at + 1, next === -1 ? undefined : next).filter((line) => line.includes(to === from ? '-> itself' : `-> ${idOf(doc, to)} "${to}"`))
        const heads = HEADS_SAID[`${start}/${end}`]
        const told = own.some((line) => (heads ? line.includes(heads) : !/arrow|no arrowheads| at its | at both ends/.test(line.replace(/"[^"]*"/g, ''))))
        expect(told, `${what}: ${own.join(' | ')}`).toBe(true)
      }
    })
  })
})

/** A webhook source of the pack Open Factory takes no part in a run once a connector leads from it to an automation: its other connectors read as relations then. */
const HOOK: readonly unknown[] = [
  { op: 'addShape', concept: 'open-factory-webhook', label: 'Hook' },
  { op: 'addShape', concept: 'service', label: 'Orders' },
  { op: 'addShape', concept: 'open-factory-automation', label: 'Runs' },
]
const WAKES = { op: 'connect', from: 'Hook', to: 'Runs' }
const TO_ORDERS = { op: 'connect', from: 'Hook', to: 'Orders' }
/** The first connector of a batch turned round: where it led from the automation to the webhook, the webhook wakes the automation from then on. */
const WOKEN_BY = { op: 'connect', from: 'Runs', to: 'Hook' }
const TURN_THE_FIRST = { op: 'updateConnector', connector: 'e1', reverse: true }

type Looks = Pick<ArchDocument['edges'][string]['style'], 'arrowStart' | 'arrowEnd' | 'dash'>

/**
 * The heads and the dash of one connector, by the order in which they were made, after batches that each work on
 * the drawing as the one before left it. `between` is what happens to the drawing from one batch to the next.
 */
function looksAfter(batches: readonly (readonly unknown[])[], at: number, between: (doc: ArchDocument) => ArchDocument = (doc) => doc): Looks {
  const { arrowStart, arrowEnd, dash } = Object.values(drawnBy(batches, between).edges)[at].style
  return { arrowStart, arrowEnd, dash }
}

/** The drawing of the webhook after those batches. */
function drawnBy(batches: readonly (readonly unknown[])[], between: (doc: ArchDocument) => ArchDocument = (doc) => doc): ArchDocument {
  const [first, ...later] = batches
  let { doc } = createFromOps('Hooks', [...HOOK, ...first])
  for (const ops of later) doc = applyOps(between(doc), ops).doc
  return doc
}

/** The heads and the dash of one connector of one batch. */
const looks = (ops: readonly unknown[], at: number): Looks => looksAfter([ops], at)

/** The drawing written to a file and read again. */
const throughAFile = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(serializeDocument(doc))).doc

describe('an arrowhead that an operation of a batch said, where a later operation of the batch makes its connector read as another kind', () => {
  it('stays as connect said it: the connector is dotted as a relation is, and keeps its head', () => {
    expect(looks([{ ...TO_ORDERS, style: { arrowStart: 'none', arrowEnd: 'arrow' } }, WAKES], 0)).toEqual({ arrowStart: 'none', arrowEnd: 'arrow', dash: 'dotted' })
  })

  it('stays as updateConnector said it', () => {
    expect(looks([TO_ORDERS, { op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'arrow' } }, WAKES], 0)).toEqual({ arrowStart: 'none', arrowEnd: 'arrow', dash: 'dotted' })
  })

  it('stays as updateWhere said it', () => {
    expect(looks([TO_ORDERS, { op: 'updateWhere', connectors: { to: 'Orders' }, set: { style: { arrowEnd: 'arrow' } } }, WAKES], 0)).toEqual({ arrowStart: 'none', arrowEnd: 'arrow', dash: 'dotted' })
  })

  it('stays where the turn of another connector makes its connector read as a relation', () => {
    expect(looks([WOKEN_BY, { ...TO_ORDERS, style: { arrowStart: 'none', arrowEnd: 'arrow' } }, TURN_THE_FIRST], 1)).toEqual({ arrowStart: 'none', arrowEnd: 'arrow', dash: 'dotted' })
  })

  it('follows what the connector is read as where no operation said a head', () => {
    expect(looks([TO_ORDERS, WAKES], 0)).toEqual({ arrowStart: 'none', arrowEnd: 'none', dash: 'dotted' })
    expect(looks([WOKEN_BY, TO_ORDERS, TURN_THE_FIRST], 1)).toEqual({ arrowStart: 'none', arrowEnd: 'none', dash: 'dotted' })
  })
})

describe('an arrowhead that an operation said, where an operation of a later batch makes its connector read as another kind', () => {
  const SAID_TO_ORDERS = { ...TO_ORDERS, style: { arrowStart: 'none', arrowEnd: 'arrow' } }
  const KEPT: Looks = { arrowStart: 'none', arrowEnd: 'arrow', dash: 'dotted' }

  it('stays as connect said it: the connector is dotted as a relation is, and keeps its head', () => {
    expect(looksAfter([[SAID_TO_ORDERS], [WAKES]], 0)).toEqual(KEPT)
  })

  it('stays as updateConnector said it', () => {
    expect(looksAfter([[TO_ORDERS, { op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'arrow' } }], [WAKES]], 0)).toEqual(KEPT)
    expect(looksAfter([[TO_ORDERS], [{ op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'arrow' } }], [WAKES]], 0)).toEqual(KEPT)
  })

  it('stays as updateWhere said it', () => {
    expect(looksAfter([[TO_ORDERS, { op: 'updateWhere', connectors: { to: 'Orders' }, set: { style: { arrowEnd: 'arrow' } } }], [WAKES]], 0)).toEqual(KEPT)
  })

  it('stays where a later batch turns another connector round', () => {
    expect(looksAfter([[WOKEN_BY, SAID_TO_ORDERS], [TURN_THE_FIRST]], 1)).toEqual(KEPT)
  })

  it('stays where the drawing was written to a file and read again between the batches', () => {
    expect(looksAfter([[SAID_TO_ORDERS], [WAKES]], 0, throughAFile)).toEqual(KEPT)
  })

  it('stays through every later batch', () => {
    expect(looksAfter([[SAID_TO_ORDERS], [{ op: 'addShape', concept: 'service', label: 'Billing' }], [WAKES], [{ op: 'connect', from: 'Orders', to: 'Billing' }]], 0, throughAFile)).toEqual(KEPT)
  })

  it('follows what the connector is read as where no operation said a head', () => {
    expect(looksAfter([[TO_ORDERS], [WAKES]], 0)).toEqual({ arrowStart: 'none', arrowEnd: 'none', dash: 'dotted' })
    expect(looksAfter([[TO_ORDERS], [WAKES]], 0, throughAFile)).toEqual({ arrowStart: 'none', arrowEnd: 'none', dash: 'dotted' })
  })

  it('stays at the one end it was said for, and the other end follows', () => {
    expect(looksAfter([[TO_ORDERS, { op: 'updateConnector', connector: 'e1', style: { arrowStart: 'arrow' } }], [WAKES]], 0)).toEqual({ arrowStart: 'arrow', arrowEnd: 'none', dash: 'dotted' })
  })

  it('leaves the rest of the look to follow where it differs from the head of what the connector was', () => {
    expect(looksAfter([[{ ...TO_ORDERS, style: { arrowStart: 'arrow', arrowEnd: 'arrow' } }], [WAKES]], 0)).toEqual({ arrowStart: 'arrow', arrowEnd: 'arrow', dash: 'dotted' })
    expect(looks([{ ...TO_ORDERS, style: { arrowStart: 'arrow', arrowEnd: 'arrow' } }, WAKES], 0)).toEqual({ arrowStart: 'arrow', arrowEnd: 'arrow', dash: 'dotted' })
  })

  it('stays where a later turn makes the connector a hand-off once more: it is drawn as a hand-off again', () => {
    const TURN_THE_SECOND = { op: 'updateConnector', connector: 'e2', reverse: true }
    expect(looksAfter([[SAID_TO_ORDERS], [WAKES], [TURN_THE_SECOND]], 0)).toEqual({ arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' })
    expect(looksAfter([[{ ...TO_ORDERS, style: { arrowStart: 'arrow', arrowEnd: 'arrow' } }], [WAKES], [TURN_THE_SECOND]], 0)).toEqual({ arrowStart: 'arrow', arrowEnd: 'arrow', dash: 'solid' })
    expect(looksAfter([[TO_ORDERS], [WAKES], [TURN_THE_SECOND]], 0)).toEqual({ arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' })
  })
})

describe('what a connector keeps of the heads that were said', () => {
  const said = (ops: readonly unknown[], face: 'factory' | 'basic' = 'factory') => Object.values(createFromOps('Hooks', [...HOOK, ...ops], { interface: face }).doc.edges).map((edge) => edge.headsSaid)

  it.each(['factory', 'basic'] as const)('in the interface %s: the end, the start or both, as the operations said them, and nothing where none was said', (face) => {
    expect(said([TO_ORDERS, { ...WAKES, style: { arrowEnd: 'arrow' } }, { op: 'connect', from: 'Orders', to: 'Runs', style: { arrowStart: 'dot' } }, { op: 'connect', from: 'Runs', to: 'Orders', style: { arrowStart: 'none', arrowEnd: 'none' } }], face)).toEqual([undefined, 'end', 'start', 'both'])
    expect(said([TO_ORDERS, { op: 'updateConnector', connector: 'e1', style: { arrowStart: 'arrow' } }, { op: 'updateWhere', connectors: { to: 'Orders' }, set: { style: { arrowEnd: 'arrow' } } }], face)).toEqual(['both'])
  })

  it('a style that says no head marks nothing', () => {
    expect(said([{ ...TO_ORDERS, style: { dash: 'dashed', width: 4 } }, { op: 'updateConnector', connector: 'e1', style: { color: '#ff0000' } }])).toEqual([undefined])
    expect('headsSaid' in Object.values(createFromOps('Hooks', [...HOOK, TO_ORDERS]).doc.edges)[0]).toBe(false)
  })

  it('a role that an operation stores lays no look: the head that was said stands, and what was said of it', () => {
    const e1 = drawnBy([[{ ...TO_ORDERS, style: { arrowEnd: 'dot' } }], [{ op: 'updateConnector', connector: 'e1', factory: { role: 'link' } }]]).edges.e1
    expect([e1.factory?.role, e1.style.arrowStart, e1.style.arrowEnd, e1.style.dash, e1.headsSaid]).toEqual(['link', 'none', 'dot', 'solid', 'end'])
  })

  it('a turn of the connector leaves its heads in their fields, and what was said of them with them', () => {
    const before = drawnBy([[{ ...TO_ORDERS, style: { arrowStart: 'dot' } }]]).edges.e1
    const after = drawnBy([[{ ...TO_ORDERS, style: { arrowStart: 'dot' } }], [{ op: 'updateConnector', connector: 'e1', reverse: true }]]).edges.e1
    expect([after.source.nodeId, after.target.nodeId]).toEqual([before.target.nodeId, before.source.nodeId])
    expect([after.style.arrowStart, after.style.arrowEnd, after.headsSaid]).toEqual([before.style.arrowStart, before.style.arrowEnd, 'start'])
  })
})

describe('an arrowhead that null gives back to the app', () => {
  const CHOSEN = { ...TO_ORDERS, style: { arrowStart: 'dot', arrowEnd: 'bar' } }
  const back = (style: object) => ({ op: 'updateConnector', connector: 'e1', style })
  const first = (doc: ArchDocument) => Object.values(doc.edges)[0]
  const headsOf = (doc: ArchDocument) => [first(doc).style.arrowStart, first(doc).style.arrowEnd, first(doc).headsSaid]
  const inBasic = (ops: readonly unknown[]) => createFromOps('Hooks', [...HOOK, ...ops], { interface: 'basic' })

  it('by updateConnector: that head becomes the one of what the connector is read as and its mark goes; the other stays as chosen', () => {
    expect(headsOf(drawnBy([[CHOSEN], [back({ arrowEnd: null })]]))).toEqual(['dot', 'arrow', 'start'])
    expect(headsOf(drawnBy([[CHOSEN], [back({ arrowStart: null })]]))).toEqual(['none', 'bar', 'end'])
    const both = drawnBy([[CHOSEN], [back({ arrowStart: null, arrowEnd: null })]])
    expect(headsOf(both)).toEqual(['none', 'arrow', undefined])
    expect('headsSaid' in first(both)).toBe(false)
    expect(JSON.stringify(serializeDocument(both))).not.toContain('headsSaid')
  })

  it('by the set of updateWhere, for every connector of the rule', () => {
    const ops = [CHOSEN, { ...WOKEN_BY, style: { arrowEnd: 'dot' } }, { op: 'updateWhere', connectors: { from: 'Hook' }, set: { style: { arrowStart: null, arrowEnd: null } } }]
    const { doc, results } = createFromOps('Hooks', [...HOOK, ...ops])
    expect(Object.values(doc.edges).map((edge) => [edge.style.arrowStart, edge.style.arrowEnd, edge.headsSaid])).toEqual([['none', 'arrow', undefined], ['none', 'dot', 'end']])
    expect(results.at(-1)).toMatchObject({ matched: 1, say: 'The arrowheads at the start and the end of each are no longer chosen ones: each is as the app draws its connector.' })
  })

  it('a head that was given back follows what the connector is read as from then on', () => {
    expect(looksAfter([[CHOSEN], [back({ arrowStart: null, arrowEnd: null })], [WAKES]], 0)).toEqual({ arrowStart: 'none', arrowEnd: 'none', dash: 'dotted' })
    expect(looksAfter([[CHOSEN], [WAKES]], 0)).toEqual({ arrowStart: 'dot', arrowEnd: 'bar', dash: 'dotted' })
  })

  it('is the head of the kind the connector is read as at that moment: of a relation none', () => {
    expect(headsOf(drawnBy([[CHOSEN], [WAKES], [back({ arrowEnd: null })]]))).toEqual(['dot', 'none', 'start'])
  })

  it('in Basic: the head every new connector has, or the one of the role its connector stores', () => {
    expect(headsOf(inBasic([CHOSEN, back({ arrowStart: null, arrowEnd: null })]).doc)).toEqual(['none', 'arrow', undefined])
    expect(headsOf(inBasic([{ ...CHOSEN, factory: { role: 'uses' } }, back({ arrowEnd: null })]).doc)).toEqual(['dot', 'dot', 'start'])
  })

  it('of a connector that says what it means: the arrow at its end that every new connector has', () => {
    const means = { ...CHOSEN, means: 'trusts' }
    expect(headsOf(drawnBy([[means], [back({ arrowStart: null, arrowEnd: null })]]))).toEqual(['none', 'arrow', undefined])
    expect(headsOf(drawnBy([[means], [WAKES], [back({ arrowStart: null, arrowEnd: null })]]))).toEqual(['none', 'arrow', undefined])
  })

  it('is the head of the role that the same operation says, by one connector and by a rule', () => {
    const uses = { factory: { role: 'uses' }, style: { arrowEnd: null } }
    expect(headsOf(drawnBy([[CHOSEN], [{ op: 'updateConnector', connector: 'e1', ...uses }]]))).toEqual(['dot', 'dot', 'start'])
    expect(headsOf(drawnBy([[CHOSEN], [{ op: 'updateWhere', connectors: { to: 'Orders' }, set: uses }]]))).toEqual(['dot', 'dot', 'start'])
  })

  it('one head given back and the other said in one style: each as it was sent', () => {
    expect(headsOf(drawnBy([[CHOSEN], [back({ arrowStart: null, arrowEnd: 'dot' })]]))).toEqual(['none', 'dot', 'end'])
  })

  it('a head that nobody chose is laid as the app draws it, and no mark is made', () => {
    expect(headsOf(drawnBy([[TO_ORDERS], [back({ arrowEnd: null })]]))).toEqual(['none', 'arrow', undefined])
  })

  it('the answer says what became of the head, after the sentence of the connector', () => {
    const said = (style: object) => createFromOps('Hooks', [...HOOK, CHOSEN, back(style)]).results.at(-1)
    expect(said({ arrowEnd: null })?.say).toBe('Updated e1 ("Hook" to "Orders"). The arrowhead at its end is no longer a chosen one: it is "arrow" now, as the app draws this connector.')
    expect(said({ arrowStart: null })?.say).toBe('Updated e1 ("Hook" to "Orders"). The arrowhead at its start is no longer a chosen one: it is "none" now, as the app draws this connector.')
    expect(said({ arrowStart: null, arrowEnd: null })?.say).toBe('Updated e1 ("Hook" to "Orders"). The arrowheads at its start and its end are no longer chosen ones: they are "none" and "arrow" now, as the app draws this connector.')
    expect(said({ dash: 'dashed' })?.say).toBeUndefined()
  })

  it('of a head that nobody had chosen the answer says so, and which head the app draws', () => {
    const said = (first: object, style: object) => createFromOps('Hooks', [...HOOK, first, back(style)]).results.at(-1)?.say
    expect(said(TO_ORDERS, { arrowEnd: null })).toBe('Updated e1 ("Hook" to "Orders"). Nobody had chosen the arrowhead at its end: it is "arrow", as the app draws this connector.')
    expect(said(TO_ORDERS, { arrowStart: null, arrowEnd: null })).toBe('Updated e1 ("Hook" to "Orders"). Nobody had chosen the arrowheads at its start and its end: they are "none" and "arrow", as the app draws this connector.')
    expect(said({ ...TO_ORDERS, style: { arrowStart: 'dot' } }, { arrowStart: null, arrowEnd: null })).toBe(
      'Updated e1 ("Hook" to "Orders"). The arrowhead at its start is no longer a chosen one: it is "none" now, as the app draws this connector. Nobody had chosen the arrowhead at its end: it is "arrow", as the app draws this connector.',
    )
  })

  it('a rule says how many of its connectors had a chosen head, where not all of them had', () => {
    const END_CHOSEN = { ...WAKES, style: { arrowEnd: 'dot' } }
    const said = (connectors: readonly unknown[], style: object) => createFromOps('Hooks', [...HOOK, ...connectors, { op: 'updateWhere', connectors: {}, set: { style } }]).results.at(-1)?.say
    expect(said([CHOSEN, END_CHOSEN], { arrowEnd: null })).toBe('The arrowhead at the end of each is no longer a chosen one: each is as the app draws its connector.')
    expect(said([TO_ORDERS, WAKES], { arrowEnd: null })).toBe('Nobody had chosen the arrowhead at the end of any of them: each is as the app draws its connector.')
    expect(said([TO_ORDERS, WAKES], { arrowStart: null, arrowEnd: null })).toBe('Nobody had chosen an arrowhead at the start or the end of any of them: each is as the app draws its connector.')
    expect(said([CHOSEN, WAKES, WOKEN_BY], { arrowStart: null })).toBe('1 of the 3 had a chosen arrowhead at the start, which is no longer chosen: each of the 3 is as the app draws its connector.')
    expect(said([CHOSEN, END_CHOSEN, WOKEN_BY], { arrowStart: null, arrowEnd: null })).toBe('2 of the 3 had a chosen arrowhead at the start or the end, which is no longer chosen: each of the 3 is as the app draws its connector.')
    expect(said([END_CHOSEN], { arrowStart: null, arrowEnd: null })).toBe('It had a chosen arrowhead at the start or the end, which is no longer chosen: it is as the app draws its connector.')
  })

  it('on connect null says nothing: the connector is made as with no head said', () => {
    const made = (style?: object) => first(createFromOps('Hooks', [...HOOK, { ...TO_ORDERS, ...(style ? { style } : {}) }]).doc)
    expect(made({ arrowStart: null, arrowEnd: null })).toEqual(made())
  })

  it('a batch that is refused after the null leaves the head and its mark as they were', () => {
    const before = drawnBy([[CHOSEN]])
    const kept = structuredClone(before)
    expect(() => applyOps(before, [back({ arrowStart: null, arrowEnd: null }), { op: 'updateConnector', connector: 'no such connector', label: 'x' }])).toThrow()
    expect(before).toEqual(kept)
  })

  it.each([5, '', 'ARROW', true, ['arrow']])('what is neither a head nor null is refused as before: %j', (value) => {
    expect(() => applyOps(drawnBy([[CHOSEN]]), [back({ arrowEnd: value })])).toThrow(/"style.arrowEnd" must be one of/)
  })
})

describe('an arrowhead that an operation said of a connector from a shape to itself', () => {
  /** A plain box and seven shapes of the kinds a factory is drawn with. */
  const CONCEPTS = [undefined, 'agent', 'user', 'open-factory-webhook', 'open-factory-automation', 'service', 'database', 'schedule']
  const desk = (concept?: string) => ({ op: 'addShape', label: 'Desk', ...(concept ? { concept } : {}) })
  const loop = (fields: object = {}) => ({ op: 'connect', from: 'Desk', to: 'Desk', ...fields })
  const NO_END = { style: { arrowEnd: 'none' } }
  const WHILE = { op: 'updateConnector', connector: 'e1', logic: 'while' }
  const heads = (doc: ArchDocument) => {
    const [{ style, headsSaid }] = Object.values(doc.edges)
    return [style.arrowStart, style.arrowEnd, headsSaid]
  }
  const drawn = (ops: readonly unknown[], face: 'factory' | 'basic' = 'factory') => heads(createFromOps('Loops', ops, { interface: face }).doc)
  const cases = CONCEPTS.flatMap((concept) => [undefined, 'link'].map((role) => ({ shape: concept ?? 'no concept', role: role ?? 'no role', ops: [desk(concept), loop({ ...NO_END, logic: 'while', ...(role ? { factory: { role } } : {}) })] })))

  it.each(cases)('stays where connect says that the loop goes round while: a shape of $shape, $role said', ({ ops }) => {
    expect(drawn(ops)).toEqual(['none', 'none', 'end'])
  })

  it('stays at both ends where connect said both', () => {
    expect(drawn([desk('agent'), loop({ style: { arrowStart: 'dot', arrowEnd: 'bar' }, logic: 'while' })])).toEqual(['dot', 'bar', 'both'])
    expect(drawn([desk('agent'), loop({ style: { arrowStart: 'arrow' }, logic: 'while' })])).toEqual(['arrow', 'arrow', 'start'])
  })

  it('stays where updateConnector says "while" of a loop whose head was said, in the same batch and in a later one', () => {
    expect(drawn([desk('agent'), loop(NO_END), WHILE])).toEqual(['none', 'none', 'end'])
    expect(heads(applyOps(createFromOps('Loops', [desk('agent'), loop(NO_END)]).doc, [WHILE]).doc)).toEqual(['none', 'none', 'end'])
  })

  it('stays where "while" is taken off the loop again', () => {
    expect(drawn([desk('agent'), loop({ ...NO_END, logic: 'while' }), { ...WHILE, logic: null }])).toEqual(['none', 'none', 'end'])
    expect(drawn([desk('agent'), loop({ ...NO_END, logic: 'while' }), { ...WHILE, logic: 'recursive' }])).toEqual(['none', 'none', 'end'])
  })

  it.each([
    { by: 'updateConnector', says: { op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'none' } } },
    { by: 'the set of updateWhere', says: { op: 'updateWhere', connectors: { from: 'Desk' }, set: { style: { arrowEnd: 'none' } } } },
  ])('said by $by of a loop that goes round while: stays through "while" said again and one more connector at its shape', ({ says }) => {
    const more = [{ op: 'addShape', concept: 'service', label: 'Orders' }, { op: 'connect', from: 'Desk', to: 'Orders' }]
    expect(drawn([desk('agent'), loop({ logic: 'while' }), says])).toEqual(['none', 'none', 'end'])
    expect(drawn([desk('agent'), loop({ logic: 'while' }), says, WHILE, ...more])).toEqual(['none', 'none', 'end'])
    expect(drawn([desk('agent'), loop(), says, WHILE, ...more])).toEqual(['none', 'none', 'end'])
  })

  it('a head that no operation said is the arrow of a hand-off once the loop goes round while', () => {
    expect(drawn([desk('agent'), loop({ logic: 'while' })])).toEqual(['none', 'arrow', undefined])
    expect(drawn([desk('agent'), loop(), WHILE])).toEqual(['none', 'arrow', undefined])
  })

  it('in Basic "while" lays no look: the head stands as said', () => {
    expect(drawn([desk('agent'), loop({ ...NO_END, logic: 'while' })], 'basic')).toEqual(['none', 'none', 'end'])
  })
})
