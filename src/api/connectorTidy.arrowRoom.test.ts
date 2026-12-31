import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, ArrowHead, ID } from '../model/types'
import { examples, exampleDocument } from '../samples/list'
import { arrowSize } from '../scene/edges/look'
import { cornersOf } from './arrowsJoined'
import { countCrossings } from './connectorCrossings'
import { headLength, measureDrawing, planTidy, tidied } from './connectorTidy'

/** The straight stretch that an arrowhead needs before its shape, and what a tidy leaves alone. */

const ids = (doc: ArchDocument): ID[] => Object.keys(doc.edges)
const example = (id: string): ArchDocument => exampleDocument(examples().find((one) => one.id === id)!)
const pressed = (doc: ArchDocument, whole: boolean): ArchDocument => tidied(doc, planTidy(doc, ids(doc), whole))

/** A mill and an oven to its lower left: the shortest way there turns close beside the oven. */
function bakery(arrowEnd: ArrowHead = 'arrow'): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  for (const [id, x, z] of [['mill', 0, 0], ['oven', -12, 380]] as const) doc.nodes[id] = createNode({ id, layerId, x, z, label: id })
  doc.edges.flour = createEdge({ id: 'flour', source: 'mill', target: 'oven', sourceSide: 'e', targetSide: 'e' })
  doc.edges.flour.style.arrowEnd = arrowEnd
  return doc
}

/** How far before its shape the connector turns last. */
function lastStretch(doc: ArchDocument): number {
  const corners = cornersOf(getRoutes(doc).get('flour')!.points)
  const [tip, corner] = [corners[corners.length - 1], corners[corners.length - 2]]
  return Math.hypot(tip.x - corner.x, tip.z - corner.z)
}

describe('the room of an arrowhead', () => {
  it.each([0.5, 1, 2, 2.5, 4, 8])('is the length that the stage draws it at on a line %s wide', (width) => {
    expect(headLength(width)).toBeCloseTo(arrowSize(width).length, 9)
  })

  it('is counted where the last corner is nearer, for an arrowhead alone', () => {
    const doc = bakery()
    doc.edges.flour.style.width = 8
    expect(lastStretch(doc)).toBeLessThan(headLength(8))
    expect(measureDrawing(doc).cramped).toBe(1)
    for (const head of ['none', 'dot', 'bar'] as const) {
      const other = bakery(head)
      other.edges.flour.style.width = 8
      expect(measureDrawing(other).cramped).toBe(0)
    }
  })
})

describe('a tidy of a clean drawing', () => {
  it('leaves the routes of a layered system as they were made by hand', () => {
    const doc = example('layered-system')
    const plan = planTidy(doc, ids(doc), false)
    expect(plan.before.cost).toBe(0)
    expect(plan.edges).toEqual({})
    expect(plan.handMadeKept).toBe(9)
  })
})

describe.each(examples().map(({ id }) => id))('the example %s', (id) => {
  it('has room for every arrowhead after a tidy, of all of it and of those that are selected', () => {
    const doc = example(id)
    expect(measureDrawing(pressed(doc, false)).cramped).toBe(0)
    const whole = pressed(doc, true)
    expect(measureDrawing(whole).cramped).toBe(0)
    if (id === 'layered-system') expect(countCrossings(whole)).toBe(0)
  })
})
