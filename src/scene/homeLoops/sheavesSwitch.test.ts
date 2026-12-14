import { describe, expect, it, vi } from 'vitest'
import type { LoopTrip } from '../../geometry/homeLoopArch'
import { layoutHomeLoops, ringPoint } from '../../geometry/homeLoopLayout'
import { drawingOf, HOP_FLATTEST, HOP_STEEPEST, passing, riseOverFeet } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { nodeTopY, pointInFootprint } from '../../model/geometry'
import type { ArchDocument, Vec3 } from '../../model/types'
import { linearColor } from '../flow/packetBuffers'
import { standAsArch } from './arched'
import { homeLoopAt } from './homeLoopAt'
import type { LineOfSight } from './homeLoopAt'
import { HOME_LOOP_LOOK } from './drawn'
import { createHomeLoopSheaves, DISTANCE_NUMBERS, HEAD_NUMBERS, HEADS_ROOM, loopsToDraw, PIECE_NUMBERS, placeTravellers, TRAVELLER_NUMBERS, TRAVELLERS_ROOM } from './sheaves'
import type { HomeLoopSheaves, LoopSheaf } from './sheaves'

// These rows hold the 3D drawing as it is with the way back chosen as the arch.
standAsArch('wayBack')

/** The work of the switch that was done since this file was loaded: the arches written, the pieces of those arches, and the trips worked out, which a loop needs once for a switch. */
const done = vi.hoisted(() => ({ arches: 0, pieces: 0, tripsWorkedOut: 0 }))
vi.mock('../../geometry/homeLoopRise', async (original) => {
  const rise = await original<typeof import('../../geometry/homeLoopRise')>()
  return {
    ...rise,
    risingWayBack: (...handed: Parameters<typeof rise.risingWayBack>) => {
      done.tripsWorkedOut++
      return rise.risingWayBack(...handed)
    },
    writeRisen: (...handed: Parameters<typeof rise.writeRisen>) => {
      done.arches++
      done.pieces += rise.risenPieces(handed[0])
      return rise.writeRisen(...handed)
    },
  }
})

/** The loops through the switch between the flat view and the 3D view, as numbers: what a frame of it writes into the arrays that stand. */

const SLOTS = 12

/** The loops of a diagram as a view takes them: lying, or standing as arches. */
function taken(doc: ArchDocument, arched: boolean): HomeLoopSheaves {
  const drawn = createHomeLoopSheaves()
  drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), SLOTS, arched))
  return drawn
}

/** A home with an end to its east, one on the layer above to its south, and one that stands over it: an upright arch on one layer, one between two layers, and one that winds. */
const three = (): ArchDocument =>
  drawingOf(
    [{ id: 'home', x: 0, z: 0 }, { id: 'east', x: 600, z: 0 }, { id: 'up', x: 0, z: 500, layer: 'upper' }, { id: 'over', x: 0, z: 0, layer: 'upper' }],
    [['home', 'east'], ['home', 'up'], ['home', 'over']],
  )
const IDS = ['home>east', 'home>up', 'home>over']

/** This many loops that share no shape, on a grid. */
function pairsOf(loops: number): ArchDocument {
  const shapes: Placed[] = []
  for (let at = 0; at < loops; at++) shapes.push({ id: `h${at}`, x: (at % 40) * 700, z: Math.floor(at / 40) * 400 }, { id: `e${at}`, x: (at % 40) * 700 + 400, z: Math.floor(at / 40) * 400 })
  return drawingOf(shapes, Array.from({ length: loops }, (_, at) => [`h${at}`, `e${at}`] as const))
}

const sheafOf = (drawn: HomeLoopSheaves, id: string): LoopSheaf => drawn.sheaves.get(drawn.standing.get(id)!.sheaf) as LoopSheaf
const point = (array: Float32Array, at: number): Vec3 => ({ x: array[at], y: array[at + 1], z: array[at + 2] })

/** The pieces that are drawn of a loop, of its line or of its shadow, as pairs of points. */
function piecesOf(drawn: HomeLoopSheaves, id: string, of: 'line' | 'shadow' = 'line'): [Vec3, Vec3][] {
  const stands = drawn.standing.get(id)!
  const [array, first, count] = of === 'line' ? [sheafOf(drawn, id).points, stands.firstPiece, stands.pieces] : [sheafOf(drawn, id).shadows, stands.firstShadow, stands.shadows]
  return Array.from({ length: count }, (_, piece) => [point(array, (first + piece) * PIECE_NUMBERS), point(array, (first + piece) * PIECE_NUMBERS + 3)])
}

/** The two arrowheads of a loop as its room holds them: nine numbers each. */
function headsOf(drawn: HomeLoopSheaves, id: string): number[][] {
  const { firstHead } = drawn.standing.get(id)!
  return Array.from({ length: HEADS_ROOM }, (_, head) => [...sheafOf(drawn, id).heads.slice((firstHead + head) * HEAD_NUMBERS, (firstHead + head + 1) * HEAD_NUMBERS)])
}

/** Every number that the arrays hold of the loops, with where each stands. */
const everything = (drawn: HomeLoopSheaves) => ({
  arrays: [...drawn.sheaves.values()].map((sheaf) => [sheaf.points, sheaf.heads, sheaf.shadows, sheaf.shadowColours, sheaf.shadowDistances].map((array) => [...array])),
  standing: [...drawn.standing],
  tops: [...drawn.sheaves.values()].map((sheaf) => sheaf.travelled.map(({ top }) => top)),
})

/** How far a place is from the nearest of these pieces. */
function offPieces(pieces: [Vec3, Vec3][], at: Vec3): number {
  return Math.min(
    ...pieces.map(([from, to]) => {
      const run = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
      const length = run.x * run.x + run.y * run.y + run.z * run.z
      const share = length === 0 ? 0 : Math.max(0, Math.min(1, ((at.x - from.x) * run.x + (at.y - from.y) * run.y + (at.z - from.z) * run.z) / length))
      return Math.hypot(at.x - from.x - run.x * share, at.y - from.y - run.y * share, at.z - from.z - run.z * share)
    }),
  )
}

const highest = (pieces: [Vec3, Vec3][]): number => Math.max(...pieces.flat().map(({ y }) => y))
const over = (x: number, z: number): LineOfSight => ({ ray: { origin: { x, y: 10_000, z }, direction: { x: 0, y: -1, z: 0 } }, reach: () => 7 })

describe('the loops through the switch between the views with the way back chosen as the arch', () => {
  it('at 1 of the switch a loop is drawn as the flat view draws it and at 0 as the 3D view does, to the number', () => {
    const doc = three()
    const [drawn, lying] = [taken(doc, true), taken(doc, false)]
    const atRest = everything(drawn)
    drawn.turn(0.5)
    expect(everything(drawn).arrays).not.toEqual(atRest.arrays)
    drawn.turn(1)
    for (const id of IDS) {
      expect(piecesOf(drawn, id)).toEqual(piecesOf(lying, id))
      expect(headsOf(drawn, id)).toEqual(headsOf(lying, id))
      expect(sheafOf(drawn, id).travelled[0].top).toBe(sheafOf(lying, id).travelled[0].top)
    }
    drawn.turn(0.3)
    drawn.turn(0)
    expect(everything(drawn)).toEqual(atRest)
  })

  it('the way back rises with the switch: its highest point goes up from the floor to the top of its arch and never comes down on the way', () => {
    const drawn = taken(three(), true)
    for (const id of IDS) {
      const arch = highest(piecesOf(drawn, id))
      let before = 4
      for (let step = 49; step >= 1; step--) {
        drawn.turn(step / 50)
        const now = highest(piecesOf(drawn, id))
        expect(now).toBeGreaterThanOrEqual(before - 1e-3)
        expect(now).toBeLessThanOrEqual(arch + 1e-3)
        expect(sheafOf(drawn, id).travelled.find(({ arch }) => arch?.rising)).toBeDefined()
        before = now
      }
      expect(before).toBeGreaterThan(arch - 12)
    }
  })

  it('through the switch no point of the way out moves, and its colour goes one way only, from the colour of its loop to that of the dashed line', () => {
    const drawn = taken(three(), true)
    const [sheaf, stands] = [sheafOf(drawn, 'home>east'), drawn.standing.get('home>east')!]
    const colour = () => [...sheaf.shadowColours.slice(stands.firstShadow * PIECE_NUMBERS, stands.firstShadow * PIECE_NUMBERS + 3)]
    const [curve, dashed] = [piecesOf(drawn, 'home>east', 'shadow'), colour()]
    const loop = [...sheaf.colours.slice(stands.firstPiece * PIECE_NUMBERS, stands.firstPiece * PIECE_NUMBERS + 3)]
    expect(curve.length).toBeGreaterThan(8)
    expect(dashed).not.toEqual(loop)
    let before = loop
    for (const flat of [0.999, 0.8, 0.6, 0.4, 0.2, 0.001]) {
      drawn.turn(flat)
      expect(piecesOf(drawn, 'home>east', 'shadow')).toEqual(curve)
      const now = colour()
      now.forEach((part, at) => {
        expect(part).toBeCloseTo(flat * loop[at] + (1 - flat) * dashed[at], 5)
        // Each part of the colour goes the way from the loop's to the dashed line's, never back.
        expect((part - before[at]) * (dashed[at] - loop[at])).toBeGreaterThanOrEqual(0)
      })
      before = now
    }
    // A loop that wears the mark of the editor fades from the mark's colour.
    drawn.turn(0)
    drawn.take(loopsToDraw(three(), layoutHomeLoops(three()), SLOTS, true), { id: 'home>east', color: '#ff00aa' })
    const marked = sheafOf(drawn, 'home>east')
    drawn.turn(0.999)
    const worn = linearColor('#ff00aa')
    const first = drawn.standing.get('home>east')!.firstShadow * PIECE_NUMBERS
    ;[0, 1, 2].forEach((at) => expect(marked.shadowColours[first + at]).toBeCloseTo(worn[at], 2))
  })

  it('the same number gives the same drawing on the way to the 3D view and on the way back', () => {
    const drawn = taken(three(), true)
    const toward = [0.8, 0.5, 0.2].map((flat) => (drawn.turn(flat), everything(drawn)))
    drawn.turn(0)
    const back = [0.2, 0.5, 0.8].map((flat) => (drawn.turn(flat), everything(drawn))).reverse()
    expect(back).toEqual(toward)
  })

  it('the arrowhead of the way back has its tip on the turning line at every number, and the one on the way out stays on the dashed curve; each goes from where the flat view has it to where the 3D view has it', () => {
    const doc = three()
    const [drawn, lying] = [taken(doc, true), taken(doc, false)]
    const standingHeads = headsOf(drawn, 'home>east')
    const lyingHeads = headsOf(lying, 'home>east')
    const far = (one: number[], other: number[]) => Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2])
    for (const flat of [0.999, 0.75, 0.5, 0.25, 0.001]) {
      drawn.turn(flat)
      const [out, back] = headsOf(drawn, 'home>east')
      expect(offPieces(piecesOf(drawn, 'home>east'), { x: back[0], y: back[1], z: back[2] })).toBeLessThan(0.5)
      expect(offPieces(piecesOf(drawn, 'home>east', 'shadow'), { x: out[0], y: out[1], z: out[2] })).toBeLessThan(0.5)
      expect(Math.hypot(back[3], back[4], back[5])).toBeCloseTo(1, 5)
      // Both views have both: neither grows or shrinks.
      expect([out[7], back[7]]).toEqual([lyingHeads[0][7], lyingHeads[1][7]])
      if (flat === 0.999) expect([far(out, lyingHeads[0]), far(back, lyingHeads[1])].every((gap) => gap < 2)).toBe(true)
      if (flat === 0.001) expect([far(out, standingHeads[0]), far(back, standingHeads[1])].every((gap) => gap < 2)).toBe(true)
    }
    // Half-way the arrowhead of the way back climbs: it points up as well as along.
    drawn.turn(0.5)
    expect(Math.abs(headsOf(drawn, 'home>east')[1][4])).toBeGreaterThan(0.05)
  })

  it('a traveller on the way back has its tip on the turning line at its place of the lap, and one on the way out lies on the dashed curve', () => {
    const drawn = taken(three(), true)
    drawn.turn(0.5)
    const sheaf = sheafOf(drawn, 'home>east')
    const matrices = new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
    const seat = sheaf.ids.indexOf('home>east')
    let [onWayBack, onWayOut] = [0, 0]
    for (let frame = 0; frame < 30; frame++) {
      placeTravellers(sheaf, () => frame / 30, () => 0, matrices)
      for (let k = 0; k < TRAVELLERS_ROOM; k++) {
        const first = (seat * TRAVELLERS_ROOM + k) * TRAVELLER_NUMBERS
        if (matrices[first] === 0 && matrices[first + 4] === 0) continue
        const tip = point(matrices, first + 12)
        const back = (frame / 30 + k / TRAVELLERS_ROOM) % 1 >= 0.5
        expect(offPieces(piecesOf(drawn, 'home>east', back ? 'line' : 'shadow'), tip)).toBeLessThan(0.5)
        if (back) onWayBack++
        else onWayOut++
      }
    }
    expect(onWayBack).toBeGreaterThan(20)
    expect(onWayOut).toBeGreaterThan(20)
  })

  it('between two layers nothing of an upright piece is drawn at 1 and all of it at 0, and between the two it is as long as the switch has come', () => {
    const drawn = taken(three(), true)
    const sheaf = sheafOf(drawn, 'home>up')
    const last = () => {
      const stands = drawn.standing.get('home>up')!
      const piece = stands.firstShadow + stands.shadows - 1
      const [from, to] = piecesOf(drawn, 'home>up', 'shadow').at(-1)!
      return { from, to, along: sheaf.shadowDistances[piece * DISTANCE_NUMBERS + 1] - sheaf.shadowDistances[piece * DISTANCE_NUMBERS] }
    }
    const whole = last()
    const height = whole.to.y - whole.from.y
    expect(height).toBeGreaterThan(100)
    expect(whole.along).toBeCloseTo(height, 3)
    for (const flat of [0.999, 0.75, 0.5, 0.25]) {
      drawn.turn(flat)
      const { from, to, along } = last()
      expect(from).toEqual(whole.from)
      expect([to.x, to.z]).toEqual([whole.to.x, whole.to.z])
      expect(to.y - from.y).toBeCloseTo((1 - flat) * height, 3)
      expect(along).toBeCloseTo((1 - flat) * height, 3)
    }
    drawn.turn(0)
    expect(last()).toEqual(whole)
  })

  it('a loop is found by a click on its line as it stands at half of the switch, and not where its arch will stand', () => {
    const drawn = taken(three(), true)
    const apex = piecesOf(drawn, 'home>east').flat().reduce((top, one) => (one.y > top.y ? one : top))
    expect(homeLoopAt(drawn, over(apex.x, apex.z), () => true)?.id).toBe('home>east')
    drawn.turn(0.5)
    const pieces = piecesOf(drawn, 'home>east')
    const [from, to] = pieces[Math.floor(pieces.length / 2)]
    expect(homeLoopAt(drawn, over((from.x + to.x) / 2, (from.z + to.z) / 2), () => true)?.id).toBe('home>east')
    // Seen from above the line is beside the line between its feet now: a click on that line finds nothing.
    expect(homeLoopAt(drawn, over(apex.x, apex.z), () => true)).toBeNull()
    const [curveFrom, curveTo] = piecesOf(drawn, 'home>east', 'shadow')[6]
    expect(homeLoopAt(drawn, over((curveFrom.x + curveTo.x) / 2, (curveFrom.z + curveTo.z) / 2), () => true)?.id).toBe('home>east')
  })

  it('a frame of the switch builds nothing: the arrays that stood are written, and at rest nothing is', () => {
    const drawn = taken(pairsOf(40), true)
    const all = () => [...drawn.sheaves.values()].flatMap((sheaf) => [sheaf.points, sheaf.colours, sheaf.heads, sheaf.headColours, sheaf.travellerColours, sheaf.shadows, sheaf.shadowColours, sheaf.shadowDistances])
    const arrays = all()
    // The first frame of a switch works out, once, what each loop needs for it.
    drawn.turn(0.98)
    const kept = [...drawn.sheaves.values()].map((sheaf) => sheaf.travelled.map((one) => [one, one.arch, one.arch?.rising]))
    for (let frame = 1; frame < 30; frame++) {
      drawn.turn(0.98 - frame / 31)
      for (const sheaf of drawn.sheaves.values()) placeTravellers(sheaf, () => frame / 30, () => 0, new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS))
    }
    expect(all().every((array, at) => array === arrays[at])).toBe(true)
    expect(all().every((array) => array.every(Number.isFinite))).toBe(true)
    expect([...drawn.sheaves.values()].map((sheaf) => sheaf.travelled.map((one) => [one, one.arch, one.arch?.rising]))).toEqual(kept)
    ;[...drawn.sheaves.values()].forEach((sheaf, at) => sheaf.travelled.forEach((one, seat) => expect(one.arch?.rising).toBe(kept[at][seat][2])))
    // At rest a frame writes nothing: a loop that is drawn for its number is passed by.
    drawn.turn(0)
    const [writes, numbers] = [{ ...drawn.writes }, all().map((array) => [...array])]
    drawn.turn(0)
    expect(drawn.writes).toEqual(writes)
    expect(all().map((array) => [...array])).toEqual(numbers)
  })

  it('a frame of the switch writes the arch of each loop once and works out no trip again: twice the loops or twice the frames are twice the work', () => {
    const LOOPS = 400
    const [all, half] = [LOOPS, LOOPS / 2].map((loops) => {
      const standing = taken(pairsOf(loops), true)
      // The first frame of a switch works out, once, what each loop needs for it.
      standing.turn(0.99)
      return standing
    })
    let step = 0
    /** What the next frames of the switch do for these loops: each a step further, none at an end of the switch. */
    const work = (standing: HomeLoopSheaves, frames: number) => {
      const before = { ...done }
      for (let frame = 0; frame < frames; frame++) standing.turn(0.9 - step++ / 20)
      return { arches: done.arches - before.arches, pieces: done.pieces - before.pieces, tripsWorkedOut: done.tripsWorkedOut - before.tripsWorkedOut }
    }
    const frame = work(all, 1)
    expect(frame.arches).toBe(LOOPS)
    expect(frame.pieces).toBeGreaterThan(0)
    expect(frame.pieces).toBeLessThanOrEqual(LOOPS * HOME_LOOP_LOOK.mostPieces)
    expect(frame.tripsWorkedOut).toBe(0)
    expect(work(all, 12)).toEqual({ arches: 12 * frame.arches, pieces: 12 * frame.pieces, tripsWorkedOut: 0 })
    expect(work(half, 1)).toEqual({ arches: frame.arches / 2, pieces: frame.pieces / 2, tripsWorkedOut: 0 })
  })
})

describe('the hops of a loop that passes more shapes than its two, through the switch between the views', () => {
  const TRIPS: LoopTrip[] = ['wayOut', 'wayBack']
  /** A loop of 1,300 that passes this many shapes on the trip that is handed: they stand in turn far from the line between its two and near it, on the side of that trip. */
  function hopping(count: number, trip: LoopTrip): ArchDocument {
    const side = trip === 'wayOut' ? -1 : 1
    const shapes = Array.from({ length: count }, (_, at) => ({ id: `t${at}`, x: (1300 * (at + 1)) / (count + 1), z: side * (at % 2 === 0 ? 300 : 90) }))
    const doc = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 1300, z: 0 }, ...shapes], [['h', 'e']])
    // The trip back meets them from the end.
    return passing(doc, 'h>e', trip === 'wayOut' ? 'h' : 'e', (trip === 'wayOut' ? shapes : [...shapes].reverse()).map(({ id }) => id))
  }
  /** How many times the line of these pieces breaks off: a piece that does not begin where the piece before it ended. */
  const breaks = (pieces: [Vec3, Vec3][]): number => pieces.filter(([from], at) => at > 0 && (from.x !== pieces[at - 1][1].x || from.y !== pieces[at - 1][1].y || from.z !== pieces[at - 1][1].z)).length
  const apart = (one: Vec3, other: Vec3): number => Math.hypot(one.x - other.x, one.y - other.y, one.z - other.z)
  /**
   * No point of a hop moves further than this between two moments a hundredth of the switch apart: the furthest
   * point of the longest hop of these rows goes a quarter turn of about 390, 3.9 a hundredth.
   */
  const NO_JUMP = 6
  /**
   * About the middle of the switch the first piece of a hop may stand over the outline of the shape that it leaves
   * by a hair, 0.4 in these rows: the line turns about the straight way between its feet, which leaves an outline
   * aslant. Never by half the width of the line.
   */
  const OVER_OUTLINE = HOME_LOOP_LOOK.width / 2

  it('the keys 2 and 3 turn the hops without a jump: from 1 of the switch to 0 and back in steps of a hundredth no point of a hop moves by more than 6, the first step and the last among them; at 1 the loop is drawn as the flat view draws it and at 0 as the 3D view does, to the number; no piece comes over a shape that it passes by half the width of the line, and none at all at rest; no point is higher than where it stands: for a loop of one, of three and of six such shapes, with either trip as the arch', () => {
    try {
      for (const trip of TRIPS) {
        standAsArch(trip)
        for (const count of [1, 3, 6]) {
          const doc = hopping(count, trip)
          const said = `${count} on the ${trip}`
          const laid = layoutHomeLoops(doc).get('h>e')!
          const [drawn, lying] = [taken(doc, true), taken(doc, false)]
          const standing = piecesOf(drawn, 'h>e')
          const heads = headsOf(drawn, 'h>e')
          expect(breaks(standing), said).toBe(count)
          const passed = Array.from({ length: count }, (_, at) => doc.nodes[`t${at}`])
          // Where the trip lies in the flat view, under the names too: the line of the layout itself, so a gap at a name is no jump.
          const floor = Array.from({ length: 4001 }, (_, at): Vec3 => ({ ...ringPoint(laid, Math.PI * ((trip === 'wayOut' ? 1 : 2) + at / 4000)), y: HOME_LOOP_LOOK.lift }))
          const offFloor = (point: Vec3): number => Math.min(...floor.map((one) => apart(one, point)))
          let before: [Vec3, Vec3][] | null = null
          let most = 0
          let deepest = 0
          const moments = [...Array.from({ length: 101 }, (_, at) => (100 - at) / 100), ...Array.from({ length: 100 }, (_, at) => (at + 1) / 100)]
          for (const flat of moments) {
            drawn.turn(flat)
            const pieces = piecesOf(drawn, 'h>e')
            if (flat === 1) {
              expect(pieces, said).toEqual(piecesOf(lying, 'h>e'))
              expect(headsOf(drawn, 'h>e')).toEqual(headsOf(lying, 'h>e'))
              // The step from the last moment before the flat view: every point is that near to where the line lies.
              if (before) most = Math.max(most, ...before.flat().map(offFloor))
              before = null
              continue
            }
            if (flat === 0) {
              expect(pieces, said).toEqual(standing)
              expect(headsOf(drawn, 'h>e')).toEqual(heads)
            }
            expect(breaks(pieces), `${said} at ${flat}`).toBe(count)
            const was = before
            pieces.forEach(([from, to], at) => {
              const middle = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 }
              for (const shape of passed) if (pointInFootprint(shape, middle)) deepest = Math.max(deepest, Math.min(shape.size.width / 2 - Math.abs(middle.x - shape.position.x), shape.size.depth / 2 - Math.abs(middle.z - shape.position.z)))
              if (flat === 0) expect(passed.some((shape) => pointInFootprint(shape, middle)), `${said}, piece ${at}`).toBe(false)
              expect(from.y).toBeLessThanOrEqual(Math.max(standing[at][0].y, HOME_LOOP_LOOK.lift) + 1e-3)
              expect(to.y).toBeLessThanOrEqual(Math.max(standing[at][1].y, HOME_LOOP_LOOK.lift) + 1e-3)
              most = Math.max(most, was ? Math.max(apart(from, was[at][0]), apart(to, was[at][1])) : Math.max(offFloor(from), offFloor(to)))
            })
            // The arrowhead of the trip that rises is on the line that turns, and never over a shape that the loop passes.
            const [, rises] = headsOf(drawn, 'h>e')
            if (rises[6] > 0) {
              const tip = { x: rises[0], y: rises[1], z: rises[2] }
              expect(offPieces(pieces, tip), `${said} at ${flat}`).toBeLessThan(2)
              expect(passed.some((shape) => pointInFootprint(shape, tip))).toBe(false)
            }
            before = pieces
          }
          expect(most, said).toBeLessThan(NO_JUMP)
          expect(most, said).toBeGreaterThan(1)
          expect(deepest, said).toBeLessThan(OVER_OUTLINE)
        }
      }
    } finally {
      standAsArch('wayBack')
    }
  })

  it('with a shape of another layer among those that the trip passes, every number of every frame of the turn is finite: the turn begins on the line of the flat view and ends on the hops that land on that shape at the height of its own layer, with either trip as the arch', () => {
    try {
      for (const trip of TRIPS) {
        standAsArch(trip)
        const onOne = hopping(3, trip)
        const doc: ArchDocument = { ...onOne, layers: [...onOne.layers, { ...onOne.layers[0], id: 'upper', name: 'Upper' }], nodes: { ...onOne.nodes, t1: { ...onOne.nodes.t1, layerId: 'upper' } } }
        const [drawn, lying] = [taken(doc, true), taken(doc, false)]
        const standing = piecesOf(drawn, 'h>e')
        expect(breaks(standing)).toBe(3)
        // Two hops meet the shape on the upper layer: the one ends on its top and the next begins there.
        const top = nodeTopY(doc, doc.nodes.t1)
        expect(top).toBe(nodeTopY(onOne, onOne.nodes.t1) + 240)
        expect(standing.flat().filter(({ y }) => y === top)).toHaveLength(2)
        for (const flat of [1, 0.99, 0.75, 0.5, 0.25, 0.01, 0, 0.5, 1]) {
          drawn.turn(flat)
          expect(everything(drawn).arrays.flat(2).every(Number.isFinite), `at ${flat}`).toBe(true)
          if (flat === 1) expect(piecesOf(drawn, 'h>e')).toEqual(piecesOf(lying, 'h>e'))
          if (flat === 0) expect(piecesOf(drawn, 'h>e')).toEqual(standing)
        }
      }
    } finally {
      standAsArch('wayBack')
    }
  })

  it('at rest no hop of these loops is a spike and none lies flat: each rises less than half the way between its two feet and more than three tenths of it: for a loop of one, of three and of six such shapes, with either trip as the arch', () => {
    try {
      for (const trip of TRIPS) {
        standAsArch(trip)
        for (const count of [1, 3, 6]) {
          const doc = hopping(count, trip)
          const laid = layoutHomeLoops(doc).get('h>e')!
          const hops = sheafOf(taken(doc, true), 'h>e').travelled[0].arch?.hops ?? []
          expect(hops).toHaveLength(count + 1)
          for (const [at, hop] of hops.entries()) {
            expect(riseOverFeet(laid, hop), `${count} on the ${trip}, hop ${at}`).toBeLessThan(HOP_STEEPEST)
            expect(riseOverFeet(laid, hop), `${count} on the ${trip}, hop ${at}`).toBeGreaterThan(HOP_FLATTEST)
          }
        }
      }
    } finally {
      standAsArch('wayBack')
    }
  })

  it('a small arrowhead of Play has its tip on the hop that is turning, at half of the switch: on every hop of a loop that passes three shapes, with either trip as the arch', () => {
    try {
      for (const trip of TRIPS) {
        standAsArch(trip)
        const drawn = taken(hopping(3, trip), true)
        drawn.turn(0.5)
        const sheaf = sheafOf(drawn, 'h>e')
        const pieces = piecesOf(drawn, 'h>e')
        const starts = pieces.flatMap(([from], at) => (at === 0 || apart(from, pieces[at - 1][1]) > 0 ? [at] : []))
        const matrices = new Float32Array(TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
        const seen = new Set<number>()
        for (let frame = 0; frame < 120; frame++) {
          placeTravellers(sheaf, () => frame / 120, () => 0, matrices)
          for (let k = 0; k < TRAVELLERS_ROOM; k++) {
            const first = k * TRAVELLER_NUMBERS
            if (matrices[first] === 0 && matrices[first + 4] === 0) continue
            const place = (frame / 120 + k / TRAVELLERS_ROOM) % 1
            if (trip === 'wayOut' ? place >= 0.5 : place < 0.5) continue
            const tip = point(matrices, first + 12)
            expect(offPieces(pieces, tip)).toBeLessThan(1.5)
            const nearest = pieces.reduce((best, piece, at) => (offPieces([piece], tip) < offPieces([pieces[best]], tip) ? at : best), 0)
            seen.add(starts.filter((start) => start <= nearest).length - 1)
          }
        }
        expect([...seen].sort()).toEqual([0, 1, 2, 3])
      }
    } finally {
      standAsArch('wayBack')
    }
  })

  it('a frame of the switch and a frame of Play build nothing for a loop of seven hops: the arrays that stood are written, and each hop keeps the line that it turns as', () => {
    const drawn = taken(hopping(6, 'wayBack'), true)
    const all = () => [...drawn.sheaves.values()].flatMap((sheaf) => [sheaf.points, sheaf.colours, sheaf.heads, sheaf.headColours, sheaf.travellerColours, sheaf.shadows, sheaf.shadowColours, sheaf.shadowDistances])
    const arrays = all()
    const { arch } = sheafOf(drawn, 'h>e').travelled[0]
    expect(arch?.hops).toHaveLength(7)
    expect(arch?.hops?.some((hop) => hop.rising)).toBe(false)
    // The first frame of a switch works out, once, what the loop needs for it.
    drawn.turn(0.98)
    const kept = [arch, arch?.hops, ...(arch?.hops ?? []).flatMap((hop) => [hop, hop.rising])]
    expect(kept.every(Boolean)).toBe(true)
    const matrices = new Float32Array(TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
    for (let frame = 1; frame < 30; frame++) {
      drawn.turn(0.98 - frame / 31)
      placeTravellers(sheafOf(drawn, 'h>e'), () => frame / 30, () => 0, matrices)
    }
    expect(all().every((array, at) => array === arrays[at])).toBe(true)
    expect(all().every((array) => array.every(Number.isFinite))).toBe(true)
    const now = sheafOf(drawn, 'h>e').travelled[0].arch
    ;[now, now?.hops, ...(now?.hops ?? []).flatMap((hop) => [hop, hop.rising])].forEach((one, at) => expect(one).toBe(kept[at]))
    // At rest the hops are let go of their turning lines, and a frame writes nothing.
    drawn.turn(0)
    expect(now?.hops?.some((hop) => hop.rising)).toBe(false)
    const writes = { ...drawn.writes }
    drawn.turn(0)
    expect(drawn.writes).toEqual(writes)
  })
})
