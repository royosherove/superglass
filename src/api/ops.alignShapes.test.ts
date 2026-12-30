import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { footprintBounds } from '../model/geometry'
import { blocksOf, group } from '../model/group'
import { alignPositions, applyMoves, canChange, distributePositions, fixedBlocksStay, oneDistanceABlock, planMoves } from '../model/lineUp'
import type { AlignEdge, Axis } from '../model/lineUp'
import { phasesFixtureMoved } from '../model/phasesFixture'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { ALIGN_WAYS, applyOps } from './ops'
import type { AlignWay } from './ops'

/**
 * The operation alignShapes: where it puts shapes, what it leaves, what it answers, warns and refuses.
 */

/** Five shapes of different sizes on two layers, none in line with another: Orders, Payments, Shipping, Returns and Stock. */
function drawing(): ArchDocument {
  const doc = createDocument('Shop')
  doc.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
  doc.groundLayerId = 'low'
  const lay = (id: ID, layerId: ID, label: string, x: number, z: number, width: number, depth: number) => {
    doc.nodes[id] = { ...createNode({ id, layerId, kind: 'box', x, z, size: { width, depth } }), label }
  }
  lay('a', 'low', 'Orders', 0, 0, 120, 80)
  lay('b', 'low', 'Payments', 310, 130, 200, 100)
  lay('c', 'low', 'Shipping', 650, -75, 160, 60)
  lay('d', 'high', 'Returns', 905, 260, 140, 90)
  lay('e', 'high', 'Stock', 1500, 40, 100, 100)
  return doc
}

const ALL = ['a', 'b', 'c', 'd', 'e']

/** What each way asks of the recipe: left is the lowest x and top the lowest z, as the flat view draws them. */
const ASKS: Record<AlignWay, [Axis, AlignEdge?]> = {
  left: ['x', 'min'],
  centre: ['x', 'center'],
  right: ['x', 'max'],
  top: ['z', 'min'],
  middle: ['z', 'center'],
  bottom: ['z', 'max'],
  spreadAcross: ['x'],
  spreadDown: ['z'],
}

const places = (doc: ArchDocument): Record<ID, Vec2> => Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, node.position]))

/** The places after the commands' own calls of the recipe, in their order, on a copy of the drawing. */
function byTheRecipe(doc: ArchDocument, ids: readonly ID[], how: AlignWay): Record<ID, Vec2> {
  const copy = structuredClone(doc)
  const blocks = blocksOf(copy, ids).map((block) => block.map((id) => copy.nodes[id]))
  const [axis, edge] = ASKS[how]
  const fixed = blocks.filter((block) => !canChange(copy, block))
  const positions = edge === undefined ? distributePositions(blocks, axis) : alignPositions(blocks, axis, edge, fixed.length > 0 ? fixed : blocks)
  const moves = planMoves(copy, fixedBlocksStay(copy, positions, blocks))
  oneDistanceABlock(moves, blocks)
  applyMoves(copy, moves)
  return places(copy)
}

const align = (doc: ArchDocument, shapes: unknown, how?: unknown, more: object = {}) => applyOps(doc, [{ op: 'alignShapes', shapes, how, ...more }])

/** What a batch is refused with; nothing where it is applied. */
function refusal(doc: ArchDocument, op: object): string | undefined {
  try {
    applyOps(doc, [{ op: 'alignShapes', ...op }])
  } catch (error) {
    return (error as Error).message
  }
  return undefined
}

const said = (text: string): string => `ops[0] (alignShapes): ${text}`

describe('alignShapes puts shapes where Align and Space evenly put them', () => {
  it.each(ALIGN_WAYS)('%s: the places are those that the recipe of the commands gives on the same drawing', (how) => {
    const doc = drawing()
    const after = places(align(doc, ALL, how).doc)
    expect(after).toEqual(byTheRecipe(doc, ALL, how))
    expect(after).not.toEqual(places(doc))
  })

  it('left is the lowest x and top the lowest z; spreadAcross leaves the outer two and makes the gaps equal', () => {
    const doc = drawing()
    const lows = (drawn: ArchDocument, side: 'minX' | 'minZ') => ALL.map((id) => footprintBounds(drawn.nodes[id])[side])
    expect(new Set(lows(align(doc, ALL, 'left').doc, 'minX'))).toEqual(new Set([Math.min(...lows(doc, 'minX'))]))
    expect(new Set(lows(align(doc, ALL, 'top').doc, 'minZ'))).toEqual(new Set([Math.min(...lows(doc, 'minZ'))]))
    const spread = align(doc, ALL, 'spreadAcross').doc
    expect([spread.nodes.a.position, spread.nodes.e.position]).toEqual([doc.nodes.a.position, doc.nodes.e.position])
    const boxes = ALL.map((id) => footprintBounds(spread.nodes[id]))
    const gaps = boxes.slice(1).map((box, at) => Math.round((box.minX - boxes[at].maxX) * 1000))
    expect(new Set(gaps).size).toBe(1)
  })

  it('moves a group named whole as one, a shape of a group named in part alone, a zone with the shapes inside it, and a turned shape by its turned footprint', () => {
    const doc = drawing()
    group(doc, ['a', 'b'], 'u1')
    doc.nodes.zone = { ...createNode({ id: 'zone', layerId: 'low', kind: 'zone', x: 650, z: -75, size: { width: 400, depth: 300 } }), label: 'Dispatch' }
    doc.nodes.e.rotation = 30
    doc.nodes.e.position.z = -400
    // The whole group, the zone (Shipping stands in it) and the turned shape, which stands highest.
    const whole = align(doc, ['a', 'b', 'zone', 'e'], 'top')
    expect(places(whole.doc)).toEqual(byTheRecipe(doc, ['a', 'b', 'zone', 'e'], 'top'))
    const by = (id: ID, of: ArchDocument): number => of.nodes[id].position.z - doc.nodes[id].position.z
    expect(by('a', whole.doc)).toBe(by('b', whole.doc))
    expect(by('c', whole.doc)).toBe(by('zone', whole.doc))
    expect(by('c', whole.doc)).not.toBe(0)
    expect(whole.results[0].ids).toContain('c')
    // The sentence counts the shapes named, and after them the one that the zone carried.
    expect(whole.results[0].say).toBe('Moved 3 of the 4 shapes into line, and the 1 shape inside the zone moved with it.')
    expect(align(doc, ['a', 'c', 'zone'], 'left').results[0].say).toBe('Moved 2 of the 3 shapes into line.')
    expect(footprintBounds(whole.doc.nodes.e).minZ).toBeCloseTo(footprintBounds(whole.doc.nodes.zone).minZ, 3)
    // One shape of the group with a shape outside it: the other shape of the group stays.
    const part = align(doc, ['b', 'd'], 'bottom')
    expect(places(part.doc)).toEqual(byTheRecipe(doc, ['b', 'd'], 'bottom'))
    expect(part.doc.nodes.a.position).toEqual(doc.nodes.a.position)
    expect(part.warnings).toEqual([said('moved 1 shape without the rest of its group (b): name every shape of a group to move it as one.')])
    // The group named whole moves as one, and so does one that a zone carries whole: nothing is warned of.
    expect(whole.warnings).toEqual([])
  })

  it('warns once of every named shape that moved without the rest of its group, and of none whose group stayed together', () => {
    const doc = drawing()
    doc.nodes.d.layerId = 'low'
    doc.nodes.e.layerId = 'low'
    group(doc, ['a', 'b'], 'u1')
    group(doc, ['c', 'd', 'e'], 'u2')
    expect(align(doc, ['a', 'c', 'd'], 'top').warnings).toEqual([said('moved 2 shapes without the rest of their groups (a, d): name every shape of a group to move it as one.')])
    // A shape of a group that is the line stays with its group: nothing left it.
    expect(align(doc, ['c', 'a'], 'bottom').warnings).toEqual([said('moved 1 shape without the rest of its group (c): name every shape of a group to move it as one.')])
    expect(align(doc, ['a', 'b', 'c', 'd', 'e'], 'top').warnings).toEqual([])
  })

  it('works in the diagram inside a shape, by "diagram"', () => {
    const doc = applyOps(drawing(), [
      { op: 'createSubDiagram', shape: 'a', name: 'Inside' },
      { op: 'addShape', id: 'p', label: 'Plan', diagram: 'Inside', position: { x: 0, z: 0 } },
      { op: 'addShape', id: 'q', label: 'Queue', diagram: 'Inside', position: { x: 400, z: 220 } },
    ]).doc
    const { doc: after, results } = align(doc, ['Plan', 'Queue'], 'middle', { diagram: 'Inside' })
    const inside = Object.values(after.diagrams ?? {})[0]
    expect(inside.nodes.p.position.z).toBe(inside.nodes.q.position.z)
    expect(results[0]).toMatchObject({ op: 'alignShapes', say: 'Moved 2 of the 2 shapes into line.' })
    expect(places(after)).toEqual(places(doc))
  })
})

describe('alignShapes leaves a shape that may not be changed', () => {
  it('a locked shape stays and the others line up with it; one warning names it', () => {
    const doc = drawing()
    doc.nodes.b.locked = true
    const { doc: after, results, warnings } = align(doc, ['a', 'b', 'c'], 'left')
    expect(places(after)).toEqual(byTheRecipe(doc, ['a', 'b', 'c'], 'left'))
    expect(after.nodes.b.position).toEqual(doc.nodes.b.position)
    const line = footprintBounds(doc.nodes.b).minX
    expect(['a', 'c'].map((id) => footprintBounds(after.nodes[id]).minX)).toEqual([line, line])
    expect(warnings).toEqual([said('left 1 shape where it is (b): it is locked, or its layer is locked or hidden.')])
    expect(results[0]).toEqual({ op: 'alignShapes', ids: ['a', 'c'], say: 'Moved 2 of the 3 shapes into line.' })
  })

  it('shapes of a locked layer and of a hidden layer stay too, and are named together', () => {
    const doc = drawing()
    doc.layers[1].locked = true
    expect(align(doc, ALL, 'top').warnings).toEqual([said('left 2 shapes where they are (d, e): they are locked, or their layer is locked or hidden.')])
    doc.layers[1].locked = false
    doc.layers[1].visible = false
    const { doc: after, warnings } = align(doc, ALL, 'spreadDown')
    expect(warnings).toEqual([said('left 2 shapes where they are (d, e): they are locked, or their layer is locked or hidden.')])
    expect(places(after)).toEqual(byTheRecipe(doc, ALL, 'spreadDown'))
  })

  it('a group with a locked shape stays whole, and the warning says why its other shapes stay', () => {
    const doc = drawing()
    group(doc, ['a', 'b'], 'u1')
    doc.nodes.a.locked = true
    const { doc: after, warnings } = align(doc, ['a', 'b', 'c'], 'right')
    expect([after.nodes.a.position, after.nodes.b.position]).toEqual([doc.nodes.a.position, doc.nodes.b.position])
    expect(warnings).toEqual([said('left 2 shapes where they are (a, b): they are locked, their layer is locked or hidden, or their group holds such a shape.')])
  })

  it('where no named shape may be changed nothing moves, and it says so in the words of layout', () => {
    const doc = drawing()
    for (const id of ['a', 'b', 'c']) doc.nodes[id].locked = true
    const { doc: after, results, warnings } = align(doc, ['a', 'b', 'c'], 'left')
    expect(after).toEqual(applyOps(doc, []).doc)
    expect(warnings).toEqual([said('moved nothing: none of the shapes named is free to move.')])
    expect(applyOps(doc, [{ op: 'layout', shapes: ['a', 'b', 'c'] }]).warnings.map((warning) => warning.replace('(layout)', '(alignShapes)'))).toContain(warnings[0])
    expect(results[0]).toEqual({ op: 'alignShapes', ids: [], say: 'Left the 3 shapes where they are.' })
  })
})

describe('alignShapes answers the shapes that moved and one sentence', () => {
  it('counts the shapes named and those of them that moved, for a line and for even gaps', () => {
    const doc = drawing()
    expect(align(doc, ALL, 'left').results[0]).toEqual({ op: 'alignShapes', ids: ['b', 'c', 'd', 'e'], say: 'Moved 4 of the 5 shapes into line.' })
    expect(align(doc, ALL, 'spreadAcross').results[0]).toMatchObject({ say: 'Moved 3 of the 5 shapes to even gaps.' })
  })

  it('says that nothing had to move, and writes nothing then', () => {
    const lined = align(drawing(), ALL, 'left').doc
    const again = align(lined, ['Orders', 'Payments', 'Shipping', 'Returns', 'Stock'], 'left')
    expect(again.results[0]).toEqual({ op: 'alignShapes', ids: [], say: 'The 5 shapes are in line already.' })
    expect(again.doc).toEqual(applyOps(lined, []).doc)
    const spread = align(drawing(), ALL, 'spreadDown').doc
    expect(align(spread, ALL, 'spreadDown').results[0]).toEqual({ op: 'alignShapes', ids: [], say: 'The 5 shapes have even gaps already.' })
  })

  it('a label written twice and its id name one shape', () => {
    expect(align(drawing(), ['Orders', 'a', 'Orders', 'b'], 'top').results[0]).toMatchObject({ say: 'Moved 1 of the 2 shapes into line.' })
  })
})

describe('alignShapes warns once for the operation', () => {
  it('a connector of which one end moved keeps its bend points and is counted; one of which both ends made the same move takes them along', () => {
    const doc = drawing()
    group(doc, ['b', 'c'], 'u1')
    const bends = (): Vec2[] => [{ x: 150, z: 60 }]
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', waypoints: bends() })
    doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c', waypoints: bends() })
    doc.edges.ad = createEdge({ id: 'ad', source: 'a', target: 'd', waypoints: bends() })
    doc.edges.ae = createEdge({ id: 'ae', source: 'a', target: 'e' })
    // Beside what the operation says, the batch says that shapes of two layers came over one another.
    const ofTheOperation = (all: readonly string[]): string[] => all.filter((warning) => warning.startsWith('ops['))
    const { doc: after, warnings } = align(doc, ALL, 'left')
    expect(ofTheOperation(warnings)).toEqual([said('2 connectors of moved shapes keep their bend points (ab, ad): look at them in a picture, and set "waypoints" with updateConnector where a line now turns back.')])
    expect([after.edges.ab.waypoints, after.edges.ad.waypoints]).toEqual([bends(), bends()])
    const by = after.nodes.b.position.x - doc.nodes.b.position.x
    expect(after.edges.bc.waypoints).toEqual([{ x: 150 + by, z: 60 }])
    delete doc.edges.ad
    expect(ofTheOperation(align(doc, ALL, 'left').warnings)).toEqual([said('1 connector of moved shapes keeps its bend points (ab): look at it in a picture, and set "waypoints" with updateConnector where a line now turns back.')])
  })

  it('a moved shape that stands elsewhere from a later phase on gets the sentence that updateShape gives it', () => {
    const doc = phasesFixtureMoved()
    const { warnings } = align(doc, ['n_review', 'n_ticket', 'n_build'], 'bottom')
    const moved = applyOps(doc, [{ op: 'updateShape', shape: 'n_review', position: { x: 0, z: -400 } }]).warnings
    expect(moved).toHaveLength(1)
    expect(warnings.filter((warning) => warning.includes('stands in another place'))).toEqual(moved.map((warning) => warning.replace('(updateShape)', '(alignShapes)')))
  })

  it('where more than three moved shapes stand elsewhere from a later phase on, three are said and the rest are counted in one line', () => {
    const doc = phasesFixtureMoved()
    const { later } = doc.nodes.n_review
    for (let at = 0; at < 40; at++) doc.nodes[`m${at}`] = { ...createNode({ id: `m${at}`, layerId: doc.layers[0].id, x: at * 7, z: 1000 + at * 13 }), later: structuredClone(later) }
    const { warnings } = align(doc, ['n_ticket', ...Array.from({ length: 40 }, (_, at) => `m${at}`)], 'top')
    expect(warnings.filter((warning) => warning.includes('stands in another place')).length).toBe(3)
    expect(warnings[3]).toBe(said('37 more moved shapes stand in another place from a later phase on.'))
  })
})

describe('alignShapes refuses with one sentence and changes nothing', () => {
  const eight = 'left, centre, right, top, middle, bottom, spreadAcross, spreadDown'

  it('"shape" in place of "shapes", no list, or an empty one', () => {
    const must = said('"shapes" must be a list of the shapes to line up, two or more of them by id or label.')
    expect(refusal(drawing(), { shape: 'a', how: 'left' })).toBe(must)
    expect(refusal(drawing(), { how: 'left' })).toBe(must)
    expect(refusal(drawing(), { shapes: 'a', how: 'left' })).toBe(must)
    expect(refusal(drawing(), { shapes: [], how: 'left' })).toBe(must)
  })

  it('an entry that is no shape of the diagram, with its place in the list', () => {
    expect(refusal(drawing(), { shapes: ['a', 'Nowhere'], how: 'left' })).toContain('"shapes[1]" "Nowhere" is not the id or the label of a shape in the diagram.')
    expect(refusal(drawing(), { shapes: ['a', 7], how: 'left' })).toContain('"shapes[1]" must be the id or the label of a shape, not 7.')
  })

  it('"how" left out, or another word: the eight are named', () => {
    expect(refusal(drawing(), { shapes: ALL })).toBe(said(`give "how": one of ${eight}.`))
    const other = refusal(drawing(), { shapes: ALL, how: 'center' })
    for (const word of ALIGN_WAYS) expect(other).toContain(word)
    expect(refusal(drawing(), { shapes: ALL, how: 'left', axis: 'x' })).toContain('unknown field "axis"')
  })

  it('fewer shapes than the way takes', () => {
    expect(refusal(drawing(), { shapes: ['a', 'Orders'], how: 'left' })).toBe(said('"shapes" names one shape, "Orders" (a): lining up takes two or more different shapes.'))
    expect(refusal(drawing(), { shapes: ['a', 'b'], how: 'spreadDown' })).toBe(said('"shapes" names 2 shapes: spacing evenly takes three or more, since the outer two stay where they are.'))
    const doc = drawing()
    group(doc, ['a', 'b'], 'u1')
    expect(refusal(doc, { shapes: ['a', 'b'], how: 'top' })).toBe(said('the shapes named are one group, which moves as one: name a shape outside it too, or ungroup it first with ungroupShapes.'))
    expect(refusal(doc, { shapes: ['a', 'b', 'c'], how: 'spreadAcross' })).toBe(said('"shapes" names 3 shapes, which move as 2 since a group moves as one: spacing evenly takes three or more, since the outer two stay where they are.'))
  })

  it('a place that a drawing file cannot hold: a narrow shape lined up with the far side of a wide one at the edge, and a shape that a zone carries past it', () => {
    const doc = drawing()
    doc.nodes.wide = createNode({ id: 'wide', layerId: 'low', x: 999_900, z: 500, size: { width: 400, depth: 100 } })
    expect(refusal(doc, { shapes: ['a', 'wide'], how: 'right' })).toBe(said('this would set 1 shape outside what a position may be (-1000000 to 1000000), so nothing is moved.'))
    const carried = drawing()
    carried.nodes.zone = createNode({ id: 'zone', layerId: 'low', kind: 'zone', x: 999_000, z: 0, size: { width: 3000, depth: 400 } })
    carried.nodes.edge = createNode({ id: 'edge', layerId: 'low', x: 999_990, z: 0, size: { width: 10, depth: 10 } })
    carried.nodes.far = createNode({ id: 'far', layerId: 'low', x: 999_995, z: 900, size: { width: 3010, depth: 10 } })
    expect(refusal(carried, { shapes: ['zone', 'far'], how: 'right' })).toBe(said('this would set 1 shape outside what a position may be (-1000000 to 1000000), so nothing is moved.'))
  })

  it('a bend point that would travel with its two shapes past what a drawing file holds is counted with the shapes, and nothing is moved', () => {
    const doc = drawing()
    group(doc, ['a', 'b'], 'u1')
    doc.nodes.far = createNode({ id: 'far', layerId: 'low', x: 900_000, z: 500, size: { width: 100, depth: 100 } })
    doc.edges.bent = { ...createEdge({ id: 'bent', source: 'a', target: 'b' }), waypoints: [{ x: 999_000, z: 900 }, { x: 150, z: 60 }] }
    // The group goes 899,640 to the right, and so would its bend points: the shapes stay inside, the first bend point does not.
    expect(refusal(doc, { shapes: ['a', 'b', 'far'], how: 'right' })).toBe(said('this would set 1 bend point outside what a position may be (-1000000 to 1000000), so nothing is moved.'))
    doc.edges.bent.waypoints = [{ x: 999_000, z: 900 }, { x: 150_000, z: 60 }]
    expect(refusal(doc, { shapes: ['a', 'b', 'far'], how: 'right' })).toBe(said('this would set 2 bend points outside what a position may be (-1000000 to 1000000), so nothing is moved.'))
    // A bend point that stays, since one end alone moves, is not counted: the shape is lined up.
    expect(refusal(doc, { shapes: ['a', 'far'], how: 'right' })).toBeUndefined()
    const carried = drawing()
    carried.nodes.zone = createNode({ id: 'zone', layerId: 'low', kind: 'zone', x: 999_000, z: 0, size: { width: 3000, depth: 400 } })
    carried.nodes.edge = createNode({ id: 'edge', layerId: 'low', x: 999_990, z: 0, size: { width: 10, depth: 10 } })
    carried.nodes.far = createNode({ id: 'far', layerId: 'low', x: 999_995, z: 900, size: { width: 3010, depth: 10 } })
    carried.edges.bent = { ...createEdge({ id: 'bent', source: 'zone', target: 'edge' }), waypoints: [{ x: 999_995, z: 100 }] }
    expect(refusal(carried, { shapes: ['zone', 'far'], how: 'right' })).toBe(said('this would set 1 shape and 1 bend point outside what a position may be (-1000000 to 1000000), so nothing is moved.'))
  })
})

describe('what "Make the same size" is for an agent', () => {
  it('updateShape writes one "size" to several shapes, and each keeps its place', () => {
    const doc = drawing()
    const { width, depth } = doc.nodes.a.size
    const after = applyOps(doc, [{ op: 'updateShape', shapes: ['Payments', 'Shipping'], size: { width, depth } }]).doc
    expect([after.nodes.b.size, after.nodes.c.size]).toEqual([doc.nodes.a.size, doc.nodes.a.size])
    expect(places(after)).toEqual(places(doc))
  })
})
