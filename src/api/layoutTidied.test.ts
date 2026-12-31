import { describe, expect, it } from 'vitest'
import { openLaidApart } from '../model/layersApart'
import { ownCopy } from '../model/ownCopy'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { loadSample } from '../samples'
import { finishConnectors, leftToFixIn, ordersIn } from './arrangedLeaves'
import type { ArrangementsKept, ConnectorsFinished, TidyAsked } from './arrangedLeaves'
import { countJoins, joinsIn } from './arrowsJoined'
import { countCrossings } from './connectorCrossings'
import { planTidy } from './connectorTidy'
import { fixingSteps } from './fixOperation'
import { applyOps } from './ops'
import type { OpResult } from './ops'
import { SIDES_WORK_AT_MOST } from './reroute'
import { depot } from './testing/depotDrawings'

/**
 * The end of a layout: the connectors of the shapes that moved are tidied as "Arrange the shapes" tidies them in the
 * app, where that leaves less than their sides chosen and cured (`finishConnectors`, ./arrangedLeaves.ts). Every
 * drawing is an example of the app or dealt by a seed; no row reads a clock.
 */

const sample = (id: string): ArchDocument => loadSample(id) as ArchDocument

function laid(doc: ArchDocument, how: Record<string, unknown> = {}): { doc: ArchDocument; result: OpResult } {
  const { doc: after, results } = applyOps(doc, [{ op: 'layout', force: true, ...how }])
  return { doc: after, result: results[0] }
}

const NO_BOUND: TidyAsked = { workAtMost: Infinity }
/** No work is left for a tidy: the sides that were chosen stand, and their cures. */
const UNTIDIED: TidyAsked = { workAtMost: 0 }

/** A drawing with every shape where a layout puts it and its connectors finished on it. */
function finished(before: ArchDocument, tidy: TidyAsked, kept?: ArrangementsKept): { doc: ArchDocument; left: ConnectorsFinished } {
  const { doc: after, result } = laid(before)
  const doc = ownCopy(before)
  const moved = result.ids!
  for (const id of moved) Object.assign(doc.nodes[id], { position: after.nodes[id].position, size: after.nodes[id].size, rotation: after.nodes[id].rotation })
  const at = new Set(moved)
  for (const edge of Object.values(doc.edges)) if (at.has(edge.source.nodeId) || at.has(edge.target.nodeId)) delete edge.waypoints
  const left = finishConnectors(doc, doc, null, moved, new Set(Object.keys(doc.nodes)), { steps: fixingSteps(), sides: { workAtMost: SIDES_WORK_AT_MOST, kept }, tidy })
  return { doc, left }
}

/** A connector as somebody made it by hand: a side and a place along it at either end, bends of its own and its words near its start. */
const byHand = (edge: EdgeItem): void => {
  Object.assign(edge, { waypoints: [{ x: -9_000, z: -9_300 }, { x: -8_700, z: -9_300 }], labelAlong: 0.2, label: 'by van' })
  Object.assign(edge.source, { side: 'n', offset: 0.25 })
  Object.assign(edge.target, { side: 'n', offset: 0.75 })
}

describe('a layout of a whole drawing or of a layer', () => {
  it.each([
    ['ticket-to-pull-request', 'right', 0],
    ['ticket-to-pull-request', 'down', 2],
    ['dev-workflow', 'right', 1],
    ['built-the-fast-lane', 'down', 1],
  ])('%s to the %s: its connectors cross %d times, and nothing is left to fix', (id, direction, crossings) => {
    const { doc, result } = laid(sample(id), { direction })
    expect(countCrossings(doc)).toBe(crossings)
    expect(result.findings).toBe(0)
  })

  it('is settled: one more tidy takes no crossing away, leads no two connectors apart and gives no arrowhead room', () => {
    for (const [id, direction] of [['agent-platform-2027', 'right'], ['ticket-to-pull-request', 'down'], ['recordings-to-tables', 'down'], ['bike-share-at-night', 'right']]) {
      const { doc } = laid(sample(id), { direction })
      const { before, after, joined } = planTidy(doc, Object.keys(doc.edges), false)
      expect([after.crossings, after.cramped, joined], `${id} ${direction}`).toEqual([before.crossings, before.cramped, countJoins(openLaidApart(doc))])
    }
  })

  it('a connector from a shape to itself keeps its sides where the drawing is clearer for it', () => {
    const doc = sample('built-the-fast-lane')
    const loop = doc.edges.e_readers_to_readers
    expect([loop.source.nodeId, loop.source.side, loop.target.side]).toEqual([loop.target.nodeId, 'w', 'w'])
    const { doc: after, result } = laid(doc, { direction: 'right' })
    expect(after.edges[loop.id].source).toEqual(loop.source)
    expect(after.edges[loop.id].target).toEqual(loop.target)
    expect(result.sidesReset ?? []).not.toContain(loop.id)
    expect(countCrossings(after)).toBe(1)
  })

  it('a drawing inside a shape comes out as it does alone', () => {
    const alone = sample('ticket-to-pull-request')
    const { layers, groundLayerId, nodes, edges } = ownCopy(alone)
    const around = { ...sample('tiny'), diagrams: { inside: { id: 'inside', name: 'Inside', layers, groundLayerId, nodes, edges, views: [] } } }
    around.nodes = ownCopy(around.nodes)
    Object.values(around.nodes)[0].explodesTo = 'inside'
    expect(laid(around, { diagram: 'inside' }).doc.diagrams!.inside.edges).toEqual(laid(alone).doc.edges)
  })

  it('laid out again it stays as it is, its connectors too', () => {
    for (const id of ['ticket-to-pull-request', 'dev-workflow']) {
      const once = laid(sample(id)).doc
      const again = laid(once)
      expect(again.result).toMatchObject({ ids: [], rerouted: [] })
      expect([again.doc.nodes, again.doc.edges]).toEqual([once.nodes, once.edges])
    }
  })

  it('a connector between two shapes that stay keeps its sides, its places along them, its bends and the place of its words', () => {
    const doc = sample('ticket-to-pull-request')
    const [layer] = doc.layers.filter(({ id }) => Object.values(doc.nodes).some((node) => node.layerId === id))
    const [some] = Object.values(doc.nodes).filter((node) => node.layerId === layer.id && node.kind !== 'zone')
    for (const [id, x] of [['stall', -9_000], ['cart', -8_600]] as const) doc.nodes[id] = { ...ownCopy(some), id, label: id, locked: true, position: { ...some.position, x, z: -9_000 } }
    doc.edges.kept = { ...ownCopy(Object.values(doc.edges)[0]), id: 'kept' }
    Object.assign(doc.edges.kept.source, { nodeId: 'stall' })
    Object.assign(doc.edges.kept.target, { nodeId: 'cart' })
    byHand(doc.edges.kept)
    const { doc: after, result } = laid(doc)
    expect(result.ids!.length).toBeGreaterThan(5)
    expect(countCrossings(after)).toBe(0)
    expect(after.edges.kept).toEqual(doc.edges.kept)
  })

  it('of the connectors of moved shapes the words stay in their place but where the answer names them, an end on a face stays on it, and a side that is automatic again is named', () => {
    const doc = sample('ticket-to-pull-request')
    for (const edge of Object.values(doc.edges)) Object.assign(edge, { labelAlong: 0.4 })
    const [faced, ...others] = Object.values(doc.edges).filter(({ routing }) => routing === 'orthogonal')
    Object.assign(faced.source, { side: 'up' })
    Object.assign(faced.target, { side: 'auto' })
    for (const { source, target } of others) {
      source.side = 'w'
      target.side = 'e'
    }
    // Words that stood on bend points go with them.
    const bent = new Set(Object.values(doc.edges).flatMap(({ id, waypoints }) => (waypoints?.length ? [id] : [])))
    const { doc: after, result } = laid(doc)
    const slid = new Set(result.labelsMoved)
    for (const [id, { labelAlong }] of Object.entries(after.edges)) if (!slid.has(id)) expect(labelAlong, id).toBe(bent.has(id) ? undefined : 0.4)
    expect(after.edges[faced.id].source.side).toBe('up')
    const backOn = others.filter(({ id }) => after.edges[id].source.side === 'auto' || after.edges[id].target.side === 'auto').map(({ id }) => id)
    expect(backOn.length).toBeGreaterThan(0)
    expect(result.sidesResetCount).toBe(backOn.length)
    expect(backOn).toEqual(expect.arrayContaining(result.sidesReset!))
  })

  it('the answer names as rerouted the connectors that stand on a side it gave them, each once', () => {
    const { doc, result } = laid(sample('ticket-to-pull-request'))
    const onASide = Object.values(doc.edges).filter(({ source, target }) => [source.side, target.side].some((side) => ['n', 's', 'e', 'w'].includes(side))).map(({ id }) => id)
    expect([...result.rerouted!].sort()).toEqual(onASide.sort())
  })
})

describe('a layout of some shapes', () => {
  /** The shapes of a drawing but the first few, which stay. */
  const allBut = (doc: ArchDocument, few: number): { shapes: ID[]; stay: ReadonlySet<ID> } => {
    const ids = Object.values(doc.nodes).flatMap(({ id, kind }) => (kind === 'zone' ? [] : [id]))
    return { shapes: ids.slice(few), stay: new Set(ids.slice(0, few)) }
  }

  it.each([
    ['ticket-to-pull-request', 3, 2],
    ['release-in-steps', 4, 0],
  ])('%s, all shapes but %d: connectors cross %d times, those to the shapes that stay too, none leaves a shape where another arrives, and nothing is left to fix', (id, few, crossings) => {
    const doc = sample(id)
    const { doc: after, result } = laid(doc, { force: undefined, shapes: allBut(doc, few).shapes })
    expect(countCrossings(after)).toBe(crossings)
    expect(joinsIn(openLaidApart(after)).filter(({ way }) => way !== 'one-behind-the-other')).toEqual([])
    expect(result.findings).toBe(0)
  })

  it('a connector between two shapes that were not named keeps its sides, its places along them, its bends and the place of its words', () => {
    const doc = sample('built-the-fast-lane')
    const { shapes, stay } = allBut(doc, 4)
    const between = Object.values(doc.edges).filter(({ source, target }) => stay.has(source.nodeId) && stay.has(target.nodeId))
    expect(between.length).toBeGreaterThan(1)
    between.forEach(byHand)
    const { doc: after, result } = laid(doc, { force: undefined, shapes })
    expect(result.rerouted!.length).toBeGreaterThan(0)
    for (const edge of between) expect(after.edges[edge.id]).toEqual(edge)
  })
})

describe('the two ways to finish the connectors of an arrangement', () => {
  const DRAWINGS: Array<[string, ArchDocument]> = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) => (['laid', 'tight'] as const).map((placed): [string, ArchDocument] => [`${seed} ${placed}`, depot(seed, { placed, times: 2 })]))
  // One test for each drawing: together they take longer than one test may.
  const fewer: string[] = []
  it.each(DRAWINGS)('tidied, drawing %s has no more crossings and no more to fix', (name, doc) => {
    const [sided, tidied] = [finished(doc, UNTIDIED), finished(doc, NO_BOUND)]
    expect(tidied.left.crossings).toBeLessThanOrEqual(sided.left.crossings!)
    expect(tidied.left.cures.left.length).toBeLessThanOrEqual(sided.left.cures.left.length)
    if (tidied.left.crossings! < sided.left.crossings!) fewer.push(name)
  })

  it('tidied, most of the drawings above have fewer crossings', () => {
    expect(fewer.length).toBeGreaterThan(DRAWINGS.length / 2)
  })

  it('where the tidy leaves as much, the connectors stand as their sides were chosen', () => {
    // Tidied alone this example has more crossings than with its sides chosen.
    const doc = sample('moving-to-the-cloud')
    const [sided, tidied] = [finished(doc, UNTIDIED), finished(doc, NO_BOUND)]
    expect(sided.left.crossings).toBeGreaterThan(0)
    expect(tidied).toEqual(sided)
  })

  it('at the bound of its work the connectors stand as their sides were chosen, and what was worked out until then is told', () => {
    const doc = sample('ticket-to-pull-request')
    const sided = finished(doc, UNTIDIED)
    let heard = 0
    const whole = finished(doc, { workAtMost: Infinity, told: (units) => void (heard += units) })
    expect(whole.left.crossings).toBeLessThan(sided.left.crossings!)
    const work = heard
    for (const workAtMost of [-5, 1, Math.floor(work / 4)]) {
      heard = 0
      expect(finished(doc, { workAtMost, told: (units) => void (heard += units) }), `at ${workAtMost}`).toEqual(sided)
      expect(heard).toBeLessThan(work)
    }
  })

  it('an arrangement that is kept comes out the same, and its choosing tells the same work', () => {
    const doc = sample('dev-workflow')
    const kept: ArrangementsKept = new Map()
    const first = finished(doc, NO_BOUND, kept)
    expect(kept.size).toBe(1)
    let tidied = 0
    const second = finished(doc, { workAtMost: Infinity, told: () => tidied++ }, kept)
    expect(second.doc).toEqual(first.doc)
    expect(kept.size).toBe(1)
    // The check of the tidied drawing is told, and no plan.
    expect(tidied).toBe(1)

    const work = (among?: ArrangementsKept): number => {
      let heard = 0
      const count = leftToFixIn(doc, null, (units) => void (heard += units), SIDES_WORK_AT_MOST, among)
      const moved: ID[] = Object.keys(doc.nodes)
      expect(count(ownCopy(doc), moved)).toBe(count(ownCopy(doc), moved))
      return heard
    }
    expect(work(new Map())).toBe(work())
  })

  it('an order of the shapes is held against another with its connectors tidied, while work is left for that', () => {
    const doc = laid(sample('ticket-to-pull-request')).doc
    const counted = (workAtMost?: number): number => {
      const before = sample('ticket-to-pull-request')
      const content = ownCopy(before)
      for (const id of Object.keys(content.nodes)) content.nodes[id] = ownCopy(doc.nodes[id])
      return ordersIn(before, null, workAtMost, undefined, { cured: true }).finished!(content, Object.keys(content.nodes), new Set(Object.keys(content.nodes)))!.crossings
    }
    expect(counted()).toBe(0)
    expect(counted(0)).toBeGreaterThan(5)
  })
})
