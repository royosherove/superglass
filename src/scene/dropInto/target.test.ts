import { describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { NewNodeInput } from '../../model/defaults'
import type { MoveIntoPlan } from '../../model/moveInto'
import type { ArchDocument, ID } from '../../model/types'
import type { Ray3 } from '../interaction/pick'
import { answerOf, candidateFor, TARGET_MIN_PX } from './target'
import type { Sight } from './target'

/**
 * Which shape a shape in hand is held over. Two layers, "base" and over it "upper"; every shape 120 wide and 80
 * deep. The flat view's ray is upright; the 3D view's comes down from the south, as a person looks at the stage.
 */
const SIZE = { width: 120, depth: 80, height: 40 }

function drawing(shapes: Array<Omit<NewNodeInput, 'layerId'> & { layerId?: ID }>): ArchDocument {
  const doc = createDocument('Target')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const shape of shapes) doc.nodes[shape.id!] = createNode({ size: SIZE, ...shape, layerId: shape.layerId ?? 'base' })
  return doc
}

const upright = (x: number, z: number): Ray3 => ({ origin: { x, y: 5000, z }, direction: { x: 0, y: -1, z: 0 } })

/** A ray from the south and above that arrives at this point. */
function slanted(x: number, y: number, z: number): Ray3 {
  const origin = { x, y: y + 600, z: z + 600 }
  const length = Math.hypot(600, 600)
  return { origin, direction: { x: 0, y: -600 / length, z: -600 / length } }
}

const sight = (ray: Ray3, flat: boolean, over: Partial<Sight> = {}): Sight => ({ ray, flat, shown: () => true, inert: () => false, ...over })
const over = (doc: ArchDocument, see: Sight, moving: ID[] = ['a']): ID | null => candidateFor(doc, see, moving, 'a')?.id ?? null

describe('the shape a shape in hand is held over', () => {
  it('is the shape under the pointer that the shape in hand lies on', () => {
    const doc = drawing([{ id: 'a', x: 290, z: 10 }, { id: 'b', x: 300, z: 0 }])
    expect(over(doc, sight(upright(300, 0), true))).toBe('b')
    expect(over(doc, sight(slanted(300, 20, 0), false))).toBe('b')
  })

  it('is the shape that stands in a zone, not the zone', () => {
    const doc = drawing([{ id: 'a', x: 290, z: 10 }, { id: 'zone', kind: 'zone', x: 300, z: 0, size: { width: 600, depth: 400, height: 0 } }, { id: 'b', x: 300, z: 0 }])
    expect(over(doc, sight(upright(300, 0), true))).toBe('b')
  })

  it('is never a zone alone: a zone keeps a dropped shape on this drawing, as it always did', () => {
    const doc = drawing([{ id: 'a', x: 100, z: 100 }, { id: 'zone', kind: 'zone', x: 300, z: 0, size: { width: 600, depth: 400, height: 0 } }])
    expect(over(doc, sight(upright(100, 100), true))).toBeNull()
  })

  it('is never one of the shapes that move', () => {
    const doc = drawing([{ id: 'a', x: 290, z: 10 }, { id: 'b', x: 300, z: 0 }])
    expect(over(doc, sight(upright(300, 0), true), ['a', 'b'])).toBeNull()
  })

  it('is never a shape that "show only" took off the stage', () => {
    const doc = drawing([{ id: 'a', x: 290, z: 10 }, { id: 'b', x: 300, z: 0 }])
    expect(over(doc, sight(upright(300, 0), true, { shown: (id) => id !== 'b' }))).toBeNull()
  })

  it('in the flat view may be a shape of another layer; in 3D it is of the layer of the shape in hand', () => {
    const doc = drawing([{ id: 'a', x: 290, z: 10 }, { id: 'up', x: 300, z: 0, layerId: 'upper' }])
    expect(over(doc, sight(upright(300, 0), true))).toBe('up')
    const top = doc.settings.layerSpacing + SIZE.height / 2
    expect(over(doc, sight(slanted(300, top, 0), false))).toBeNull()
  })

  it('in 3D a neighbour one grid step behind the shape in hand, with the ray through it, is not held over', () => {
    const step = 20
    const doc = drawing([{ id: 'a', x: 300, z: 0 }, { id: 'behind', x: 300, z: -(SIZE.depth + step) }])
    const see = sight(slanted(300, SIZE.height / 2, -(SIZE.depth + step)), false)
    // The ray does pass through the neighbour's body: only the plan keeps it from being offered.
    expect(over({ ...doc, nodes: { ...doc.nodes, a: { ...doc.nodes.a, position: { x: 300, z: -(SIZE.depth + step) + 10 } } } }, see)).toBe('behind')
    expect(over(doc, see)).toBeNull()
  })

  it('shapes whose footprints only touch do not lie on each other', () => {
    const doc = drawing([{ id: 'a', x: 180, z: 0 }, { id: 'b', x: 300, z: 0 }])
    expect(over(doc, sight(upright(300, 0), true))).toBeNull()
  })

  it('stops at a shape of a locked layer that lies over a free shape: never the shape behind it', () => {
    const doc = drawing([{ id: 'a', x: 290, z: 10 }, { id: 'free', x: 300, z: 0 }, { id: 'locked', x: 300, z: 0, layerId: 'upper' }])
    doc.layers[1].locked = true
    expect(over(doc, sight(upright(300, 0), true))).toBe('locked')
  })

  it('is no shape of a layer that is out of focus or a ghost', () => {
    const doc = drawing([{ id: 'a', x: 290, z: 10 }, { id: 'up', x: 300, z: 0, layerId: 'upper' }])
    expect(over(doc, sight(upright(300, 0), true, { inert: (layerId) => layerId === 'upper' }))).toBeNull()
  })
})

describe('what the shape held over answers', () => {
  const doc = drawing([{ id: 'a', x: 290, z: 10 }, { id: 'b', x: 300, z: 0 }])
  const plan = { target: 'b', makes: true } as MoveIntoPlan

  it('a shape under 12 px on its shorter side says it is too small, and the rule is not asked', () => {
    const may = vi.fn()
    expect(answerOf(doc.nodes.b, ['a'], TARGET_MIN_PX - 1, may)).toEqual({ targetId: 'b', tooSmall: true })
    expect(may).not.toHaveBeenCalled()
  })

  it('from 12 px on, what the rule answers is handed on: a plan, a refusal, or nothing', () => {
    expect(answerOf(doc.nodes.b, ['a'], TARGET_MIN_PX, () => ({ plan }))).toEqual({ targetId: 'b', plan })
    expect(answerOf(doc.nodes.b, ['a'], 400, () => ({ refusal: 'The layer is locked.' }))).toEqual({ targetId: 'b', refusal: 'The layer is locked.' })
    expect(answerOf(doc.nodes.b, ['a'], 400, () => null)).toBeNull()
    const may = vi.fn(() => null)
    answerOf(doc.nodes.b, ['a', 'c'], 400, may)
    expect(may).toHaveBeenCalledWith(['a', 'c'], 'b')
  })

  it('a shape that cannot be outlined on the screen answers nothing', () => {
    expect(answerOf(doc.nodes.b, ['a'], null, () => ({ plan }))).toBeNull()
  })
})
