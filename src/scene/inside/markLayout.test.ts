import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { nameOf } from '../../ui/inside/ends'
import {
  distanceToSegment,
  END_REACH_PX,
  endMarksOf,
  endOfLine,
  heldMarks,
  MARK_AIR_PX,
  MARK_BACK_PX,
  MARK_PX,
  MARK_SIDE_PX,
  MARK_STEP_PX,
  MARK_STEPS_BACK,
  markOnBox,
  markOnLine,
  markOnMark,
  markPlaces,
  markPlacesBack,
  markShows,
  marksUnder,
  markUnder,
  NO_MARKS,
  placeOfMark,
  SHORT_PX,
  wordsOfMarks,
} from './markLayout'
import type { MarkRoom, SeenMark } from './markLayout'

function factory(): ArchDocument {
  const doc = loadSample('ai-software-factory')
  if (!doc) throw new Error('the sample is gone')
  return doc
}
const shape = (nodes: Record<string, NodeItem>, label: string): NodeItem => Object.values(nodes).find((node) => nameOf(node) === label)!
function connector(doc: ArchDocument, from: string, to: string): EdgeItem {
  const a = shape(doc.nodes, from).id
  const b = shape(doc.nodes, to).id
  return Object.values(doc.edges).find((edge) => edge.source.nodeId === a && edge.target.nodeId === b)!
}
function saying(doc: ArchDocument, edge: EdgeItem, end: 'source' | 'target', inside: string): ArchDocument {
  return { ...doc, edges: { ...doc.edges, [edge.id]: { ...edge, [end]: { ...edge[end], inside } } } }
}

describe('which ends carry a mark', () => {
  it('none in a drawing where nothing is said', () => {
    expect(endMarksOf(factory(), true)).toEqual([])
    expect(endMarksOf(factory(), false)).toEqual([])
  })

  it('an end that says a shape which is there, with what it says on pointing', () => {
    const doc = factory()
    const inside = doc.diagrams!.g_inside_ci.nodes
    const into = connector(doc, 'Source control', 'CI pipeline')
    const back = connector(doc, 'CI pipeline', 'Coding agent')
    const said = saying(saying(doc, into, 'target', shape(inside, 'Lint').id), back, 'source', shape(inside, 'Failed build').id)
    const ci = shape(doc.nodes, 'CI pipeline')
    expect(endMarksOf(said, true)).toEqual([
      { key: `${into.id}.target`, edgeId: into.id, end: 'target', shapeId: ci.id, layerId: ci.layerId, words: 'Goes in at Lint, inside CI pipeline.', muted: false },
      { key: `${back.id}.source`, edgeId: back.id, end: 'source', shapeId: ci.id, layerId: ci.layerId, words: 'Comes out of Failed build, inside CI pipeline.', muted: false },
    ])
  })

  it('a shape that is gone never shows; one that takes no part in a run shows muted, in AI factory only', () => {
    const doc = factory()
    const into = connector(doc, 'Source control', 'CI pipeline')
    expect(endMarksOf(saying(doc, into, 'target', 'n_gone'), true)).toEqual([])
    const lint = shape(doc.diagrams!.g_inside_ci.nodes, 'Lint')
    const inner = doc.diagrams!.g_inside_ci
    const out: ArchDocument = { ...saying(doc, into, 'target', lint.id), diagrams: { ...doc.diagrams, g_inside_ci: { ...inner, nodes: { ...inner.nodes, [lint.id]: { ...lint, factory: { role: 'none' } } } } } }
    expect(endMarksOf(out, true).map((mark) => [mark.muted, mark.words])).toEqual([[true, 'Goes in at Lint, which takes no part in a run: the app chooses.']])
    expect(endMarksOf(out, false).map((mark) => [mark.muted, mark.words])).toEqual([[false, 'Goes in at Lint, inside CI pipeline.']])
  })
})

describe('where a mark stands', () => {
  const east = [
    { x: 0, y: 4, z: 0 },
    { x: 100, y: 4, z: 0 },
  ]

  it('reads the tip of each end and the way the line runs into its shape', () => {
    const target = endOfLine(east, 'target')!
    expect(target.tip).toEqual({ x: 100, y: 4, z: 0 })
    expect(target.into).toEqual({ x: 1, z: 0 })
    const source = endOfLine(east, 'source')!
    expect(source.tip).toEqual({ x: 0, y: 4, z: 0 })
    expect(source.into).toEqual({ x: -1, z: 0 })
  })

  it('beside the end and never on the line: back from the tip and above a line that runs across the screen', () => {
    // As it is seen: pixels, y down. A line that runs to the right into its shape at (300, 200).
    const [first, second] = markPlaces({ x: 300, y: 200 }, { x: 1, y: 0 })
    expect(first).toEqual({ x: 300 - MARK_BACK_PX, y: 200 - MARK_SIDE_PX })
    // The other side, for when a text stands on the first.
    expect(second).toEqual({ x: 300 - MARK_BACK_PX, y: 200 + MARK_SIDE_PX })
    // The same side whichever way the line runs.
    expect(markPlaces({ x: 300, y: 200 }, { x: -1, y: 0 })[0]).toEqual({ x: 300 + MARK_BACK_PX, y: 200 - MARK_SIDE_PX })
    // The plate's near edge is clear of the line by more than half the widest line a connector is drawn with.
    expect(MARK_SIDE_PX - MARK_PX / 2).toBeGreaterThanOrEqual(6)
  })

  it('left of a line that runs up or down the screen, whichever way it runs', () => {
    expect(markPlaces({ x: 300, y: 200 }, { x: 0, y: 1 })[0]).toEqual({ x: 300 - MARK_SIDE_PX, y: 200 - MARK_BACK_PX })
    expect(markPlaces({ x: 300, y: 200 }, { x: 0, y: -1 })[0]).toEqual({ x: 300 - MARK_SIDE_PX, y: 200 + MARK_BACK_PX })
    // A slanted line (the 3D view): still off the line by the same number of pixels, on its upper side.
    const slant = { x: Math.SQRT1_2, y: Math.SQRT1_2 }
    const [upper] = markPlaces({ x: 0, y: 0 }, slant)
    expect(upper.y).toBeLessThan(-MARK_BACK_PX * Math.SQRT1_2)
    const off = Math.abs(upper.x * slant.y - upper.y * slant.x)
    expect(off).toBeCloseTo(MARK_SIDE_PX, 9)
  })

  it('reads the way the line runs from its last stretch, and stands by a line that only rises', () => {
    const bent = [
      { x: 0, y: 0, z: 0 },
      { x: 50, y: 0, z: 0 },
      { x: 50, y: 0, z: 40 },
      { x: 50, y: 0, z: 40 },
    ]
    expect(endOfLine(bent, 'target')!.into).toEqual({ x: 0, z: 1 })
    expect(endOfLine([{ x: 5, y: 0, z: 5 }], 'target')).toBeNull()
    const rising = [
      { x: 5, y: 0, z: 5 },
      { x: 5, y: 120, z: 5 },
    ]
    expect(endOfLine(rising, 'target')).toEqual({ tip: { x: 5, y: 120, z: 5 }, into: { x: 0, z: 1 } })
  })
})

describe('where a mark stands when a text of the stage is on both places at its end', () => {
  it('pair by pair further back along the line, a plate’s side each time, the side of choice first', () => {
    expect([MARK_STEP_PX, MARK_STEPS_BACK]).toEqual([14, 4])
    // Observe, the flat view: the connector leaves CI pipeline northward, 251 px long; the line runs down into the shape.
    const line = [
      { x: 655, y: 308 },
      { x: 655, y: 57 },
    ]
    expect(markPlacesBack(line, 251)).toEqual([
      { x: 642, y: 284 },
      { x: 668, y: 284 },
      { x: 642, y: 270 },
      { x: 668, y: 270 },
      { x: 642, y: 256 },
      { x: 668, y: 256 },
      { x: 642, y: 242 },
      { x: 668, y: 242 },
    ])
    // The readable name of the shape stands on the end (46 x 16 px, as it was measured): both places at
    // the end and the first pair further back lie under it, the second pair is clear of it.
    const name = { x: 632, y: 289, width: 46, height: 16 }
    const under = (p: { x: number; y: number }): boolean => p.x + MARK_PX / 2 > name.x && p.x - MARK_PX / 2 < name.x + name.width && p.y + MARK_PX / 2 > name.y && p.y - MARK_PX / 2 < name.y + name.height
    expect(markPlaces(line[0], { x: 0, y: 1 }).map(under)).toEqual([true, true])
    expect(markPlacesBack(line, 251).map(under)).toEqual([true, true, false, false, false, false, false, false])
  })

  it('goes round a bend of the line as it is seen', () => {
    // 20 px up from the tip, then to the right: 24 px back is 4 px along the second stretch, above it first.
    const line = [
      { x: 100, y: 100 },
      { x: 100, y: 80 },
      { x: 200, y: 80 },
    ]
    expect(markPlacesBack(line, 120).slice(0, 2)).toEqual([
      { x: 104, y: 67 },
      { x: 104, y: 93 },
    ])
  })

  it('a place round a bend that lies on the end’s own shape, or on the next stretch of the line, is known', () => {
    // Observe, as the app draws it: the connector leaves CI pipeline northward for 7 px and turns east.
    const line = [
      { x: 655, y: 308 },
      { x: 655, y: 301 },
      { x: 760, y: 301 },
      { x: 760, y: 120 },
    ]
    const shape = { x: 642, y: 308, width: 26, height: 20 }
    const name = { x: 632, y: 289, width: 46, height: 16 }
    const underName = (p: { x: number; y: number }): boolean => p.x + MARK_PX / 2 > name.x && p.x - MARK_PX / 2 < name.x + name.width && p.y + MARK_PX / 2 > name.y && p.y - MARK_PX / 2 < name.y + name.height
    const places = markPlacesBack(line, 293)
    // 24 px back is 17 px along the second stretch: above it (under the name), then below it (on the shape).
    expect(places.slice(0, 2)).toEqual([
      { x: 672, y: 288 },
      { x: 672, y: 314 },
    ])
    expect([underName(places[0]), markOnBox(shape, places[0])]).toEqual([true, false])
    expect([underName(places[1]), markOnBox(shape, places[1])]).toEqual([false, true])
    // The next pair: above the line it is clear of the name, of the shape and of the line.
    expect(places[2]).toEqual({ x: 686, y: 288 })
    expect([underName(places[2]), markOnBox(shape, places[2]), markOnLine(line, places[2])]).toEqual([false, false, false])
    expect(places.find((place) => !underName(place) && !markOnBox(shape, place) && !markOnLine(line, place))).toEqual({ x: 686, y: 288 })
    // A plate keeps two pixels of air from its shape, and its own stretch of the line is clear of it.
    expect(MARK_AIR_PX).toBe(2)
    expect(markOnBox(shape, { x: 677, y: 318 })).toBe(false)
    expect(markOnBox(shape, { x: 676, y: 318 })).toBe(true)
    expect(markOnLine(line, { x: 700, y: 288 })).toBe(false)
    // Beside the first stretch, 13 px east of it and under the second: on the line.
    expect(markOnLine(line, { x: 668, y: 305 })).toBe(true)
  })

  it('never passes the middle of its connector: beyond it the plate would read as the other end’s', () => {
    const line = [
      { x: 0, y: 0 },
      { x: -100, y: 0 },
    ]
    // 24 px back and half a plate is 31 px: more than half of 60 px, within half of 62 px.
    expect(markPlacesBack(line, 60)).toEqual([])
    expect(markPlacesBack(line, 62)).toHaveLength(2)
    expect(markPlacesBack(line, 90)).toHaveLength(4)
    expect(markPlacesBack([], 300)).toEqual([])
  })
})

describe('where a mark stands beside an end whose line turns just before it, or that other ends share', () => {
  const room = (over: Partial<MarkRoom> = {}): MarkRoom => ({ drawn: [], underText: () => false, inTheWay: () => false, ...over })
  /** A mark as the stage notes it once drawn: its plate here, its end running to the right into its shape at `tip`. */
  const drawnAt = (key: string, words: string, place: { x: number; y: number }, tip: { x: number; y: number }): SeenMark => ({ key, words, x: place.x, y: place.y, tipX: tip.x, tipY: tip.y, backX: tip.x - END_REACH_PX, backY: tip.y })

  // "AI software factory" as it opens (26.3 %), as it was measured: Planning > Infra agent runs
  // along the top of a zone and turns down into its shape 8 px before its end, at (692, 191.3).
  const turns = [
    { x: 692, y: 191.3 },
    { x: 692, y: 183.1 },
    { x: 471.3, y: 183.1 },
  ]
  const down = { x: 0, y: 1 }

  it('stands off its own line: where the line turns a few pixels before its end, on the other side', () => {
    const [first, second] = markPlaces(turns[0], down)
    // The side of choice is where the mark stood: 1.8 px from its own line, the line through the plate.
    expect(first).toEqual({ x: 679, y: 181.3 })
    expect(distanceToSegment(first.x, first.y, turns[1].x, turns[1].y, turns[2].x, turns[2].y)).toBeCloseTo(1.8, 6)
    expect([markOnLine(turns, first), markOnLine(turns, second)]).toEqual([true, false])
    expect(placeOfMark(turns, 228.9, down, 'Goes in at Trigger, inside Infra agent.', false, room())).toEqual({ x: 705, y: 181.3 })
    // A line that turns the other way, or runs straight into its shape, keeps the side of choice to the pixel.
    const away = [turns[0], turns[1], { x: 900, y: 183.1 }]
    expect(placeOfMark(away, 216.2, down, 'w', false, room())).toEqual(first)
    const straight = [turns[0], { x: 692, y: 20 }]
    expect(placeOfMark(straight, 171.3, down, 'w', false, room())).toEqual(first)
  })

  it('with a text on the other side as well it steps back along the line, and is on the line nowhere', () => {
    // Everything east of the last stretch is under a text: 24 px back is 15.8 px along the stretch before, above it.
    const east = (place: { x: number; y: number }): boolean => place.x + MARK_PX / 2 > 692
    const place = placeOfMark(turns, 228.9, down, 'w', false, room({ underText: east }))!
    expect(place.x).toBeCloseTo(676.2, 6)
    expect(place.y).toBeCloseTo(170.1, 6)
    expect(markOnLine(turns, place)).toBe(false)
    // A place further back that is on a shape or on another connector of its shape is passed over.
    const next = placeOfMark(turns, 228.9, down, 'w', false, room({ underText: east, inTheWay: (at) => at.y < 183.1 && at.x > 670 }))!
    expect(next.x).toBeCloseTo(676.2, 6)
    expect(next.y).toBeCloseTo(196.1, 6)
  })

  it('where no place is clear it is left out at rest; in hand it is drawn, off its own line where it can be', () => {
    const texts = room({ underText: () => true })
    expect(placeOfMark(turns, 228.9, down, 'w', false, texts)).toBeNull()
    // Not the side of choice, which is on the line.
    expect(placeOfMark(turns, 228.9, down, 'w', true, texts)).toEqual({ x: 705, y: 181.3 })
    const straight = [turns[0], { x: 692, y: 20 }]
    expect(placeOfMark(straight, 171.3, down, 'w', true, texts)).toEqual({ x: 679, y: 181.3 })
    expect(placeOfMark([], 0, down, 'w', true, room())).toBeNull()
  })

  // Build as it opens: the three connectors that bring failed work to the Coding agent meet it at one point.
  const tip = { x: 552.3, y: 205.8 }
  const shared = [tip, { x: 300, y: 205.8 }]
  const right = { x: 1, y: 0 }
  const SENTENCES = ['Goes in at Trigger, inside Coding agent.', 'Goes in at Guardrail, inside Coding agent.', 'Goes in at Agent loop, inside Coding agent.']

  it('ends that meet their shape at one point carry a plate each, and each plate says its own sentence', () => {
    const drawn: SeenMark[] = []
    for (const [index, words] of SENTENCES.entries()) drawn.push(drawnAt(`e${index}.target`, words, placeOfMark(shared, 252.3, right, words, false, room({ drawn }))!, tip))
    // The side of choice, the other side, then a plate's side further back on the side of choice.
    expect(drawn.map((mark) => [mark.x, mark.y])).toEqual([
      [542.3, 192.8],
      [542.3, 218.8],
      [528.3, 192.8],
    ])
    expect(drawn.map((mark) => markUnder(drawn, mark.x, mark.y))).toEqual(SENTENCES)
    // Every place of a plate says that plate's sentence and no other.
    for (const [dx, dy] of [[0, 0], [-4, -4], [4, 4], [5, -5]]) expect(markUnder(drawn, 542.3 + dx, 192.8 + dy)).toBe(SENTENCES[0])
    // The last pixels of the end are every one's: they say all three, one to a line, and all three are in hand.
    expect(markUnder(drawn, 547, 206)).toBe(SENTENCES.join('\n'))
    expect(marksUnder(drawn, 547, 206).map((mark) => mark.key)).toEqual(['e0.target', 'e1.target', 'e2.target'])
    expect(marksUnder(drawn, 542.3, 218.8).map((mark) => mark.key)).toEqual(['e1.target'])
    expect(marksUnder(drawn, 400, 400)).toEqual([])
    expect(wordsOfMarks([])).toBeNull()
  })

  it('ends that say the same sentence at the same point are one picture; in a crowded corner the later ones wait for a hand', () => {
    // Six connectors meet a wrapped shape at one point and go in at the same shape inside.
    const same: SeenMark[] = []
    for (let index = 0; index < 6; index++) same.push(drawnAt(`w${index}.target`, 'Goes in at Lead agent, inside Team.', placeOfMark(shared, 252.3, right, 'Goes in at Lead agent, inside Team.', false, room({ drawn: same }))!, tip))
    expect(new Set(same.map((mark) => `${mark.x} ${mark.y}`))).toEqual(new Set(['542.3 192.8']))
    expect(markUnder(same, 542.3, 192.8)).toBe('Goes in at Lead agent, inside Team.')
    // No room further back (shapes and lines everywhere): the third of three sentences is left out at rest, and
    // in hand it lies on the first plate, where pointing then says both.
    const drawn: SeenMark[] = []
    const crowded = (): MarkRoom => room({ drawn, inTheWay: () => true })
    for (const [index, words] of SENTENCES.slice(0, 2).entries()) drawn.push(drawnAt(`e${index}.target`, words, placeOfMark(shared, 252.3, right, words, false, crowded())!, tip))
    expect(placeOfMark(shared, 252.3, right, SENTENCES[2], false, crowded())).toBeNull()
    const third = placeOfMark(shared, 252.3, right, SENTENCES[2], true, crowded())!
    expect(third).toEqual({ x: 542.3, y: 192.8 })
    drawn.push(drawnAt('e2.target', SENTENCES[2], third, tip))
    expect(markUnder(drawn, 542.3, 192.8)).toBe(`${SENTENCES[0]}\n${SENTENCES[2]}`)
  })

  it('an end whose plate is not drawn still answers on its last pixels, and takes no room', () => {
    // Observe as it opens: none of the three has a clear place at rest. The end they share says all three.
    const hidden = SENTENCES.map((words, index): SeenMark => ({ ...drawnAt(`e${index}.target`, words, tip, tip), noPlate: true }))
    expect(markUnder(hidden, 547, 206)).toBe(SENTENCES.join('\n'))
    expect(marksUnder(hidden, 547, 206).map((mark) => mark.key)).toEqual(['e0.target', 'e1.target', 'e2.target'])
    // Where a plate would stand, and at the tip itself, there is none: nothing answers and a plate may stand there.
    expect(marksUnder(hidden, 542.3, 192.8)).toEqual([])
    expect(marksUnder(hidden, tip.x + 8, tip.y - 8)).toEqual([])
    expect(markOnMark(hidden, tip, 'another sentence')).toBe(false)
    expect(placeOfMark(shared, 252.3, right, SENTENCES[0], false, room({ drawn: hidden }))).toEqual({ x: 542.3, y: 192.8 })
  })

  it('what came into hand under the pointer stays in hand until the pointer is on no mark', () => {
    const one = drawnAt('e0.target', SENTENCES[0], { x: 542.3, y: 192.8 }, tip)
    const two = drawnAt('e1.target', SENTENCES[1], { x: 542.3, y: 218.8 }, tip)
    expect(heldMarks(NO_MARKS, [])).toBe(NO_MARKS)
    // On the end the two share: both are in hand, so both are drawn.
    const both = heldMarks(NO_MARKS, [one, two])
    expect([...both]).toEqual(['e0.target', 'e1.target'])
    // From there onto one plate: the other stays in hand (its plate keeps its place), and nothing changed.
    expect(heldMarks(both, [two])).toBe(both)
    expect([...heldMarks(heldMarks(NO_MARKS, [one]), [two])]).toEqual(['e0.target', 'e1.target'])
    // Off every mark: none is in hand, and a mark that shows only in hand goes.
    expect(heldMarks(both, [])).toBe(NO_MARKS)
    expect(heldMarks(both, []).size).toBe(0)
  })

  it('two plates never share a pixel, also where their ends are a few pixels apart', () => {
    const other = [drawnAt('a.target', 'A', { x: 100, y: 100 }, { x: 113, y: 110 })]
    // 4 px apart, the same words (seen with every end of "AI software factory" said): not one picture.
    expect(markOnMark(other, { x: 104, y: 100.3 }, 'A')).toBe(true)
    expect(markOnMark(other, { x: 100, y: 100 }, 'A')).toBe(false)
    expect(markOnMark(other, { x: 100, y: 100 }, 'B')).toBe(true)
    // A plate's side apart they touch and share nothing.
    expect(markOnMark(other, { x: 114, y: 100 }, 'B')).toBe(false)
    expect(markOnMark(other, { x: 113, y: 100 }, 'B')).toBe(true)
    expect(markOnMark(other, { x: 100, y: 86 }, 'B')).toBe(false)
    expect(markOnMark([], { x: 100, y: 100 }, 'B')).toBe(false)
    // The plate of an end 4 px along its shape from that end goes to its other side, whatever it says.
    const beside = [
      { x: 117, y: 110 },
      { x: 117, y: 0 },
    ]
    expect(placeOfMark(beside, 110, { x: 0, y: 1 }, 'A', false, room())).toEqual({ x: 104, y: 100 })
    expect(placeOfMark(beside, 110, { x: 0, y: 1 }, 'A', false, room({ drawn: other }))).toEqual({ x: 130, y: 100 })
  })
})

describe('when a mark shows, and what the pointer is on', () => {
  it('the numbers that were pinned with the chip’s glyph: 14 px, 10 back from the tip, 13 off the line', () => {
    expect([MARK_PX, MARK_BACK_PX, MARK_SIDE_PX, SHORT_PX, END_REACH_PX]).toEqual([14, 10, 13, 40, 14])
  })

  it('on a connector shorter than 40 px only while it or its shape is in hand', () => {
    expect(SHORT_PX).toBe(40)
    expect(markShows(39.9, false)).toBe(false)
    expect(markShows(39.9, true)).toBe(true)
    expect(markShows(40, false)).toBe(true)
  })

  it('the plate, or the last 14 px of the end', () => {
    expect(END_REACH_PX).toBe(14)
    const seen: SeenMark[] = [{ key: 'e.target', words: 'Goes in at Lint, inside CI pipeline.', x: 90, y: 87, tipX: 100, tipY: 100, backX: 86, backY: 100 }]
    expect(markUnder(seen, 90, 87)).toBe('Goes in at Lint, inside CI pipeline.')
    expect(markUnder(seen, 98, 94)).toBe('Goes in at Lint, inside CI pipeline.')
    expect(markUnder(seen, 93, 101)).toBe('Goes in at Lint, inside CI pipeline.')
    // Further back along the line than its last 14 px, and well beside it: nothing.
    expect(markUnder(seen, 70, 100)).toBeNull()
    expect(markUnder(seen, 93, 112)).toBeNull()
    expect(markUnder([], 90, 87)).toBeNull()
  })
})
