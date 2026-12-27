import { describe, expect, it } from 'vitest'
import { homeLoopsOf, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, HomeLoop } from '../model/types'
import { WORLD } from '../model/validate'
import { HOME_LOOP_RULES } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'
import { homeLoopPointByHand, homeLoopSideByHand } from './homeLoopShape'
import { drawingOf } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/** How far out a hand lays a point on a side of a loop: the largest `by` that it writes, on loops that the layout laid. */

const LOOP = 'h>e'
/** Two shapes at the two far corners of what a file and an operation hold as a place. */
const CORNERS: Placed[] = [{ id: 'h', x: -WORLD, z: -WORLD }, { id: 'e', x: WORLD, z: WORLD }]
/** The width that lays a loop at the least half width. */
const THINNEST = { wide: 0.000001 }
/** Further across the straight way than any loop reaches. */
const FAR_ACROSS = 1e12

const everyShape = (doc: ArchDocument): ReadonlySet<string> => new Set(Object.keys(doc.nodes))
const between = (shapes: Placed[], more: [string, string][] = []): ArchDocument => drawingOf(shapes, [['h', 'e'], ...more])

function holding(doc: ArchDocument, held: Partial<HomeLoop>): ArchDocument {
  const after = { ...doc }
  putHomeLoop(after, { ...(homeLoopsOf(doc).find((one) => one.id === LOOP) as HomeLoop), ...held })
  return after
}

/** The largest `by` of the points that a hand lays far across on either side of the way out, at three places of it, with the loop as it lies; or why the side takes no point. */
function farthestByHand(doc: ArchDocument): { by: number; laid: LaidHomeLoop } | { why: string } {
  const side = homeLoopSideByHand(doc, LOOP, 'out', everyShape(doc))
  if (side.why !== null) return side
  const { centre, along, across, rx } = side.laid
  const asked = [FAR_ACROSS, -FAR_ACROSS].flatMap((out) =>
    [0.2, 0.5, 0.8].map((share) => {
      const run = (1 - 2 * share) * rx
      const answer = homeLoopPointByHand(side, { x: centre.x + run * along.x + out * across.x, z: centre.z + run * along.z + out * across.z })
      return answer.why === null ? answer.point.by : 0
    }),
  )
  return { by: Math.max(...asked), laid: side.laid }
}

describe('the largest `by` that a hand lays on a side of a loop', () => {
  it.each<[string, ArchDocument, number, number]>([
    ['between the far corners of the world at the least width', holding(between(CORNERS), THINNEST), 1_414_179.62, 471_393.21],
    ['between the far corners of the world at its own width', between(CORNERS), 1_414_179.62, 18_855.73],
    ['on a short loop at the least width', holding(between([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 464, z: 0 }]), THINNEST), 196, 65.33],
  ])('%s: half its length over half its width, times the reach of a bend', (_, doc, half, most) => {
    const answer = farthestByHand(doc)
    if ('why' in answer) throw new Error(`the side takes no point: ${answer.why}`)
    const { by, laid } = answer
    expect(laid.rx).toBeCloseTo(half, 2)
    expect(laid.ry).toBeGreaterThanOrEqual(HOME_LOOP_RULES.minHalfWidth)
    expect(by).toBe((HOME_LOOP_RULES.bendReach * laid.rx) / laid.ry)
    expect(by).toBeCloseTo(most, 2)
    expect(by).toBeLessThanOrEqual(WORLD)
  })

  it.each<[number, number, number | 'crowded']>([
    [2, 4_000, 'crowded'],
    [5, 2_000_000, 'crowded'],
    [10, 400, 471_393.21],
    [45, 2_000_000, 471_393.21],
  ])('beside a second loop from its home %d degrees aside and %d long, the loop of the corners takes no point or lies no thinner', (degrees, long, expected) => {
    const turn = Math.PI / 4 + (degrees * Math.PI) / 180
    const aside: Placed = { id: 'b', x: -WORLD + long * Math.cos(turn), z: -WORLD + long * Math.sin(turn) }
    const answer = farthestByHand(holding(between([...CORNERS, aside], [['h', 'b']]), THINNEST))
    if ('why' in answer) expect(answer.why).toBe(expected)
    else expect(answer.by).toBeCloseTo(expected as number, 2)
  })
})
