import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { countCrossings } from '../../../api/connectorCrossings'
import { applyOps, createFromOps } from '../../../api/ops'
import type { Op } from '../../../api/ops'
import { footprintBounds } from '../../../model/geometry'
import type { ArchDocument, ID } from '../../../model/types'
import { SAMPLES, loadSample } from '../../../samples'
import { planArrangement } from './arrangeShapes'
import type { ArrangeRequest } from './arrangeShapes'

type Direction = ArrangeRequest['direction']
const DIRECTIONS: Direction[] = ['right', 'down']

/** What a person can reach and move where nothing is dimmed and "Show only" is off: the layers' own flags. */
function request(doc: ArchDocument, direction: Direction, selection: readonly ID[] | null = null): ArrangeRequest {
  const open = new Set(doc.layers.filter((layer) => layer.visible && !layer.locked).map((layer) => layer.id))
  const shown = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  return {
    direction,
    selection,
    movable: new Set(Object.values(doc.nodes).filter((node) => open.has(node.layerId) && !node.locked).map((node) => node.id)),
    reach: new Set(Object.values(doc.edges).filter((edge) => shown.has(doc.nodes[edge.source.nodeId].layerId) && shown.has(doc.nodes[edge.target.nodeId].layerId)).map((edge) => edge.id)),
  }
}

/** The drawing after one press of "Arrange the shapes", with these shapes selected or with nothing selected. */
function pressed(doc: ArchDocument, direction: Direction, selection: readonly ID[] | null = null): ArchDocument {
  const plan = planArrangement(doc, request(doc, direction, selection))
  expect(plan.refusal).toBeUndefined()
  return { ...doc, nodes: { ...doc.nodes, ...plan.nodes }, edges: { ...doc.edges, ...plan.edges } }
}

/** The drawing after the operation `layout`, as an agent sends it. */
function laidOut(doc: ArchDocument, how: Partial<Extract<Op, { op: 'layout' }>>): ArchDocument {
  return applyOps(doc, [{ op: 'layout', ...how }]).doc
}

/** Where every shape stands, by its id: [x, z]. */
function places(doc: ArchDocument): Record<ID, [number, number]> {
  return Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, [node.position.x, node.position.z]]))
}

/** Six people over five steps: the people hand work to each other too, and Flo hands to Ana and has no step. */
function tiedPeople(): ArchDocument {
  const ops = JSON.parse(readFileSync(new URL('../../../api/testing/layout/tied-people.ops.json', import.meta.url), 'utf8')) as Op[]
  return createFromOps('tied-people', ops).doc
}

const PEOPLE = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli']
const STEPS = ['1 Intake', '2 Plan', '3 Draft', '4 Review', '5 Test']

function shape(doc: ArchDocument, label: string): ArchDocument['nodes'][ID] {
  const node = Object.values(doc.nodes).find((n) => n.label === label)
  if (!node) throw new Error(`no shape "${label}"`)
  return node
}

/** The flow runs along one axis, and the rows (or columns) of a layer lie across it. */
function axes(direction: Direction): { along: 'x' | 'z'; across: 'x' | 'z' } {
  return direction === 'right' ? { along: 'x', across: 'z' } : { along: 'z', across: 'x' }
}

/** How far each person stands from their own step along the flow. */
function offTheirSteps(doc: ArchDocument, direction: Direction): number[] {
  const { along } = axes(direction)
  return PEOPLE.map((person, i) => shape(doc, person).position[along] - shape(doc, STEPS[i]).position[along])
}

/** How many rows (columns, when the flow runs down) the named shapes stand in. */
function rows(doc: ArchDocument, labels: readonly string[], direction: Direction): number {
  return new Set(labels.map((label) => shape(doc, label).position[axes(direction).across])).size
}

/** Pairs of shapes that lie on each other when the flat view lays the layers over each other. */
function onEachOther(doc: ArchDocument): string[] {
  const nodes = Object.values(doc.nodes).filter((node) => node.kind !== 'zone')
  const pairs: string[] = []
  nodes.forEach((a, i) => {
    for (const b of nodes.slice(i + 1)) {
      const [ra, rb] = [footprintBounds(a), footprintBounds(b)]
      if (ra.minX < rb.maxX && ra.maxX > rb.minX && ra.minZ < rb.maxZ && ra.maxZ > rb.minZ) pairs.push(`${a.label} / ${b.label}`)
    }
  })
  return pairs
}

describe('everything arranged where the shapes of a following layer are also connected to each other', () => {
  it.each(DIRECTIONS)('%s: each person stands straight over their own step, and a second press plans nothing', (direction) => {
    const doc = tiedPeople()
    const before = structuredClone(doc)
    const after = pressed(doc, direction)
    expect(doc, 'the document is read, never written').toEqual(before)

    expect(offTheirSteps(after, direction)).toEqual([0, 0, 0, 0, 0])
    expect(rows(after, PEOPLE, direction)).toBe(1)
    // Flo hands to Ana and has no step: they stand between the other people and the steps.
    const { across } = axes(direction)
    expect(shape(after, 'Flo').position[across]).toBeGreaterThan(shape(after, 'Ana').position[across])
    expect(shape(after, 'Flo').position[across]).toBeLessThan(shape(after, '1 Intake').position[across])
    expect(onEachOther(after)).toEqual([])

    const again = planArrangement(after, request(after, direction))
    expect({ nodes: again.nodes, edges: again.edges }).toEqual({ nodes: {}, edges: {} })
  })
})

describe('a selection of shapes on two layers arranged', () => {
  it.each(DIRECTIONS)('%s: each selected person stands over their own step, where layout puts the same shapes', (direction) => {
    const doc = tiedPeople()
    const selected = [...PEOPLE, ...STEPS]
    const after = pressed(doc, direction, selected.map((label) => shape(doc, label).id))

    expect(offTheirSteps(after, direction)).toEqual([0, 0, 0, 0, 0])
    expect(rows(after, STEPS, direction)).toBe(1)
    // Flo was not selected and stays.
    expect(shape(after, 'Flo').position).toEqual(shape(doc, 'Flo').position)
    expect(places(after)).toEqual(places(laidOut(doc, { shapes: selected, direction })))
  })
})

/**
 * The drawings in which the two take another order of the shapes, with the crossings that each then has. Both choose
 * between the same two orders by the crossings of the finished drawing, and each finishes it in its own way: layout
 * cures the connectors, the app tidies them.
 */
const IN_ANOTHER_ORDER: Readonly<Record<string, { byLayout: number; inApp: number }>> = {
  'built-the-fast-lane down': { byLayout: 7, inApp: 1 },
  'dev-workflow right': { byLayout: 8, inApp: 1 },
  'open-factory-ticket-line down': { byLayout: 2, inApp: 1 },
  'whiteboard-workflow right': { byLayout: 55, inApp: 25 },
  'data-flows right': { byLayout: 4, inApp: 6 },
  'c4-in-layers down': { byLayout: 17, inApp: 7 },
}

describe('the app and the operation layout arrange a whole drawing alike', () => {
  describe.each(SAMPLES.map((sample) => sample.id))('%s', (id) => {
    it.each(DIRECTIONS)('%s: every shape stands where layout puts it, but in the drawings that are named', (direction) => {
      const doc = loadSample(id) as ArchDocument
      // Where a shape cannot move the two differ by design: the app leaves its layer alone, layout does not.
      expect(request(doc, direction).movable.size, 'every shape of the example can move').toBe(Object.keys(doc.nodes).length)

      const [inApp, byLayout] = [pressed(doc, direction), laidOut(doc, { force: true, direction })]
      const apart = IN_ANOTHER_ORDER[`${id} ${direction}`]
      if (!apart) return expect(places(inApp)).toEqual(places(byLayout))
      expect(places(inApp)).not.toEqual(places(byLayout))
      expect({ byLayout: countCrossings(byLayout), inApp: countCrossings(inApp) }).toEqual(apart)
    })
  })
})
