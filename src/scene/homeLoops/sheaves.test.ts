import { freeze } from 'immer'
import { Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { archAt, archHeights } from '../../geometry/homeLoopArch'
import { layoutHomeLoops, ringPoint, shownSpans, wayBackOutside } from '../../geometry/homeLoopLayout'
import { drawingOf, HOP_FLATTEST, HOP_STEEPEST, movedTo, passing, riseOverFeet } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { mix } from '../../model/colors'
import { createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, Vec3 } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { itByTheClock, quickestOf } from '../../testing/time'
import { leastLengthSeen, orientation } from '../edges/EdgeHead'
import { headThickness } from '../edges/look'
import { worldPerPixel } from '../edges/screen'
import { tintOn } from '../edges/tint'
import { linearColor } from '../flow/packetBuffers'
import { standAsArch } from './arched'
import { HOME_LOOP_LOOK, HOME_LOOP_SHADOW, lapSecondsOf } from './drawn'
import type { LeastLength } from './drawn'
import { createHomeLoopSheaves, DISTANCE_NUMBERS, HEAD_NUMBERS, HEADS_ROOM, loopsToDraw, PIECE_NUMBERS, PIECES_ROOM, placeTravellers, SHADOW_ROOM, TRAVELLER_NUMBERS, TRAVELLERS_ROOM } from './sheaves'
import type { HomeLoopSheaves, LoopSheaf } from './sheaves'
import { createTravelClock } from './travelClock'

// These rows hold the 3D drawing as it is with the way back chosen as the arch.
standAsArch('wayBack')

// The places of travellers that a frame asks ./drawn for, counted: the real function answers.
const drawnAsked = vi.hoisted(() => ({ travellerAt: 0 }))
vi.mock('./drawn', async (original) => {
  const real = await original<typeof import('./drawn')>()
  const travellerAt: typeof real.travellerAt = (...handed) => {
    drawnAsked.travellerAt++
    return real.travellerAt(...handed)
  }
  return { ...real, travellerAt }
})

/** Many loops packed into the arrays that a few meshes draw, with no mesh and no graphics card: what is written when. */

/** As many depth slots as the rows here give the loops of a diagram. */
const SLOTS = 12

const take = (drawn: HomeLoopSheaves, doc: ArchDocument): void => drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), SLOTS))
/** As the 3D view takes them: each with the heights of its arch, from a drawing that is frozen, as the drawing of the store is. */
const takeStanding = (drawn: HomeLoopSheaves, doc: ArchDocument): void => drawn.take(loopsToDraw(freeze(doc, true), layoutHomeLoops(doc), SLOTS, true))

/** What one frame of the travel asks for these sheaves, with no least length: the lap of each loop, and the place of each traveller. */
function frameAsks(sheaves: LoopSheaf[]): { laps: number; places: number } {
  const before = drawnAsked.travellerAt
  let laps = 0
  const lapOf = (): number => {
    laps++
    return 0.3
  }
  for (const sheaf of sheaves) placeTravellers(sheaf, lapOf, () => 0, new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS))
  return { laps, places: drawnAsked.travellerAt - before }
}

/** One home at the middle and this many ends on a spiral round it, far enough apart that no two lie on each other, with a loop to each. */
function homeOf(ends: number): ArchDocument {
  const shapes: Placed[] = [{ id: 'home', x: 0, z: 0 }]
  for (let at = 0; at < ends; at++) {
    const reach = 500 + 190 * Math.sqrt(at)
    shapes.push({ id: `e${at}`, x: Math.round(Math.cos(at * 2.399963) * reach), z: Math.round(Math.sin(at * 2.399963) * reach) })
  }
  return drawingOf(shapes, shapes.slice(1).map(({ id }) => ['home', id] as const))
}

/** This many loops that share no shape: each from a home of its own to an end of its own, on a grid. */
function pairsOf(loops: number): ArchDocument {
  const shapes: Placed[] = []
  for (let at = 0; at < loops; at++) {
    const [x, z] = [(at % 40) * 700, Math.floor(at / 40) * 400]
    shapes.push({ id: `h${at}`, x, z }, { id: `e${at}`, x: x + 400, z })
  }
  return drawingOf(shapes, Array.from({ length: loops }, (_, at) => [`h${at}`, `e${at}`] as const))
}

const sheafOf = (drawn: HomeLoopSheaves, id: string): LoopSheaf => drawn.sheaves.get(drawn.standing.get(id)?.sheaf ?? '') as LoopSheaf

/** Every number that the arrays hold of a loop: its whole room of pieces and of arrowheads, with their colours. */
function roomOf(drawn: HomeLoopSheaves, id: string): number[] {
  const { firstPiece, firstHead } = drawn.standing.get(id) as { firstPiece: number; firstHead: number }
  const sheaf = sheafOf(drawn, id)
  const pieces = [firstPiece * PIECE_NUMBERS, (firstPiece + PIECES_ROOM) * PIECE_NUMBERS] as const
  return [
    ...sheaf.points.slice(...pieces),
    ...sheaf.colours.slice(...pieces),
    ...sheaf.heads.slice(firstHead * HEAD_NUMBERS, (firstHead + HEADS_ROOM) * HEAD_NUMBERS),
    ...sheaf.headColours.slice(firstHead * 3, (firstHead + HEADS_ROOM) * 3),
  ]
}

/** The arrays of a sheaf that hold the shadows of its loops. */
const shadowArraysOf = (sheaf: LoopSheaf) => [sheaf.shadows, sheaf.shadowColours, sheaf.shadowDistances]

/** Every number that the arrays hold of the shadow of a loop: its whole room of pieces, their colours, and how far along its stretch each piece begins and ends. */
function shadowOf(drawn: HomeLoopSheaves, id: string): { pieces: number[]; colours: number[]; distances: number[] } {
  const { firstShadow } = drawn.standing.get(id) as { firstShadow: number }
  const sheaf = sheafOf(drawn, id)
  const pieces = [firstShadow * PIECE_NUMBERS, (firstShadow + SHADOW_ROOM) * PIECE_NUMBERS] as const
  return {
    pieces: [...sheaf.shadows.slice(...pieces)],
    colours: [...sheaf.shadowColours.slice(...pieces)],
    distances: [...sheaf.shadowDistances.slice(firstShadow * DISTANCE_NUMBERS, (firstShadow + SHADOW_ROOM) * DISTANCE_NUMBERS)],
  }
}

const arraysOf = (drawn: HomeLoopSheaves) => [...drawn.sheaves.values()].flatMap((sheaf) => [sheaf.points, sheaf.colours, sheaf.heads, sheaf.headColours, sheaf.travellerColours])

describe('loops packed into the arrays of their sheaves', () => {
  it('a loop is in the buffers once: its pieces and at most two arrowheads', () => {
    // The last end is so near that its loop is too short for arrowheads.
    const doc = drawingOf(
      [{ id: 'home', x: 0, z: 0 }, { id: 'east', x: 400, z: 0 }, { id: 'near', x: 20, z: 104 }],
      [['home', 'east'], ['home', 'near']],
    )
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    expect([...drawn.standing.keys()]).toEqual(['home>east', 'home>near'])
    const east = drawn.standing.get('home>east')
    expect(east).toMatchObject({ firstPiece: 0, firstHead: 0, heads: 2 })
    expect(east?.pieces).toBeGreaterThanOrEqual(2 * 16)
    expect(east?.pieces).toBeLessThanOrEqual(PIECES_ROOM)
    expect(drawn.standing.get('home>near')).toMatchObject({ heads: 0 })
    // What is left of its room is pieces of no length, at the loop's first point; an arrowhead that is not there is nothing.
    const { points } = sheafOf(drawn, 'home>east')
    const first = [...points.slice(0, 3)]
    for (let piece = east?.pieces ?? 0; piece < PIECES_ROOM; piece++) expect([...points.slice(piece * PIECE_NUMBERS, (piece + 1) * PIECE_NUMBERS)]).toEqual([...first, ...first])
    const near = drawn.standing.get('home>near') as { firstHead: number }
    expect([...sheafOf(drawn, 'home>near').heads.slice(near.firstHead * HEAD_NUMBERS, (near.firstHead + HEADS_ROOM) * HEAD_NUMBERS)].every((value) => value === 0)).toBe(true)
  })

  it('loops take turns in the depth slots by their place in the diagram, and a sheaf is the loops of one slot between one pair of layers', () => {
    const drawn = createHomeLoopSheaves()
    take(drawn, homeOf(2 * SLOTS + 1))
    expect(drawn.sheaves.size).toBe(SLOTS)
    expect([...drawn.sheaves.values()].map((sheaf) => [sheaf.slot, sheaf.ids.length])).toEqual(Array.from({ length: SLOTS }, (_, slot) => [slot, slot === 0 ? 3 : 2]))
    // A loop to a shape of another layer stands in a sheaf of its own, in whatever slot.
    const doc = homeOf(2)
    const upper = createLayer('Upper', 1, 'l_upper')
    const lifted = { ...doc, layers: [...doc.layers, upper], nodes: { ...doc.nodes, e1: { ...doc.nodes.e1, layerId: upper.id } } }
    const two = createHomeLoopSheaves()
    take(two, lifted)
    expect([...two.sheaves.values()].map((sheaf) => sheaf.layers)).toEqual([
      { source: doc.layers[0].id, target: doc.layers[0].id },
      { source: doc.layers[0].id, target: 'l_upper' },
    ])
  })

  it('every loop a colour of its own makes no sheaf more, and each is written in its colour as linear numbers', () => {
    const doc = homeOf(2 * SLOTS)
    const colours = Object.keys(doc.loops ?? {}).map((_, at) => `#${(0x102030 + at * 0x050709).toString(16).padStart(6, '0')}`)
    const loops = Object.fromEntries(Object.values(doc.loops ?? {}).map((loop, at) => [loop.id, { ...loop, color: colours[at] }]))
    const drawn = createHomeLoopSheaves()
    take(drawn, { ...doc, loops })
    expect(drawn.sheaves.size).toBe(SLOTS)
    const last = Object.keys(loops).length - 1
    const { firstPiece, firstHead } = drawn.standing.get(`home>e${last}`) as { firstPiece: number; firstHead: number }
    const sheaf = sheafOf(drawn, `home>e${last}`)
    const linear = linearColor(colours[last]).map(Math.fround)
    expect([...sheaf.colours.slice(firstPiece * PIECE_NUMBERS, firstPiece * PIECE_NUMBERS + 6)]).toEqual([...linear, ...linear])
    expect([...sheaf.headColours.slice(firstHead * 3, firstHead * 3 + 3)]).toEqual(linear)
  })

  it('one end moved among 2,000 loops: a loop that lies as it lay is not written, and no number of it in the buffers changes', () => {
    // The loops share no shape, so the moved loop alone lies otherwise: at one home a neighbour whose width the move changed is written with it.
    const doc = pairsOf(LIMITS.loops)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    expect(drawn.writes).toEqual({ points: LIMITS.loops, colours: LIMITS.loops })
    const arrays = arraysOf(drawn)
    const others = ['h6>e6', 'h7>e7', 'h8>e8', 'h19>e19', `h${LIMITS.loops - 1}>e${LIMITS.loops - 1}`]
    const before = others.map((id) => roomOf(drawn, id))
    const moved = roomOf(drawn, 'h7>e7')
    take(drawn, movedTo(doc, 'e7', doc.nodes.e7.position.x + 30, doc.nodes.e7.position.z + 40))
    expect(drawn.writes).toEqual({ points: LIMITS.loops + 1, colours: LIMITS.loops })
    expect(roomOf(drawn, 'h7>e7')).not.toEqual(moved)
    expect(others.filter((id) => id !== 'h7>e7').map((id) => roomOf(drawn, id))).toEqual(before.filter((_, at) => others[at] !== 'h7>e7'))
    // Nothing was made anew for the move: the arrays are the ones that stood.
    expect(arraysOf(drawn).every((array, at) => array === arrays[at])).toBe(true)
  })

  it('in the flat view there is no arch: what is written of a loop is what was written before', () => {
    const doc = homeOf(5)
    expect(loopsToDraw(doc, layoutHomeLoops(doc), SLOTS).every((loop) => loop.arch === null)).toBe(true)
    const flat = createHomeLoopSheaves()
    take(flat, doc)
    const turned = createHomeLoopSheaves()
    take(turned, doc)
    takeStanding(turned, doc)
    const ids = [...flat.standing.keys()]
    expect(ids).toHaveLength(5)
    for (const id of ids) expect(roomOf(turned, id)).not.toEqual(roomOf(flat, id))
    take(turned, doc)
    for (const id of ids) expect(roomOf(turned, id)).toEqual(roomOf(flat, id))
    // A change of the view writes the places of each loop once, and no colour.
    expect(turned.writes).toEqual({ points: 15, colours: 5 })
  })

  it('in 3D one end moved among 2,000 loops: a loop that lies as it lay is not written', () => {
    const doc = pairsOf(LIMITS.loops)
    const drawn = createHomeLoopSheaves()
    takeStanding(drawn, doc)
    expect(drawn.writes).toEqual({ points: LIMITS.loops, colours: LIMITS.loops })
    const arrays = arraysOf(drawn)
    const others = ['h6>e6', 'h8>e8', 'h19>e19', `h${LIMITS.loops - 1}>e${LIMITS.loops - 1}`]
    const before = others.map((id) => roomOf(drawn, id))
    const moved = roomOf(drawn, 'h7>e7')
    takeStanding(drawn, movedTo(doc, 'e7', doc.nodes.e7.position.x + 30, doc.nodes.e7.position.z + 40))
    expect(drawn.writes).toEqual({ points: LIMITS.loops + 1, colours: LIMITS.loops })
    expect(roomOf(drawn, 'h7>e7')).not.toEqual(moved)
    expect(others.map((id) => roomOf(drawn, id))).toEqual(before)
    expect(arraysOf(drawn).every((array, at) => array === arrays[at])).toBe(true)
  })

  it('in 3D a loop that stands as high as it stood is not written, and one whose room is another is written once', () => {
    const doc = pairsOf(3)
    const drawn = createHomeLoopSheaves()
    takeStanding(drawn, doc)
    takeStanding(drawn, { ...doc, name: 'Named anew' })
    expect(drawn.writes.points).toBe(3)
    // A layer that is shown above them takes room from every arch.
    const roofed = { ...doc, layers: [...doc.layers, createLayer('Upper', 1, 'l_upper')] }
    const open = roomOf(drawn, 'h1>e1')
    takeStanding(drawn, roofed)
    expect(drawn.writes.points).toBe(6)
    expect(roomOf(drawn, 'h1>e1')).not.toEqual(open)
    takeStanding(drawn, { ...roofed, name: 'Named once more' })
    expect(drawn.writes).toEqual({ points: 6, colours: 3 })
  })

  it('in the flat view nothing of a shadow is written', () => {
    const doc = homeOf(5)
    const drawn = createHomeLoopSheaves()
    const lengths = () => [...drawn.sheaves.values()].map((sheaf) => shadowArraysOf(sheaf).map((array) => array.length))
    take(drawn, doc)
    expect(lengths()).toEqual(Array.from({ length: 5 }, () => [0, 0, 0]))
    expect([...drawn.standing.values()].map(({ shadows }) => shadows)).toEqual([0, 0, 0, 0, 0])
    // In 3D each loop has the room of its shadow, and back in the flat view the room is let go.
    takeStanding(drawn, doc)
    expect(lengths()).toEqual(Array.from({ length: 5 }, () => [SHADOW_ROOM * PIECE_NUMBERS, SHADOW_ROOM * PIECE_NUMBERS, SHADOW_ROOM * DISTANCE_NUMBERS]))
    expect([...drawn.standing.values()].every(({ shadows }) => shadows > 1)).toBe(true)
    take(drawn, doc)
    expect(lengths()).toEqual(Array.from({ length: 5 }, () => [0, 0, 0]))
  })

  it('in 3D one end moved among 2,000 loops: no number of the shadow of a loop that lies as it lay changes', () => {
    const doc = pairsOf(LIMITS.loops)
    const drawn = createHomeLoopSheaves()
    takeStanding(drawn, doc)
    const arrays = [...drawn.sheaves.values()].flatMap(shadowArraysOf)
    const others = ['h6>e6', 'h8>e8', 'h19>e19', `h${LIMITS.loops - 1}>e${LIMITS.loops - 1}`]
    const before = others.map((id) => shadowOf(drawn, id))
    const moved = shadowOf(drawn, 'h7>e7')
    takeStanding(drawn, movedTo(doc, 'e7', doc.nodes.e7.position.x + 30, doc.nodes.e7.position.z + 40))
    expect(shadowOf(drawn, 'h7>e7').pieces).not.toEqual(moved.pieces)
    expect(others.map((id) => shadowOf(drawn, id))).toEqual(before)
    // Nothing is made anew: the shadows stand in the arrays that stood.
    expect([...drawn.sheaves.values()].flatMap(shadowArraysOf).every((array, at) => array === arrays[at])).toBe(true)
  })

  it('a loop that goes leaves every other loop its own shadow', () => {
    const doc = homeOf(2 * SLOTS)
    const drawn = createHomeLoopSheaves()
    takeStanding(drawn, doc)
    const shadows = new Map(Object.keys(doc.loops ?? {}).map((id) => [id, shadowOf(drawn, id)]))
    // The first of a sheaf of two: the other takes its room, and every later loop stands in the slot before.
    const { 'home>e0': gone, ...left } = doc.loops ?? {}
    takeStanding(drawn, { ...doc, loops: left })
    expect(drawn.standing.has(gone.id)).toBe(false)
    expect(Object.keys(left)).toHaveLength(2 * SLOTS - 1)
    for (const id of Object.keys(left)) expect(shadowOf(drawn, id)).toEqual(shadows.get(id))
    // The arrays of a shadow grow as the others grow: a sheaf has the room of as many shadows as of loops.
    for (const sheaf of drawn.sheaves.values()) expect(sheaf.shadows.length / (SHADOW_ROOM * PIECE_NUMBERS)).toBe(sheaf.points.length / (PIECES_ROOM * PIECE_NUMBERS))
  })

  it('a second loop wears the colour of the light; a loop that is picked and lit keeps the mark, and each write is of that one loop', () => {
    const doc = homeOf(3)
    const loops = loopsToDraw(doc, layoutHomeLoops(doc), SLOTS)
    const drawn = createHomeLoopSheaves()
    drawn.take(loops)
    const colourOf = (id: string): number[] => {
      const first = (drawn.standing.get(id)?.firstPiece ?? 0) * PIECE_NUMBERS
      return [...sheafOf(drawn, id).colours.slice(first, first + 3)]
    }
    const [mark, light] = ['#ffcc00', '#66aaff']
    const [own, marked, lighted] = [tintOn('#41e0ff', doc.settings.background), mark, light].map((hex) => linearColor(hex).map(Math.fround))
    const written = () => ({ ...drawn.writes })
    const atRest = written()
    drawn.take(loops, { id: 'home>e0', color: mark }, { id: 'home>e1', color: light })
    expect(['home>e0', 'home>e1', 'home>e2'].map(colourOf)).toEqual([marked, lighted, own])
    expect(written()).toEqual({ points: atRest.points, colours: atRest.colours + 2 })
    // The light comes onto the picked loop: it keeps the mark, and only the loop that went dark is written.
    drawn.take(loops, { id: 'home>e0', color: mark }, { id: 'home>e0', color: light })
    expect(['home>e0', 'home>e1', 'home>e2'].map(colourOf)).toEqual([marked, own, own])
    expect(written()).toEqual({ points: atRest.points, colours: atRest.colours + 3 })
    // The same marks a second time write nothing.
    drawn.take(loops, { id: 'home>e0', color: mark }, { id: 'home>e0', color: light })
    expect(written()).toEqual({ points: atRest.points, colours: atRest.colours + 3 })
  })

  it('a loop that wears the mark keeps its shadow in its own colour', () => {
    const doc = homeOf(3)
    const loops = loopsToDraw(doc, layoutHomeLoops(doc), SLOTS, true)
    const drawn = createHomeLoopSheaves()
    drawn.take(loops)
    const ids = ['home>e0', 'home>e1', 'home>e2']
    const atRest = ids.map((id) => shadowOf(drawn, id))
    const own = linearColor(mix(tintOn('#41e0ff', doc.settings.background), doc.settings.background, HOME_LOOP_SHADOW.toBackground)).map(Math.fround)
    expect(atRest[1].colours.slice(0, 6)).toEqual([...own, ...own])
    const mark = '#ffcc00'
    drawn.take(loops, { id: 'home>e1', color: mark })
    // The line of the loop is in the colour of the mark; its shadow, and the shadows of the others, are as they were.
    expect([...sheafOf(drawn, 'home>e1').colours.slice(0, 3)]).toEqual(linearColor(mark).map(Math.fround))
    expect(ids.map((id) => shadowOf(drawn, id))).toEqual(atRest)
    drawn.take(loops)
    expect(ids.map((id) => shadowOf(drawn, id))).toEqual(atRest)
  })

  it('a shadow with a number that is no number leaves its loop out, and the others are drawn', () => {
    // The second end stands on the layer above: its loop has a piece that reaches the height of the base of that end.
    const doc = drawingOf(
      [{ id: 'home', x: 0, z: 0 }, { id: 'e0', x: 500, z: 0 }, { id: 'e1', x: 0, z: 500, layer: 'upper' }, { id: 'e2', x: -500, z: 0 }],
      ['e0', 'e1', 'e2'].map((end) => ['home', end] as const),
    )
    const drawn = createHomeLoopSheaves()
    const loops = loopsToDraw(doc, layoutHomeLoops(doc), SLOTS, true)
    drawn.take(loops.map((loop) => (loop.id === 'home>e1' && loop.arch ? { ...loop, arch: { ...loop.arch, endBase: Number.MAX_VALUE } } : loop)))
    expect([...drawn.standing.keys()]).toEqual(['home>e0', 'home>e2'])
    expect([...drawn.sheaves.values()].flatMap(shadowArraysOf).every((array) => array.every(Number.isFinite))).toBe(true)
    // And it is drawn again once its numbers can be written.
    drawn.take(loops)
    expect([...drawn.standing.keys()].sort()).toEqual(['home>e0', 'home>e1', 'home>e2'])
  })

  it('the dashes of each stretch of a shadow begin at its own beginning: a loop written before it moves none', () => {
    const doc = pairsOf(2)
    const laid = layoutHomeLoops(doc)
    // Both loops in one sheaf, the second after the first; and the second alone.
    const both = createHomeLoopSheaves()
    both.take(loopsToDraw(doc, laid, 1, true))
    const alone = createHomeLoopSheaves()
    alone.take(loopsToDraw(doc, laid, 1, true).filter(({ id }) => id === 'h1>e1'))
    expect(both.sheaves.size).toBe(1)
    const { pieces, distances } = shadowOf(both, 'h1>e1')
    expect(distances).toEqual(shadowOf(alone, 'h1>e1').distances)
    const { shadows } = both.standing.get('h1>e1') as { shadows: number }
    const point = (at: number) => pieces.slice(3 * at, 3 * at + 3)
    let stretches = 0
    for (let piece = 0; piece < shadows; piece++) {
      const [from, to] = [point(2 * piece), point(2 * piece + 1)]
      // A piece that begins where the piece before it ended goes on along its stretch; every other begins one.
      const goesOn = piece > 0 && point(2 * piece - 1).every((value, at) => value === from[at])
      const begins = goesOn ? distances[2 * piece - 1] : 0
      if (!goesOn) stretches++
      expect(distances[2 * piece]).toBe(begins)
      expect(distances[2 * piece + 1]).toBeCloseTo(begins + Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]), 2)
    }
    // The dashed curve beside the arch: on one layer no upright piece follows it.
    expect(stretches).toBe(1)
    expect(distances[2 * shadows - 1]).toBeGreaterThan(28)
  })

  it('the home of 200 loops moved: 200 are written into the buffers that stood', () => {
    const doc = homeOf(200)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const arrays = arraysOf(drawn)
    take(drawn, movedTo(doc, 'home', 12, 8))
    expect(drawn.writes).toEqual({ points: 400, colours: 200 })
    expect(arraysOf(drawn).every((array, at) => array === arrays[at])).toBe(true)
    expect(drawn.standing.size).toBe(200)
  })

  it('a new loop is written; a loop that lies as it lay is not', () => {
    const doc = pairsOf(3)
    const two = { ...doc, loops: Object.fromEntries(Object.entries(doc.loops ?? {}).slice(0, 2)) }
    const drawn = createHomeLoopSheaves()
    take(drawn, two)
    const before = roomOf(drawn, 'h0>e0')
    take(drawn, doc)
    expect(drawn.writes).toEqual({ points: 3, colours: 3 })
    expect([...drawn.standing.keys()]).toEqual(['h0>e0', 'h1>e1', 'h2>e2'])
    expect(roomOf(drawn, 'h0>e0')).toEqual(before)
  })

  it('a loop that goes leaves every other loop drawn, each in the depth slot of its new place', () => {
    const doc = homeOf(2 * SLOTS)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const arrays = arraysOf(drawn)
    const rooms = new Map(Object.keys(doc.loops ?? {}).map((id) => [id, roomOf(drawn, id)]))
    const { 'home>e0': gone, ...left } = doc.loops ?? {}
    take(drawn, { ...doc, loops: left })
    expect(gone.id).toBe('home>e0')
    expect(drawn.standing.has('home>e0')).toBe(false)
    expect(drawn.standing.size).toBe(2 * SLOTS - 1)
    // Every later loop is one place earlier in the diagram, so in the slot before: written there as it was drawn.
    Object.keys(left).forEach((id, index) => {
      expect(sheafOf(drawn, id).slot).toBe(index % SLOTS)
      expect(roomOf(drawn, id)).toEqual(rooms.get(id))
    })
    // Nothing is made anew: the loops stand in the arrays that stood.
    expect(arraysOf(drawn).every((array, at) => array === arrays[at])).toBe(true)
  })

  it('the last loop of a slot that goes takes its sheaf with it', () => {
    const doc = pairsOf(2)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    expect(drawn.sheaves.size).toBe(2)
    take(drawn, { ...doc, loops: Object.fromEntries(Object.entries(doc.loops ?? {}).slice(0, 1)) })
    expect(drawn.sheaves.size).toBe(1)
    take(drawn, { ...doc, loops: {} })
    expect(drawn.sheaves.size).toBe(0)
    expect(drawn.standing.size).toBe(0)
  })

  it('a shape whose name changed writes its loops anew; a loop that lies as it lay is not written again', () => {
    const doc = homeOf(3)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const before = roomOf(drawn, 'home>e0')
    take(drawn, { ...doc, nodes: { ...doc.nodes, e1: { ...doc.nodes.e1, label: 'Renamed' } } })
    expect(drawn.writes).toEqual({ points: 4, colours: 3 })
    expect(roomOf(drawn, 'home>e0')).toEqual(before)
    // The same diagram taken once more writes nothing.
    take(drawn, { ...doc, nodes: { ...doc.nodes, e1: { ...doc.nodes.e1, label: 'Renamed' } } })
    expect(drawn.writes.points).toBe(5)
    take(drawn, doc)
    const again = { ...doc }
    take(drawn, again)
    expect(drawn.writes.points).toBe(6)
  })

  it('a loop whose colour changed has its colours written and no point', () => {
    const doc = homeOf(3)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const sheaf = sheafOf(drawn, 'home>e1')
    const places = [sheaf.written, [...sheaf.points], [...sheaf.heads]]
    take(drawn, { ...doc, loops: { ...doc.loops, 'home>e1': { ...(doc.loops ?? {})['home>e1'], color: '#ff8fb1' } } })
    expect(drawn.writes).toEqual({ points: 3, colours: 4 })
    expect([sheaf.written, [...sheaf.points], [...sheaf.heads]]).toEqual(places)
    expect([...sheaf.colours.slice(0, 3)]).toEqual(linearColor('#ff8fb1').map(Math.fround))
    // On a light diagram every loop is drawn in a deeper colour: all are written, and still no point.
    take(drawn, { ...doc, settings: { ...doc.settings, background: '#f3f5f9' } })
    expect(drawn.writes).toEqual({ points: 3, colours: 7 })
  })

  it('a picked loop is drawn once, in the colour of the selection; let go, it is as it was', () => {
    const doc = homeOf(3)
    const loops = loopsToDraw(doc, layoutHomeLoops(doc), SLOTS)
    const drawn = createHomeLoopSheaves()
    drawn.take(loops)
    const ids = ['home>e0', 'home>e1', 'home>e2']
    const rooms = () => ids.map((id) => roomOf(drawn, id))
    const travellersOf = (id: string) => [...sheafOf(drawn, id).travellerColours.slice(0, 3 * TRAVELLERS_ROOM)]
    const atRest = { rooms: rooms(), travellers: travellersOf('home>e1'), sheaves: [...drawn.sheaves.keys()], standing: new Map(drawn.standing) }
    const mark = '#ffcc00'
    const inMark = (numbers: number) => Array.from({ length: numbers }, (_, at) => Math.fround(linearColor(mark)[at % 3]))
    const places = PIECES_ROOM * PIECE_NUMBERS

    drawn.take(loops, { id: 'home>e1', color: mark })
    // The loop stands where it stood, in the arrays that stood: only its colours are other numbers, and they are the mark's.
    expect([...drawn.sheaves.keys()]).toEqual(atRest.sheaves)
    expect(drawn.standing).toEqual(atRest.standing)
    const [e0, e1, e2] = rooms()
    expect([e0, e2]).toEqual([atRest.rooms[0], atRest.rooms[2]])
    expect(e1.slice(0, places)).toEqual(atRest.rooms[1].slice(0, places))
    expect(e1.slice(places, 2 * places)).toEqual(inMark(places))
    expect(e1.slice(2 * places, 2 * places + HEADS_ROOM * HEAD_NUMBERS)).toEqual(atRest.rooms[1].slice(2 * places, 2 * places + HEADS_ROOM * HEAD_NUMBERS))
    expect(e1.slice(2 * places + HEADS_ROOM * HEAD_NUMBERS)).toEqual(inMark(3 * HEADS_ROOM))
    expect(travellersOf('home>e1')).toEqual(inMark(3 * TRAVELLERS_ROOM))
    expect(drawn.writes).toEqual({ points: 3, colours: 4 })

    // The same mark again writes nothing; the mark on another loop writes the two whose mark changed; let go, every number is as it was.
    drawn.take(loops, { id: 'home>e1', color: mark })
    expect(drawn.writes).toEqual({ points: 3, colours: 4 })
    drawn.take(loops, { id: 'home>e2', color: mark })
    expect(drawn.writes).toEqual({ points: 3, colours: 6 })
    expect(roomOf(drawn, 'home>e1')).toEqual(atRest.rooms[1])
    drawn.take(loops)
    expect(drawn.writes).toEqual({ points: 3, colours: 7 })
    expect(rooms()).toEqual(atRest.rooms)
    expect(travellersOf('home>e1')).toEqual(atRest.travellers)
  })

  it('a loop whose drawn numbers are not all finite is left out, and the others are drawn', () => {
    const doc = homeOf(3)
    const drawn = createHomeLoopSheaves()
    const loops = loopsToDraw(doc, layoutHomeLoops(doc), SLOTS)
    drawn.take(loops.map((loop) => (loop.id === 'home>e1' ? { ...loop, level: Number.MAX_VALUE } : loop)))
    expect([...drawn.standing.keys()]).toEqual(['home>e0', 'home>e2'])
    expect(arraysOf(drawn).every((array) => array.every(Number.isFinite))).toBe(true)
    // And it is drawn again once its numbers can be written.
    drawn.take(loops)
    expect([...drawn.standing.keys()].sort()).toEqual(['home>e0', 'home>e1', 'home>e2'])
  })

  it('the arrays hold no more loops than the layout hands on', () => {
    const doc = homeOf(LIMITS.loops + 1)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    expect(Object.keys(doc.loops ?? {})).toHaveLength(LIMITS.loops + 1)
    expect(drawn.standing.size).toBe(LIMITS.loops)
    expect([...drawn.sheaves.values()].reduce((sum, sheaf) => sum + sheaf.ids.length, 0)).toBe(LIMITS.loops)
  })

  // Each run a move of its own: the layout keeps what it laid, so the same place twice would cost nothing.
  const homeMoved = (doc: ArchDocument, run: number): ArchDocument => movedTo(doc, 'home', 3 * (run + 1), 2 * (run + 1))

  it('the home of 2,000 loops is moved: its loops are laid out and written anew, each once', () => {
    const doc = homeOf(LIMITS.loops)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    for (let run = 0; run < 12; run++) {
      take(drawn, homeMoved(doc, run))
      expect(drawn.writes.points).toBe((run + 2) * LIMITS.loops)
    }
  })

  itByTheClock('the home of 2,000 loops is moved: its loops are laid out and written anew in under 250 ms', () => {
    const doc = homeOf(LIMITS.loops)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    expect(quickestOf(12, (run) => take(drawn, homeMoved(doc, run)))).toBeLessThan(250)
  })
})

describe('what travels over the arches of a sheaf while it plays in the 3D view with the way back chosen as the arch', () => {
  /** One loop from a home at the middle to an end 600 east of it, as the flat view takes it and as the 3D view does. */
  const one = () => {
    const doc = drawingOf([{ id: 'home', x: 0, z: 0 }, { id: 'east', x: 600, z: 0 }], [['home', 'east']])
    const [lying, standing] = [createHomeLoopSheaves(), createHomeLoopSheaves()]
    take(lying, doc)
    takeStanding(standing, doc)
    const laid = layoutHomeLoops(doc).get('home>east')!
    const arch = { outside: wayBackOutside(laid, doc.nodes.home, doc.nodes.east)!, heights: archHeights(doc, laid) }
    return { doc, flat: sheafOf(lying, 'home>east'), sheaf: sheafOf(standing, 'home>east'), laid, arch, drawn: standing }
  }
  /** The place of the lap of traveller `k` at this much of a lap, as an angle of its ring. */
  const angleOf = (lap: number, k: number): number => Math.PI * (1 + 2 * ((lap + k / 3) % 1))
  const column = (matrices: Float32Array, k: number, at: number): Vector3 => new Vector3().setFromMatrixColumn(new Matrix4().fromArray(matrices, k * TRAVELLER_NUMBERS), at)
  /** How far a point lies from the nearest of the first pieces of an array of pieces: those of the first loop of a sheaf. */
  const offLine = (array: Float32Array, pieces: number, point: Vector3): number => {
    let least = Infinity
    for (let piece = 0; piece < pieces; piece++) {
      const from = new Vector3().fromArray(array, piece * PIECE_NUMBERS)
      const to = new Vector3().fromArray(array, piece * PIECE_NUMBERS + 3)
      const along = to.clone().sub(from)
      const share = along.lengthSq() === 0 ? 0 : Math.max(0, Math.min(1, point.clone().sub(from).dot(along) / along.lengthSq()))
      least = Math.min(least, from.add(along.multiplyScalar(share)).distanceTo(point))
    }
    return least
  }

  it('a traveller goes out on the floor along the curved dashed line, from the home to the end, where that line is drawn', () => {
    const { sheaf, laid, drawn } = one()
    const { shadows } = drawn.standing.get('home>east')!
    let seen = 0
    for (let step = 0; step < 120; step++) {
      const matrices = placed(sheaf, step / 120)
      for (const k of [0, 1, 2]) {
        const place = (step / 120 + k / 3) % 1
        const traveller = travellerOf(matrices, 0, k)
        if (place >= 0.5 || !traveller) continue
        seen++
        // On the ring where the flat view takes it out, at the height of the dashed line, which is drawn there.
        const a = Math.PI * (1 + 2 * place)
        const on = ringPoint(laid, a)
        expect(traveller.x).toBeCloseTo(on.x, 3)
        expect(traveller.z).toBeCloseTo(on.z, 3)
        expect(traveller.y).toBe(HOME_LOOP_LOOK.lift)
        expect(offLine(sheaf.shadows, shadows, new Vector3(traveller.x, traveller.y, traveller.z))).toBeLessThan(0.5)
        // It lies flat and points the way the ring runs there, toward the end.
        const [ahead, behind] = [ringPoint(laid, a + 1e-6), ringPoint(laid, a - 1e-6)]
        const runs = Math.hypot(ahead.x - behind.x, ahead.z - behind.z)
        const points = column(matrices, k, 1).normalize()
        expect(points.y).toBe(0)
        expect(points.x).toBeCloseTo((ahead.x - behind.x) / runs, 4)
        expect(points.z).toBeCloseTo((ahead.z - behind.z) / runs, 4)
        expect(column(matrices, k, 2).length()).toBeCloseTo(3.326, 3)
      }
    }
    expect(seen).toBeGreaterThan(40)
    // Later in the lap it is nearer to the end, which stands to the east.
    expect(travellerOf(placed(sheaf, 0.35), 0, 0)!.x).toBeGreaterThan(travellerOf(placed(sheaf, 0.15), 0, 0)!.x + 100)
  })

  it('on the way back its tip is on the upright arch, at the same place of the lap, and it points along the arch', () => {
    const { sheaf, laid, arch, drawn } = one()
    const { pieces } = drawn.standing.get('home>east')!
    const [at, runs] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
    let [rising, falling] = [0, 0]
    for (let step = 0; step < 120; step++) {
      const matrices = placed(sheaf, step / 120)
      for (const k of [0, 1, 2]) {
        const angle = angleOf(step / 120, k)
        const traveller = travellerOf(matrices, 0, k)
        if (angle < 2 * Math.PI || !traveller) continue
        // Where the arch stands over the angle of that place of the lap: over the straight line between its feet.
        archAt(laid, arch.outside, arch.heights, angle, at, runs)
        expect(traveller.x).toBeCloseTo(at.x, 3)
        expect(traveller.y).toBeCloseTo(at.y, 3)
        expect(traveller.z).toBeCloseTo(at.z, 3)
        expect(traveller.y).toBeGreaterThan(HOME_LOOP_LOOK.lift)
        // On the line that is drawn: nearer to a piece of the arch than a piece bends from it.
        expect(offLine(sheaf.points, pieces, new Vector3(traveller.x, traveller.y, traveller.z))).toBeLessThan(0.5)
        const points = column(matrices, k, 1).normalize()
        expect(points.x).toBeCloseTo(runs.x, 5)
        expect(points.y).toBeCloseTo(runs.y, 5)
        expect(points.z).toBeCloseTo(runs.z, 5)
        if (points.y > 0) rising++
        else falling++
        // Turned as the house turns an arrowhead that points that way: its flat side level.
        const stands = new Matrix4().fromArray(matrices, k * TRAVELLER_NUMBERS)
        const house = new Matrix4().compose(new Vector3().setFromMatrixPosition(stands), orientation(points), new Vector3().setFromMatrixScale(stands))
        stands.elements.forEach((value, index) => expect(value).toBeCloseTo(house.elements[index], 3))
        expect(column(matrices, k, 0).y).toBe(0)
      }
    }
    // Up on the rise from the end, down on the fall to the home.
    expect(rising).toBeGreaterThan(20)
    expect(falling).toBeGreaterThan(20)
  })

  it('the matrices of the travellers of a loop with an arch, at four places of the lap, are these numbers', () => {
    const { sheaf } = one()
    // Out along the dashed curve on the floor and back over the arch.
    const numbers = (lap: number): string => Array.from(placed(sheaf, lap), (value) => (Math.round(value * 1000) / 1000 || 0).toString()).join(' ')
    expect([0.05, 0.3, 0.55, 0.8].map(numbers)).toMatchInlineSnapshot(`
      [
        "0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 4.289 0 -6.658 0 7.566 0 4.874 0 0 -3.326 0 0 496.19 4 -102.457 1 0 0 7.92 0 -8.847 1.653 0 0 -0.766 -4.099 0 0 363.493 207.192 40 1",
        "1.467 0 -7.783 0 8.844 0 1.667 0 0 -3.326 0 0 381.58 4 -145.626 1 0 0 7.92 0 -6.754 5.948 0 0 -4.205 -4.775 0 0 496.625 145.701 40 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1",
        "0 0 7.92 0 -0.741 8.969 0 0 -7.878 -0.651 0 0 554.375 39.085 40 1 0 0 7.92 0 -5.909 -6.789 0 0 5.123 -4.459 0 0 84.575 126.842 40 1 -0.969 0 -7.86 0 8.932 0 -1.101 0 0 -3.326 0 0 245.111 4 -149.774 1",
        "0 0 7.92 0 -8.648 -2.491 0 0 1.273 -4.418 0 0 206.019 199.985 40 1 -3.666 0 -7.02 0 7.978 0 -4.166 0 0 -3.326 0 0 123.35 4 -113.79 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1",
      ]
    `)
  })

  it('a traveller is drawn over a name on the arch, and has no size under a shape', () => {
    // A home of the house with its name under it and an end beside or below it: the way back of the flat view runs through the name of one, the way out through that of another.
    const cuts = [150, -150, 0, 60, -60, 400, -400]
      .flatMap((x) => [400, 150, 0].map((z) => ({ x, z })))
      .filter(({ x, z }) => x !== 0 || z !== 0)
      .map(({ x, z }) => {
        const doc = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x, z }], [['h', 'e']])
        doc.nodes.h = createNode({ id: 'h', layerId: doc.layers[0].id, concept: 'ephemeral-agent', x: 0, z: 0, label: 'Coding agent' })
        return { doc, ...shownSpans(layoutHomeLoops(doc).get('h>e')!, doc.nodes.h, doc.nodes.e) }
      })
    const standingOf = (doc: ArchDocument) => {
      const standing = createHomeLoopSheaves()
      takeStanding(standing, doc)
      return sheafOf(standing, 'h>e')
    }
    const { doc, wayBack } = cuts.find(({ wayBack }) => wayBack.length > 1)!
    const lying = createHomeLoopSheaves()
    take(lying, doc)
    // The middle of the gap that the name cuts into the flat way back, as a place of the lap for the first traveller.
    const lap = ((wayBack[0].to + wayBack[1].from) / 2 / Math.PI - 1) / 2
    expect(travellerOf(placed(sheafOf(lying, 'h>e'), lap), 0, 0)).toBeNull()
    expect(travellerOf(placed(standingOf(doc), lap), 0, 0)).not.toBeNull()
    // The dashed curve on the floor keeps the gap of the way out at a name, and so does what travels out on it: the middle of that gap as a place of the lap.
    const out = cuts.find(({ wayOut }) => wayOut.length > 1)!
    const gap = ((out.wayOut[0].to + out.wayOut[1].from) / 2 / Math.PI - 1) / 2
    expect(travellerOf(placed(standingOf(out.doc), gap), 0, 0)).toBeNull()
    // Under its end and under its home it has no size: at the tips of the loop, and a little either side of them.
    for (const under of [0.49, 0.5, 0.51, 0.99, 0, 0.01]) expect(travellerOf(placed(standingOf(doc), under), 0, 0)).toBeNull()
  })

  it('a traveller that rises is rounder than one that lies', () => {
    const { sheaf } = one()
    const lying = column(placed(sheaf, 0.3), 0, 2).length()
    expect(lying).toBeCloseTo(3.326, 3)
    let steepest = 0
    for (let step = 0; step < 120; step++) {
      const matrices = placed(sheaf, step / 120)
      if (angleOf(step / 120, 0) < 2 * Math.PI || !travellerOf(matrices, 0, 0)) continue
      const steep = Math.abs(column(matrices, 0, 1).normalize().y)
      expect(column(matrices, 0, 2).length()).toBeCloseTo(headThickness(7.92, steep), 3)
      expect(column(matrices, 0, 0).length()).toBeCloseTo(7.92, 3)
      expect(column(matrices, 0, 1).length()).toBeCloseTo(9, 3)
      steepest = Math.max(steepest, steep)
    }
    expect(steepest).toBeGreaterThan(0.1)
    expect(headThickness(7.92, steepest)).toBeGreaterThan(lying)
  })

  it('on an arch a traveller that is lengthened for the eye grows along the arch alone, and is as round as it is steep at the width it keeps', () => {
    const { sheaf } = one()
    let [whole, steepest] = [0, 0]
    for (let step = 0; step < 120; step++) {
      const matrices = new Float32Array(TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
      placeTravellers(sheaf, () => step / 120, lengthened(9, 3), matrices)
      if (angleOf(step / 120, 0) < 2 * Math.PI || !travellerOf(matrices, 0, 0)) continue
      const steep = Math.abs(column(matrices, 0, 1).normalize().y)
      const long = column(matrices, 0, 1).length()
      expect(long).toBeGreaterThan(8.999)
      expect(long).toBeLessThan(27.001)
      expect(column(matrices, 0, 0).length()).toBeCloseTo(7.92, 3)
      expect(column(matrices, 0, 2).length()).toBeCloseTo(headThickness(7.92, steep), 3)
      if (long > 26.999) whole++
      steepest = Math.max(steepest, steep)
    }
    expect(whole).toBeGreaterThan(10)
    expect(steepest).toBeGreaterThan(0.1)
  })

  it('a frame of the travel on arches builds nothing: the arrays that stood are written', () => {
    const doc = homeOf(40)
    const drawn = createHomeLoopSheaves()
    takeStanding(drawn, doc)
    const all = () => [...drawn.sheaves.values()].flatMap((sheaf) => [sheaf.points, sheaf.colours, sheaf.heads, sheaf.headColours, sheaf.travellerColours, ...shadowArraysOf(sheaf)])
    const arrays = all()
    const before = arrays.map((array) => [...array])
    const writes = { ...drawn.writes }
    let rose = 0
    for (const sheaf of drawn.sheaves.values()) {
      const matrices = new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
      const travelled = [...sheaf.travelled]
      const arches = travelled.map(({ arch }) => arch)
      for (let frame = 0; frame < 30; frame++) {
        placeTravellers(sheaf, () => frame / 30, () => 0, matrices)
        for (let first = 0; first < matrices.length; first += TRAVELLER_NUMBERS) if (matrices[first + 5] !== 0) rose++
      }
      // What a loop keeps for its travellers is the same objects, its arch too, and every number written is a number.
      expect(sheaf.travelled.every((kept, at) => kept === travelled[at] && kept.arch !== undefined && kept.arch === arches[at])).toBe(true)
      expect(matrices.every(Number.isFinite)).toBe(true)
    }
    expect(rose).toBeGreaterThan(40)
    expect(all().every((array, at) => array === arrays[at])).toBe(true)
    expect(all().map((array) => [...array])).toEqual(before)
    expect(drawn.writes).toEqual(writes)
  })

  it('in 3D the travellers of 2,000 loops are placed for a frame with one ask of the lap and three of a place for a loop, as in the flat view', () => {
    const doc = homeOf(LIMITS.loops)
    const frameOf = (arched: boolean): { laps: number; places: number } => {
      const drawn = createHomeLoopSheaves()
      if (arched) takeStanding(drawn, doc)
      else take(drawn, doc)
      return frameAsks([...drawn.sheaves.values()])
    }
    expect(frameOf(true)).toEqual({ laps: LIMITS.loops, places: TRAVELLERS_ROOM * LIMITS.loops })
    expect(frameOf(true)).toEqual(frameOf(false))
  })

  it('a traveller that is grown is no longer than the line that runs back under it from its tip: close behind the end of its line it is shorter, on the ring, on the arch and on the dashed line under it', () => {
    const { flat, sheaf, drawn } = one()
    const { pieces, shadows } = drawn.standing.get('home>east')!
    /** Where the stretches of a line end: the points at which one piece alone begins or ends. Of the dashed line, the pieces on the floor: not the upright one under the top of the arch. */
    const endsOf = (array: Float32Array, count: number, onFloor = false): Vector3[] => {
      const met = new Map<string, { point: Vector3; times: number }>()
      for (let at = 0; at < count * 2; at++) {
        const point = new Vector3().fromArray(array, at * 3)
        if (onFloor && array[at * 3 + 1] !== array[(at ^ 1) * 3 + 1]) continue
        const key = point.toArray().map((value) => value.toFixed(2)).join()
        met.set(key, { point, times: (met.get(key)?.times ?? 0) + 1 })
      }
      return [...met.values()].filter(({ times }) => times === 1).map(({ point }) => point)
    }
    /** Over a lap, each never shorter than 60: how many are that long and how many are held shorter; none that is grown is longer than an end of its line lies behind its tip. */
    const feet = (of: LoopSheaf, endsBehind: (tip: Vector3) => Vector3[]) => {
      const seen = { whole: 0, held: 0 }
      for (let step = 0; step < 240; step++) {
        const matrices = placed(of, step / 240, 60)
        for (const k of [0, 1, 2]) {
          const traveller = travellerOf(matrices, 0, k)
          if (!traveller) continue
          expect(traveller.length).toBeGreaterThan(8.999)
          expect(traveller.length).toBeLessThan(60.001)
          if (traveller.length > 59.999) seen.whole++
          else seen.held++
          const tip = new Vector3(traveller.x, traveller.y, traveller.z)
          const along = column(matrices, k, 1)
          // One that is grown reaches back no further than the end of its line; at its own size it is as it was.
          for (const end of endsBehind(tip)) if (end.clone().sub(tip).dot(along) < 0) expect(traveller.length).toBeLessThan(Math.max(9, end.distanceTo(tip)) + 0.01)
        }
      }
      return seen
    }
    const [onRing, onArch, onFloor] = [endsOf(flat.points, PIECES_ROOM), endsOf(sheaf.points, pieces), endsOf(sheaf.shadows, shadows, true)]
    const lying = feet(flat, () => onRing)
    // Out it lies on the dashed line on the floor, back on the arch over it.
    const standing = feet(sheaf, (tip) => (tip.y > HOME_LOOP_LOOK.lift + 0.01 ? onArch : onFloor))
    for (const { whole, held } of [lying, standing]) {
      expect(held).toBeGreaterThan(0)
      expect(whole).toBeGreaterThan(held)
    }
  })

  it('a loop that stands as an arch carries fewer by the same rule', () => {
    const { sheaf, laid } = one()
    expect(carriedOver(sheaf, laid.rx / 3.001)).toEqual([0, 1, 2])
    expect(carriedOver(sheaf, laid.rx / 2.999)).toEqual([0, 1])
    expect(carriedOver(sheaf, laid.rx / 1.999)).toEqual([0])
    expect(carriedOver(sheaf, laid.rx * 4)).toEqual([0])
  })
})

/** The matrices of the travellers of a sheaf where the clock says this much of a lap for every loop, each never shorter than `least`. */
function placed(sheaf: LoopSheaf, lap: number, least = 0): Float32Array {
  const matrices = new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
  placeTravellers(sheaf, () => lap, () => least, matrices)
  return matrices
}

/**
 * The least as a frame says it where a traveller points partly at the eye: seen `across` long where it lies across
 * the line of sight, and lengthened `times` for the eye.
 */
const lengthened = (across: number, times: number): LeastLength => (_at, pointing, lying) => {
  if (!pointing) return across
  if (lying) lying.length = across
  return across * times
}

/** How wide, how long and how thick traveller `k` of the first loop of a sheaf is, to a thousandth; null where it is not drawn. */
function sizesOf(sheaf: LoopSheaf, lap: number, least: LeastLength, k = 0): number[] | null {
  const matrices = new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
  placeTravellers(sheaf, () => lap, least, matrices)
  if (!travellerOf(matrices, 0, k)) return null
  return new Vector3().setFromMatrixScale(new Matrix4().fromArray(matrices, k * TRAVELLER_NUMBERS)).toArray().map((side) => Math.round(side * 1000) / 1000)
}

/** Which of the three travellers of the first loop of a sheaf are drawn at some place of a lap, each never shorter than `least`. */
function carriedOver(sheaf: LoopSheaf, least: number | ((at: { x: number; y: number; z: number }) => number)): number[] {
  const drawn = new Set<number>()
  const matrices = new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
  for (let step = 0; step < 60; step++) {
    placeTravellers(sheaf, () => step / 60, typeof least === 'number' ? () => least : least, matrices)
    for (const k of [0, 1, 2]) if (travellerOf(matrices, 0, k)) drawn.add(k)
  }
  return [...drawn].sort()
}

/** Traveller `k` of the loop in this room, as its matrix stands it: where its tip is and how long it is; null where it has no size. */
function travellerOf(matrices: Float32Array, seat: number, k: number): { x: number; y: number; z: number; length: number } | null {
  const first = (seat * TRAVELLERS_ROOM + k) * TRAVELLER_NUMBERS
  const length = Math.hypot(matrices[first + 4], matrices[first + 5], matrices[first + 6])
  return length === 0 ? null : { x: matrices[first + 12], y: matrices[first + 13], z: matrices[first + 14], length }
}

describe('what travels round the loops of a sheaf while it plays', () => {
  /** One loop from a home at the middle to an end 600 east of it. */
  const one = () => {
    const doc = drawingOf([{ id: 'home', x: 0, z: 0 }, { id: 'east', x: 600, z: 0 }], [['home', 'east']])
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    return { drawn, sheaf: sheafOf(drawn, 'home>east'), laid: layoutHomeLoops(doc).get('home>east')! }
  }

  it('three small arrowheads travel a loop, a third of a lap apart, each with its tip on the line a little over the layer', () => {
    const { sheaf, laid } = one()
    // Three tenths of a lap behind the first: it is on the way out and the second on the way back; the third is under the home.
    const matrices = placed(sheaf, 0.3)
    expect(matrices).toHaveLength(3 * 16)
    for (const k of [0, 1]) {
      const at = ringPoint(laid, Math.PI * (1 + 2 * (0.3 + k / 3)))
      const traveller = travellerOf(matrices, 0, k)
      expect(traveller?.x).toBeCloseTo(at.x, 3)
      expect(traveller?.z).toBeCloseTo(at.z, 3)
      expect(traveller?.y).toBe(HOME_LOOP_LOOK.lift)
      expect(traveller?.length).toBeCloseTo(9, 5)
    }
    expect(travellerOf(matrices, 0, 0)?.z).toBeLessThan(0)
    expect(travellerOf(matrices, 0, 1)?.z).toBeGreaterThan(0)
    expect(travellerOf(matrices, 0, 2)).toBeNull()
    // At the beginning of a lap the first stands at the home's tip, under the home: it is not drawn.
    expect(travellerOf(placed(sheaf, 0), 0, 0)).toBeNull()
    expect(travellerOf(placed(sheaf, 0), 0, 1)).not.toBeNull()
  })

  it('a traveller is turned as the house turns an arrowhead of its direction', () => {
    const { sheaf } = one()
    const matrices = placed(sheaf, 0.2)
    const lies = new Matrix4().fromArray(matrices, 0)
    // The way the cone points is the second column of its matrix; the house's turn of that direction, with the traveller's size, is the same matrix.
    const direction = new Vector3().setFromMatrixColumn(lies, 1).normalize()
    expect(direction.y).toBe(0)
    const house = new Matrix4().compose(new Vector3().setFromMatrixPosition(lies), orientation(direction), new Vector3().setFromMatrixScale(lies))
    lies.elements.forEach((value, at) => expect(value).toBeCloseTo(house.elements[at], 4))
    expect(new Vector3().setFromMatrixScale(lies).toArray().map((side) => Math.round(side * 1000) / 1000)).toEqual([7.92, 9, 3.326])
  })

  it('a loop alone at its home, and loops of different homes, are behind by nothing: each stands where the clock says for its lap', () => {
    const doc = drawingOf(
      [{ id: 'a', x: 0, z: 0 }, { id: 'near', x: 300, z: 0 }, { id: 'b', x: 0, z: 900 }, { id: 'far', x: 1500, z: 900 }, { id: 'c', x: 0, z: -900 }, { id: 'north', x: 0, z: -1600 }],
      [['a', 'near'], ['b', 'far'], ['c', 'north']],
    )
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const laid = layoutHomeLoops(doc)
    for (const lap of [0.2, 0.3, 0.71]) {
      for (const id of drawn.standing.keys()) {
        const sheaf = sheafOf(drawn, id)
        const at = ringPoint(laid.get(id)!, Math.PI * (1 + 2 * lap))
        const first = travellerOf(placed(sheaf, lap), sheaf.ids.indexOf(id), 0)
        expect(first?.x).toBeCloseTo(at.x, 3)
        expect(first?.z).toBeCloseTo(at.z, 3)
      }
    }
  })

  /** A short loop and a long one, each alone at its home. */
  const shortAndLong = (): ArchDocument =>
    drawingOf([{ id: 'a', x: 0, z: 0 }, { id: 'near', x: 300, z: 0 }, { id: 'b', x: 0, z: 900 }, { id: 'far', x: 1500, z: 900 }], [['a', 'near'], ['b', 'far']])
  /** The seconds of its lap that a drawn loop keeps for what travels on it. */
  const lapSecondsKept = (drawn: HomeLoopSheaves, id: string): number => {
    const sheaf = sheafOf(drawn, id)
    return sheaf.travelled[sheaf.ids.indexOf(id)].lapSeconds
  }

  it('a loop takes the same seconds for a lap in the flat view and in the 3D view: those of its ring, fewer for a shorter loop', () => {
    const doc = shortAndLong()
    const laid = layoutHomeLoops(doc)
    const [lying, standing] = [createHomeLoopSheaves(), createHomeLoopSheaves()]
    take(lying, doc)
    takeStanding(standing, doc)
    for (const id of ['a>near', 'b>far']) {
      expect(lapSecondsKept(lying, id)).toBe(lapSecondsOf(laid.get(id)!))
      expect(lapSecondsKept(standing, id)).toBe(lapSecondsKept(lying, id))
    }
    expect(lapSecondsKept(lying, 'a>near')).toBeLessThan(lapSecondsKept(lying, 'b>far') / 2)
  })

  it('while it plays the arrowheads of the shorter of two loops are further round their lap: each loop goes by the seconds of its own lap', () => {
    const doc = shortAndLong()
    const laid = layoutHomeLoops(doc)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const clock = createTravelClock()
    clock.step(true, 1, 0)
    // A second of watching, in frames of a tenth.
    for (let frame = 0; frame < 10; frame++) clock.step(true, 1, 0.1)
    const lapAfter = (id: string): number => 1 / lapSecondsOf(laid.get(id)!)
    expect(lapAfter('b>far')).toBeLessThan(lapAfter('a>near'))
    expect(lapAfter('a>near')).toBeLessThan(1)
    let seen = 0
    for (const id of ['a>near', 'b>far']) {
      const sheaf = sheafOf(drawn, id)
      const matrices = new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
      placeTravellers(sheaf, clock.lapOf, () => 0, matrices)
      for (const k of [0, 1, 2]) {
        const traveller = travellerOf(matrices, sheaf.ids.indexOf(id), k)
        if (!traveller) continue
        const at = ringPoint(laid.get(id)!, Math.PI * (1 + 2 * (lapAfter(id) + k / 3)))
        expect(traveller.x).toBeCloseTo(at.x, 3)
        expect(traveller.z).toBeCloseTo(at.z, 3)
        seen++
      }
    }
    expect(seen).toBeGreaterThan(2)
  })

  it('the seconds of a lap are kept when a loop is written and a frame asks the clock once a loop with them; a loop that is moved longer takes the seconds of its new ring, and the others keep theirs', () => {
    const doc = shortAndLong()
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const [near, far] = [lapSecondsKept(drawn, 'a>near'), lapSecondsKept(drawn, 'b>far')]
    const asked: number[] = []
    for (const sheaf of drawn.sheaves.values()) {
      placeTravellers(sheaf, (lapSeconds) => (asked.push(lapSeconds), 0.3), () => 0, new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS))
    }
    expect(asked.sort((one, other) => one - other)).toEqual([near, far])
    take(drawn, movedTo(doc, 'near', 700, 0))
    expect(lapSecondsKept(drawn, 'a>near')).toBeGreaterThan(1.5 * near)
    expect(lapSecondsKept(drawn, 'b>far')).toBe(far)
  })

  /** How much of a lap a loop is behind the first loop of its home. */
  const behind = (drawn: HomeLoopSheaves, id: string): number => {
    const sheaf = sheafOf(drawn, id)
    return sheaf.travelled[sheaf.ids.indexOf(id)].behind
  }
  /** One home with a loop to each of this many ends, by the names of the loops in the order the drawing holds them. */
  const loopsOfHome = (ends: number): string[] => Array.from({ length: ends }, (_, at) => `home>e${at}`)

  it('the loops of one home begin an even share of a third of a lap apart, in the order in which the diagram holds them: five loops begin at five places, each a fifteenth of a lap behind the one before it', () => {
    const doc = homeOf(5)
    const ids = loopsOfHome(5)
    const laid = layoutHomeLoops(doc)
    const [lying, standing] = [createHomeLoopSheaves(), createHomeLoopSheaves()]
    take(lying, doc)
    takeStanding(standing, doc)
    for (const drawn of [lying, standing]) expect(ids.map((id) => behind(drawn, id))).toEqual([0, 1 / 15, 2 / 15, 3 / 15, 4 / 15])
    let seen = 0
    for (const lap of [0.1, 0.4, 0.9]) {
      ids.forEach((id, place) => {
        const sheaf = sheafOf(lying, id)
        const matrices = placed(sheaf, lap)
        for (const k of [0, 1, 2]) {
          const traveller = travellerOf(matrices, sheaf.ids.indexOf(id), k)
          if (!traveller) continue
          // A place before the beginning of a lap is the same place of the lap before.
          const at = ringPoint(laid.get(id)!, Math.PI * (1 + 2 * (lap - place / 15 + k / 3)))
          expect(traveller.x).toBeCloseTo(at.x, 3)
          expect(traveller.z).toBeCloseTo(at.z, 3)
          seen++
        }
      })
    }
    expect(seen).toBeGreaterThan(20)
  })

  it('a loop that comes to a home moves the share of the others and writes no piece, no arrowhead and no colour of theirs, and one that goes writes no loop more than it wrote before', () => {
    const doc = homeOf(4)
    const [first, second, third, fourth] = loopsOfHome(4)
    const only = (...ids: string[]): ArchDocument => ({ ...doc, loops: Object.fromEntries(Object.entries(doc.loops ?? {}).filter(([id]) => ids.includes(id))) })
    const three = only(first, second, third)
    // A loop beside the new one is laid anew and so written, with or without a share; the others lie as they lay.
    const [laidOfThree, laidOfFour] = [layoutHomeLoops(three), layoutHomeLoops(doc)]
    const lyingOn = [second, third].filter((id) => laidOfThree.get(id) === laidOfFour.get(id))
    const laidAnew = [first, second, third].filter((id) => laidOfThree.get(id) !== laidOfFour.get(id)).length
    expect(lyingOn.length).toBeGreaterThan(0)
    const drawn = createHomeLoopSheaves()
    take(drawn, three)
    expect([first, second, third].map((id) => behind(drawn, id))).toEqual([0, 1 / 9, 2 / 9])
    const rooms = lyingOn.map((id) => roomOf(drawn, id))
    const written = () => lyingOn.map((id) => [sheafOf(drawn, id).written, sheafOf(drawn, id).tinted])
    const [wrote, marks] = [{ ...drawn.writes }, written()]
    // A fourth comes: each is a twelfth of a lap behind the one before it, and of a loop that lies as it lay nothing is written.
    take(drawn, doc)
    expect([first, second, third, fourth].map((id) => behind(drawn, id))).toEqual([0, 1 / 12, 2 / 12, 3 / 12])
    expect(drawn.writes).toEqual({ points: wrote.points + laidAnew + 1, colours: wrote.colours + 1 })
    expect(lyingOn.map((id) => roomOf(drawn, id))).toEqual(rooms)
    expect(written()).toEqual(marks)
    // The last goes: no loop comes after it, so none is written for its place, and three share the lap again.
    take(drawn, three)
    expect([first, second, third].map((id) => behind(drawn, id))).toEqual([0, 1 / 9, 2 / 9])
    expect(drawn.writes).toEqual({ points: wrote.points + 2 * laidAnew + 1, colours: wrote.colours + 1 })
    expect(written()).toEqual(marks)
  })

  it('a drawing that is taken a second time is placed number for number as the first time', () => {
    const doc = homeOf(5)
    const [once, twice] = [createHomeLoopSheaves(), createHomeLoopSheaves()]
    take(once, doc)
    take(twice, doc)
    take(twice, doc)
    for (const id of loopsOfHome(5)) for (const lap of [0, 0.37, 0.92]) expect(placed(sheafOf(twice, id), lap)).toEqual(placed(sheafOf(once, id), lap))
  })

  it('a traveller stands only where its line is drawn: under a shape it has no size, and a loop too short for arrowheads has none', () => {
    const doc = drawingOf([{ id: 'home', x: 0, z: 0 }, { id: 'east', x: 600, z: 0 }, { id: 'near', x: 20, z: 104 }], [['home', 'east'], ['home', 'near']])
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    expect(drawn.standing.get('home>near')).toMatchObject({ heads: 0 })
    const near = sheafOf(drawn, 'home>near')
    const east = sheafOf(drawn, 'home>east')
    let seen = 0
    for (let step = 0; step < 60; step++) {
      for (const k of [0, 1, 2]) expect(travellerOf(placed(near, step / 60), near.ids.indexOf('home>near'), k)).toBeNull()
      // Half a lap behind the first, the first is under the end and has no size.
      if (travellerOf(placed(east, step / 60), east.ids.indexOf('home>east'), 0)) seen++
    }
    expect(travellerOf(placed(east, 0.5), east.ids.indexOf('home>east'), 0)).toBeNull()
    expect(seen).toBeGreaterThan(30)
    expect(seen).toBeLessThan(60)
  })

  it('far out a traveller is grown back from its tip to its least length', () => {
    const { sheaf } = one()
    const near = travellerOf(placed(sheaf, 0.2), 0, 0)
    const far = travellerOf(placed(sheaf, 0.2, 30), 0, 0)
    expect(near?.length).toBeCloseTo(9, 5)
    expect(far?.length).toBeCloseTo(30, 5)
    expect([far?.x, far?.y, far?.z]).toEqual([near?.x, near?.y, near?.z])
  })

  it('a traveller that is lengthened for the eye grows along its way alone: three times as long, it is as wide and as thick as at its least across the line of sight', () => {
    const { sheaf } = one()
    expect(sizesOf(sheaf, 0.2, () => 0)).toEqual([7.92, 9, 3.326])
    expect(sizesOf(sheaf, 0.2, lengthened(9, 3))).toEqual([7.92, 27, 3.326])
    // Far out, where its least across the line of sight is 20 units: as wide and as thick as one that lies across, and three times as long.
    const [wide, , thick] = sizesOf(sheaf, 0.2, () => 20) as number[]
    expect([wide, thick]).toEqual([17.6, 7.392])
    expect(sizesOf(sheaf, 0.2, lengthened(20, 3))).toEqual([wide, 60, thick])
  })

  it('a traveller that its line holds shorter is as wide for its length as at its own size', () => {
    const { sheaf } = one()
    const seen = { held: 0, lengthened: 0 }
    for (let step = 0; step < 240; step++) {
      for (const k of [0, 1, 2]) {
        const sizes = sizesOf(sheaf, step / 240, lengthened(30, 3), k)
        if (!sizes) continue
        const [wide, long, thick] = sizes
        // Shorter than its least across the line of sight it keeps the form of its own size; longer, it is as wide as at that least.
        expect(wide).toBeCloseTo(0.88 * Math.min(long, 30), 2)
        expect(thick / wide).toBeCloseTo(3.326 / 7.92, 2)
        if (long < 29.999) seen.held++
        else if (long > 30.001) seen.lengthened++
      }
    }
    expect(seen.held).toBeGreaterThan(0)
    expect(seen.lengthened).toBeGreaterThan(seen.held)
  })

  it('what travels on a loop has the loop\'s colour', () => {
    const doc = drawingOf([{ id: 'home', x: 0, z: 0 }, { id: 'east', x: 600, z: 0 }], [['home', 'east']])
    const drawn = createHomeLoopSheaves()
    take(drawn, { ...doc, loops: Object.fromEntries(Object.values(doc.loops ?? {}).map((loop) => [loop.id, { ...loop, color: '#ff8fb1' }])) })
    const rgb = linearColor('#ff8fb1')
    expect([...sheafOf(drawn, 'home>east').travellerColours.slice(0, 9)]).toEqual([...rgb, ...rgb, ...rgb].map(Math.fround))
  })

  it('a loop that goes leaves every other loop its own travellers', () => {
    const doc = homeOf(30)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    take(drawn, { ...doc, loops: Object.fromEntries(Object.entries(doc.loops ?? {}).filter(([id]) => id !== 'home>e3' && id !== 'home>e14')) })
    expect(drawn.standing.size).toBe(28)
    for (const sheaf of drawn.sheaves.values()) {
      expect(sheaf.travelled.map(({ laid }) => laid.id)).toEqual(sheaf.ids)
      expect(sheaf.travellerColours.length).toBeGreaterThanOrEqual(sheaf.ids.length * TRAVELLERS_ROOM * 3)
    }
  })

  it('a loop keeps the highest point of its drawn line: its floor in the flat view, the top of its arch in the 3D view', () => {
    const doc = homeOf(3)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    for (const sheaf of drawn.sheaves.values()) expect(sheaf.travelled.map(({ top }) => top)).toEqual(sheaf.travelled.map(({ height }) => height))
    takeStanding(drawn, doc)
    for (const id of drawn.standing.keys()) {
      const { firstPiece, pieces } = drawn.standing.get(id) as { firstPiece: number; pieces: number }
      const sheaf = sheafOf(drawn, id)
      const heights = Array.from({ length: 2 * pieces }, (_, at) => sheaf.points[firstPiece * PIECE_NUMBERS + 3 * at + 1])
      const kept = sheaf.travelled[sheaf.ids.indexOf(id)]
      // The arrays hold a height to about seven digits.
      expect(kept.top).toBeCloseTo(Math.max(...heights), 3)
      expect(kept.top).toBeGreaterThan(kept.height + 30)
    }
  })

  it('in the 3D view with the way back chosen as the arch a loop keeps the stretch of its way back outside its shapes, the heights of its arch and the stretches of its dashed line on the floor; a loop that lies flat keeps no more than its line, the seconds of its lap and its heights', () => {
    const doc = homeOf(3)
    const drawn = createHomeLoopSheaves()
    const keys = () => [...drawn.sheaves.values()].flatMap((sheaf) => sheaf.travelled.map((kept) => Object.keys(kept).join()))
    take(drawn, doc)
    expect(keys()).toEqual(Array(3).fill('laid,lapSeconds,shown,height,top,behind'))
    takeStanding(drawn, doc)
    const laid = layoutHomeLoops(doc)
    for (const id of drawn.standing.keys()) {
      const sheaf = sheafOf(drawn, id)
      const ring = laid.get(id)!
      const outside = wayBackOutside(ring, doc.nodes[ring.home], doc.nodes[ring.end])
      expect(outside).not.toBeNull()
      const floor = shownSpans(ring, doc.nodes[ring.home], doc.nodes[ring.end]).wayOut
      expect(sheaf.travelled[sheaf.ids.indexOf(id)].arch).toEqual({ outside, heights: archHeights(doc, ring), floor })
    }
    take(drawn, doc)
    expect(keys()).toEqual(Array(3).fill('laid,lapSeconds,shown,height,top,behind'))
  })

  it('a frame of the travel builds nothing: the arrays that stood are written', () => {
    const doc = homeOf(40)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const arrays = arraysOf(drawn)
    const before = arrays.map((array) => [...array])
    const writes = { ...drawn.writes }
    for (const sheaf of drawn.sheaves.values()) {
      const matrices = new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
      const travelled = [...sheaf.travelled]
      for (let frame = 0; frame < 30; frame++) placeTravellers(sheaf, () => frame / 30, () => 0, matrices)
      // What a loop keeps for its travellers is the same objects, and every number written is a number.
      expect(sheaf.travelled.every((kept, at) => kept === travelled[at])).toBe(true)
      expect(matrices.every(Number.isFinite)).toBe(true)
    }
    // Nothing of a loop at rest was written: its pieces, its two arrowheads and its colours are as they were.
    expect(arraysOf(drawn).every((array, at) => array === arrays[at])).toBe(true)
    expect(arraysOf(drawn).map((array) => [...array])).toEqual(before)
    expect(drawn.writes).toEqual(writes)
  })

  it('the travellers of 2,000 loops are placed for a frame with one ask of the lap and three of a place for a loop', () => {
    const drawn = createHomeLoopSheaves()
    take(drawn, homeOf(LIMITS.loops))
    expect(frameAsks([...drawn.sheaves.values()])).toEqual({ laps: LIMITS.loops, places: TRAVELLERS_ROOM * LIMITS.loops })
  })

  it('a loop carries as many travellers as lie end to end along half its length at their least on the screen: three, two or one, and those that stay keep their places of the lap', () => {
    const { sheaf, laid } = one()
    expect(carriedOver(sheaf, laid.rx / 3.001)).toEqual([0, 1, 2])
    expect(carriedOver(sheaf, laid.rx / 2.999)).toEqual([0, 1])
    expect(carriedOver(sheaf, laid.rx / 2.001)).toEqual([0, 1])
    expect(carriedOver(sheaf, laid.rx / 1.999)).toEqual([0])
    // However short the loop is on the screen, one still travels it.
    expect(carriedOver(sheaf, laid.rx * 4)).toEqual([0])
    // The second stands where it stood before the third went, and the first where it stood beside both.
    const tip = (least: number, k: number) => {
      const traveller = travellerOf(placed(sheaf, 0.3, least), 0, k)
      return traveller && [traveller.x, traveller.y, traveller.z]
    }
    expect(tip(laid.rx / 2.5, 0)).toEqual(tip(0, 0))
    expect(tip(laid.rx / 2.5, 1)).toEqual(tip(0, 1))
    expect(tip(laid.rx / 1.5, 0)).toEqual(tip(0, 0))
    expect(tip(laid.rx / 1.5, 1)).toBeNull()
  })

  it('at its own size every loop that has arrowheads carries three', () => {
    // The shortest loop that has arrowheads is longer than three travellers at their own size.
    expect(HOME_LOOP_LOOK.leastHeadRx).toBeGreaterThanOrEqual(3 * 9)
    const doc = drawingOf([{ id: 'home', x: 0, z: 0 }, { id: 'east', x: 600, z: 0 }, { id: 'near', x: 20, z: 104 }, { id: 'north', x: 0, z: -130 }], [['home', 'east'], ['home', 'near'], ['home', 'north']])
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    const carries = (id: string, least: number) => {
      const sheaf = sheafOf(drawn, id)
      const seat = sheaf.ids.indexOf(id)
      const seen = new Set<number>()
      for (let step = 0; step < 60; step++) for (const k of [0, 1, 2]) if (travellerOf(placed(sheaf, step / 60, least), seat, k)) seen.add(k)
      return seen.size
    }
    for (const least of [0, 9]) expect(['home>east', 'home>north', 'home>near'].map((id) => carries(id, least))).toEqual([3, 3, 0])
    // The loop to the north is hardly longer than the shortest that has arrowheads.
    expect(layoutHomeLoops(doc).get('home>north')?.rx).toBeLessThan(45)
  })

  it('the count of a loop is the same at every place of the lap', () => {
    const { sheaf, laid } = one()
    // A least that differs from place to place, as under a lens: the loop is measured at its middle and nowhere else.
    const atMiddle = (at: { x: number; z: number }) => (at.x === laid.centre.x && at.z === laid.centre.z ? laid.rx / 2.5 : 0)
    const matrices = new Float32Array(TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
    let [first, second] = [0, 0]
    for (let step = 0; step < 240; step++) {
      placeTravellers(sheaf, () => step / 240, atMiddle, matrices)
      if (travellerOf(matrices, 0, 0)) first++
      if (travellerOf(matrices, 0, 1)) second++
      expect(travellerOf(matrices, 0, 2)).toBeNull()
    }
    expect(first).toBeGreaterThan(120)
    expect(second).toBe(first)
  })

  it('a frame asks the least once for a traveller and once for a loop', () => {
    const drawn = createHomeLoopSheaves()
    take(drawn, homeOf(LIMITS.loops))
    // A loop is asked for where it stands alone; a traveller for its tip and the way it points.
    let [loops, pointed, placedNow] = [0, 0, 0]
    for (const sheaf of drawn.sheaves.values()) {
      const matrices = new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS)
      placeTravellers(sheaf, () => 0.3, (_at, pointing) => ((pointing ? pointed++ : loops++), 0), matrices)
      for (let first = 0; first < matrices.length; first += TRAVELLER_NUMBERS) if (matrices[first + 4] !== 0 || matrices[first + 6] !== 0) placedNow++
    }
    expect(placedNow).toBeGreaterThan(LIMITS.loops)
    expect([loops, pointed]).toEqual([LIMITS.loops, placedNow])
  })

  it('with the least on the screen asked for every traveller under a lens, a frame of 2,000 loops puts two points through the camera for a traveller', () => {
    const drawn = createHomeLoopSheaves()
    take(drawn, homeOf(LIMITS.loops))
    const size = { width: 1280, height: 800 }
    const lens = new PerspectiveCamera(50, size.width / size.height, 10, 100000)
    lens.position.set(4000, 3000, 0)
    lens.lookAt(0, 0, 0)
    lens.updateMatrixWorld()
    // The same camera behind a counter: a point that is put through it reads its projection once.
    let [points, pointed] = [0, 0]
    const counted = new Proxy(lens, {
      get(camera, key, receiver) {
        if (key === 'projectionMatrix') points++
        return Reflect.get(camera, key, receiver)
      },
    })
    const seen = (at: Vec3, pointing?: Vec3): number => {
      const pixel = worldPerPixel(lens, size.height, at)
      if (!pointing) return 9 * pixel
      pointed++
      return leastLengthSeen(at, pointing, 9, pixel, counted, size)
    }
    for (const sheaf of drawn.sheaves.values()) placeTravellers(sheaf, () => 0.3, seen, new Float32Array(sheaf.ids.length * TRAVELLERS_ROOM * TRAVELLER_NUMBERS))
    expect(pointed).toBeGreaterThan(LIMITS.loops)
    expect(points).toBe(2 * pointed)
  })
})

describe('the room of a loop that passes more shapes than its two', () => {
  /** As many shapes as a loop may pass, each with its name under it, standing in turn far north of the line between its two and close to it: the line winds. */
  const passed = Array.from({ length: LIMITS.loopMembers }, (_, at) => ({ id: `t${at}`, x: 200 + 160 * at, z: at % 2 === 0 ? -330 : -60 }))
  /** On the trip back (`trip`) the shapes stand as far south of the line as they stand north of it on the trip out, and the loop meets them from its end. */
  const build = (through: boolean, trip: 'wayOut' | 'wayBack' = 'wayOut'): ArchDocument => {
    const met = trip === 'wayOut' ? passed : passed.map(({ id, x, z }) => ({ id, x, z: -z })).reverse()
    const doc = drawingOf(
      [{ id: 'a', x: 0, z: -900 }, { id: 'b', x: 500, z: -900 }, { id: 'h', x: 0, z: 0 }, { id: 'e', x: 1300, z: 0 }, { id: 'c', x: 0, z: 900 }, { id: 'd', x: 500, z: 900 }, ...met],
      [['a', 'b'], ['h', 'e'], ['c', 'd']],
    )
    for (const { id, x, z } of met) doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, concept: 'ephemeral-agent', x, z, label: 'Coding agent' })
    return through ? passing(doc, 'h>e', trip === 'wayOut' ? 'h' : 'e', met.map(({ id }) => id)) : doc
  }

  it('a loop that passes as many shapes as a loop may on one trip, each with its name under it and standing so that the line winds, is written into its own room between two other loops of its sheaf: its line fits, nothing of it is written outside that room, and its two neighbours are to the number what they are beside a loop of two', () => {
    for (const arched of [false, true]) {
      const winding = build(true)
      const [two, six] = [build(false), winding].map((doc) => {
        const drawn = createHomeLoopSheaves()
        drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), 1, arched))
        return drawn
      })
      expect([...six.sheaves.values()].map((sheaf) => sheaf.ids)).toEqual([['a>b', 'h>e', 'c>d']])
      const stands = six.standing.get('h>e') as { firstPiece: number; pieces: number; shadows: number }
      expect(stands.firstPiece).toBe(PIECES_ROOM)
      // The line winds through six shapes and their names: its way out is a stretch more for each of them, and every piece is in its room.
      const { wayOut } = shownSpans(layoutHomeLoops(winding).get('h>e')!, winding.nodes.h, winding.nodes.e)
      expect(wayOut.length).toBeGreaterThan(LIMITS.loopMembers)
      expect(stands.pieces).toBeGreaterThan(40)
      expect(stands.pieces).toBeLessThan(PIECES_ROOM)
      expect(stands.shadows).toBeLessThan(SHADOW_ROOM)
      const sheaf = sheafOf(six, 'h>e')
      // The arrays are whole rooms, and the loop after it begins where its room ends.
      expect([sheaf.points.length % (PIECES_ROOM * PIECE_NUMBERS), sheaf.shadows.length % (SHADOW_ROOM * PIECE_NUMBERS), six.standing.get('c>d')?.firstPiece]).toEqual([0, 0, 2 * PIECES_ROOM])
      expect(sheaf.shadows.length > 0).toBe(arched)
      for (const id of ['a>b', 'c>d']) {
        expect(roomOf(six, id)).toEqual(roomOf(two, id))
        if (arched) expect(shadowOf(six, id)).toEqual(shadowOf(two, id))
      }
    }
  })

  it('through the switch between the views that loop stays in its room: at three moments of it, with either trip as the arch, every number of its sheaf is finite and its two neighbours are to the number what they are beside a loop of two', () => {
    try {
      for (const trip of ['wayOut', 'wayBack'] as const) {
        standAsArch(trip)
        for (const flat of [0.8, 0.5, 0.2]) {
          const [two, six] = [build(false), build(true)].map((doc) => {
            const drawn = createHomeLoopSheaves()
            drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), 1, true))
            drawn.turn(flat)
            return drawn
          })
          const sheaf = sheafOf(six, 'h>e')
          expect([sheaf.points, sheaf.heads, sheaf.shadows, sheaf.shadowDistances].every((numbers) => numbers.every(Number.isFinite)), `${trip} at ${flat}`).toBe(true)
          // The loop is turning: its line is higher than it lies and lower than it will stand.
          expect(Math.max(...roomOf(six, 'h>e').slice(0, PIECES_ROOM * PIECE_NUMBERS).filter((_, at) => at % 3 === 1))).toBeGreaterThan(HOME_LOOP_LOOK.lift + 5)
          for (const id of ['a>b', 'c>d']) {
            expect(roomOf(six, id)).toEqual(roomOf(two, id))
            expect(shadowOf(six, id)).toEqual(shadowOf(two, id))
          }
        }
      }
    } finally {
      standAsArch('wayBack')
    }
  })

  it('a loop has room for nine stretches a half and three more for each shape that it may pass, and its shadow for one half and two upright pieces', () => {
    expect([PIECES_ROOM, SHADOW_ROOM]).toEqual([2 * (HOME_LOOP_LOOK.mostPieces - 1 + 9 + 3 * LIMITS.loopMembers), HOME_LOOP_LOOK.mostPieces - 1 + 9 + 3 * LIMITS.loopMembers + 2])
  })

  it('in the 3D view that loop stands as seven hops, each of twelve pieces or more, in the room of its loop: at rest and at three moments of the switch, with either trip as the arch, every number is finite and its two neighbours are to the number what they are beside a loop of two', () => {
    try {
      for (const trip of ['wayOut', 'wayBack'] as const) {
        standAsArch(trip)
        for (const flat of [0, 0.8, 0.5, 0.2]) {
          const [two, seven] = [build(false, trip), build(true, trip)].map((doc) => {
            const drawn = createHomeLoopSheaves()
            drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), 1, true))
            if (flat > 0) drawn.turn(flat)
            return drawn
          })
          const said = `${trip} at ${flat}`
          const stands = seven.standing.get('h>e') as { firstPiece: number; pieces: number }
          const sheaf = sheafOf(seven, 'h>e')
          expect(stands.firstPiece).toBe(PIECES_ROOM)
          const ends = Array.from({ length: stands.pieces }, (_, piece) => [...sheaf.points.slice((stands.firstPiece + piece) * PIECE_NUMBERS, (stands.firstPiece + piece + 1) * PIECE_NUMBERS)])
          const starts = ends.flatMap(([x, y, z], at) => (at === 0 || x !== ends[at - 1][3] || y !== ends[at - 1][4] || z !== ends[at - 1][5] ? [at] : []))
          expect(starts, said).toHaveLength(LIMITS.loopMembers + 1)
          const lengths = starts.map((start, at) => (starts[at + 1] ?? stands.pieces) - start)
          expect(Math.min(...lengths), said).toBeGreaterThanOrEqual(HOME_LOOP_LOOK.leastHopPieces)
          expect(stands.pieces).toBeLessThanOrEqual(HOME_LOOP_LOOK.mostPieces + (LIMITS.loopMembers + 1) * (HOME_LOOP_LOOK.leastHopPieces + 1))
          expect(stands.pieces).toBeLessThan(PIECES_ROOM)
          expect([sheaf.points, sheaf.heads, sheaf.shadows, sheaf.shadowDistances].every((numbers) => numbers.every(Number.isFinite)), said).toBe(true)
          // Every hop stands off the floor between its two feet.
          for (const [at, start] of starts.entries()) expect(Math.max(...ends.slice(start, start + lengths[at]).map((piece) => piece[4])), said).toBeGreaterThan(HOME_LOOP_LOOK.lift + 5)
          for (const id of ['a>b', 'c>d']) {
            expect(roomOf(seven, id), said).toEqual(roomOf(two, id))
            expect(shadowOf(seven, id)).toEqual(shadowOf(two, id))
          }
        }
      }
    } finally {
      standAsArch('wayBack')
    }
  })

  it('none of the seven hops of that loop is a spike and none lies flat: each rises less than half the way between its two feet and more than three tenths of it, with either trip as the arch', () => {
    try {
      for (const trip of ['wayOut', 'wayBack'] as const) {
        standAsArch(trip)
        const doc = build(true, trip)
        const laid = layoutHomeLoops(doc)
        const drawn = createHomeLoopSheaves()
        drawn.take(loopsToDraw(doc, laid, 1, true))
        const hops = sheafOf(drawn, 'h>e').travelled.find((one) => one.laid === laid.get('h>e'))?.arch?.hops ?? []
        expect(hops).toHaveLength(LIMITS.loopMembers + 1)
        for (const [at, hop] of hops.entries()) {
          expect(riseOverFeet(laid.get('h>e')!, hop), `${trip}, hop ${at}`).toBeLessThan(HOP_STEEPEST)
          expect(riseOverFeet(laid.get('h>e')!, hop), `${trip}, hop ${at}`).toBeGreaterThan(HOP_FLATTEST)
        }
      }
    } finally {
      standAsArch('wayBack')
    }
  })

  it('a loop that hops is drawn anew when the top of a shape that it passes or the room over its layer is another value, and is not written while every height of it is what it was', () => {
    try {
      standAsArch('wayOut')
      const doc = build(true)
      const laid = layoutHomeLoops(doc)
      const drawn = createHomeLoopSheaves()
      const take = (of: ArchDocument): number => {
        drawn.take(loopsToDraw(of, laid, 1, true))
        return drawn.writes.points
      }
      expect(take(doc)).toBe(3)
      expect(take({ ...doc, name: 'Named anew' })).toBe(3)
      // A passed shape that stands higher: the two hops at it stand on another top. No other loop is written.
      const before = roomOf(drawn, 'h>e')
      const taller = { ...doc, nodes: { ...doc.nodes, t2: { ...doc.nodes.t2, size: { ...doc.nodes.t2.size, height: 90 } } } }
      expect(take(taller)).toBe(4)
      expect(roomOf(drawn, 'h>e')).not.toEqual(before)
      expect(take({ ...taller, name: 'Named once more' })).toBe(4)
      // A layer that is shown above takes room from every hop, as from every arch.
      const roofed = { ...taller, layers: [...taller.layers, createLayer('Upper', 1, 'l_upper')] }
      const open = roomOf(drawn, 'h>e')
      expect(take(roofed)).toBe(7)
      expect(roomOf(drawn, 'h>e')).not.toEqual(open)
      expect(take({ ...roofed, name: 'And again' })).toBe(7)
    } finally {
      standAsArch('wayBack')
    }
  })
})
