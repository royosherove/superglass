import { describe, expect, it } from 'vitest'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { drawingOf, movedTo } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { createLayer } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { quickestOf } from '../../testing/time'
import { linearColor } from '../flow/packetBuffers'
import { createHomeLoopSheaves, HEAD_NUMBERS, HEADS_ROOM, loopsToDraw, PIECE_NUMBERS, PIECES_ROOM } from './sheaves'
import type { HomeLoopSheaves, LoopSheaf } from './sheaves'

/** Many loops packed into the arrays that a few meshes draw, with no mesh and no graphics card: what is written when. */

/** As many depth slots as the rows here give the loops of a diagram. */
const SLOTS = 12

const take = (drawn: HomeLoopSheaves, doc: ArchDocument): void => drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), SLOTS))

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

const arraysOf = (drawn: HomeLoopSheaves) => [...drawn.sheaves.values()].flatMap((sheaf) => [sheaf.points, sheaf.colours, sheaf.heads, sheaf.headColours])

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

  it('the home of 2,000 loops is moved: its loops are laid out and written anew in under 250 ms', () => {
    const doc = homeOf(LIMITS.loops)
    const drawn = createHomeLoopSheaves()
    take(drawn, doc)
    // Each run a move of its own: the layout keeps what it laid, so the same place twice would cost nothing.
    const ms = quickestOf(12, (run) => {
      take(drawn, movedTo(doc, 'home', 3 * (run + 1), 2 * (run + 1)))
      return drawn.writes.points
    })
    expect(drawn.writes.points).toBe(13 * LIMITS.loops)
    expect(ms).toBeLessThan(250)
  })
})
