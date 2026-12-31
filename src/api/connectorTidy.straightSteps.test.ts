import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { cornersOf } from './arrowsJoined'
import { countCrossings } from './connectorCrossings'
import { measureDrawing, planTidy, tidied } from './connectorTidy'
import { applyOps, createFromOps } from './ops'

/**
 * A straight step: a right-angled connector between two shapes that face each other with nothing in between. A
 * tidy ends with it straight, for one crossing at the most, and the connectors that come against it make way.
 */

type Place = readonly [name: string, x: number, z: number]

/** Shapes at their places, and a connector for each pair of names. The id of a connector is its two names. */
function drawing(places: readonly Place[], pairs: ReadonlyArray<readonly [string, string]>): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  for (const [name, x, z] of places) doc.nodes[name] = createNode({ id: name, layerId, x, z, label: name })
  for (const [source, target] of pairs) doc.edges[`${source}-${target}`] = createEdge({ id: `${source}-${target}`, source, target })
  return doc
}

const ids = (doc: ArchDocument): ID[] => Object.keys(doc.edges)
const pressed = (doc: ArchDocument, whole: boolean): ArchDocument => tidied(doc, planTidy(doc, ids(doc), whole))
/** The connectors that are drawn with a corner. */
const withCorners = (doc: ArchDocument): ID[] => [...getRoutes(doc).values()].filter(({ points }) => points.length > 2).map(({ id }) => id)

/** Dough to Oven to Cooling to Shop in one row, with a way back from Cooling to Oven and one out by the Bin. */
const row = (): ArchDocument =>
  drawing(
    [['Dough', 0, 0], ['Oven', 280, 0], ['Cooling', 560, 0], ['Shop', 840, 0], ['Baker', 560, -240], ['Van', 840, 240], ['Bin', 0, -480]],
    [['Dough', 'Oven'], ['Oven', 'Cooling'], ['Cooling', 'Shop'], ['Cooling', 'Bin'], ['Cooling', 'Oven'], ['Bin', 'Baker']],
  )

/** Oven and Shop face each other, and so many connectors run down between them from a shelf to a crate. */
const crossedBy = (lines: number): ArchDocument => {
  const between = Array.from({ length: lines }, (_, at) => 280 + at * 200)
  return drawing(
    [['Oven', 0, 0], ['Shop', 760, 0], ...between.flatMap((x, at): Place[] => [[`Shelf${at}`, x, -90], [`Crate${at}`, x, 90]])],
    [['Oven', 'Shop'], ...between.map((_, at) => [`Shelf${at}`, `Crate${at}`] as const)],
  )
}

/** The counter and the till stand on one layer, and the van, below the counter in the flat view, on the next. */
function betweenLayers(): ArchDocument {
  const { doc } = createFromOps('bakery', [
    { op: 'addLayer', name: 'Street' },
    { op: 'addShape', id: 'Counter', concept: 'service', label: 'Counter', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'Till', concept: 'service', label: 'Till', position: { x: -300, z: 0 } },
    { op: 'addShape', id: 'Van', concept: 'service', label: 'Van', layer: 'Street', position: { x: 0, z: 360 } },
    { op: 'connect', id: 'Van-Counter', from: 'Van', to: 'Counter' },
    { op: 'connect', id: 'Till-Counter', from: 'Till', to: 'Counter' },
  ])
  return doc
}

/** How often a connector turns as the flat view draws it. */
const bends = (doc: ArchDocument, id: ID): number => cornersOf(getRoutes(doc).get(id)!.points).length - 2

describe('the straight steps of a tidy', () => {
  it('a step stays straight beside the way back, and no connector crosses another for it', () => {
    const doc = pressed(row(), true)
    expect(withCorners(doc)).not.toContain('Cooling-Shop')
    expect(withCorners(doc)).not.toContain('Dough-Oven')
    expect(countCrossings(doc)).toBe(0)
  })

  it('a step is led straight for one crossing', () => {
    const plan = planTidy(crossedBy(1), ['Oven-Shop'], true)
    expect(withCorners(tidied(crossedBy(1), plan))).toEqual([])
    expect([plan.after.crossings, plan.bent]).toEqual([1, 0])
  })

  it('a step goes round where straight it would cross two', () => {
    const plan = planTidy(crossedBy(2), ['Oven-Shop'], true)
    expect(withCorners(tidied(crossedBy(2), plan))).toEqual(['Oven-Shop'])
    expect(plan.after.crossings).toBe(0)
    expect(plan.bent).toBe(1)
  })

  it('with nothing selected a straight step is bent for two crossings less, and not for one', () => {
    expect(withCorners(pressed(crossedBy(1), false))).not.toContain('Oven-Shop')
    expect(countCrossings(pressed(crossedBy(2), false))).toBe(0)
  })

  it('a step whose words have no room on its straight line goes round', () => {
    const doc = drawing([['Oven', 0, 0], ['Shop', 200, 0]], [['Oven', 'Shop']])
    doc.edges['Oven-Shop'].label = 'every morning at six'
    expect(measureDrawing(doc).label).toBe(1)
    const plan = planTidy(doc, ids(doc), true)
    expect([plan.after.label, plan.bent]).toEqual([0, 1])
  })

  it('a step between two layers stays straight as the flat view draws it, beside a connector that comes in from the side', () => {
    const doc = betweenLayers()
    for (const whole of [false, true]) expect(bends(pressed(doc, whole), 'Van-Counter')).toBe(0)
    // With the shapes on one layer the plan is the same.
    for (const node of Object.values(doc.nodes)) node.layerId = doc.layers[0].id
    for (const whole of [false, true]) expect(bends(pressed(doc, whole), 'Van-Counter')).toBe(0)
  })

  it('a step between two layers that is bent is led straight with nothing selected', () => {
    const doc = betweenLayers()
    doc.edges['Van-Counter'].target.side = 'e'
    expect(bends(doc, 'Van-Counter')).toBeGreaterThan(0)
    const plan = planTidy(doc, ids(doc), false)
    expect(Object.keys(plan.edges)).toEqual(['Van-Counter'])
    expect(bends(tidied(doc, plan), 'Van-Counter')).toBe(0)
  })

  it('a second press changes nothing, with nothing selected and with everything', () => {
    for (const build of [row, betweenLayers, () => crossedBy(1), () => crossedBy(2)]) {
      for (const whole of [false, true]) {
        const once = pressed(build(), whole)
        expect(planTidy(once, ids(once), whole).edges).toEqual({})
      }
    }
  })

  it('laid out to the right, the line of the ticket is straight from its first step to its last', () => {
    const { doc } = applyOps(ticketToPullRequest(), [{ op: 'layout', direction: 'right', force: true }])
    const line = ['n_new_ticket', 'n_agent', 'n_pull_request', 'n_ci', 'n_reviewer_agent']
    const steps = Object.values(doc.edges).filter(({ source, target }) => line.includes(source.nodeId) && line.indexOf(target.nodeId) === line.indexOf(source.nodeId) + 1)
    expect(steps).toHaveLength(4)
    expect(withCorners(doc).filter((id) => steps.some((step) => step.id === id))).toEqual([])
    expect(countCrossings(doc)).toBe(0)
  })
})
