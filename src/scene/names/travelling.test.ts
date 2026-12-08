import { afterEach, describe, expect, it } from 'vitest'
import { nodeBaseY } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { loadSample } from '../../samples/index'
import { layerChanges } from '../layerMotion/changes'
import { beginLayerMotion, layerMotionFrame, resetLayerMotion, TRAVEL_MS } from '../layerMotion/motion'
import drawing from './ShapeNames.tsx?raw'
import { drawnBaseY } from './travelling'

/*
 * The readable name of a shape that travels to another layer goes with its body. The
 * document has the shape on its new layer at once; for a third of a second the body is drawn on its way there
 * (`scene/layerMotion`), and the name stood at the end place before it. The height the names read is held here
 * by its own function; the drawing, which needs a graphics context, by its text.
 */

/** The reference drawing as an act found it and as it left it: one shape of the lowest layer sent to the layer above. */
function sentUp(): { before: ArchDocument; after: ArchDocument; shape: NodeItem } {
  const before = loadSample('agent-platform-2027')
  if (!before) throw new Error('the reference drawing is not among the samples')
  const [from, to] = before.layers
  const was = Object.values(before.nodes).find((node) => node.layerId === from.id && node.kind !== 'zone')
  if (!was) throw new Error('the lowest layer of the reference has no shape')
  const shape = { ...was, layerId: to.id }
  return { before, after: { ...before, nodes: { ...before.nodes, [shape.id]: shape } }, shape }
}

/** The act is told at `now` and the stage draws its first frame of it in the same moment: there the course's time begins. */
function travel(before: ArchDocument, after: ArchDocument, now: number): void {
  beginLayerMotion(layerChanges(before, after), now)
  layerMotionFrame(now)
}

describe('the height a readable name is laid out and pinned at', () => {
  afterEach(() => resetLayerMotion())

  it('is where the document has the shape, for a shape at rest', () => {
    const { before, after, shape } = sentUp()
    expect(drawnBaseY(after, shape, 1000)).toBe(nodeBaseY(after, shape))
    expect(drawnBaseY(before, before.nodes[shape.id], 1000)).toBe(nodeBaseY(before, before.nodes[shape.id]))
  })

  it('is where the body is drawn while the shape is on its way: the place it left first, the end place when it has landed', () => {
    const { before, after, shape } = sentUp()
    const left = nodeBaseY(before, before.nodes[shape.id])
    const lands = nodeBaseY(after, shape)
    expect(lands).toBeGreaterThan(left)
    travel(before, after, 1000)
    expect(drawnBaseY(after, shape, 1000)).toBe(left)
    expect(drawnBaseY(after, shape, 1000 + TRAVEL_MS / 2)).toBeCloseTo((left + lands) / 2, 6)
    expect(drawnBaseY(after, shape, 1000 + TRAVEL_MS)).toBe(lands)
  })

  it('never runs ahead of the body nor past its end place', () => {
    const { before, after, shape } = sentUp()
    const left = nodeBaseY(before, before.nodes[shape.id])
    const lands = nodeBaseY(after, shape)
    travel(before, after, 1000)
    let last = left
    for (let passed = 0; passed <= TRAVEL_MS + 32; passed += 8) {
      const height = drawnBaseY(after, shape, 1000 + passed)
      expect(height).toBeGreaterThanOrEqual(last)
      expect(height).toBeLessThanOrEqual(lands)
      last = height
    }
    expect(last).toBe(lands)
  })

  it('leaves every other shape where the document has it', () => {
    const { before, after, shape } = sentUp()
    travel(before, after, 1000)
    for (const node of Object.values(after.nodes)) {
      if (node.id !== shape.id) expect(drawnBaseY(after, node, 1000 + TRAVEL_MS / 2)).toBe(nodeBaseY(after, node))
    }
  })
})

describe('the drawing reads that height wherever it asks how high a shape stands, each reading held by its text', () => {
  it('lays a name out by it: the shape as it is seen, where its name lies and where its plate is pinned', () => {
    expect(drawing).toMatch(/\n      const base = drawnBaseY\(doc, node, wallAt\.current\)\n      bases\.set\(id, base\)\n/)
  })

  it('pins the plate of a name at it', () => {
    expect(drawing).toMatch(/\n      uniforms\.anchor\.value\.set\(node\.position\.x, drawnBaseY\(doc, node, wallAt\.current\), node\.position\.z\)\n/)
  })

  it('asks the document alone nowhere: no reading is left that would stand at the end place before the body', () => {
    expect(drawing.match(/drawnBaseY\(/g)).toHaveLength(2)
    expect(drawing).not.toMatch(/nodeBaseY/)
  })

  it('reads the wall’s clock once for a drawing, in the frame callback: the plate and both layouts ask of one moment', () => {
    expect(drawing).toMatch(/\n    motion\.current\.tick \+= motion\.current\.last\n(?: *\/\/[^\n]*\n)+    wallAt\.current = wallClock\(\)\n/)
    expect(drawing.match(/wallClock\(\)/g)).toHaveLength(1)
  })
})
