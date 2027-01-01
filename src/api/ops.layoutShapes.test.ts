import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { zoneOfNode } from '../model/factory'
import type { ArchDocument, ID } from '../model/types'
import { layeredSystem } from '../samples/layeredSystem'
import { checkDocument } from './check'
import { countCrossings } from './connectorCrossings'
import { closeBy, crossingsNow, noRoom, ROOM_WORK_AT_MOST, tooLong } from './layoutShapes'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import type { OpResult } from './ops'
import { corridor, placesOf, setDownAnywhere, wideOverSmall, yard } from './testing/yard'

const EXAMPLE = '{ "op": "layout", "shapes": ["Lint", "Unit tests"] }'
// Where a person's "Arrange the shapes" sets a selection of a, b and c of the yard.
const RIGHT = { a: '-240, 160', b: '40, 160', c: '320, 160' }
const DOWN = { a: '240, -240', b: '240, -40', c: '240, 160' }

function arranged(doc: ArchDocument, fields: Record<string, unknown>): { doc: ArchDocument; result: OpResult; warnings: string[] } {
  const { doc: after, results, warnings } = applyOps(doc, [{ op: 'layout', ...fields }])
  return { doc: after, result: results[0], warnings }
}

const refusal = (doc: ArchDocument, fields: Record<string, unknown>): string => {
  try {
    arranged(doc, fields)
  } catch (error) {
    return (error as Error).message
  }
  return 'not refused'
}

/** The yard with its zone too far from the shapes a and b for one block of them and z1. */
function farApart(): ArchDocument {
  const doc = yard()
  for (const id of ['zone', 'z1', 'z2']) doc.nodes[id].position.x += 4_000
  return doc
}

/** Everything of the drawing but these shapes and the connectors at them. */
function rest(doc: ArchDocument, but: readonly ID[]): unknown {
  const nodes = Object.values(doc.nodes).filter((node) => !but.includes(node.id))
  const edges = Object.values(doc.edges).filter((edge) => !but.includes(edge.source.nodeId) && !but.includes(edge.target.nodeId))
  return { nodes, edges, layers: doc.layers }
}

describe('layout with shapes: only the shapes named are arranged, among themselves', () => {
  it('a, b and c, by id or label and in any order, stand where a person’s selection of them stands, clear of the locked shape', () => {
    const doc = yard()
    const before = structuredClone(doc)
    const { doc: after, result } = arranged(doc, { shapes: ['C', 'b', 'A'] })
    expect(placesOf(after.nodes, ['a', 'b', 'c'])).toEqual(RIGHT)
    expect(result).toMatchObject({ op: 'layout', ids: ['a', 'b', 'c'], layers: ['ground'] })
    expect(placesOf(arranged(doc, { shapes: ['a', 'b', 'c', 'B', 'a'] }).doc.nodes, ['a', 'b', 'c'])).toEqual(RIGHT)
    expect(doc, 'the drawing handed in is as it was').toEqual(before)
  })

  it('nobody else moves: every other shape and every zone keeps its place, its size and its turn, and their connectors everything', () => {
    const doc = yard()
    doc.nodes.e.rotation = 90
    const { doc: after } = arranged(doc, { shapes: ['a', 'b', 'c'] })
    expect(rest(after, ['a', 'b', 'c'])).toEqual(rest(doc, ['a', 'b', 'c']))
    for (const id of ['a', 'b', 'c']) expect({ ...after.nodes[id], position: null }).toEqual({ ...doc.nodes[id], position: null })
  })

  it('direction and spacing work as they do for layers', () => {
    const doc = yard()
    expect(placesOf(arranged(doc, { shapes: ['a', 'b', 'c'], direction: 'down' }).doc.nodes, ['a', 'b', 'c'])).toEqual(DOWN)
    const wide = arranged(doc, { shapes: ['a', 'b', 'c'], spacing: { rank: 300 } }).doc.nodes
    expect([wide.b.position.x - wide.a.position.x, wide.c.position.x - wide.b.position.x]).toEqual([460, 460])
  })

  it('the same operation a second time moves nothing', () => {
    const once = arranged(yard(), { shapes: ['a', 'b', 'c'] }).doc
    const twice = arranged(once, { shapes: ['a', 'b', 'c'] })
    expect(twice.result).toMatchObject({ ids: [], layers: ['ground'] })
    expect(twice.doc.nodes).toEqual(once.nodes)
  })

  it('needs no force: shapes of a drawing in which the check finds nothing are arranged, and force beside shapes changes nothing', () => {
    const doc = createDocument('Column')
    const layerId = doc.layers[0].id
    for (const [at, id] of ['a', 'b', 'c'].entries()) doc.nodes[id] = createNode({ id, layerId, x: 0, z: at * 200, label: id })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
    expect(arranged(doc, {}).result).toMatchObject({ ids: [], kept: true })
    const named = arranged(doc, { shapes: ['a', 'b', 'c'] })
    // b stands in the middle of the row already: the answer names the shapes whose place changed.
    expect(named.result.ids).toEqual(['a', 'c'])
    expect(named.result).not.toHaveProperty('kept')
    expect(named.warnings.join(' ')).not.toContain('force')
    expect(arranged(doc, { shapes: ['a', 'b', 'c'], force: true }).doc.nodes).toEqual(named.doc.nodes)
  })
})

describe('layout with shapes: what is written wrongly is refused, by one sentence that says what to send', () => {
  it('shapes that is no list, or an empty one', () => {
    const said = `ops[0] (layout): "shapes" must be a list of the shapes to arrange, two or more of them by id or label, like ${EXAMPLE}.`
    for (const shapes of ['a', [], { a: 'b' }, 7, '']) expect(refusal(yard(), { shapes })).toBe(said)
    // Nothing sent is no field at all, as for every field: every layer is arranged.
    expect(arranged(yard(), { shapes: null }).result.layers).toEqual(['ground', 'upper'])
  })

  it('shapes beside layer, whatever layer says', () => {
    const said = 'ops[0] (layout): "shapes" and "layer" both say what to arrange: give one of them ("layer" for a whole layer, "shapes" for those shapes alone).'
    for (const layer of ['ground', 'all', 'Upper', 'no layer', 7]) expect(refusal(yard(), { shapes: ['a', 'b'], layer })).toBe(said)
  })

  it('an entry that is not the id or the label of one shape of the diagram: the sentences of every list of shapes', () => {
    const doc = yard()
    expect(refusal(doc, { shapes: ['a', 7] })).toBe('ops[0] (layout): "shapes[1]" must be the id or the label of a shape, not 7.')
    expect(refusal(doc, { shapes: ['a', 'Lok'] })).toContain('"shapes[1]" "Lok" is not the id or the label of a shape in the diagram. Did you mean "LOCK" or "lock"?')
    doc.nodes.e.label = 'A'
    expect(refusal(doc, { shapes: ['b', 'A'] })).toContain('"shapes[1]" "A" is ambiguous: 2 shapes in the diagram have that label')
    expect(refusal(doc, { shapes: ['b', 'A'] })).toContain('Use the id, or give each an "id" of its own when you add it.')
  })

  it('fewer than two different shapes, zones aside', () => {
    const doc = yard()
    expect(refusal(doc, { shapes: ['a', 'A', 'a'] })).toBe(`ops[0] (layout): "shapes" names one shape, "A" (a): arranging takes two or more different shapes of the diagram, like ${EXAMPLE}.`)
    expect(refusal(doc, { shapes: ['zone', 'a'] })).toBe(`ops[0] (layout): "shapes" names one shape that is not a zone, "A" (a): arranging takes two or more different shapes of the diagram, zones aside, like ${EXAMPLE}.`)
    expect(refusal(doc, { shapes: ['Zone'] })).toBe(`ops[0] (layout): "shapes" names no shape that is not a zone: arranging takes two or more different shapes of the diagram, zones aside, like ${EXAMPLE}.`)
  })
})

describe('layout with shapes: what the drawing does not allow moves nothing or less, and a warning says why', () => {
  it('a zone in the list is left out and named, and the shapes are arranged', () => {
    const { doc, result, warnings } = arranged(yard(), { shapes: ['zone', 'a', 'b', 'c'] })
    expect(placesOf(doc.nodes, ['a', 'b', 'c', 'zone'])).toEqual({ ...RIGHT, zone: '900, 0' })
    expect(result.ids).toEqual(['a', 'b', 'c'])
    expect(warnings).toContain('ops[0] (layout): left 1 zone of "shapes" out ("Zone" (zone)): arranging shapes moves and resizes no zone.')
  })

  it('a locked shape in the list stays to the unit and is named as every layout names one; the others are arranged clear of it', () => {
    const { doc, result, warnings } = arranged(yard(), { shapes: ['a', 'b', 'c', 'lock'] })
    expect(placesOf(doc.nodes, ['a', 'b', 'c', 'lock'])).toEqual({ ...RIGHT, lock: '20, 40' })
    expect(result.ids).toEqual(['a', 'b', 'c'])
    expect(warnings).toContain('ops[0] (layout): left 1 locked shape where it is (lock).')
  })

  it('fewer than two of the shapes can move: nothing moves, and one sentence says that one shape alone is not arranged', () => {
    const doc = yard()
    const one = arranged(doc, { shapes: ['a', 'lock'] })
    expect(one.result).toMatchObject({ ids: [], layers: ['ground'] })
    expect(one.doc.nodes).toEqual(doc.nodes)
    expect(one.warnings).toContain('ops[0] (layout): moved nothing: only "A" (a) is free to move, and one shape alone is not arranged.')
    doc.nodes.a.locked = true
    expect(arranged(doc, { shapes: ['a', 'lock'] }).warnings).toContain('ops[0] (layout): moved nothing: none of the shapes named is free to move.')
  })

  it('shapes of two zones are not arranged in one block: nothing moves, and the warning says that the zones are why', () => {
    const doc = farApart()
    const { doc: after, result, warnings } = arranged(doc, { shapes: ['a', 'z1', 'b'] })
    expect(result.ids).toEqual([])
    expect(after.nodes).toEqual(doc.nodes)
    expect(after.edges).toEqual(doc.edges)
    expect(warnings).toContain(`ops[0] (layout): ${noRoom({ shapes: 3, apart: true })}`)
  })

  it('a block with no room: nothing moves, the warning is the sentence a person reads, and the batch goes on', () => {
    const doc = createDocument('Zone')
    const layerId = doc.layers[0].id
    doc.nodes.zone = createNode({ id: 'zone', layerId, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 520, depth: 140 } })
    doc.nodes.a = createNode({ id: 'a', layerId, x: -120, z: 0, label: 'a' })
    doc.nodes.b = createNode({ id: 'b', layerId, x: 120, z: 0, label: 'b' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', waypoints: [{ x: 0, z: -40 }] })
    const { doc: after, results, warnings } = applyOps(doc, [{ op: 'layout', shapes: ['a', 'b'], direction: 'down' }, { op: 'addShape', id: 'next', label: 'Next' }])
    expect(results[0]).toMatchObject({ op: 'layout', ids: [] })
    expect([after.nodes.a, after.nodes.b, after.edges.ab]).toEqual([doc.nodes.a, doc.nodes.b, doc.edges.ab])
    expect(warnings).toContain(`ops[0] (layout): ${noRoom({ shapes: 2, apart: false, enough: { width: 520, depth: 400 } })}`)
    expect(after.nodes.next.label).toBe('Next')
  })
})

describe('layout with shapes: the edge of a zone', () => {
  it('shapes of a new zone that is too small for their row stay, and the size that the warning names is enough', () => {
    const bakery = (size: object[]) =>
      applyOps(createDocument('Bakery'), [
        { op: 'addShape', kind: 'zone', label: 'Room', id: 'room', position: { x: 0, z: 0 }, size: { width: 640, depth: 300 } },
        ...['flour', 'dough', 'oven'].map((id, at) => ({ op: 'addShape', label: id, id, position: { x: at * 200 - 200, z: 0 }, size: { width: 160, depth: 80 } })),
        { op: 'connect', from: 'flour', to: 'dough' },
        { op: 'connect', from: 'dough', to: 'oven' },
        ...size,
        { op: 'layout', shapes: ['flour', 'dough', 'oven'] },
      ])
    const left = bakery([])
    const said = left.warnings.map((one) => /Make their zone (\d+) wide and (\d+) deep first/.exec(one)).find(Boolean)
    expect(left.results.at(-1)).toMatchObject({ ids: [], say: 'Left the 3 shapes where they are.' })
    expect(said).toBeTruthy()
    const { doc, results } = bakery([{ op: 'updateShape', shape: 'room', size: { width: Number(said?.[1]), depth: Number(said?.[2]) } }])
    expect(results.at(-1)).toMatchObject({ op: 'layout', say: 'Arranged 3 shapes.' })
    expect(checkDocument(doc).filter(({ message }) => message.includes('straddles'))).toEqual([])
  })
})

describe('layout with shapes: a zone that grew over other shapes', () => {
  /** A kitchen with six shapes, grown over a cellar beside it, then the kitchen's shapes arranged. `more`: operations before that. */
  function grown(more: object[] = [], direction = 'right'): { doc: ArchDocument; result: OpResult; said: string } {
    const inKitchen = ['oven', 'sink', 'board', 'stove', 'fridge', 'shelf']
    const { doc, results, warnings } = applyOps(createDocument('Kitchen'), [
      { op: 'addShape', kind: 'zone', label: 'Kitchen', id: 'kitchen', position: { x: 0, z: 0 }, size: { width: 300, depth: 200 } },
      { op: 'addShape', label: 'Cellar', id: 'cellar', position: { x: 0, z: 240 }, size: { width: 160, depth: 80 } },
      ...inKitchen.map((id) => ({ op: 'addShape', label: id, id, in: 'kitchen' })),
      ...inKitchen.slice(1).map((id, at) => ({ op: 'connect', from: inKitchen[at], to: id })),
      ...more,
      { op: 'layout', shapes: inKitchen, direction },
    ])
    return { doc, result: results.at(-1) as OpResult, said: warnings.find((one) => one.includes('There is no room')) ?? '' }
  }

  it('the refusal says first to take out what no operation put in the zone, and then how large the zone has to be', () => {
    const { result, said } = grown()
    expect(result.ids).toEqual([])
    expect(said).toMatch(/There is no room here to arrange these 6 shapes\. Take out first, with "in": null, what no operation put there: "Cellar" \(cellar\)\. Then make their zone \d+ wide and \d+ deep\.$/)
    // What it says is enough.
    const [, width, depth] = /(\d+) wide and (\d+) deep/.exec(said) ?? []
    const then = grown([{ op: 'updateShape', shape: 'cellar', in: null }, { op: 'updateShape', shape: 'kitchen', size: { width: Number(width), depth: Number(depth) } }])
    expect(then.said).toBe('')
    expect(then.result.ids).not.toEqual([])
    expect(checkDocument(then.doc).filter(({ message, shapes }) => message.includes('straddles') && shapes[0] !== 'cellar')).toEqual([])
  })

  it('a shape that an operation put in the zone is not among them', () => {
    expect(grown([{ op: 'updateShape', shape: 'cellar', in: 'kitchen' }]).said).not.toContain('Cellar')
  })
})

describe('layout with shapes: a search for room that ends at its bound of work', () => {
  it('900 wide shapes over 900 small ones that stay: nothing of the drawing changes, the warning says what to do, the answer says that the shapes were left, and the batch goes on', () => {
    const { drawing, wide } = wideOverSmall(900)
    const { doc: after, results, warnings } = applyOps(drawing, [{ op: 'layout', shapes: wide }, { op: 'addShape', id: 'next', label: 'Next' }])
    expect([results[0].say, results[0].ids]).toEqual(['Left the 900 shapes where they are.', []])
    expect(warnings[0]).toBe(`ops[0] (layout): ${tooLong(900)}`)
    expect(after.nodes.next.label).toBe('Next')
    delete after.nodes.next
    expect(JSON.stringify([after.nodes, after.edges, after.layers])).toBe(JSON.stringify([drawing.nodes, drawing.edges, drawing.layers]))
  })

  it('an operation that is no layout is carried out after the layouts of its batch used their budget of work up, where no layout follows it', () => {
    const { drawing, wide } = wideOverSmall(900)
    // Each of these layouts ends its search at its bound: together they use the budget up.
    const layouts = Array.from({ length: Math.ceil(BATCH_LAYOUT_WORK_AT_MOST / ROOM_WORK_AT_MOST) }, () => ({ op: 'layout', shapes: wide }))
    const next = { op: 'addShape', id: 'next', label: 'Next' }
    expect(applyOps(drawing, [...layouts, next]).doc.nodes.next.label).toBe('Next')
    expect(() => applyOps(drawing, [...layouts, next, { op: 'layout', shapes: wide }])).toThrow(`ops[${layouts.length + 1}] (layout): ${TOO_MUCH_ARRANGING}`)
  }, 60_000)
})

describe('layout with shapes: zones, layers, the diagram inside and the connectors', () => {
  it('shapes of a zone stay in their zone, which keeps its place and its size', () => {
    const doc = yard()
    for (const direction of ['right', 'down']) {
      const { doc: after, result } = arranged(doc, { shapes: ['z1', 'z2'], direction })
      expect(result.ids).toEqual(['z1', 'z2'])
      for (const id of result.ids ?? []) expect(zoneOfNode(after, after.nodes[id])?.id, id).toBe('zone')
      expect(after.nodes.zone).toEqual(doc.nodes.zone)
    }
  })

  it('a zone that an earlier operation of the batch laid around the shapes holds them, as one that stood there before', () => {
    const doc = createDocument('Batch')
    const layerId = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', layerId, x: -120, z: 0, label: 'a' })
    doc.nodes.b = createNode({ id: 'b', layerId, x: 120, z: 0, label: 'b' })
    // The first layout reads a drawing without a zone; the zone is laid after it, too shallow for a column of two.
    const { doc: after, results, warnings } = applyOps(doc, [
      { op: 'layout', shapes: ['a', 'b'] },
      { op: 'addShape', kind: 'zone', id: 'zone', label: 'Zone', position: { x: 0, z: 0 }, size: { width: 700, depth: 140 } },
      { op: 'layout', shapes: ['a', 'b'], direction: 'down' },
    ])
    expect(results[2]).toMatchObject({ op: 'layout', ids: [] })
    expect(warnings).toContain(`ops[2] (layout): ${noRoom({ shapes: 2, apart: false, enough: { width: 700, depth: 320 } })}`)
    for (const id of ['a', 'b']) expect(zoneOfNode(after, after.nodes[id])?.id, id).toBe('zone')
  })

  it('shapes of two layers are arranged, each layer in its band, and the answer names both layers', () => {
    const { doc, result } = arranged(yard(), { shapes: ['a', 'u1', 'u2', 'b'] })
    expect(placesOf(doc.nodes, ['a', 'b', 'u1', 'u2'])).toEqual({ a: '-100, 380', b: '180, 380', u1: '-100, 180', u2: '180, 180' })
    expect(result).toMatchObject({ ids: ['a', 'b', 'u1', 'u2'], layers: ['ground', 'upper'] })
  })

  it('a shape of a hidden or of a locked layer in the list moves, as a layout of layers moves it', () => {
    const doc = yard()
    doc.layers[1].visible = false
    doc.layers[1].locked = true
    expect(arranged(doc, { shapes: ['u1', 'u2'] }).result).toMatchObject({ ids: ['u1', 'u2'], layers: ['upper'] })
  })

  it('shapes of a diagram inside a shape are arranged there, and a shape of the root named beside "diagram" is refused as in every list', () => {
    const { doc } = applyOps(yard(), [
      { op: 'createSubDiagram', shape: 'e', name: 'Inside E' },
      { op: 'addShape', diagram: 'Inside E', id: 'p', label: 'P', position: { x: 0, z: 0 } },
      { op: 'addShape', diagram: 'Inside E', id: 'q', label: 'Q', position: { x: 0, z: 400 } },
      { op: 'addShape', diagram: 'Inside E', id: 'r', label: 'R', position: { x: 600, z: 600 } },
      { op: 'connect', diagram: 'Inside E', from: 'p', to: 'q' },
    ])
    const inside = Object.keys(doc.diagrams ?? {})[0]
    const { doc: after, result } = arranged(doc, { diagram: 'Inside E', shapes: ['P', 'q'] })
    const inner = after.diagrams![inside].nodes
    expect(result.ids).toEqual(['p', 'q'])
    expect(inner.q.position.z).toBe(inner.p.position.z)
    expect(inner.q.position.x - inner.p.position.x).toBe(280)
    expect(inner.r).toEqual(doc.diagrams![inside].nodes.r)
    expect(after.nodes).toEqual(doc.nodes)
    expect(refusal(doc, { diagram: 'Inside E', shapes: ['p', 'a'] })).toContain('"shapes[1]" "a" is not the id or the label of a shape in sub-diagram "Inside E" (g1).')
    expect(refusal(doc, { diagram: 'Inside E', shapes: ['p', 'a'] })).toContain('A shape like that exists in the root diagram: remove "diagram" from the op.')
    expect(refusal(doc, { shapes: ['a', 'p'] })).toContain(`add "diagram": "${inside}" to the op.`)
  })

  it('a connector with a moved shape at an end, also one that leaves the list, loses its bend points and starts again from automatic sides', () => {
    const doc = yard()
    const { doc: after, result } = arranged(doc, { shapes: ['a', 'b', 'c'] })
    expect([after.edges.ab.waypoints, after.edges.bc.waypoints, after.edges.ce.waypoints]).toEqual([undefined, undefined, undefined])
    // c to e leaves the list: its side n was of the old arrangement, and the answer names the connector.
    expect(doc.edges.ce.source.side).toBe('n')
    expect(after.edges.ce.source.side).toBe('auto')
    expect(result).toMatchObject({ sidesReset: ['ce'], sidesResetCount: 1 })
  })

  it('the place of a connector’s words goes with its bend points, and stays where there were none', () => {
    const doc = yard()
    for (const id of ['ab', 'bc']) Object.assign(doc.edges[id], { label: 'reads', labelAlong: 0.25 })
    const { doc: after } = arranged(doc, { shapes: ['a', 'b', 'c'] })
    expect([after.edges.ab.labelAlong, after.edges.bc.labelAlong]).toEqual([undefined, 0.25])
  })

  it('a connector between two shapes that stayed keeps its side and its bend points', () => {
    const doc = yard()
    const { doc: after } = arranged(doc, { shapes: ['a', 'b', 'c'] })
    expect(after.edges.zz).toEqual(doc.edges.zz)
    expect(after.edges.uu).toEqual(doc.edges.uu)
  })
})

describe('layout with shapes: the answer says in one sentence how many shapes were arranged, or that they were left', () => {
  it('arranged: the shapes named, each counted once and zones aside, a locked one among them', () => {
    expect(arranged(yard(), { shapes: ['a', 'b', 'c'] }).result.say).toBe('Arranged 3 shapes.')
    expect(arranged(yard(), { shapes: ['C', 'b', 'A', 'a', 'B', 'zone'] }).result.say).toBe('Arranged 3 shapes.')
    const withLocked = arranged(yard(), { shapes: ['a', 'b', 'c', 'lock'] }).result
    expect([withLocked.say, withLocked.ids]).toEqual(['Arranged 4 shapes.', ['a', 'b', 'c']])
  })

  it('arranged also where the shapes stand arranged already and nothing moves', () => {
    const once = arranged(yard(), { shapes: ['a', 'b', 'c'] }).doc
    const twice = arranged(once, { shapes: ['a', 'b', 'c'] }).result
    expect([twice.say, twice.ids]).toEqual(['Arranged 3 shapes.', []])
  })

  it('left where they are: fewer than two of them free to move, shapes of two zones, a block with no room', () => {
    const doc = yard()
    expect(arranged(doc, { shapes: ['a', 'lock'] }).result.say).toBe('Left the 2 shapes where they are.')
    expect(arranged(farApart(), { shapes: ['a', 'z1', 'b'] }).result.say).toBe('Left the 3 shapes where they are.')
    const tight = createDocument('Zone')
    const layerId = tight.layers[0].id
    tight.nodes.zone = createNode({ id: 'zone', layerId, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 520, depth: 140 } })
    tight.nodes.a = createNode({ id: 'a', layerId, x: -120, z: 0, label: 'a' })
    tight.nodes.b = createNode({ id: 'b', layerId, x: 120, z: 0, label: 'b' })
    const left = arranged(tight, { shapes: ['a', 'b'], direction: 'down' })
    expect([left.result.say, left.result.ids]).toEqual(['Left the 2 shapes where they are.', []])
    expect(left.warnings).toContain(`ops[0] (layout): ${noRoom({ shapes: 2, apart: false, enough: { width: 520, depth: 320 } })}`)
  })

  it('where the connectors cross more often than before, both numbers follow; where they do not, the count of the shapes stands alone', () => {
    const said = new Set<boolean>()
    // In the layered example every place near by costs a crossing.
    const layered = { doc: layeredSystem(), shapes: ['n_api_gateway', 'n_catalog', 'n_orders', 'n_model'] }
    for (const [at, { doc, shapes }] of [layered, ...setDownAnywhere(6)].entries()) {
      const { doc: after, result } = arranged(doc, { shapes })
      const [now, before] = [countCrossings(after), countCrossings(doc)]
      expect(result.say, `drawing ${at}`).toBe(now > before ? `Arranged ${shapes.length} shapes: ${crossingsNow(now, before)}` : `Arranged ${shapes.length} shapes.`)
      said.add(now > before)
    }
    expect([...said].sort()).toEqual([false, true])
  })

  it('where no place has room round the shapes, a warning names the two that stand closest, and stays while they do', () => {
    const doc = corridor(100, true)
    const once = arranged(doc, { shapes: ['flour', 'dough'] })
    const said = `ops[0] (layout): ${closeBy('"flour" (flour)', '"north" (north)', 10)}`
    expect(once.result.ids).toEqual(['flour', 'dough'])
    expect(once.warnings).toContain(said)
    expect(arranged(once.doc, { shapes: ['flour', 'dough'] }).warnings).toContain(said)
    expect(arranged(yard(), { shapes: ['a', 'b', 'c'] }).warnings.join(' ')).not.toContain('no room')
  })

  it('the sentence holds counts alone: no id and no label of a shape, whatever the labels are', () => {
    const doc = yard()
    doc.nodes.a.label = 'Left the 9 shapes where they are.'
    doc.nodes.b.label = '(moved 7 shapes)'
    expect(arranged(doc, { shapes: ['a', 'b', 'c'] }).result.say).toBe('Arranged 3 shapes.')
  })

  it('a layout of every layer, of one layer, and one that is left as it is say no sentence', () => {
    expect(arranged(yard(), { force: true }).result.say).toBeUndefined()
    expect(arranged(yard(), { layer: 'upper', force: true }).result.say).toBeUndefined()
    const tidy = arranged(yard(), { shapes: ['a', 'b', 'c'] }).doc
    const all = arranged(arranged(tidy, { force: true }).doc, {}).result
    expect(all.say).toBeUndefined()
  })
})
