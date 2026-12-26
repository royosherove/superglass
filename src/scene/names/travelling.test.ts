import { Clock } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nodeBaseY } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { loadSample } from '../../samples/index'
import { layerChanges } from '../layerMotion/changes'
import { layerMotionFrameOfTheLoop, momentOf } from '../layerMotion/frameOfTheLoop'
import { beginLayerMotion, layerMotionFrame, nodeRise, resetLayerMotion, TRAVEL_MS } from '../layerMotion/motion'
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

/** From the head of one frame to the head of the next, in ms, where nothing holds the page's thread longer. */
const FRAME_MS = 1000 / 60

/**
 * A send drawn frame by frame as a loop that runs by itself draws it, by one wall's clock that is moved by hand:
 * the loop reads the clock, the sheets take their turn (there the body's moment is told), `heldFor(frame)` ms
 * pass, the names take theirs. Answers the farthest the name stood from its body, in units of the diagram.
 */
function farthestFromItsBody(heldFor: (frame: number) => number): number {
  let wall = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => wall)
  const { before, after, shape } = sentUp()
  const clock = new Clock()
  clock.start()
  const loop = { clock, frameloop: 'demand' } as const
  beginLayerMotion(layerChanges(before, after))

  let farthest = 0
  let travelled = 0
  for (let frame = 0, drawing = true; drawing; frame++) {
    wall += FRAME_MS
    drawing = layerMotionFrameOfTheLoop(loop, clock.getDelta())
    const body = nodeBaseY(after, shape) + nodeRise(shape.id)
    wall += heldFor(frame)
    farthest = Math.max(farthest, Math.abs(drawnBaseY(after, shape, momentOf(loop)) - body))
    travelled = Math.max(travelled, Math.abs(nodeRise(shape.id)))
  }
  if (travelled === 0) throw new Error('the shape was never drawn on its way')
  return farthest
}

describe('the name of a shape on its way, in a drawing of a loop that runs by itself', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    resetLayerMotion()
  })

  it.each([
    ['nothing', () => 0],
    ['6 ms in the twelfth frame', (frame: number) => (frame === 11 ? 6 : 0)],
    ['40 ms in the first frame', (frame: number) => (frame === 0 ? 40 : 0)],
    ['another while in every frame', (frame: number) => (frame * 7) % 12],
  ])("stands at its body in every frame, with %s between the sheets' turn and the names'", (_held, heldFor) => {
    expect(farthestFromItsBody(heldFor)).toBeLessThan(1e-6)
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

  it('takes the moment of the frame from the stage’s loop once for a drawing, in the frame callback: the plate and both layouts ask of one moment', () => {
    expect(drawing).toMatch(/\n    motion\.current\.tick \+= motion\.current\.last\n(?: *\/\/[^\n]*\n)+    wallAt\.current = momentOf\(frame\)\n/)
    expect(drawing.match(/momentOf\(/g)).toHaveLength(1)
    expect(drawing).not.toMatch(/wallClock/)
  })
})
