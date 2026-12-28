import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { sheetBoxKept } from '../model/layerSheet'
import { bandsOf } from '../model/sankey'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { applyOps } from './ops'

/** WHAT AN OPERATION WRITES READS BACK THE SAME: each row an operation, what it leaves of the drawing and what it says of it. */
function batch(doc: ArchDocument, ...ops: unknown[]): { doc: ArchDocument; said: string } {
  const { doc: now, results, warnings } = applyOps(doc, ops)
  expect(readAgain(now)).toMatchObject(READ_AS_WRITTEN)
  return { doc: now, said: [...results.map((one) => one.say ?? ''), ...warnings].join('\n') }
}

/** The shape "outer", whose diagram inside leads from "first" to "last". */
const outer = (): ArchDocument =>
  batch(
    createDocument(),
    { op: 'addShape', id: 'first', label: 'First', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'last', label: 'Last', position: { x: 400, z: 0 } },
    { op: 'connect', id: 'on', from: 'first', to: 'last' },
    { op: 'wrapShapes', id: 'outer', shapes: ['first', 'last'], label: 'Outer' },
  ).doc

describe('a connector from a shape to itself, once the shape is unwrapped', () => {
  const looped = (): ArchDocument => batch(outer(), { op: 'connect', id: 'again', from: 'outer', to: 'outer', logic: 'while' }).doc

  it('says its logic no more where it joins two shapes, and the answer says so', () => {
    const { doc, said } = batch(looped(), { op: 'unwrapShape', shape: 'outer' })
    const { source, target, logic } = doc.edges.again
    expect([source.nodeId, target.nodeId, logic]).toEqual(['last', 'first', undefined])
    expect(said).toContain('again no longer says "while": it joins two shapes now ("Last" (last) and "First" (first)), and only a connector from a shape to itself says its logic.')
  })

  it('says it still where the shape held one shape', () => {
    const { doc, said } = batch(looped(), { op: 'removeShape', diagram: 'Inside Outer', shape: 'last' }, { op: 'unwrapShape', shape: 'outer' })
    expect(doc.edges.again).toMatchObject({ source: { nodeId: 'first' }, target: { nodeId: 'first' }, logic: 'while' })
    expect(said).not.toContain('no longer says')
  })
})

describe('a place at the edge of the room that a drawing has', () => {
  const EDGE = 1_000_000

  it('is where a shape is put that is placed for the caller beside shapes that stand there', () => {
    const corner = batch(createDocument(), { op: 'addShape', id: 'corner', position: { x: -EDGE, z: -EDGE }, size: { width: 400, depth: 400 } }, { op: 'addShape', id: 'far', position: { x: EDGE, z: EDGE }, size: { width: 400, depth: 400 } }).doc
    const { doc } = batch(corner, ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ op: 'addShape', id, size: { width: 40, depth: 40 } })))
    for (const { position } of Object.values(doc.nodes)) expect(Math.max(Math.abs(position.x), Math.abs(position.z))).toBeLessThanOrEqual(EDGE)
  })

  it.each([
    ['comes out of a shape', EDGE],
    ['comes out of a shape on the other side', -EDGE],
  ])('is the farthest that a shape and a bend point go that %s', (_way, x) => {
    const inside = outer()
    const { doc: held } = batch(inside, { op: 'updateShape', shape: 'outer', position: { x, z: 0 } }, { op: 'addShape', id: 'beside', position: { x: 0, z: 0 } }, { op: 'updateConnector', diagram: 'Inside Outer', connector: 'on', waypoints: [{ x: 200, z: 300 }, { x: -200, z: 300 }] })
    const { doc } = batch(held, { op: 'unwrapShape', shape: 'outer' })
    expect(Object.keys(doc.nodes).sort()).toEqual(['beside', 'first', 'last'])
    expect(doc.edges.on.waypoints).toHaveLength(2)
    expect(Math.max(...[doc.nodes.first.position.x, doc.nodes.last.position.x, ...doc.edges.on.waypoints!.map((point) => point.x)].map(Math.abs))).toBe(EDGE)
  })

  it('is the farthest that the middle of a sheet is kept, where a layer is split', () => {
    const [near, far] = [{ x: -EDGE + 300, z: 0 }, { x: -EDGE, z: 0 }]
    const { doc } = batch(createDocument(), { op: 'addShape', id: 'near', position: near }, { op: 'addShape', id: 'far', position: far }, { op: 'splitLayer', layer: createDocument().layers[0].name, shapes: ['near'] })
    expect(sheetBoxKept(doc.layers[0])?.x).toBe(-EDGE)
  })
})

describe('a band whose two ends come to one shape', () => {
  it('is a plain connector at once, the answer says so, and the Sankey keeps its other bands', () => {
    const { doc: mill } = batch(createDocument(), { op: 'setSankey', id: 'flows', links: [{ from: 'Orchard', to: 'Press', value: 9 }, { from: 'Press', to: 'Peel', value: 2 }] })
    const named = (label: string) => Object.values(mill.nodes).find((node) => node.label === label)!.id
    const band = Object.values(mill.edges).find((edge) => edge.target.nodeId === named('Peel'))!.id
    const { doc: placed } = batch(mill, { op: 'setSankey', sankey: 'flows', columns: { Peel: 3 } })
    const { doc, said } = batch(placed, { op: 'updateConnector', connector: band, to: 'Press' })
    expect(doc.edges[band].sankey).toBeUndefined()
    expect(bandsOf(doc, 'flows')).toHaveLength(1)
    expect(said).toContain(`${band} is a plain connector now and no band of a Sankey: a band joins two different shapes, and both its ends are at "Press"`)
  })
})

describe('the shape that a wrap makes', () => {
  it.each(['wrapShapes', 'updateShape'])('takes no kind "art" by %s: artwork comes through a concept', (op) => {
    const doc = batch(createDocument(), { op: 'addShape', id: 'one' }, { op: 'addShape', id: 'two' }).doc
    expect(() => applyOps(doc, [{ op, shapes: ['one', 'two'], kind: 'art' }])).toThrow('becomes artwork through its concept (the shape theme draws it), not through "kind": give "concept" instead.')
  })
})

describe('a name that is cut', () => {
  const long = 'word '.repeat(60)

  it('is no longer than a name may be on a diagram inside, and ends in a letter there and in a decision', () => {
    const { doc } = batch(createDocument(), { op: 'addShape', id: 'one', label: long }, { op: 'createSubDiagram', shape: 'one' }, { op: 'setDecision', title: 'Kept', shapes: ['one'] })
    const [{ name }] = Object.values(doc.diagrams!)
    expect(name.length).toBeLessThanOrEqual(LIMITS.name)
    expect(name).toMatch(/^Inside word .*word?$/)
    expect(JSON.stringify(doc.decisions)).not.toMatch(/ "/)
  })
})
