import { describe, expect, it } from 'vitest'
import { nearestAnchor, standingOutline } from '../../geometry/outline'
import type { CompassSide } from '../../geometry/outline'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { endAttachY, nodeBaseY, unrotateLocal } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { ATTACH_PX, attachmentAtLocal, WALL_RISES } from '../handles/attach'
import type { Ray3 } from '../handles/axisMath'
import { findLanding } from '../handles/dropTarget'
import { DOT_SIDES } from './dots'
import { isPlace, marksDrawn, marksTouch, placesInSight, wallOf, wallPlaces } from './wallPlaces'
import type { PlaceHeld, WallPlace } from './wallPlaces'

/**
 * The nine places of a wall: where they are in the scene, which of them an answer of the rule stands on, and
 * which are drawn. A made-up drawing: a crate 200 by 120 and 120 high, the same crate turned by 30 degrees, a
 * drum 90 high and a low tray.
 */
const CRATE = { width: 200, depth: 120, height: 120 }

function yard(): ArchDocument {
  const doc = createDocument('yard')
  const layerId = doc.layers[0].id
  for (const node of [
    createNode({ id: 'crate', layerId, kind: 'box', x: 0, z: 0, size: CRATE }),
    createNode({ id: 'askew', layerId, kind: 'box', x: 600, z: 0, size: CRATE, rotation: 30 }),
    createNode({ id: 'drum', layerId, kind: 'cylinder', x: -500, z: 0, size: { width: 110, depth: 110, height: 90 } }),
    createNode({ id: 'tray', layerId, kind: 'box', x: 0, z: 500, size: { width: 160, depth: 80, height: 28 } }),
  ]) {
    doc.nodes[node.id] = node
  }
  return doc
}

const doc = yard()
const shape = (id: string): NodeItem => doc.nodes[id]
/** How high over its base a shape is met by an end without a rise. */
const footOf = (node: NodeItem): number => endAttachY(doc, node) - nodeBaseY(doc, node)

describe('the nine places of a wall', () => {
  it.each(['crate', 'askew', 'drum'])('are nine points on the outline of the %s as it stands, at the foot, half way up and at the top', (id) => {
    const node = shape(id)
    const base = nodeBaseY(doc, node)
    for (const side of DOT_SIDES) {
      const places = wallPlaces(doc, node, side)
      expect(places).toHaveLength(9)
      expect(new Set(places.map((place) => `${place.offset} ${place.rise}`)).size).toBe(9)
      expect(places.map((place) => place.point.y - base)).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2].map((row) => [footOf(node), node.size.height / 2, node.size.height][row]))
      for (const place of places) {
        const from = { x: place.point.x - node.position.x, z: place.point.z - node.position.z }
        expect(nearestAnchor(standingOutline(node), from).distance).toBeLessThan(1e-6)
      }
    }
  })

  it('of the south wall of the crate: its middle stands under the middle of the side and its ends mirror each other', () => {
    const [west, middle, east] = wallPlaces(doc, shape('crate'), 's')
    expect(middle.point).toEqual({ x: 0, y: 12, z: 60 })
    expect(west.point.x).toBeCloseTo(-east.point.x, 9)
    expect(east.point.x).toBeGreaterThan(80)
    expect(west.point.z).toBeCloseTo(east.point.z, 9)
  })

  it('are where the router ends a connector that is attached there', () => {
    const differs: string[] = []
    for (const place of wallPlaces(doc, shape('crate'), 's')) {
      const drawn = structuredClone(doc)
      const line = createEdge({ id: 'line', source: 'tray', target: 'crate', targetSide: 's', targetOffset: place.offset })
      if (place.rise > WALL_RISES[0]) line.target.rise = place.rise
      drawn.edges.line = line
      const end = getRoutes(drawn).get('line')?.points.at(-1)
      const off = end ? Math.hypot(end.x - place.point.x, end.y - place.point.y, end.z - place.point.z) : Infinity
      if (off > 1e-6) differs.push(`${place.offset} ${place.rise}: ${off}`)
    }
    expect(differs).toEqual([])
  })
})

describe('the place that an answer of the rule stands on', () => {
  /** What the rule answers for an end let go on a place of a wall, the snap on, one pixel a unit. */
  const letGoOn = (node: NodeItem, side: CompassSide, place: WallPlace) => {
    const local = unrotateLocal(node, place.point.x - node.position.x, place.point.z - node.position.z)
    const wall = { height: place.point.y - nodeBaseY(doc, node), foot: footOf(node), scale: 1 }
    return attachmentAtLocal(node, local, { snap: true, scale: 1, keep: side, wall })
  }

  it('is each of the nine for an end let go on it: the rule and the places read one list', () => {
    for (const side of DOT_SIDES) {
      const said = wallPlaces(doc, shape('crate'), side).map((place) => {
        const answer = letGoOn(shape('crate'), side, place)
        expect(answer).toEqual({ side, offset: place.offset, rise: place.rise })
        return wallOf(answer)?.held
      })
      expect(said).toEqual([0, 0.5, 1].flatMap((rise) => [-1, 0, 1].map((offset) => ({ offset, rise }))))
    }
  })

  // The end of a side of a turned box, and of a round shape, stands beside the tip of the next side: the
  // middle of that side has the end, and it is a place of that side's wall, at the same height.
  it.each(['askew', 'drum'])('on the %s is a place under the end for each of the nine, on this wall or on the next', (id) => {
    const node = shape(id)
    for (const side of DOT_SIDES) {
      for (const place of wallPlaces(doc, node, side)) {
        const wall = wallOf(letGoOn(node, side, place))
        const under = wall && wallPlaces(doc, node, wall.side).find((one) => isPlace(one, wall.held))
        expect(under?.rise).toBe(place.rise)
        expect(Math.hypot(under!.point.x - place.point.x, under!.point.z - place.point.z)).toBeLessThan(ATTACH_PX.middle)
        if (place.offset === 0) expect(wall).toEqual({ side, held: { offset: 0, rise: place.rise } })
      }
    }
  })

  it('is none between the places, and no wall where the answer says no height', () => {
    expect(wallOf({ side: 's', offset: 0.4, rise: 0.5 })).toEqual({ side: 's', held: null })
    expect(wallOf({ side: 'e', offset: 1, rise: 0.31 })).toEqual({ side: 'e', held: null })
    expect(wallOf({ side: 'e', offset: 1, rise: 1 })).toEqual({ side: 'e', held: { offset: 1, rise: 1 } })
    expect(wallOf({ side: 's', offset: 0 })).toBeNull()
    expect(wallOf({ side: 'auto' })).toBeNull()
    expect(wallOf(undefined)).toBeNull()
  })

  /** A number from 0 up to 1 for each call, the same row of numbers at every run. */
  function counted(seed: number): () => number {
    let state = seed
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 2 ** 32
    }
  }

  /** A ray that looks down at 45 degrees and comes in through the south wall of the crate (or its east wall) `along` it and `up` over its base. */
  function onto(side: 's' | 'e', along: number, up: number): Ray3 {
    const s = Math.SQRT1_2
    const at = side === 's' ? { x: along, y: up, z: CRATE.depth / 2 } : { x: CRATE.width / 2, y: up, z: along }
    const direction = side === 's' ? { x: 0, y: -s, z: -s } : { x: -s, y: -s, z: 0 }
    return { origin: { x: at.x - direction.x * 900, y: at.y - direction.y * 900, z: at.z - direction.z * 900 }, direction }
  }

  it('300 rays onto the walls of the crate: a place holds exactly where the answer says an offset and a rise of the two lists', () => {
    const next = counted(2404)
    const held = { some: 0, none: 0 }
    for (let i = 0; i < 300; i++) {
      const side = i % 2 ? 's' : 'e'
      const half = (side === 's' ? CRATE.width : CRATE.depth) / 2 - 12
      const found = findLanding(doc, onto(side, (next() * 2 - 1) * half, 1 + next() * (CRATE.height - 2)), {
        accept: () => true,
        otherId: 'tray',
        snap: true,
        scaleAt: () => 1,
      })
      const answer = found?.attachment
      expect(found?.node.id).toBe('crate')
      expect(answer).toMatchObject({ side })
      const says = answer && answer.side !== 'auto' ? answer : null
      const onPlace = says !== null && [-1, 0, 1].includes(says.offset) && [0, 0.5, 1].includes(says.rise ?? NaN)
      const wall = wallOf(answer)
      expect(wall?.held ?? null).toEqual(onPlace ? { offset: says.offset, rise: says.rise } : null)
      held[wall?.held ? 'some' : 'none']++
    }
    // Rays of both kinds came: the row holds something on each side of the rule.
    expect(held.some).toBeGreaterThan(20)
    expect(held.none).toBeGreaterThan(100)
  })
})

describe('the places of a wall that the eye sees', () => {
  /** An eye that looks down at 45 degrees: north, or north and west from the south-east. */
  const north = () => ({ x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 })
  const northWest = () => ({ x: -0.5, y: -Math.SQRT1_2, z: -0.5 })
  const inSight = (id: string, side: CompassSide, sightTo: () => { x: number; y: number; z: number }) => {
    const places = wallPlaces(doc, shape(id), side)
    return places.filter((_, i) => placesInSight(doc, shape(id), places, sightTo)[i]).map((place) => `${place.offset} ${place.rise}`)
  }
  const all = [0, 0.5, 1].flatMap((rise) => [-1, 0, 1].map((offset) => `${offset} ${rise}`))
  const topEdge = ['-1 1', '0 1', '1 1']

  it('are all nine of a wall that faces it', () => {
    expect(inSight('crate', 's', north)).toEqual(all)
    expect(inSight('crate', 's', northWest)).toEqual(all)
    expect(inSight('crate', 'e', northWest)).toEqual(all)
    expect(inSight('askew', 's', north)).toEqual(all)
  })

  it('are the three of the top edge of a wall at the back: the body hides the six below', () => {
    expect(inSight('crate', 'n', north)).toEqual(topEdge)
    expect(inSight('crate', 'n', northWest)).toEqual(topEdge)
    expect(inSight('crate', 'w', northWest)).toEqual(topEdge)
  })

  it('of a round shape are those of the part turned to it: an end of the side that lies round the back shows at the top alone', () => {
    expect(inSight('drum', 's', northWest)).toEqual(all.filter((place) => !['-1 0', '-1 0.5'].includes(place)))
    expect(inSight('drum', 'e', northWest)).toEqual(all.filter((place) => !['-1 0', '-1 0.5'].includes(place)))
    // Of its north side the east end alone lies on the part that is seen, just north of the east tip.
    expect(inSight('drum', 'n', northWest)).toEqual(['1 0', '1 0.5', ...topEdge])
  })
})

describe('the marks that are drawn', () => {
  const places = wallPlaces(doc, shape('crate'), 's')
  /** The places as an eye that looks north and down at 45 degrees sees them, `zoom` pixels a unit. */
  const seenAt = (zoom: number) => places.map((place) => ({ x: place.point.x * zoom, y: (place.point.z - place.point.y) * Math.SQRT1_2 * zoom }))
  const count = (drawn: boolean[]): number => drawn.filter(Boolean).length
  const top: PlaceHeld = { offset: 1, rise: 1 }
  const nine = places.map(() => true)
  const topThree = places.map((place) => place.rise === 1)

  it('are the places in sight', () => {
    expect(marksDrawn(places, seenAt(1), { inSight: nine, held: null })).toEqual(nine)
    expect(marksDrawn(places, seenAt(1), { inSight: topThree, held: top })).toEqual(topThree)
  })

  it('is the one that holds alone on a wall seen so small that two would touch, and none where none holds', () => {
    // Half way up is 48 units over the foot: 34 px at one pixel a unit from this eye, under 9 px at a quarter of that.
    expect(count(marksDrawn(places, seenAt(0.25), { inSight: nine, held: null }))).toBe(0)
    const drawn = marksDrawn(places, seenAt(0.25), { inSight: nine, held: top })
    expect(places.filter((_, i) => drawn[i])).toEqual([places[8]])
    // The three of a top edge stand 22 px apart there and all show; seen smaller still, the one that holds alone, and none where it is not in sight.
    expect(count(marksDrawn(places, seenAt(0.25), { inSight: topThree, held: null }))).toBe(3)
    expect(count(marksDrawn(places, seenAt(0.05), { inSight: topThree, held: top }))).toBe(1)
    expect(count(marksDrawn(places, seenAt(0.05), { inSight: topThree, held: { offset: 0, rise: 0.5 } }))).toBe(0)
  })

  it('touch where their middles are nearer than 9 px on the screen, counted among the marks that are up alone', () => {
    const apart = (px: number) => [{ x: 0, y: 0 }, { x: px, y: 0 }, { x: 400, y: 0 }]
    expect(marksTouch(apart(8.9), [true, true, true])).toBe(true)
    expect(marksTouch(apart(9), [true, true, true])).toBe(false)
    expect(marksTouch(apart(2), [true, false, true])).toBe(false)
  })
})
