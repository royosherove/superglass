import { describe, expect, it } from 'vitest'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { drawingOf } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import type { ArchDocument, Vec3 } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { quickestOf } from '../../testing/time'
import { linearColor } from '../flow/packetBuffers'
import { standAsArch } from './arched'
import { homeLoopAt } from './homeLoopAt'
import type { LineOfSight } from './homeLoopAt'
import { createHomeLoopSheaves, DISTANCE_NUMBERS, HEAD_NUMBERS, HEADS_ROOM, loopsToDraw, PIECE_NUMBERS, placeTravellers, TRAVELLER_NUMBERS, TRAVELLERS_ROOM } from './sheaves'
import type { HomeLoopSheaves, LoopSheaf } from './sheaves'

// These rows hold the 3D drawing as it is with the way back chosen as the arch.
standAsArch('wayBack')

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

  it('a frame of the switch for 2,000 loops takes less than twelve times what the flat view takes to place the travellers of the same loops', () => {
    const doc = pairsOf(LIMITS.loops)
    const placed = (drawn: HomeLoopSheaves) => {
      const sheaves = [...drawn.sheaves.values()]
      const matrices = sheaves.map((sheaf) => new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS))
      return (lap: number): number => {
        sheaves.forEach((sheaf, at) => placeTravellers(sheaf, () => lap, () => 0, matrices[at]))
        return matrices[0][12]
      }
    }
    const lying = placed(taken(doc, false))
    const standing = taken(doc, true)
    const travel = placed(standing)
    standing.turn(0.99)
    const flatFrame = quickestOf(12, (run) => lying(run / 12))
    const switchFrame = quickestOf(12, (run) => {
      standing.turn(0.9 - run / 15)
      return travel(run / 12)
    })
    expect(switchFrame).toBeLessThan(12 * flatFrame)
  })
})
