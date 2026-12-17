import { describe, expect, it } from 'vitest'
import type { ArchDocument, ArrowHead } from '../model/types'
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
]

const drawing: readonly unknown[] = [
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
  ...SAID.map(({ from, to, start, end, label }) => ({ op: 'connect', from, to, ...(label ? { label } : {}), style: { arrowStart: start, arrowEnd: end } })),
]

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
  const drawn = createFromOps('From a picture', drawing, { interface: face }).doc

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
        const own = lines.slice(at + 1, next === -1 ? undefined : next).filter((line) => line.includes(`-> ${idOf(doc, to)} "${to}"`))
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

/** The heads and the dash of one connector of the batch, by the order in which they were made. */
function looks(ops: readonly unknown[], at: number): Pick<ArchDocument['edges'][string]['style'], 'arrowStart' | 'arrowEnd' | 'dash'> {
  const { arrowStart, arrowEnd, dash } = Object.values(createFromOps('Hooks', [...HOOK, ...ops]).doc.edges)[at].style
  return { arrowStart, arrowEnd, dash }
}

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
