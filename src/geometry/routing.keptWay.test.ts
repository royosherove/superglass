import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeItem, EdgeRouting, ID } from '../model/types'
import { dragOfShapes, getRoutes } from './routing'
import { FIRST, SEEDED_SHAPES, SIDES_SAID, changed, madeDrawing, moved, movedTogether, routesAsText, seededCloseDrawing, stepsToRoute, twoAndAThird, withConnectors } from './testing/routesHeld'
import { seeded, throughFile } from './testing/sankeysByHand'

/**
 * A connector keeps the ways round that were found between its sides for as long as what was worked out for it
 * stands. Where a second connector comes or goes between its two shapes it is laid into its new lane from the
 * way it has, with nothing searched, and every route of the drawing is what the drawing gives when it is read
 * from the text of its file and routed anew.
 *
 * The rows count search steps (`searchSteps` of ./path.ts) and read no clock.
 */

const SECOND = '-second'
const secondOf = (id: ID): ID => `${id}${SECOND}`
const isSecond = (id: ID): boolean => id.endsWith(SECOND)

/**
 * The drawing with a second connector for each of `ids`, after its last: between the same two shapes, with the
 * same sides and the same kind of line (a new object each time; everything else keeps its identity, as after an edit).
 */
function withSeconds(doc: ArchDocument, ids: readonly ID[]): ArchDocument {
  const seconds = ids.map((id): [ID, EdgeItem] => [secondOf(id), { ...doc.edges[id], id: secondOf(id) }])
  return { ...doc, edges: { ...doc.edges, ...Object.fromEntries(seconds) } }
}

const withoutSeconds = (doc: ArchDocument): ArchDocument => withConnectors(doc, (id) => !isSecond(id))

/**
 * The second connectors of `ids` with no other connector, in the drawing read anew: what they take to route by
 * themselves. Read anew, since a connector of the same id between the same shape objects would take over what
 * was worked out for it here, or hand it on (./routing.keptLooks.test.ts).
 */
const secondsAlone = (doc: ArchDocument, ids: readonly ID[]): ArchDocument => withConnectors(withSeconds(throughFile(doc), ids), isSecond)

/** `count` of `all`, each once, by the seeded numbers. */
function pickedOf<T>(all: readonly T[], count: number, random: () => number): T[] {
  const left = [...all]
  return Array.from({ length: count }, () => left.splice(Math.floor(random() * left.length), 1)[0])
}

/** The made drawing whose fat boxes close the lanes beside and under them (./testing/madeDrawings.ts). */
const closedLanes = (): ArchDocument => madeDrawing('rows-with-fat-shapes')

describe('a connector that a second one joins between its two shapes', () => {
  it('searches nothing, nor when the second goes again: a hundred seeded doubles on closed lanes, every route as a file read anew gives it', () => {
    const opened = throughFile(closedLanes())
    const routesBefore = routesAsText(opened)
    const doubles = pickedOf(Object.keys(opened.edges), 100, seeded(21))

    const doubled = withSeconds(opened, doubles)
    const stepsOfTheSeconds = stepsToRoute(secondsAlone(opened, doubles))
    expect(stepsOfTheSeconds).toBeGreaterThan(0)
    expect(stepsToRoute(doubled)).toBe(stepsOfTheSeconds)
    expect(routesAsText(doubled)).toEqual(routesAsText(throughFile(doubled)))

    const single = withoutSeconds(doubled)
    expect(stepsToRoute(single)).toBe(0)
    expect(routesAsText(single)).toEqual(routesBefore)
  })

  it.each<EdgeRouting>(['orthogonal', 'curved'])('searches nothing as a line of the kind %s that goes round a shape', (routing) => {
    const alone = twoAndAThird('between', { routing })
    expect(stepsToRoute(alone)).toBeGreaterThan(0)
    const doubled = withSeconds(alone, [FIRST])
    expect(stepsToRoute(doubled)).toBe(stepsToRoute(secondsAlone(alone, [FIRST])))
    expect(stepsToRoute(withoutSeconds(doubled))).toBe(0)
  })

  it('lies in its lane beside the second, and on its own line again when the second goes', () => {
    const alone = twoAndAThird('between')
    const lineAlone = routesAsText(alone)[FIRST]
    const doubled = withSeconds(alone, [FIRST])
    expect(routesAsText(doubled)[FIRST]).not.toBe(lineAlone)
    expect(routesAsText(doubled)).toEqual(routesAsText(throughFile(doubled)))
    expect(routesAsText(withoutSeconds(doubled))[FIRST]).toBe(lineAlone)
  })
})

describe('a curved line and a right-angled line between the same sides of the same two shapes', () => {
  it('go round the shape between them each by its own way: the curved line leaves its shape further before it turns', () => {
    // One side is said, so the other is chosen by the ways round, and the curved line is then built by a way of its own.
    const lineOf = (routing: EdgeRouting) => getRoutes(twoAndAThird('between', { routing, sourceSide: 'n' })).get(FIRST)!
    const [square, curved] = [lineOf('orthogonal'), lineOf('curved')]
    expect([curved.sourceSide, curved.targetSide]).toEqual([square.sourceSide, square.targetSide])
    // How far the line runs out of its first shape before its first corner, and into its second after its last.
    const runs = ({ points }: typeof square): number[] => [0, points.length - 2].map((at) => Math.hypot(points[at + 1].x - points[at].x, points[at + 1].z - points[at].z))
    const [squareOut, squareIn] = runs(square)
    const [curvedOut, curvedIn] = runs(curved)
    expect(curvedOut).toBeGreaterThan(squareOut + 1)
    expect(curvedIn).toBeGreaterThan(squareIn + 1)
  })
})

/** What a person or an agent does to the drawing between the coming and the going of a second connector. */
const EDITS: ReadonlyArray<[string, (doc: ArchDocument) => ArchDocument]> = [
  ['the third shape moves', (doc) => moved(doc, 'm', { x: 240, z: 40 })],
  ['one of its two shapes moves', (doc) => moved(doc, 'b', { x: 520, z: 90 })],
  ['a side is said at one of its ends', (doc) => changed(doc, FIRST, (edge) => ({ ...edge, source: { ...edge.source, side: 's' } }))],
  ['it gets a bend point', (doc) => changed(doc, FIRST, (edge) => ({ ...edge, waypoints: [{ x: 240, z: -130 }] }))],
  ['it becomes a curved line', (doc) => changed(doc, FIRST, (edge) => ({ ...edge, routing: 'curved' }))],
  ['it becomes a straight line', (doc) => changed(doc, FIRST, (edge) => ({ ...edge, routing: 'straight' }))],
]

describe.each(['between', 'aside'] as const)('a kept connector with a third shape %s', (third) => {
  it.each(EDITS)('is routed as a file read anew gives it when %s, with a second connector standing, gone and come again', (_, edit) => {
    const alone = twoAndAThird(third)
    getRoutes(alone)
    const doubled = withSeconds(alone, [FIRST])
    getRoutes(doubled)
    const edited = edit(doubled)
    expect(routesAsText(edited)).toEqual(routesAsText(throughFile(edited)))
    const single = withoutSeconds(edited)
    expect(routesAsText(single)).toEqual(routesAsText(throughFile(single)))
    const again = withSeconds(single, [FIRST])
    expect(routesAsText(again)).toEqual(routesAsText(throughFile(again)))
  })

  it.each(EDITS)('is routed as a file read anew gives it when %s before a second connector comes', (_, edit) => {
    const alone = twoAndAThird(third)
    getRoutes(alone)
    const edited = edit(alone)
    getRoutes(edited)
    const doubled = withSeconds(edited, [FIRST])
    expect(routesAsText(doubled)).toEqual(routesAsText(throughFile(doubled)))
  })
})

describe('a kept connector that a drag moved with its two shapes', () => {
  it('finds its way at the new place when a second connector comes while the drag is held', () => {
    const doc = twoAndAThird('between')
    getRoutes(doc)
    const dragged = movedTogether(doc, ['a', 'm', 'b'], { x: 33.333, z: 7.77 })
    dragOfShapes.step(dragged, doc)
    try {
      getRoutes(dragged)
      expect(dragOfShapes.moved(dragged).size).toBe(1)
      const doubled = withSeconds(dragged, [FIRST])
      dragOfShapes.step(doubled, dragged)
      expect(routesAsText(doubled)).toEqual(routesAsText(throughFile(doubled)))
    } finally {
      dragOfShapes.end()
    }
  })
})

/** One seeded edit: a second connector comes for one of the first ones, every second goes, a shape moves, or a side is said at an end. */
function seededEdit(doc: ArchDocument, random: () => number): ArchDocument {
  const firsts = Object.keys(doc.edges).filter((id) => !isSecond(id))
  const one = firsts[Math.floor(random() * firsts.length)]
  const pick = random()
  if (pick < 0.4) return secondOf(one) in doc.edges ? withoutSeconds(doc) : withSeconds(doc, [one])
  if (pick < 0.6) return withoutSeconds(doc)
  if (pick < 0.85) return moved(doc, `s${Math.floor(random() * SEEDED_SHAPES)}`, { x: Math.floor(random() * 6) * 150, z: Math.floor(random() * 4) * 120 })
  return changed(doc, one, (edge) => ({ ...edge, target: { ...edge.target, side: SIDES_SAID[Math.floor(random() * SIDES_SAID.length)] } }))
}

describe('second connectors that come and go among other edits', () => {
  it('leave every route what a file read anew gives, over 240 seeded edits of 40 seeded drawings', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = seeded(seed)
      let doc = throughFile(seededCloseDrawing(random))
      getRoutes(doc)
      for (let edit = 1; edit <= 6; edit++) {
        doc = seededEdit(doc, random)
        expect(routesAsText(doc), `drawing ${seed}, edit ${edit}`).toEqual(routesAsText(throughFile(doc)))
      }
    }
  })
})
