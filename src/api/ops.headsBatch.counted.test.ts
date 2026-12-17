import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { applyOps, createFromOps } from './ops'

// Every copy of a diagram that the model is handed for a head given back is watched where it is asked for: the model reads each copy anew. The reading itself is the real one.
const copies = vi.hoisted(() => ({ read: new Set<object>() }))
vi.mock('../model/factory', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/factory')>()
  const headsAsMade: typeof real.headsAsMade = (read, edge, face) => {
    const watched = (): ReturnType<typeof read> => {
      const content = read()
      copies.read.add(content)
      return content
    }
    return real.headsAsMade(watched, edge, face)
  }
  return { ...real, headsAsMade }
})

type Face = 'factory' | 'basic'
const CHOSEN = { arrowStart: 'dot', arrowEnd: 'bar' }

/** A row of services, each connected to the next by a connector with both its heads chosen: e1, e2 and so on. */
function row(connectors: number, face: Face = 'factory', more: object = {}): ArchDocument {
  const shapes = Array.from({ length: connectors + 1 }, (_, at) => ({ op: 'addShape', id: `s${at}`, concept: 'service', label: `Service ${at}` }))
  const lines = Array.from({ length: connectors }, (_, at) => ({ op: 'connect', id: `e${at + 1}`, from: `s${at}`, to: `s${at + 1}`, style: CHOSEN, ...more }))
  return createFromOps('A row', [...shapes, ...lines], { interface: face }).doc
}

const back = (at: number, more: object = {}) => ({ op: 'updateConnector', connector: `e${at}`, style: { arrowEnd: null }, ...more })
const said = (at: number) => ({ op: 'updateConnector', connector: `e${at}`, style: { arrowEnd: 'dot' } })
const each = (connectors: number, op: (at: number) => object): object[] => Array.from({ length: connectors }, (_, at) => op(at + 1))

/** How many copies of a diagram one batch has the model read for the heads that it gives back. */
function readingsOf(doc: ArchDocument, ops: readonly unknown[], face: Face = 'factory'): number {
  copies.read.clear()
  applyOps(doc, ops, { interface: face })
  return copies.read.size
}

describe('how often a batch that gives arrowheads back reads its drawing', () => {
  const doc = row(60)

  it('once, however many connectors give a head back one by one', () => {
    expect(readingsOf(doc, [back(1)])).toBe(1)
    expect(readingsOf(doc, each(60, back))).toBe(1)
  })

  it('once where other styles are written between them', () => {
    expect(readingsOf(doc, [back(1), said(2), { op: 'updateConnector', connector: 'e3', style: { color: '#336699', dash: 'dashed' } }, back(4)])).toBe(1)
  })

  it('never in Basic, and never for a connector that stores what it is', () => {
    expect(readingsOf(row(60, 'basic'), each(60, back), 'basic')).toBe(0)
    expect(readingsOf(row(60, 'factory', { factory: { role: 'uses' } }), each(60, back))).toBe(0)
  })

  it('once for a rule over all of them, and once more for a connector after the rule', () => {
    const rule = { op: 'updateWhere', connectors: {}, set: { style: { arrowStart: null, arrowEnd: null } } }
    expect(readingsOf(doc, [rule])).toBe(1)
    expect(readingsOf(doc, [rule, back(1)])).toBe(2)
    expect(readingsOf(doc, [back(1), rule, back(2)])).toBe(3)
  })

  it.each([
    { what: 'a shape is added', op: { op: 'addShape', concept: 'agent', label: 'Agent' } },
    { what: 'a shape is changed', op: { op: 'updateShape', shape: 's3', concept: 'agent' } },
    { what: 'a shape is removed', op: { op: 'removeShape', shape: 's60' } },
    { what: 'a connector is made', op: { op: 'connect', from: 's0', to: 's5' } },
    { what: 'a connector is removed', op: { op: 'removeConnector', connector: 'e9' } },
    { what: 'a connector is told what it is', op: { op: 'updateConnector', connector: 'e3', factory: { role: 'uses' } } },
    { what: 'a connector is turned round', op: { op: 'updateConnector', connector: 'e3', reverse: true } },
    { what: 'an end of a connector moves', op: { op: 'updateConnector', connector: 'e3', to: 's9' } },
    { what: 'the data flow of a connector is turned off', op: { op: 'updateConnector', connector: 'e3', flow: { enabled: false } } },
    { what: 'a connector says what it means', op: { op: 'updateConnector', connector: 'e3', means: 'trusts' } },
    { what: 'a connector is given a label beside its style', op: { op: 'updateConnector', connector: 'e3', label: 'then', style: { color: '#336699' } } },
    { what: 'a rule changes connectors', op: { op: 'updateWhere', connectors: { from: 's3' }, set: { factory: { role: 'link' } } } },
    { what: 'the drawing is laid out', op: { op: 'layout', force: true } },
  ])('again after an operation that may change what a connector is read as: $what', ({ op }) => {
    expect(readingsOf(doc, [back(1), op, back(2)])).toBe(2)
  })

  it('again after a head that is given back with more than a style in its operation', () => {
    expect(readingsOf(doc, [back(1, { label: 'then' }), back(2)])).toBe(2)
    expect(readingsOf(doc, [back(1), back(2, { factory: { role: 'link' } }), back(3)])).toBe(2)
    expect(readingsOf(doc, [back(1), back(2, { factory: null }), back(3)])).toBe(3)
  })

  it('each diagram once where the connectors are of two diagrams', () => {
    const inner = [{ op: 'addShape', id: 'box', label: 'Box' }, { op: 'createSubDiagram', shape: 'box', name: 'Inside' }, { op: 'addShape', diagram: 'Inside', id: 'i1', concept: 'service', label: 'One' }, { op: 'addShape', diagram: 'Inside', id: 'i2', concept: 'service', label: 'Two' }, { op: 'connect', diagram: 'Inside', id: 'in1', from: 'i1', to: 'i2', style: CHOSEN }]
    const two = applyOps(doc, inner).doc
    const inside = { op: 'updateConnector', diagram: 'Inside', connector: 'in1', style: { arrowEnd: null } }
    expect(readingsOf(two, [back(1), inside, back(2), { ...inside, style: { arrowStart: null } }])).toBe(2)
  })

  it('a head given back after one more connector made its connector a relation is the head of a relation', () => {
    const hooks = createFromOps('Hooks', [{ op: 'addShape', concept: 'open-factory-webhook', label: 'Hook' }, { op: 'addShape', concept: 'service', label: 'Orders' }, { op: 'addShape', concept: 'open-factory-automation', label: 'Runs' }, { op: 'connect', from: 'Hook', to: 'Orders', style: CHOSEN }]).doc
    const { e1 } = applyOps(hooks, [{ op: 'updateConnector', connector: 'e1', style: { arrowStart: null } }, { op: 'connect', from: 'Hook', to: 'Runs' }, back(1)]).doc.edges
    expect([e1.style.arrowStart, e1.style.arrowEnd, e1.headsSaid]).toEqual(['none', 'none', undefined])
  })

  it('the heads are those of what each connector is read as when its operation comes', () => {
    const ops = [back(1), { op: 'updateConnector', connector: 'e2', flow: { enabled: false } }, { op: 'updateConnector', connector: 'e2', style: { arrowStart: null, arrowEnd: null } }, back(3)]
    const { edges } = applyOps(doc, ops).doc
    expect([edges.e1, edges.e2, edges.e3].map((edge) => [edge.style.arrowStart, edge.style.arrowEnd, edge.headsSaid])).toEqual([['dot', 'arrow', 'start'], ['none', 'none', undefined], ['dot', 'arrow', 'start']])
  })
})

describe('what a batch that gives arrowheads back takes', () => {
  itByTheClock('1,500 heads given back one by one over 1,500 connectors take at most twice what 1,500 heads said one by one take', () => {
    const doc = row(1_500)
    const batch = (op: (at: number) => object): number => quickestOf(3, () => void applyOps(doc, each(1_500, op)), steadyMs)
    const given = batch(back)
    const chosen = batch(said)
    expect(given / chosen, `${given.toFixed(0)} ms for the heads given back, ${chosen.toFixed(0)} ms for the heads said`).toBeLessThan(2)
  }, 120_000)
})
