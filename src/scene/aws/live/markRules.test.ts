import { describe, expect, it } from 'vitest'
import { drawing, id } from '../../../aws/testkit'
import { nodeTopY } from '../../../model/geometry'
import { getRoutes } from '../../../geometry/routing'
import { loadSample } from '../../../samples'
import { CABLE_STRANDS, cableDrawing } from '../../../testing/cableDrawing'
import { DASH, dashCentres, FAILED_INK, LIT_INK, markedShapes, PLATE, plateAt, plateEnds, plateInk, plateMoves, plateScale, plateWidth, ringOf, roomScale, undrawnEnds } from './markRules'

describe('the marks of a live event from AWS', () => {
  const doc = drawing({ agent: null, api: null })
  const agent = doc.nodes[id('agent')]
  const api = doc.nodes[id('api')]

  it('gives a plate room for its words', () => {
    expect(plateWidth(40)).toBe(40 + 2 * PLATE.pad)
  })

  it('sizes a plate for a room: larger in a larger window, and larger still while presenting', () => {
    expect([600, 720, 900, 1080, 1440].map((high) => roomScale(high, false))).toEqual([0.875, 0.875, 0.9375, 1, 1])
    expect(roomScale(720, true)).toBeCloseTo(0.875 * 1.3)
    expect(roomScale(1080, true)).toBeCloseTo(1.3)
  })

  it('draws a plate at the size of the room on a drawing that fills the stage and smaller on a small one, never under letters of 16 px', () => {
    expect([1, 0.4].map((pixels) => plateScale(pixels, 1))).toEqual([1, 1])
    expect(plateScale(0.36, 1)).toBeCloseTo(0.9)
    expect(plateScale(0.16, 1)).toBeCloseTo(2 / 3)
    expect(plateScale(1, 1.3)).toBe(1.3)
    expect(PLATE.font * plateScale(0, 0.875)).toBeCloseTo(16)
  })

  it('finds a free place at every place of the stage, whatever fractions of a pixel the plates stand at', () => {
    const places = Array.from({ length: 60 }, (_, index) => index * 7.37 + 0.1)
    const moves = places.map((y) => plateMoves([{ x: 0, y: y + 3, width: 60, height: 29 }, { x: 10, y, width: 80, height: 29 }])[0])
    expect(moves.filter((move) => !Number.isFinite(move))).toEqual([])
    expect(moves.every((move) => Math.abs(move + 3) >= 33 - 0.001)).toBe(true)
  })

  it('moves a plate off the shapes of its own connector where it would lie on them, and leaves one that is clear of them', () => {
    const clearOf = [{ x: -40, y: 0, width: 45, height: 45 }, { x: 40, y: 0, width: 45, height: 45 }]
    expect(plateMoves([{ x: 0, y: 0, width: 150, height: 40, clearOf }])).toEqual([46.5])
    expect(plateMoves([{ x: 0, y: 0, width: 20, height: 40, clearOf }])).toEqual([0])
    // Up, though down is nearer: the names of the two shapes stand under them.
    expect(plateMoves([{ x: 0, y: -10, width: 150, height: 40, clearOf }])).toEqual([56.5])
  })

  it('names the shapes at which a mark of a play stands, whose signs rest meanwhile', () => {
    const example = loadSample('agentcore-on-aws')!
    const edge = Object.values(example.edges).find((one) => one.source.nodeId === 'n_gateway' && one.target.nodeId === 'n_tool')!
    expect([...markedShapes(example, { plates: [{ connector: edge.id }], rings: [], undrawn: [] })].sort()).toEqual(['n_gateway', 'n_tool'])
    expect([...markedShapes(example, { plates: [{ connector: 'gone' }], rings: [{ shape: 'n_runtime' }], undrawn: [{ from: 'a', target: 'b' }] })].sort()).toEqual(['a', 'b', 'n_runtime'])
    expect(plateEnds(example, edge.id).map((end) => end.half)).toEqual(['n_gateway', 'n_tool'].map((shape) => Math.max(example.nodes[shape].size.width, example.nodes[shape].size.depth) / 2))
    expect(plateEnds(example, 'gone')).toEqual([])
  })

  it('leaves plates that are clear of each other where they stand', () => {
    expect(plateMoves([{ x: 0, y: 0, width: 60, height: 30 }, { x: 70, y: 0, width: 60, height: 30 }, { x: 0, y: 40, width: 60, height: 30 }])).toEqual([0, 0, 0])
  })

  it('moves an older plate the nearer way, just clear of the newer one that would lie on it', () => {
    expect(plateMoves([{ x: 0, y: 5, width: 60, height: 30 }, { x: 20, y: 0, width: 80, height: 30 }])).toEqual([29, 0])
    expect(plateMoves([{ x: 0, y: -5, width: 60, height: 30 }, { x: 20, y: 0, width: 80, height: 30 }])).toEqual([-29, 0])
  })

  it('leaves no two of four plates of one small place on each other', () => {
    const boxes = [{ x: 0, y: 0, width: 60, height: 20 }, { x: 10, y: 6, width: 90, height: 20 }, { x: -5, y: -4, width: 50, height: 20 }, { x: 4, y: 2, width: 90, height: 20 }]
    const stand = plateMoves(boxes).map((move, index) => boxes[index].y + move)
    expect(stand[3]).toBe(2)
    const gaps = stand.flatMap((y, index) => stand.slice(index + 1).map((other) => Math.abs(other - y)))
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(24)
  })

  it('paints a failed hop red, and another in a pair that is read on a light and on a dark background', () => {
    expect(plateInk(true).fill).not.toBe(plateInk(false).fill)
    expect(plateInk(false)).toEqual({ fill: '#101826', rim: '#e6edf7', words: '#ffffff' })
    expect(FAILED_INK).not.toBe(LIT_INK)
  })

  it('lays the red ring flat on the shape\'s top, clear of all its corners', () => {
    const ring = ringOf(doc, agent)
    expect(ring.at).toMatchObject({ x: agent.position.x, z: agent.position.z })
    expect(ring.at.y).toBeGreaterThan(nodeTopY(doc, agent))
    expect(ring.inner).toBeGreaterThan(Math.hypot(agent.size.width, agent.size.depth) / 2)
    expect(ring.outer).toBeGreaterThan(ring.inner)
    // Open to the south from the shape's south edge on: the name under the shape is read.
    expect(ring.outer * Math.cos(ring.open / 2)).toBeCloseTo(agent.size.depth / 2)
  })

  it('stands a plate at the middle of its connector, on a strand of a bundle where the text of the strand stands, and nowhere for a connector that is gone', () => {
    const bundled = cableDrawing(true)
    const routes = getRoutes(bundled)
    for (const edge of ['unlike', 'square']) expect(plateAt(bundled, edge)).toEqual(routes.get(edge)!.pointAt(0.5))
    const plates = CABLE_STRANDS.map((strand) => plateAt(bundled, strand))
    expect(plates).toEqual(CABLE_STRANDS.map((strand) => routes.get(strand)!.labelAt))
    expect(new Set(plates.map((at) => `${at!.x} ${at!.z}`)).size).toBe(CABLE_STRANDS.length)
    const alone = cableDrawing(false)
    for (const strand of CABLE_STRANDS) expect(plateAt(alone, strand)).toEqual(getRoutes(alone).get(strand)!.pointAt(0.5))
    expect(plateAt(bundled, 'gone')).toBeUndefined()
  })

  it('draws an undrawn hop from over the one shape to over the other, and nothing for a shape that is not in the open diagram', () => {
    const ends = undrawnEnds(doc, agent.id, api.id)
    expect(ends?.map((end) => [end.x, end.z])).toEqual([
      [agent.position.x, agent.position.z],
      [api.position.x, api.position.z],
    ])
    expect(undrawnEnds(doc, agent.id, 'gone')).toBeNull()
  })

  it('lays the dashes of an undrawn hop evenly between its ends, as wide as a connector, and one dash for the shortest hop', () => {
    const centres = dashCentres([{ x: 0, y: 5, z: 0 }, { x: 280, y: 5, z: 0 }])
    expect(centres).toHaveLength(10)
    expect(centres[0]).toEqual({ x: 14, y: 5, z: 0 })
    expect(centres.at(-1)).toEqual({ x: 266, y: 5, z: 0 })
    expect(dashCentres([{ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }])).toEqual([{ x: 2, y: 0, z: 0 }])
    expect(DASH.wide).toBeGreaterThanOrEqual(4)
  })
})
