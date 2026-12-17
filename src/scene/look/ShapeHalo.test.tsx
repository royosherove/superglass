// @vitest-environment jsdom
import type { Mesh, MeshBasicMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HALO_SHARE_WHILE_LIT, SHAPE_HALO } from '../../look/glow'
import { createNode } from '../../model/defaults'
import type { ShapeKind, Size3 } from '../../model/types'
import { ORDER } from '../nodes/constants'
import { createPresence, PresenceContext, setPresence } from '../nodes/presence'
import type { Presence } from '../nodes/presence'
import { bareStage } from './haloTestkit'
import type { BareStage } from './haloTestkit'
import { shapeHaloInk, wearsHalo } from './haloOfShape'
import { SHAPE_HALO_NAME } from './names'
import { ShapeHalo } from './ShapeHalo'

/**
 * The standing halo of a shape whose style says glow: the real component in a scene with no graphics card behind
 * it. What is checked is where its band lies and how strongly it is painted on a frame; how that looks is checked
 * against the running app.
 */

/** Whether something else is lit on the stage this frame. */
const lit = vi.hoisted(() => ({ other: false }))

vi.mock('./standing', () => ({ otherLightOnStage: () => lit.other }))

const NIGHT = '#0f2440'
const SIZE: Size3 = { width: 120, depth: 80, height: 40 }

let stage: BareStage
let presence: Presence

interface Given {
  kind?: ShapeKind
  size?: Size3
  top?: number
  opacity?: number
  background?: string | null
}

function mount(glow: number | undefined, given: Given = {}): void {
  presence = createPresence()
  stage = bareStage(given.background === undefined ? NIGHT : given.background)
  stage.render(
    <PresenceContext value={presence}>
      <ShapeHalo style={{ glow }} kind={given.kind ?? 'box'} size={given.size ?? SIZE} color="#41e0ff" top={given.top} opacity={given.opacity ?? 1} />
    </PresenceContext>,
  )
}

function band(): Mesh & { material: MeshBasicMaterial } {
  const found = stage.named<Mesh & { material: MeshBasicMaterial }>(SHAPE_HALO_NAME)
  expect(found).toHaveLength(1)
  return found[0]
}

/** The least and the most of one coordinate of the band, 0 for x, 1 for y, 2 for z. */
function reach(axis: number): [number, number] {
  const { array } = band().geometry.getAttribute('position')
  const values: number[] = []
  for (let i = axis; i < array.length; i += 3) values.push(array[i])
  return [Math.min(...values), Math.max(...values)]
}

beforeEach(() => {
  lit.other = false
})

afterEach(() => stage.end())

describe('the band of a shape that glows', () => {
  it('lies level at the top of its shape', () => {
    mount(0.8)
    expect(reach(1)).toEqual([SIZE.height, SIZE.height])
  })

  it('lies at the top of the tallest part of a shape that stands taller than its size says', () => {
    mount(0.8, { top: 70 })
    expect(reach(1)).toEqual([70, 70])
  })

  it('lies on the floor round a shape of no height', () => {
    mount(0.8, { kind: 'zone', size: { width: 400, depth: 300, height: 0 } })
    expect(reach(1)).toEqual([1, 1])
  })

  it('reaches as far out from the outline as its number says, all round', () => {
    mount(0.8)
    const [left, right] = reach(0)
    const [near, far] = reach(2)
    expect(right - left).toBeCloseTo(SIZE.width + 2 * SHAPE_HALO.reach, 0)
    expect(far - near).toBeCloseTo(SIZE.depth + 2 * SHAPE_HALO.reach, 0)
  })

  it('is as strong as the glow of the style says, and stronger for a higher number', () => {
    mount(0.8)
    expect(band().visible).toBe(true)
    expect(band().material.opacity).toBeCloseTo(0.8 * SHAPE_HALO.strength, 10)
    stage.end()
    mount(0.3)
    expect(band().material.opacity).toBeCloseTo(0.3 * SHAPE_HALO.strength, 10)
  })

  it('is as faint as its shape is drawn, the moment the shape says so, and gone with it', () => {
    mount(0.8)
    setPresence(presence, 0.5, 0.5)
    expect(band().material.opacity).toBeCloseTo(0.8 * 0.25 * SHAPE_HALO.strength, 10)
    setPresence(presence, 0, 1)
    expect(band().visible).toBe(false)
  })

  it('is fainter on a shape that is out of focus', () => {
    mount(0.8, { opacity: 0.25 })
    expect(band().material.opacity).toBeCloseTo(0.8 * 0.25 * SHAPE_HALO.strength, 10)
  })

  it('is drawn lower while something else is lit, and whole again after', () => {
    mount(0.8)
    lit.other = true
    stage.frame()
    expect(band().material.opacity).toBeCloseTo(0.8 * HALO_SHARE_WHILE_LIT * SHAPE_HALO.strength, 10)
    lit.other = false
    stage.frame()
    expect(band().material.opacity).toBeCloseTo(0.8 * SHAPE_HALO.strength, 10)
  })

  it('is not drawn with no background behind the scene, and not for a style with no glow', () => {
    mount(0.8, { background: null })
    expect(band().visible).toBe(false)
    stage.end()
    mount(undefined)
    expect(band().visible).toBe(false)
  })

  it('hides nothing, takes no pointer, is drawn in one pass and lies under the band of a selected shape', () => {
    mount(0.8)
    expect(band().material.depthWrite).toBe(false)
    expect(band().material.transparent).toBe(true)
    expect(band().material.forceSinglePass).toBe(true)
    expect(band().renderOrder).toBeLessThan(ORDER.glow)
    expect(band().raycast.call(band(), undefined as never, [])).toBeNull()
  })
})

describe('which shape wears a band', () => {
  it('is every kind whose style says glow, but a text shape', () => {
    expect(wearsHalo({ kind: 'box', style: { ...createNode({ layerId: 'l', kind: 'box' }).style, glow: 0.5 } })).toBe(true)
    expect(wearsHalo({ kind: 'zone', style: { ...createNode({ layerId: 'l', kind: 'zone' }).style, glow: 0.5 } })).toBe(true)
    expect(wearsHalo({ kind: 'text', style: { ...createNode({ layerId: 'l', kind: 'text' }).style, glow: 0.5 } })).toBe(false)
    expect(wearsHalo(createNode({ layerId: 'l', kind: 'box' }))).toBe(false)
  })
})

describe('the colour a shape glows in', () => {
  it('is its line as drawn', () => {
    const node = createNode({ layerId: 'l', kind: 'box', style: { stroke: '#ff8800' } })
    expect(shapeHaloInk(node, NIGHT)).toBe('#ff8800')
  })

  it('is the colour of its mark where the shape is drawn in one', () => {
    const node = createNode({ layerId: 'l', kind: 'box', style: { stroke: '#ff8800', markColor: '#41e0ff' } })
    expect(shapeHaloInk(node, NIGHT)).toBe('#41e0ff')
  })
})
