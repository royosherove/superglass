import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { LIMITS } from '../model/validate'
import { drawnConnectors } from './connectorCrossings'
import { tidiedAloneSays, tidyConnectorsAlone } from './connectorsAlone'
import type { TidyCounts } from './connectorsAlone'
import { measureDrawing, planTidy, tidied } from './connectorTidy'
import { applyOps } from './ops'
import type { OpResult } from './ops'
import { cellared, market, TIDY_ALONE, wardedMarket } from './testing/marketStalls'

/**
 * `layout` with "connectorsOnly": the connectors of a diagram are tidied as "Tidy the connectors" tidies them with
 * nothing selected, and no shape moves. Every row counts or compares; none reads a clock.
 */

/** The route of a connector: all that a tidy may write. */
function routeOf(edge: EdgeItem): unknown {
  return { waypoints: edge.waypoints, from: [edge.source.side, edge.source.offset], to: [edge.target.side, edge.target.offset] }
}

/** The drawing with every route taken out of every connector, of the diagrams inside too. */
function withoutRoutes(doc: ArchDocument): ArchDocument {
  const copy = structuredClone(doc)
  for (const edges of [copy.edges, ...Object.values(copy.diagrams ?? {}).map((inner) => inner.edges)]) {
    for (const edge of Object.values(edges)) {
      delete edge.waypoints
      for (const end of [edge.source, edge.target]) {
        end.side = 'auto'
        delete end.offset
      }
    }
  }
  return copy
}

/** The ids of the connectors whose route differs between two tables of connectors. */
function rerouted(before: Record<ID, EdgeItem>, after: Record<ID, EdgeItem>): ID[] {
  return Object.keys(before).filter((id) => JSON.stringify(routeOf(before[id])) !== JSON.stringify(routeOf(after[id])))
}

function tidyOf(doc: ArchDocument, extra: Record<string, unknown> = {}): { doc: ArchDocument; result: OpResult; warnings: string[] } {
  const applied = applyOps(doc, [{ ...TIDY_ALONE, ...extra }])
  return { doc: applied.doc, result: applied.results[0], warnings: applied.warnings }
}

const NO_COUNTS: TidyCounts = { asked: 0, changed: 0, handMadeGone: 0, crossingsBefore: 0, crossings: 0, through: 0, straightThrough: 0, curvedThrough: 0, round: 0, hidden: 0, nothingToChoose: false, endedEarly: false, due: 0 }

describe('layout with connectorsOnly moves no shape', () => {
  it.each([
    ['a seeded market', () => market(11, 12, 18), undefined],
    ['a market with a zone and a locked stall', wardedMarket, undefined],
    ['the diagram inside a stall', cellared, 'Cellar'],
  ] as const)('%s: every shape, layer, view and setting stands to the letter, and of a connector all but its route', (_name, make, diagram) => {
    const before = make()
    const { doc, result } = tidyOf(before, diagram ? { diagram } : {})
    expect(result.rerouted?.length).toBeGreaterThan(0)
    expect(withoutRoutes(doc)).toEqual(withoutRoutes(before))
    expect(result.ids).toEqual([])
  })

  it('writes the connectors that the plan of the careful way gives for the drawn connectors', () => {
    const before = market(11, 12, 18)
    const plan = planTidy(before, drawnConnectors(before).map((edge) => edge.id), false)
    expect(Object.keys(plan.edges).length).toBeGreaterThan(0)
    expect(tidyOf(before).doc.edges).toEqual(tidied(before, plan).edges)
  })
})

describe('what a tidy promises', () => {
  it.each([
    ['a seeded market', () => market(11, 12, 18)],
    ['a market with a zone and a locked stall', wardedMarket],
  ] as const)('%s: no more connectors through a shape, pairs on one line, labels on a shape or crossings; the same again changes nothing and says so', (_name, make) => {
    const before = make()
    const first = tidyOf(before)
    const was = measureDrawing(before)
    const is = measureDrawing(first.doc)
    for (const count of ['through', 'shared', 'label', 'crossings'] as const) expect(is[count]).toBeLessThanOrEqual(was[count])
    const second = tidyOf(first.doc)
    expect(second.doc).toEqual(first.doc)
    expect(second.result).toEqual({ op: 'layout', ids: [], rerouted: [], say: 'The connectors are tidy already: nothing changed.' })
  })
})

describe('what a tidy answers', () => {
  it('names exactly the connectors whose route differs, says their count and no shape', () => {
    const before = market(11, 12, 18)
    const { doc, result, warnings } = tidyOf(before)
    const differ = rerouted(before.edges, doc.edges)
    expect([...(result.rerouted ?? [])].sort()).toEqual(differ.sort())
    expect(result.say).toMatch(new RegExp(`^Tidied ${differ.length} of 18 connectors; no shape moved\\.`))
    expect(Object.keys(result).sort()).toEqual(['ids', 'op', 'rerouted', 'say'])
    expect(warnings).toEqual([])
  })

  it('says how many connectors of a hidden layer were left out, and leaves them as they were', () => {
    const before = applyOps(market(11, 12, 18), [{ op: 'addLayer', id: 'loft', name: 'Loft' }, { op: 'moveToLayer', shapes: ['st3'], layer: 'loft' }, { op: 'updateLayer', layer: 'loft', visible: false }]).doc
    const out = Object.values(before.edges).filter((edge) => edge.source.nodeId === 'st3' || edge.target.nodeId === 'st3')
    expect(out.length).toBeGreaterThan(0)
    const { doc, result } = tidyOf(before)
    expect(result.say).toContain(`${out.length} on a hidden layer ${out.length === 1 ? 'was' : 'were'} left out.`)
    for (const edge of out) expect(doc.edges[edge.id]).toEqual(edge)
  })

  it.each([
    ['no connector', () => market(3, 5, 0), 'No connector is drawn here: nothing changed.'],
    [
      'connectors from a shape to itself alone',
      () => applyOps(market(3, 5, 0), [{ op: 'connect', from: 'st1', to: 'st1' }, { op: 'connect', from: 'st2', to: 'st2' }]).doc,
      'A connector from a shape to itself or the band of a Sankey stays as it is: nothing changed.',
    ],
    ['connectors that are tidy already', () => tidyOf(market(11, 12, 18)).doc, 'The connectors are tidy already: nothing changed.'],
  ] as const)('a diagram with %s answers that nothing changed, with no warning', (_name, make, say) => {
    const before = make()
    const { doc, result, warnings } = tidyOf(before)
    expect(result).toEqual({ op: 'layout', ids: [], rerouted: [], say })
    expect(doc).toEqual(before)
    expect(warnings).toEqual([])
  })

  it('says one line within 400 letters at the largest counts that a drawing holds', () => {
    const connectors = LIMITS.edges
    // Two connectors cross at the most once for each pair of their legs: a connector has a leg more than it has bend points, and two more to its shapes.
    const crossings = ((connectors * (connectors - 1)) / 2) * (LIMITS.waypoints + 3) ** 2
    const most: TidyCounts = { asked: connectors, changed: connectors, handMadeGone: connectors, crossingsBefore: crossings, crossings: crossings - 1, through: connectors, straightThrough: 1, curvedThrough: connectors - 2, round: connectors, inside: true, hidden: connectors, nothingToChoose: false, endedEarly: true, due: connectors }
    for (const counts of [most, { ...most, changed: 0 }, { ...most, due: 0 }]) {
      const say = tidiedAloneSays(counts)
      expect(say.length).toBeLessThanOrEqual(400)
      expect(say).not.toMatch(/[\n\r]/)
      expect(say).not.toMatch(/^arranged/i)
    }
  })
})

describe('what layout refuses beside connectorsOnly', () => {
  const drawing = market(11, 12, 18)
  const refused = (op: Record<string, unknown>): string => {
    const bytes = JSON.stringify(drawing)
    let message = ''
    try {
      applyOps(drawing, [{ op: 'addShape', label: 'Before it' }, { ...TIDY_ALONE, ...op }])
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(JSON.stringify(drawing)).toBe(bytes)
    return message
  }

  it.each([
    ['layer', 'all'],
    ['shapes', ['st0', 'st1']],
    ['direction', 'down'],
    ['strategy', 'grid'],
    ['spacing', { rank: 40 }],
    ['force', true],
  ] as const)('%s beside it: one sentence names both words and says that no shape moves', (field, value) => {
    expect(refused({ [field]: value })).toBe(`ops[1] (layout): "connectorsOnly" moves no shape and "${field}" says how shapes are arranged: send one of the two.`)
  })

  it.each([
    ['a number', 1],
    ['a text', 'true'],
    ['a list', [true]],
    ['null', null],
  ] as const)('%s in its place: refused with what is taken', (_name, value) => {
    expect(refused({ connectorsOnly: value })).toMatch(/^ops\[1\] \(layout\): "connectorsOnly" must be true or false, not /)
  })

  it('says a long text in its place back in a few letters only', () => {
    const sent = 'quince '.repeat(15_000)
    const message = refused({ connectorsOnly: sent })
    expect(message.length).toBeLessThan(200)
    expect(message).not.toContain(sent.slice(0, 80))
  })

  it.each([
    ['plain', {}],
    ['with shapes', { shapes: ['st0', 'st1', 'st2'] }],
    ['with force', { force: true }],
  ] as const)('false is as left out: a layout %s is answered and written as the same layout without the word', (_name, fields) => {
    const without = applyOps(drawing, [{ op: 'layout', ...fields }])
    const withFalse = applyOps(drawing, [{ op: 'layout', ...fields, connectorsOnly: false }])
    expect(withFalse.results).toEqual(without.results)
    expect(withFalse.warnings).toEqual(without.warnings)
    expect(withFalse.doc).toEqual(without.doc)
  })
})

describe('a tidy at a small bound of work', () => {
  const drawing = market(41, 20, 30)
  const whole = tidyConnectorsAlone(drawing, Infinity)
  let heardWhole = 0
  tidyConnectorsAlone(drawing, Infinity, (units) => (heardWhole += units))
  const bound = heardWhole / 3
  const bounded = tidyConnectorsAlone(drawing, bound)

  it('hears the same work with a bound that is never met, and tells it to whoever listens', () => {
    expect(heardWhole).toBeGreaterThan(0)
    expect(whole.counts.endedEarly).toBe(false)
    expect(whole.say).not.toContain('ended early')
  })

  it('changes fewer connectors than with none, and what changed keeps the promise', () => {
    expect(bounded.changed.length).toBeLessThan(whole.changed.length)
    const was = measureDrawing(drawing)
    const is = measureDrawing(tidied(drawing, bounded.plan!))
    for (const count of ['through', 'shared', 'label', 'crossings'] as const) expect(is[count]).toBeLessThanOrEqual(was[count])
  })

  it('says that it ended early, how many connectors were still due as the plan heard it, and the way for one connector; never to send the same again', () => {
    let left = -1
    // The router goes on from the drawing that it routed last, and `bounded` followed a tidy without a bound.
    tidyConnectorsAlone(drawing, Infinity)
    planTidy(drawing, drawnConnectors(drawing).map((edge) => edge.id), false, undefined, undefined, bound, (connectors) => (left = connectors))
    expect(left).toBeGreaterThan(0)
    expect(bounded.counts.due).toBe(left)
    expect(bounded.say).toContain(`It ended early at its bound of work with ${left} connectors still due: the same operation again is not sure to reach them.`)
    expect(bounded.say).toContain('updateConnector fromSide / toSide / waypoints')
    expect(bounded.say).not.toMatch(/send|repeat|retry|run (it|the same)|try again/i)
  })

  it('a second asking under the same bound on the drawing that the first left does not finish', () => {
    const second = tidyConnectorsAlone(tidied(drawing, bounded.plan!), bound)
    expect(second.counts.endedEarly).toBe(true)
    expect(second.counts.due).toBeGreaterThan(0)
    expect(second.changed.length).toBeLessThan(bounded.changed.length)
  })

  it('at a bound of nought asks nothing and changes nothing', () => {
    const none = tidyConnectorsAlone(drawing, 0)
    expect(none.changed).toEqual([])
    expect(none.say).toMatch(/^No connector changed\. /)
    expect(none.say).toMatch(/ It ended early at its bound of work with 30 connectors still due: the same operation again is not sure to reach them\. For one connector use updateConnector fromSide \/ toSide \/ waypoints\.$/)
  })

  it('the sentence of counts with nothing to say is the sentence of a tidy drawing', () => {
    expect(tidiedAloneSays({ ...NO_COUNTS, asked: 4 })).toBe('The connectors are tidy already: nothing changed.')
  })

  it.each([
    ['one that is straight', { through: 1, straightThrough: 1 }, '1 is straight and runs through a shape: { "op": "fix" } can bend it.'],
    ['two that are curved, inside a shape', { through: 2, curvedThrough: 2, inside: true }, '2 are curved and run through a shape: { "op": "fix" } with the same "diagram" can bend them.'],
    ['one of each and a right-angled one', { through: 3, straightThrough: 1, curvedThrough: 1 }, '1 still runs through a shape. 2 are straight or curved and run through a shape: { "op": "fix" } can bend them.'],
    ['a right-angled one', { through: 1 }, '1 still runs through a shape. { "op": "fix" } tries more ways.'],
    ['one that loops over itself', { round: 1 }, '1 still runs round on itself. { "op": "fix" } tries more ways.'],
  ] as const)('what stays is counted with the operation that goes further: %s', (_name, counts, say) => {
    expect(tidiedAloneSays({ ...NO_COUNTS, asked: 4, ...counts })).toBe(`Nothing better was found: nothing changed. ${say}`)
  })

  it('one connector that lost its bend points made by hand is said as one, and two as two', () => {
    const tidiedTwo = { ...NO_COUNTS, asked: 3, changed: 2 }
    expect(tidiedAloneSays({ ...tidiedTwo, handMadeGone: 1 })).toBe('Tidied 2 of 3 connectors; no shape moved. 1 lost its hand-made bend points.')
    expect(tidiedAloneSays({ ...tidiedTwo, handMadeGone: 2 })).toBe('Tidied 2 of 3 connectors; no shape moved. 2 lost hand-made bend points.')
  })
})
