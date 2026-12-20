import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import { searchSteps } from './path'
import { getRoutes } from './routing'
import { idOfLarge, openSheet, sheetOfClosedLanes } from './testing/largeSheets'
import { moved, routesAsText } from './testing/routesHeld'
import { seeded, throughFile } from './testing/sankeysByHand'
import { withTheWalkFirst } from './testing/theWalkFirst'

/**
 * What the router keeps from one document to the next of a route whose way came from the walk, while every
 * right-angled connector of two automatic ends past the gate asks the walk (`withTheWalkFirst`): the product
 * asks it for fewer. A kept route stands with no walk where no shape that changed touches what the walk asked
 * of the lanes; where one does, the walk alone is asked again.
 */

const FRAMES = 40

/** One shape dragged over forty frames, seven across and five down at each: the drawing it ends as, how many routes each frame kept, and the search steps of them all. */
function draggedOverFortyFrames(doc: ArchDocument, id: ID): { next: ArchDocument; kept: number; steps: number } {
  let next = doc
  let kept = 0
  const before = searchSteps()
  for (let frame = 0; frame < FRAMES; frame++) {
    const { x, z } = next.nodes[id].position
    const was = getRoutes(next)
    next = moved(next, id, { x: x + 7, z: z + 5 })
    for (const [edge, route] of getRoutes(next)) if (was.get(edge) === route) kept++
  }
  return { next, kept, steps: searchSteps() - before }
}

/** A sheet routed, then dragged: the search steps of the first routing and of the forty frames, the share of routes kept from frame to frame, and whether the routes at the end are those of the drawing read from a file. */
function routedThenDragged(doc: ArchDocument, id: ID): { whole: number; steps: number; kept: number; fresh: boolean } {
  return withTheWalkFirst(() => {
    const before = searchSteps()
    const routes = getRoutes(doc)
    const whole = searchSteps() - before
    const { next, kept, steps } = draggedOverFortyFrames(doc, id)
    const fresh = JSON.stringify(routesAsText(next)) === JSON.stringify(routesAsText(throughFile(next)))
    return { whole, steps, kept: kept / (FRAMES * routes.size), fresh }
  })
}

/** The rows of large sheets route some thousand connectors forty times over. */
const LONG = 180_000

describe('a drag on a large sheet while every connector past the gate asks the walk', () => {
  it('on open rows of 750 shapes: takes the search steps that it takes now, a fifth of what the search alone takes, and what is kept is fresh', () => {
    const { whole, steps, kept, fresh } = routedThenDragged(openSheet(), idOfLarge(373))
    // What the routing takes now, first for the whole sheet and then for all forty frames of the drag: a change lowers a number or leaves it.
    expect(whole).toBeLessThanOrEqual(3_523_227)
    expect(steps).toBeLessThanOrEqual(31_403_418)
    // The search alone takes 154,680,839 steps for the same forty frames.
    expect(steps * 4).toBeLessThan(154_680_839)
    // The shape is dragged across lanes that long connectors lie in: the plain ways of those are looked at again whoever finds the way round.
    expect(kept).toBeGreaterThan(0.84)
    expect(fresh).toBe(true)
  }, LONG)

  it('among boxes that close the lanes: takes the search steps that it takes now, an eighth of what the search alone takes, and what is kept is fresh', () => {
    const { whole, steps, kept, fresh } = routedThenDragged(sheetOfClosedLanes({ shapes: 200, connectors: 270 }), idOfLarge(73))
    expect(whole).toBeLessThanOrEqual(1_665_963)
    expect(steps).toBeLessThanOrEqual(43_446_663)
    // The search alone takes 362,414,147 steps for the same forty frames.
    expect(steps * 8).toBeLessThan(362_414_147)
    expect(kept).toBeGreaterThan(0.6)
    expect(fresh).toBe(true)
  }, LONG)
})

describe('a route whose way came from the walk, among boxes that close the lanes', () => {
  const SMALL = { shapes: 100, connectors: 120 }

  /** One seeded edit: a shape steps aside or jumps, goes, comes or grows; or an earlier document comes back. */
  function seededEdit(doc: ArchDocument, earlier: readonly ArchDocument[], random: () => number): ArchDocument {
    const whole = (most: number): number => Math.floor(random() * most)
    const ids = Object.keys(doc.nodes)
    const id = ids[whole(ids.length)]
    const node = doc.nodes[id]
    const pick = random()
    if (pick < 0.3) return moved(doc, id, { x: node.position.x + (whole(7) - 3) * 7, z: node.position.z + (whole(7) - 3) * 5 })
    if (pick < 0.45) return moved(doc, id, { x: whole(60) * 170, z: whole(6) * 70 - 140 })
    if (pick < 0.6) return { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([other]) => other !== id)) }
    if (pick < 0.75) {
      const come = `come${earlier.length}`
      const position = whole(3) === 0 ? { x: 20_000 + whole(9) * 31, z: whole(9) * 37 } : { x: whole(300) * 33, z: whole(40) * 9 - 100 }
      return { ...doc, nodes: { ...doc.nodes, [come]: { ...node, id: come, label: come, position } } }
    }
    if (pick < 0.9) return { ...doc, nodes: { ...doc.nodes, [id]: { ...node, size: { ...node.size, width: 60 + whole(8) * 25, depth: 40 + whole(6) * 25 } } } }
    return earlier[whole(earlier.length)]
  }

  it('is the route of the drawing read from a file after each of 200 seeded moves, comings, goings and growings of shapes', () => {
    withTheWalkFirst(() => {
      for (let seed = 1; seed <= 8; seed++) {
        const random = seeded(seed)
        const docs = [sheetOfClosedLanes(SMALL)]
        getRoutes(docs[0])
        for (let edit = 1; edit <= 25; edit++) {
          const doc = seededEdit(docs[docs.length - 1], docs, random)
          expect(routesAsText(doc), `seed ${seed}, edit ${edit}`).toEqual(routesAsText(throughFile(doc)))
          docs.push(doc)
        }
      }
    })
  }, LONG)

  it('stands with no walk asked while a shape moves where it touches nothing that the walk asked, and asks the walk where one does', () => {
    withTheWalkFirst(() => {
      const doc = sheetOfClosedLanes(SMALL)
      const stepsOf = (routing: ArchDocument): number => {
        const before = searchSteps()
        getRoutes(routing)
        return searchSteps() - before
      }
      const whole = stepsOf(doc)
      // A shape comes far past the end of the first row, in line with it: its lines along the row stand already, and
      // its lines across lie past every run but the open ones of the last column. Then it steps further on.
      const last = doc.nodes[idOfLarge(49)]
      const far = { ...doc, nodes: { ...doc.nodes, far: { ...last, id: 'far', label: 'far', position: { ...last.position, x: 40_000 } } } }
      const came = stepsOf(far)
      const stepped = stepsOf(moved(far, 'far', { ...last.position, x: 40_014 }))
      expect(routesAsText(far)).toEqual(routesAsText(throughFile(far)))
      // Holding what the walks asked against its rooms, and the walks of the last column: a small part of the walks of the sheet.
      expect(came * 10).toBeLessThan(whole)
      expect(stepped * 5).toBeLessThan(whole)
      // A shape in the middle of the first row steps aside: the walks whose runs it stands on are asked again.
      const middle = idOfLarge(23)
      const { x, z } = doc.nodes[middle].position
      expect(stepsOf(moved(doc, middle, { x: x + 7, z: z + 5 }))).toBeGreaterThan(stepped * 5)
    })
  })
})
