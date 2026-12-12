import { describe, expect, it } from 'vitest'
import { layoutHomeLoops, ringPoint } from '../../geometry/homeLoopLayout'
import { drawingOf } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { createNode } from '../../model/defaults'
import { pointInFootprint } from '../../model/geometry'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { quickestOf } from '../../testing/time'
import { homeLoopAt } from './homeLoopAt'
import { createHomeLoopSheaves, loopsToDraw, PIECE_NUMBERS } from './sheaves'
import type { HomeLoopSheaves, LoopSheaf } from './sheaves'

/** Which drawn loop lies under a place, asked of the arrays that draw the loops: no mesh, no camera. */

function drawnOf(doc: ArchDocument): HomeLoopSheaves {
  const drawn = createHomeLoopSheaves()
  drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), 12))
  return drawn
}

const all = () => true
/** The pointer over this place of every plane, with this reach. */
const over = (x: number, z: number, reach = 7) => () => ({ x, z, reach })

const sheafOf = (drawn: HomeLoopSheaves, id: string): LoopSheaf => drawn.sheaves.get(drawn.standing.get(id)?.sheaf ?? '') as LoopSheaf

/** Where a piece of a loop's drawn line begins: the piece at this share of its pieces. */
function onLine(drawn: HomeLoopSheaves, id: string, share: number): { x: number; z: number } {
  const { firstPiece, pieces } = drawn.standing.get(id) as { firstPiece: number; pieces: number }
  const first = (firstPiece + Math.floor(pieces * share)) * PIECE_NUMBERS
  const { points } = sheafOf(drawn, id)
  return { x: points[first], z: points[first + 2] }
}

/** A home with an end to its east and a second end further east: the second loop lies round the first. */
const nested = (): ArchDocument =>
  drawingOf(
    [
      { id: 'home', x: 0, z: 0 },
      { id: 'near', x: 500, z: 0 },
      { id: 'far', x: 1000, z: 0 },
    ],
    [
      ['home', 'near'],
      ['home', 'far'],
    ],
  )

describe('the loop under a point', () => {
  it('the loop under a point is the nearest drawn line within reach, and none beyond it', () => {
    const drawn = drawnOf(nested())
    const near = onLine(drawn, 'home>near', 0.25)
    const far = onLine(drawn, 'home>far', 0.25)
    expect(homeLoopAt(drawn, over(near.x, near.z), all)?.id).toBe('home>near')
    expect(homeLoopAt(drawn, over(far.x, far.z), all)?.id).toBe('home>far')
    // Both lines are in a wide reach: the nearer one answers, from either side of the middle between them.
    const between = (share: number) => over(near.x + (far.x - near.x) * share, near.z + (far.z - near.z) * share, 2000)
    expect(homeLoopAt(drawn, between(0.3), all)?.id).toBe('home>near')
    expect(homeLoopAt(drawn, between(0.7), all)?.id).toBe('home>far')
    // The answer names the piece of the line that passes nearest, as it is drawn.
    const found = homeLoopAt(drawn, over(near.x, near.z), all)
    expect(found?.piece.some((end) => Math.hypot(end.x - near.x, end.z - near.z) < 1e-3)).toBe(true)
    // North of the outer loop, a little off its line: found within the reach and not a step beyond it.
    const top = { x: 500, z: Math.min(...[0.2, 0.25, 0.3].map((share) => onLine(drawn, 'home>far', share).z)) }
    const north = sheafOf(drawn, 'home>far').travelled[0].laid
    const edge = ringPoint(north, 1.5 * Math.PI)
    expect(Math.abs(edge.z - top.z)).toBeLessThan(2)
    expect(homeLoopAt(drawn, over(edge.x, edge.z - 6), all)?.id).toBe('home>far')
    expect(homeLoopAt(drawn, over(edge.x, edge.z - 8.5), all)).toBeNull()
    expect(homeLoopAt(drawn, () => null, all)).toBeNull()
  })

  it('at an even distance the loop that lies over answers: the later depth slot', () => {
    const twins = drawingOf(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 400, z: 0 },
        { id: 'c', x: 0, z: 600 },
        { id: 'd', x: 400, z: 600 },
      ],
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
    )
    const drawn = drawnOf(twins)
    expect(homeLoopAt(drawn, over(200, 300, 2000), all)?.id).toBe('c>d')
    expect(homeLoopAt(drawn, over(200, 299, 2000), all)?.id).toBe('a>b')
  })

  it('under a shape, in the gap at a name and on a faint layer there is no loop to find', () => {
    // The home is a shape of the house, with its name under it, and the end lies south of it: the line runs down through the room of the name.
    const doc = drawingOf(
      [
        { id: 'home', x: 0, z: 0 },
        { id: 'south', x: 150, z: 400 },
      ],
      [['home', 'south']],
    )
    doc.nodes.home = createNode({ id: 'home', layerId: doc.layers[0].id, concept: 'ephemeral-agent', x: 0, z: 0, label: 'Coding agent' })
    const drawn = drawnOf(doc)
    const { laid, shown } = sheafOf(drawn, 'home>south').travelled[0]
    const fine = Array.from({ length: 2000 }, (_, at) => Math.PI * (1 + (2 * at) / 2000))
    const drawnAt = (a: number) => shown.some((span) => span.from + 0.02 <= a && a <= span.to - 0.02)
    const hiddenAt = (a: number) => !shown.some((span) => span.from - 0.02 <= a && a <= span.to + 0.02)
    const underShape = (a: number) => ['home', 'south'].some((id) => pointInFootprint(doc.nodes[id], ringPoint(laid, a)))
    const ask = (a: number) => homeLoopAt(drawn, over(ringPoint(laid, a).x, ringPoint(laid, a).z, 1), all)

    const under = fine.filter((a) => hiddenAt(a) && underShape(a))
    const inGap = fine.filter((a) => hiddenAt(a) && !underShape(a))
    expect(under.length).toBeGreaterThan(0)
    expect(inGap.length).toBeGreaterThan(0)
    for (const a of [...under, ...inGap]) expect(ask(a)).toBeNull()
    for (const a of fine.filter(drawnAt)) expect(ask(a)?.id).toBe('home>south')

    // A loop that does not react (a faint layer, a layer that is locked with the other) is passed by, and the next line in reach answers.
    const two = drawnOf(nested())
    const near = onLine(two, 'home>near', 0.25)
    expect(homeLoopAt(two, over(near.x, near.z), () => false)).toBeNull()
    expect(homeLoopAt(two, over(near.x, near.z, 2000), (id) => id !== 'home>near')?.id).toBe('home>far')
  })

  it('the loop under a point is found among 2,000 loops at one shape in under 4 ms', () => {
    const shapes: Placed[] = [{ id: 'home', x: 0, z: 0 }]
    for (let at = 0; at < LIMITS.loops; at++) {
      const reach = 500 + 190 * Math.sqrt(at)
      shapes.push({ id: `e${at}`, x: Math.round(Math.cos(at * 2.399963) * reach), z: Math.round(Math.sin(at * 2.399963) * reach) })
    }
    const drawn = drawnOf(drawingOf(shapes, shapes.slice(1).map(({ id }) => ['home', id] as const)))
    expect(drawn.standing.size).toBe(LIMITS.loops)
    const asked = Array.from({ length: 12 }, (_, run) => `home>e${150 * run + 7}`)
    const places = asked.map((id) => onLine(drawn, id, 0.3))
    const found: (string | undefined)[] = []
    const ms = quickestOf(12, (run) => found.push(homeLoopAt(drawn, over(places[run].x, places[run].z), all)?.id))
    // Each place is on the line of the loop it was read from: that loop, or one that crosses it there, answers.
    expect(found.every((id) => id !== undefined)).toBe(true)
    expect(found.filter((id, run) => id === asked[run]).length).toBeGreaterThanOrEqual(9)
    expect(ms).toBeLessThan(4)
  })
})
