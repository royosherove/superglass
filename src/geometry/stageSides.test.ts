import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from '../model/defaults'
import { rotateLocal } from '../model/geometry'
import type { EdgeEnd, NodeItem, ShapeKind, Vec2 } from '../model/types'
import { nodeFootprint, sideAnchor, standingOutline } from './outline'
import type { CompassSide } from './outline'
import { facedOnStage, tiedToStage } from './stageSides'

const SIDES: CompassSide[] = ['n', 'e', 's', 'w']

function shape(rotation: number, kind: ShapeKind = 'box'): NodeItem {
  return createNode({ id: 'a', layerId: createLayer('L').id, kind, x: 30, z: -20, size: { width: 160, depth: 80 }, rotation })
}

/** Where an end stood while a side was a side of the shape's own frame and turned with it. */
function stoodBefore(node: NodeItem, end: EdgeEnd): Vec2 {
  const own = sideAnchor(nodeFootprint(node), end.side as CompassSide, end.offset ?? 0)
  return rotateLocal(node, own.x, own.z)
}

/** Where an end stands now: on the outline of the shape as it stands, from its side of the stage. */
function stands(node: NodeItem, end: EdgeEnd): Vec2 {
  return sideAnchor(standingOutline(node), end.side as CompassSide, end.offset ?? 0)
}

describe('the outline of a shape as it stands', () => {
  it('is the footprint itself for a shape that is not rotated', () => {
    const node = shape(0)
    expect(standingOutline(node)).toEqual(nodeFootprint(node))
  })

  it('is the footprint turned about its centre: a box 160 by 80 stands 80 by 160 after a quarter turn', () => {
    const xs = standingOutline(shape(90)).map((p) => p.x)
    const zs = standingOutline(shape(90)).map((p) => p.z)
    expect(Math.max(...xs)).toBeCloseTo(40, 9)
    expect(Math.min(...xs)).toBeCloseTo(-40, 9)
    expect(Math.max(...zs)).toBeCloseTo(80, 9)
    expect(Math.min(...zs)).toBeCloseTo(-80, 9)
  })
})

describe('the side of the stage that a side of the shape itself faces', () => {
  it('is the same side for a shape that is not rotated, and the next one round for each quarter turn', () => {
    expect(SIDES.map((side) => facedOnStage(shape(0), side))).toEqual(SIDES)
    expect(SIDES.map((side) => facedOnStage(shape(90), side))).toEqual(['e', 's', 'w', 'n'])
    expect(SIDES.map((side) => facedOnStage(shape(180), side))).toEqual(['s', 'w', 'n', 'e'])
    expect(SIDES.map((side) => facedOnStage(shape(-90), side))).toEqual(['w', 'n', 'e', 's'])
  })

  it('is the side it mostly faces at any other turn, and at exactly 45 degrees the side it had before', () => {
    expect(facedOnStage(shape(30), 'e')).toBe('e')
    expect(facedOnStage(shape(45), 'e')).toBe('e')
    expect(facedOnStage(shape(60), 'e')).toBe('s')
    expect(facedOnStage(shape(-30), 'w')).toBe('w')
    expect(facedOnStage(shape(200), 'n')).toBe('s')
    expect(new Set(SIDES.map((side) => facedOnStage(shape(45), side))).size).toBe(4)
  })
})

describe('an end of a drawing saved while its side turned with the shape', () => {
  it('is left as it is on a shape that is not rotated, and where it has no side', () => {
    const placed: EdgeEnd = { nodeId: 'a', side: 'e', offset: 0.4 }
    expect(tiedToStage(shape(0), placed)).toBe(placed)
    for (const side of ['auto', 'up', 'down'] as const) {
      const free: EdgeEnd = { nodeId: 'a', side }
      expect(tiedToStage(shape(90), free)).toBe(free)
    }
  })

  it('takes the side of the stage it was seen on after a quarter turn, at the same place, and stays in the middle where it was', () => {
    expect(tiedToStage(shape(90), { nodeId: 'a', side: 'e' })).toEqual({ nodeId: 'a', side: 's' })
    expect(tiedToStage(shape(180), { nodeId: 'a', side: 'w' })).toEqual({ nodeId: 'a', side: 'e' })
    const tied = tiedToStage(shape(90), { nodeId: 'a', side: 'n', offset: 0.6 })
    expect(tied.side).toBe('e')
    expect(tied.offset).toBeCloseTo(0.6, 6)
  })

  it('stands within a tenth of a unit of where it stood, at every turn, on every side: but for a tip that has become the very end of a side, which stands a fiftieth of that side short of it', () => {
    for (const kind of ['box', 'diamond', 'ellipse', 'roundedBox', 'hexagon'] as ShapeKind[]) {
      for (let rotation = 15; rotation < 360; rotation += 15) {
        for (const side of SIDES) {
          for (const offset of [undefined, -0.9, -0.3, 0, 0.5, 0.8]) {
            const node = shape(rotation, kind)
            const end: EdgeEnd = { nodeId: 'a', side, offset }
            const stood = stoodBefore(node, end)
            const tied = tiedToStage(node, end)
            const now = stands(node, tied)
            // `sideAnchor` stops 2 per cent short of the very end of a side: of at most the half diagonal here.
            const near = Math.abs(tied.offset ?? 0) === 1 ? 0.02 * Math.hypot(80, 40) : 0.1
            expect(Math.hypot(now.x - stood.x, now.z - stood.z), `${kind} at ${rotation}, ${side} ${offset}`).toBeLessThan(near)
          }
        }
      }
    }
  })

  it('keeps everything else of the end', () => {
    const tied = tiedToStage(shape(90), { nodeId: 'a', side: 'e', inside: 'part', insideAt: { side: 'n', offset: 0.2 } as EdgeEnd['insideAt'] })
    expect(tied.inside).toBe('part')
    expect(tied.insideAt).toEqual({ side: 'n', offset: 0.2 })
  })

  it('takes the nearest place of the standing outline where a dent of a cloud hides the place it stood at', () => {
    for (let rotation = 15; rotation < 360; rotation += 15) {
      for (const side of SIDES) {
        const node = shape(rotation, 'cloud')
        const end: EdgeEnd = { nodeId: 'a', side, offset: 0.5 }
        const stood = stoodBefore(node, end)
        const now = stands(node, tiedToStage(node, end))
        expect(Math.hypot(now.x - stood.x, now.z - stood.z), `at ${rotation}, ${side}`).toBeLessThan(12)
      }
    }
  })
})
