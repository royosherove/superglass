import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { createDocument } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { checkDiagram, legsOf, SHARED_MIN, sharedLength } from './check'
import { applyOps, createFromOps } from './ops'
import { chooseSides, SIDES_WORK_AT_MOST, sidesNotChosen } from './reroute'
import { crowded } from './testing/yard'

function diagram(ops: readonly unknown[]): ArchDocument {
  const doc = createDocument('Sides')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, ops).doc
}

/** How much of a line the routes of two connectors share, as they are drawn. */
function shared(doc: ArchDocument, a: ID, b: ID): number {
  const routes = getRoutes(doc)
  const legs = (id: ID) => legsOf(routes.get(id)?.points ?? [])
  return sharedLength(legs(a), legs(b))
}

describe('chooseSides', () => {
  it('after a layout no connector comes round a corner into a shape along the line on which another leaves it', () => {
    // A chain of twelve steps on the middle one of three layers folds into two rows, with "Report" straight
    // below "Intake". "Mobile app", one layer down and a little to the right of Intake, cannot come in from
    // below; coming in by Intake's east side it would lie on the first stretch of "Intake > Validate" and read
    // as one arrow with a head at each end. The same goes for "Archive > Archive store" where "Notify > Archive"
    // arrives.
    const steps = ['Intake', 'Validate', 'Normalise', 'Enrich', 'Classify', 'Score', 'Route', 'Approve', 'Fulfil', 'Notify', 'Archive', 'Report']
    const { doc } = createFromOps('Folded chain', [
      { op: 'addLayer', name: 'Clients' },
      { op: 'addLayer', name: 'Pipeline' },
      { op: 'addLayer', name: 'Stores' },
      { op: 'addShape', concept: 'service', label: 'Web app', layer: 'Clients' },
      { op: 'addShape', concept: 'service', label: 'Mobile app', layer: 'Clients' },
      ...steps.map((label) => ({ op: 'addShape', concept: 'step', label, layer: 'Pipeline' })),
      { op: 'addShape', concept: 'database', label: 'Orders DB', layer: 'Stores' },
      { op: 'addShape', concept: 'queue', label: 'Events', layer: 'Stores' },
      { op: 'addShape', concept: 'database', label: 'Archive store', layer: 'Stores' },
      ...steps.slice(1).map((label, i) => ({ op: 'connect', from: steps[i], to: label })),
      { op: 'connect', from: 'Web app', to: 'Intake' },
      { op: 'connect', from: 'Mobile app', to: 'Intake' },
      { op: 'connect', from: 'Enrich', to: 'Orders DB' },
      { op: 'connect', from: 'Route', to: 'Events' },
      { op: 'connect', from: 'Archive', to: 'Archive store' },
      { op: 'layout', force: true },
    ])
    const edges = Object.values(doc.edges)
    const name = (id: ID): string => doc.nodes[id].label
    const meetings: string[] = []
    for (const arriving of edges) {
      for (const leaving of edges) {
        if (arriving === leaving || arriving.target.nodeId !== leaving.source.nodeId || arriving.source.nodeId === leaving.target.nodeId) continue
        if (shared(doc, arriving.id, leaving.id) >= SHARED_MIN) meetings.push(`${name(arriving.source.nodeId)} > ${name(arriving.target.nodeId)} on ${name(leaving.source.nodeId)} > ${name(leaving.target.nodeId)}`)
      }
    }
    expect(meetings).toEqual([])
    // The chain itself stays straight: its connectors keep their automatic sides.
    expect(doc.edges.e1.source.side).toBe('auto')
    expect(doc.edges.e1.target.side).toBe('auto')
    expect(checkDiagram(doc)).toEqual([])
  })

  it('leaves alone two connectors between the same two shapes, there and back', () => {
    const doc = diagram([
      { op: 'addShape', kind: 'roundedBox', label: 'Client', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Server', position: { x: 400, z: 0 } },
      { op: 'connect', from: 'Client', to: 'Server' },
      { op: 'connect', from: 'Server', to: 'Client' },
    ])
    expect(chooseSides(doc, doc)).toEqual([])
  })

  it('leaves alone connectors that arrive at one shape along one line: a bracket', () => {
    const doc = diagram([
      { op: 'addShape', kind: 'roundedBox', label: 'Hub', position: { x: 400, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Above', position: { x: 0, z: -200 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Below', position: { x: 0, z: 200 } },
      { op: 'connect', from: 'Above', to: 'Hub' },
      { op: 'connect', from: 'Below', to: 'Hub' },
    ])
    expect(chooseSides(doc, doc)).toEqual([])
  })
})

describe('a choosing of sides that is handed a bound of work', () => {
  /** A bound of these rows: under half of what the tries of the whole choosing of either drawing tell. */
  const BOUND = 100_000
  /** The most routes that are tried for one connector: the sides it has, then each of five sides at either end. */
  const TRIES_OF_ONE = 1 + 5 * 5

  /** A crowded drawing of 12 shapes in which every fifth connector leaves its shape by the north side. */
  function drawing(connectors: number): ArchDocument {
    const doc = crowded(12, connectors)
    Object.values(doc.edges).forEach((edge, at) => {
      if (at % 5 === 4) edge.source.side = 'n'
    })
    return doc
  }

  /** The sides of every connector, in the order of the file. */
  const sidesOf = (doc: ArchDocument): string[] => Object.values(doc.edges).map((edge) => `${edge.source.side} > ${edge.target.side}`)

  /** What a choosing leaves in `doc`: its answer, the sides, how many connectors it did not look at, and what its tries told. */
  function chosen(doc: ArchDocument, workAtMost?: number) {
    const told: number[] = []
    let notLookedAt = -1
    const rerouted = chooseSides(doc, doc, undefined, (units) => told.push(units), workAtMost, (connectors) => (notLookedAt = connectors))
    // The first telling is of the first routes of all connectors; each one after it is of a route tried.
    const tries = told.slice(1)
    return { rerouted, sides: sidesOf(doc), notLookedAt, tried: tries.reduce((sum, units) => sum + units, 0), dearest: Math.max(...tries) }
  }

  it('ends at the bound: the connectors after it are not looked at and keep the sides they have, and those before it have the sides that the whole choosing gives them', () => {
    const before = sidesOf(drawing(60))
    const whole = chosen(drawing(60))
    const ended = chosen(drawing(60), BOUND)
    expect(whole.notLookedAt).toBe(0)
    expect(whole.tried).toBeGreaterThan(2 * BOUND)
    expect(ended.notLookedAt).toBeGreaterThan(0)
    const looked = 60 - ended.notLookedAt
    expect(looked).toBeGreaterThan(0)
    expect(ended.sides.slice(looked)).toEqual(before.slice(looked))
    expect(ended.sides.slice(0, looked)).toEqual(whole.sides.slice(0, looked))
    expect(ended.rerouted).toEqual(whole.rerouted.slice(0, ended.rerouted.length))
    expect(whole.sides.slice(looked), 'the whole choosing gives other sides to some of them').not.toEqual(before.slice(looked))
  })

  it('tells for its tries no more than the bound and the tries of one connector beyond it, with twice the connectors too', () => {
    for (const connectors of [60, 120]) {
      const ended = chosen(drawing(connectors), BOUND)
      expect(ended.notLookedAt).toBeGreaterThan(connectors / 2)
      expect(ended.tried).toBeGreaterThanOrEqual(BOUND)
      expect(ended.tried).toBeLessThan(BOUND + TRIES_OF_ONE * ended.dearest)
    }
  })

  it('looks at every connector where it is handed the bound of a layout, and answers what the choosing with no bound answers', () => {
    const whole = chosen(drawing(60))
    expect(whole.tried * 4).toBeLessThan(SIDES_WORK_AT_MOST)
    expect(chosen(drawing(60), SIDES_WORK_AT_MOST)).toEqual(whole)
  })

  it('says how many connectors were not looked at and what to do, for one and for many', () => {
    expect(sidesNotChosen(212)).toBe('Choosing sides for every connector would take too long in this drawing: 212 of them were not looked at. Where one needs a side, set it with updateConnector fromSide / toSide.')
    expect(sidesNotChosen(1)).toBe('Choosing sides for every connector would take too long in this drawing: 1 of them was not looked at. Where one needs a side, set it with updateConnector fromSide / toSide.')
  })
})
