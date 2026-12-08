// @vitest-environment jsdom
import { act } from 'react'
import type * as THREE from 'three'
import { Raycaster, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The ring of a lens round a shape (docs/design/ai-factory-spec.md 2.7, 6.2): the real shape components in a
 * react-three-fiber scene with no graphics card behind it, the real stores, and a stand-in for the stage
 * contract that says which ring each shape wears and how far forward it stands. What is checked is what is in
 * the scene for the ring and what it is painted with. The shader that moves it out from the footprint by a
 * number of pixels is checked through its twin in the plane (`ringEdge`), and against the running app.
 *
 * The stage and the stand-ins are the two test kits beside this file (ringStage.testkit.tsx,
 * ringLooks.testkit.tsx); the ring of a shape at work is held by WorkRing.test.tsx on the same stage.
 */

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)

import { artworkFor } from '../../art'
import { packArtIds, packArtwork } from '../../art/registry'
import { artFootprint, buildRelief } from '../../art/relief'
import type { Relief } from '../../art/relief'
import { nodeFootprint, pointInOutline } from '../../geometry/outline'
import { artworkParts } from '../../geometry/shapes3d'
import { INK_DARK, isDark, mix, selectionColor } from '../../model/colors'
import type { Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { stageFrame } from '../factory/frame'
import { artOutlines, outlinesKnown } from './artOutline'
import { DIMMED_OPACITY, noRaycast, ORDER, RING_DEEPEN, RING_GAP_PX, RING_LIFT, RING_LINE_PX, RING_ORDER, SELECTED_LINE_PX } from './constants'
import { CAPTION_GAP } from './labelLayout'
import { nameStep } from './nameStep'
import { LeavingNodeMesh } from './NodeMesh'
import { LIT_RING_NAME, litBand, litNameClear, RING_INNER_PX, RING_OUTER_PX, ringColor, ringEdge, ringLine, ringRound } from './ring'
import type { RingMesh } from './ring'
import { emphasis, layers, lits, tints, VIOLET, workings } from './ringLooks.testkit'
import { allRings, band, bareFrame, closeStage, CONVEX, frame, idle, look, mount, nameFromEdge, nameSouth, node, openStage, ringOf, ringsOf, shape, SHAPES, show, state, strength } from './ringStage.testkit'
import { tracesWaiting } from './traceAhead'

const SKY = '#45b6ff'
const PINK = '#ff7eb6'

beforeEach(openStage)
afterEach(closeStage)

/** The parts a picture paints, as the marks of the selection go round them; none for a shape that is no picture. */
function partsOf(id: string): Vec2[][] {
  const shape = node(id)
  const art = shape.kind === 'art' ? artworkFor(shape) : null
  return art ? artOutlines(artworkParts(art, shape.size, shape.style.fill).relief) : []
}

/** The relief a picture is drawn from: what its outlines are remembered by. */
function reliefOf(id: string): Relief {
  const shape = node(id)
  const art = artworkFor(shape)
  if (!art) throw new Error(`${id} is no picture`)
  return artworkParts(art, shape.size, shape.style.fill).relief
}

/** The stage as it is once the page has been idle a moment: every picture traced, and a frame drawn since. */
async function settle(): Promise<void> {
  await idle()
  frame()
}

/** The line the ring of a shape follows: its footprint, and for a picture the parts it paints as well. */
function lineOf(id: string): Vec2[] {
  const footprint = nodeFootprint(node(id))
  const parts = partsOf(id)
  return parts.length > 0 ? ringRound([footprint, ...parts]) : ringLine(footprint)
}

/** The points a ring's mesh holds: the footprint it goes round, each once, in order. */
function held(ring: RingMesh): Vec2[] {
  const position = ring.geometry.getAttribute('position')
  const points: Vec2[] = []
  for (let k = 0; k < position.count; k += 2) points.push({ x: position.getX(k), z: position.getZ(k) })
  return points
}

/** Points as the graphics card holds them: in single precision. */
function single(points: readonly Vec2[]): Vec2[] {
  return points.map((p) => ({ x: Math.fround(p.x), z: Math.fround(p.z) }))
}

/** How far a point is from an outline. */
function distanceTo(outline: readonly Vec2[], p: Vec2): number {
  let least = Infinity
  for (let k = 0; k < outline.length; k++) {
    const a = outline[k]
    const b = outline[(k + 1) % outline.length]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const along = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    least = Math.min(least, Math.hypot(p.x - (a.x + dx * along), p.z - (a.z + dz * along)))
  }
  return least
}

/** Points all along a closed line: its corners and four places on every side. */
function along(loop: readonly Vec2[]): Vec2[] {
  const points: Vec2[] = []
  for (let k = 0; k < loop.length; k++) {
    const a = loop[k]
    const b = loop[(k + 1) % loop.length]
    for (const t of [0, 0.2, 0.4, 0.6, 0.8]) points.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
  }
  return points
}

describe('a shape with no tint', () => {
  it('has nothing in the scene for a ring: no object, so no draw call', () => {
    mount(SHAPES)
    expect(allRings()).toEqual([])
    frame()
    frame()
    expect(allRings()).toEqual([])
    // Selected and pointed at, it has its marks and still no ring.
    act(() => useUI.setState({ selection: { nodeIds: ['box'], edgeIds: [] }, hoveredNodeId: 'cloud' }))
    frame()
    expect(allRings()).toEqual([])
  })
})

describe('a shape with a tint', () => {
  it('has one ring, in the colour of the tint, among the things its group is drawn from', () => {
    tints.set('box', VIOLET).set('robot', SKY).set('zone', PINK)
    mount(SHAPES)
    expect(allRings()).toHaveLength(3)
    expect(ringColor(ringOf('box'))).toBe(VIOLET)
    expect(ringColor(ringOf('robot'))).toBe(SKY)
    expect(ringColor(ringOf('zone'))).toBe(PINK)
    expect(ringsOf('cloud')).toEqual([])
    // Drawn whole on a shape that is drawn whole.
    expect(ringOf('box').material.opacity).toBe(1)
    expect(ringOf('box').material.uniforms.opacity.value).toBe(1)
  })

  it('is its group\'s colour on a dark diagram, and that colour deepened 42% towards ink on a light one', () => {
    const PALE = '#7fd6e8'
    tints.set('box', PALE).set('cylinder', VIOLET)
    expect(isDark(useDoc.getState().doc.settings.background)).toBe(true)
    mount(['box', 'cylinder'])
    const ring = ringOf('box')
    expect(ringColor(ring)).toBe(PALE)
    // The sheet turns light under a ring that is on: the same ring, painted deeper, in that render.
    act(() => useDoc.getState().updateSettings({ background: '#f3f5f9' }))
    expect(RING_DEEPEN).toBe(0.42)
    expect(ringOf('box')).toBe(ring)
    expect(ringColor(ring)).toBe(mix(PALE, INK_DARK, RING_DEEPEN))
    expect(ringColor(ring)).not.toBe(PALE)
    expect(ringColor(ringOf('cylinder'))).toBe(mix(VIOLET, INK_DARK, RING_DEEPEN))
    // A ring that comes, and one that changes its group, on the light sheet.
    tints.delete('box')
    bareFrame()
    tints.set('box', SKY).set('cylinder', PINK)
    bareFrame()
    expect(ringColor(ringOf('box'))).toBe(mix(SKY, INK_DARK, RING_DEEPEN))
    expect(ringColor(ringOf('cylinder'))).toBe(mix(PINK, INK_DARK, RING_DEEPEN))
    // And dark again: the group's own colour, exactly.
    act(() => useDoc.getState().updateSettings({ background: '#0f2440' }))
    expect(ringColor(ringOf('box'))).toBe(SKY)
    expect(ringColor(ringOf('cylinder'))).toBe(PINK)
  })

  it('is there from the first picture of a shape that comes onto the stage, before any frame is drawn', () => {
    tints.set('box', VIOLET)
    mount(['box'], false)
    expect(ringColor(ringOf('box'))).toBe(VIOLET)
  })

  it('is three pixels wide, and clear of the selection outline by two', () => {
    tints.set('box', VIOLET)
    mount(['box'])
    const { uniforms } = ringOf('box').material
    expect(uniforms.outer.value - uniforms.inner.value).toBe(RING_LINE_PX)
    expect(RING_LINE_PX).toBe(3)
    // The selection outline is centred on the footprint: half of it is outside.
    expect(uniforms.inner.value).toBe(SELECTED_LINE_PX / 2 + RING_GAP_PX)
    expect(uniforms.inner.value).toBe(RING_INNER_PX)
    expect(uniforms.outer.value).toBe(RING_OUTER_PX)
    expect(RING_GAP_PX).toBeGreaterThanOrEqual(1)
  })

  it('is part of the picture: not tone-mapped, no shadow, hidden by what stands in front, drawn before the work and the marks', () => {
    tints.set('box', VIOLET)
    mount(['box'])
    const ring = ringOf('box')
    expect(ring.material.toneMapped).toBe(false)
    expect(ring.castShadow).toBe(false)
    expect(ring.receiveShadow).toBe(false)
    expect(ring.material.depthTest).toBe(true)
    expect(ring.material.depthWrite).toBe(false)
    expect(ring.material.transparent).toBe(true)
    expect(ring.renderOrder).toBe(RING_ORDER)
    // Work is drawn at 50 and what shapes show at 60; the marks of the selection from 880.
    expect(RING_ORDER).toBeLessThan(50)
    expect(RING_ORDER).toBeLessThan(ORDER.glow)
  })

  it('is drawn after the glow of its own shape while that is selected, and in its place again afterwards', () => {
    tints.set('box', VIOLET).set('cylinder', SKY)
    mount(['box', 'cylinder'])
    const ring = ringOf('box')
    act(() => useUI.setState({ selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    expect(ringOf('box')).toBe(ring)
    expect(ring.renderOrder).toBeGreaterThan(ORDER.glow)
    expect(ring.renderOrder).toBeLessThan(ORDER.outline)
    expect(ringOf('cylinder').renderOrder).toBe(RING_ORDER)
    // A ring that comes to a shape that is selected already.
    tints.delete('box')
    bareFrame()
    tints.set('box', PINK)
    bareFrame()
    expect(ringOf('box').renderOrder).toBeGreaterThan(ORDER.glow)
    // A capture has no selection: the ring is where it is in the picture.
    act(() => useUI.setState({ exporting: true }))
    frame()
    expect(ringOf('box').renderOrder).toBe(RING_ORDER)
    act(() => useUI.setState({ exporting: false, selection: { nodeIds: [], edgeIds: [] } }))
    frame()
    expect(ringOf('box').renderOrder).toBe(RING_ORDER)
  })

  it('takes no ray: the pointer goes through it', () => {
    tints.set('box', VIOLET).set('zone', PINK)
    mount(['box', 'zone'])
    state().scene.updateMatrixWorld(true)
    for (const id of ['box', 'zone']) {
      const ring = ringOf(id)
      // What lets a press through, asked itself: the mesh holds a strip of no width, which the rays below miss whatever it answers.
      expect(ring.raycast).toBe(noRaycast)
      const points = held(ring)
      // Straight down onto the ring's own points and onto the ground just outside them.
      for (const p of [points[0], points[Math.floor(points.length / 2)]]) {
        const spot = ring.localToWorld(new Vector3(p.x * 1.02, RING_LIFT, p.z * 1.02))
        const ray = new Raycaster(new Vector3(spot.x, 500, spot.z), new Vector3(0, -1, 0))
        expect(ray.intersectObject(ring, true)).toEqual([])
        expect(ray.intersectObjects(state().scene.children, true).some((hit) => hit.object === ring)).toBe(false)
      }
    }
  })

  it('changes with the tint in the frame that reads it, with no render of the shape in between', () => {
    mount(['box', 'cylinder'])
    const children = [...shape('box').children]
    tints.set('box', VIOLET)
    bareFrame()
    const ring = ringOf('box')
    expect(ringColor(ring)).toBe(VIOLET)
    // Everything else the shape is drawn from is the very object it was: nothing was rendered again.
    expect(shape('box').children.filter((child) => child !== ring)).toEqual(children)
    expect(ringsOf('cylinder')).toEqual([])

    // Another colour: the same ring, painted again.
    tints.set('box', SKY)
    bareFrame()
    expect(ringOf('box')).toBe(ring)
    expect(ringColor(ring)).toBe(SKY)

    // No tint: nothing is left of it, in the scene or on the graphics card.
    const geometryGone = vi.fn()
    const materialGone = vi.fn()
    ring.geometry.addEventListener('dispose', geometryGone)
    ring.material.addEventListener('dispose', materialGone)
    tints.delete('box')
    bareFrame()
    expect(allRings()).toEqual([])
    expect(ring.parent).toBeNull()
    expect(geometryGone).toHaveBeenCalledTimes(1)
    expect(materialGone).toHaveBeenCalledTimes(1)
    expect(shape('box').children).toEqual(children)

    // And back.
    tints.set('box', PINK)
    bareFrame()
    expect(ringColor(ringOf('box'))).toBe(PINK)
  })

  it('does nothing in a frame in which the tint is what it was', () => {
    tints.set('box', VIOLET)
    mount([])
    // Listened for before the shape is there: its pieces keep the function they were given when they were drawn.
    const asked = vi.spyOn(state(), 'invalidate')
    mount(['box'])
    const ring = ringOf('box')
    const { geometry, material } = ring
    expect(asked).toHaveBeenCalled()
    asked.mockClear()
    const painted = vi.spyOn(material.uniforms.color.value as THREE.Color, 'set')
    for (let k = 0; k < 5; k++) bareFrame()
    expect(ringOf('box')).toBe(ring)
    expect(ring.geometry).toBe(geometry)
    expect(ring.material).toBe(material)
    expect(painted).not.toHaveBeenCalled()
    expect(asked).not.toHaveBeenCalled()
  })

  it('is there while a picture or a video is captured, when the marks of the editor are not', () => {
    tints.set('box', VIOLET)
    mount(['box'])
    act(() => useUI.setState({ selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    const outlines = () => shape('box').children.flatMap((child) => child.children).filter((child) => child.name === 'line')
    expect(outlines().length).toBeGreaterThan(0)
    const ring = ringOf('box')
    act(() => useUI.setState({ exporting: true }))
    frame()
    expect(outlines()).toEqual([])
    expect(ringOf('box')).toBe(ring)
    expect(ring.visible).toBe(true)
    expect(ring.material.opacity).toBe(1)
    expect(ringColor(ring)).toBe(VIOLET)
    // And with the interface hidden, as it is while presenting.
    act(() => useUI.setState({ exporting: false, showUI: false }))
    frame()
    expect(ringOf('box')).toBe(ring)
    act(() => useUI.setState({ showUI: true }))
  })

  it('steps back with its shape, frame by frame, and comes forward with it', () => {
    tints.set('box', VIOLET).set('cylinder', SKY)
    mount(['box', 'cylinder'])
    for (const value of [0.944, 0.718, 0.444, 0.265, 0.25]) {
      emphasis.set('box', value)
      bareFrame()
      expect(ringOf('box').material.opacity).toBe(value)
      expect(ringOf('box').material.uniforms.opacity.value).toBe(value)
    }
    // The shape that is lit keeps its ring whole.
    expect(ringOf('cylinder').material.opacity).toBe(1)
    emphasis.clear()
    bareFrame()
    expect(ringOf('box').material.opacity).toBe(1)
  })

  it('fades with its layer, and is not drawn at all on a layer that is not there', () => {
    const layerId = node('box').layerId
    tints.set('box', VIOLET)
    mount(['box'])
    layers.set(layerId, 0.4)
    bareFrame()
    expect(ringOf('box').material.opacity).toBe(0.4)
    // A ghost layer, with its shape stepped back as well: the two multiply.
    layers.set(layerId, 0.1)
    emphasis.set('box', 0.25)
    bareFrame()
    expect(ringOf('box').material.opacity).toBeCloseTo(0.025, 12)
    // Not revealed: the whole shape is off, its ring with it.
    layers.set(layerId, 0)
    bareFrame()
    expect(shape('box').visible).toBe(false)
    expect(ringOf('box').parent).toBe(shape('box'))
    layers.clear()
    emphasis.clear()
    bareFrame()
    expect(shape('box').visible).toBe(true)
    expect(ringOf('box').material.opacity).toBe(1)
  })

  it('is as faint as a shape on a layer that is out of focus', () => {
    tints.set('box', VIOLET)
    mount(['box'])
    act(() => useUI.setState({ focusLayerIds: ['some other layer'] }))
    frame()
    expect(ringOf('box').material.opacity).toBeCloseTo(DIMMED_OPACITY, 12)
    emphasis.set('box', 0.25)
    frame()
    expect(ringOf('box').material.opacity).toBeCloseTo(DIMMED_OPACITY * 0.25, 12)
    act(() => useUI.setState({ focusLayerIds: [] }))
    emphasis.clear()
    frame()
    expect(ringOf('box').material.opacity).toBe(1)
  })

  it('is made as faint as its shape when it comes to a shape that has stepped back', () => {
    emphasis.set('box', 0.25)
    mount(['box'])
    tints.set('box', VIOLET)
    bareFrame()
    expect(ringOf('box').material.opacity).toBe(0.25)
  })

  it('goes round the shape as it is now when the shape is resized', () => {
    tints.set('box', VIOLET)
    mount(['box'])
    const ring = ringOf('box')
    const before = ring.geometry
    const gone = vi.fn()
    before.addEventListener('dispose', gone)
    act(() => useDoc.getState().updateNodes(['box'], { size: { width: 320, depth: 200, height: 40 } }))
    frame()
    expect(ringOf('box')).toBe(ring)
    expect(ring.geometry).not.toBe(before)
    expect(gone).toHaveBeenCalledTimes(1)
    expect(held(ring)).toEqual(single(nodeFootprint(node('box'))))
    expect(Math.max(...held(ring).map((p) => p.x))).toBe(160)
    expect(ringColor(ring)).toBe(VIOLET)
  })

  it('goes when its shape goes, and leaves nothing behind', () => {
    tints.set('box', VIOLET)
    mount(['box', 'cylinder'])
    const ring = ringOf('box')
    const geometryGone = vi.fn()
    const materialGone = vi.fn()
    ring.geometry.addEventListener('dispose', geometryGone)
    ring.material.addEventListener('dispose', materialGone)
    mount(['cylinder'])
    expect(allRings()).toEqual([])
    expect(geometryGone).toHaveBeenCalledTimes(1)
    expect(materialGone).toHaveBeenCalledTimes(1)
  })

  it('leaves with a shape that is removed: the ring it had, fading as the shape fades', () => {
    tints.set('box', VIOLET)
    mount(['box'])
    const removed = node('box')
    const doc = useDoc.getState().doc
    // Out of the document it is in no group of the lens any more.
    tints.delete('box')
    const leaving = { progress: 0 }
    show(<LeavingNodeMesh node={removed} doc={doc} leaving={leaving} />)
    frame()
    const ring = ringOf('box', true)
    expect(ringColor(ring)).toBe(VIOLET)
    expect(ring.material.opacity).toBe(1)
    leaving.progress = 0.5
    bareFrame()
    expect(ring.material.opacity).toBeGreaterThan(0)
    expect(ring.material.opacity).toBeLessThan(0.5)
    leaving.progress = 1
    bareFrame()
    expect(ring.material.opacity).toBe(0)
  })

  it('leaves with a shape that a step of a story takes off the stage: a picture of it, in the ring its group still has', () => {
    tints.set('box', VIOLET)
    mount(['box'])
    const doc = useDoc.getState().doc
    // What liveChanges hands out for a shape that is still in the diagram: an object of its own, never drawn.
    const picture = { ...node('box') }
    const leaving = { progress: 0 }
    show(<LeavingNodeMesh node={picture} doc={doc} leaving={leaving} />)
    // There from the first picture of it, before any frame.
    const ring = ringOf('box', true)
    expect(ringColor(ring)).toBe(VIOLET)
    expect(ring.material.opacity).toBe(1)
    leaving.progress = 0.5
    bareFrame()
    expect(ringOf('box', true)).toBe(ring)
    expect(ring.material.opacity).toBeGreaterThan(0)
    expect(ring.material.opacity).toBeLessThan(0.5)
    leaving.progress = 1
    bareFrame()
    expect(ring.material.opacity).toBe(0)
  })

  it('gives a shape that was drawn with no ring none on its way out, whatever is said of its id by then', () => {
    mount(['cylinder'])
    const removed = node('cylinder')
    const doc = useDoc.getState().doc
    // Another shape took its id and is in a group of the lens: that is not this shape's ring.
    tints.set('cylinder', SKY)
    const leaving = { progress: 0 }
    show(<LeavingNodeMesh node={removed} doc={doc} leaving={leaving} />)
    frame()
    expect(ringsOf('cylinder', true)).toEqual([])
    leaving.progress = 0.5
    bareFrame()
    expect(allRings()).toEqual([])
  })
})

describe('a picture that is not traced yet', () => {
  /** The footprint alone, as a ring follows it. */
  const roughly = (id: string): Vec2[] => single(ringLine(nodeFootprint(node(id))))

  it('gets its ring at once, round its footprint, and round what it paints once an idle moment has traced it', async () => {
    mount([])
    // Asked of the scene before the shape is there, so that the shape's pieces are heard asking.
    const asked = vi.spyOn(state(), 'invalidate')
    mount(['late'])
    const relief = reliefOf('late')
    expect(outlinesKnown(relief)).toBeUndefined()
    // The lens is turned on before the page has had an idle moment.
    tints.set('late', SKY)
    bareFrame()
    const ring = ringOf('late')
    expect(ringColor(ring)).toBe(SKY)
    expect(ring.material.opacity).toBe(1)
    // Nothing was traced in that frame: the ring is round the footprint, and the picture waits its turn.
    expect(outlinesKnown(relief)).toBeUndefined()
    expect(held(ring)).toEqual(roughly('late'))
    expect(tracesWaiting()).toBe(1)
    const rough = ring.geometry
    const gone = vi.fn()
    rough.addEventListener('dispose', gone)
    // Frames meanwhile leave it as it is.
    asked.mockClear()
    bareFrame()
    expect(ring.geometry).toBe(rough)
    expect(asked).not.toHaveBeenCalled()

    await idle()
    // Traced, and a frame is asked for: nobody else may be drawing.
    expect(outlinesKnown(relief)?.length).toBeGreaterThan(0)
    expect(asked).toHaveBeenCalledTimes(1)
    bareFrame()
    // The same ring, round the footprint and all the picture paints; what it was made of is given back.
    expect(ringOf('late')).toBe(ring)
    expect(held(ring)).toEqual(single(lineOf('late')))
    expect(held(ring)).not.toEqual(roughly('late'))
    expect(gone).toHaveBeenCalledTimes(1)
    expect(ringColor(ring)).toBe(SKY)
    // And then it is left alone.
    const exact = ring.geometry
    asked.mockClear()
    bareFrame()
    bareFrame()
    expect(ring.geometry).toBe(exact)
    expect(asked).not.toHaveBeenCalled()
  })

  it('is traced ahead in AI factory, in an idle moment: a ring that comes afterwards is exact from its first frame', async () => {
    mount(['early'])
    const relief = reliefOf('early')
    expect(outlinesKnown(relief)).toBeUndefined()
    expect(tracesWaiting()).toBe(1)
    await idle()
    expect(outlinesKnown(relief)?.length).toBeGreaterThan(0)
    tints.set('early', SKY)
    bareFrame()
    expect(held(ringOf('early'))).toEqual(single(lineOf('early')))
    expect(held(ringOf('early'))).not.toEqual(roughly('early'))
    expect(tracesWaiting()).toBe(0)
  })

  it('is not traced ahead in Basic, where no ring comes; it is when the interface becomes AI factory', async () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    mount(['plain', 'box'])
    expect(tracesWaiting()).toBe(0)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(outlinesKnown(reliefOf('plain'))).toBeUndefined()
    act(() => useUI.setState({ appMode: 'factory' }))
    expect(tracesWaiting()).toBe(1)
    await idle()
    expect(outlinesKnown(reliefOf('plain'))?.length).toBeGreaterThan(0)
  })

  it('is traced there and then for a capture: the picture is exact from its first frame', () => {
    mount(['captured', 'caught'])
    // One ring is round its footprint alone when the capture begins; the other comes during it.
    tints.set('caught', PINK)
    bareFrame()
    expect(held(ringOf('caught'))).toEqual(roughly('caught'))
    expect(outlinesKnown(reliefOf('caught'))).toBeUndefined()
    act(() => useUI.setState({ exporting: true }))
    tints.set('captured', SKY)
    bareFrame()
    // No idle moment in between.
    expect(outlinesKnown(reliefOf('caught'))?.length).toBeGreaterThan(0)
    expect(outlinesKnown(reliefOf('captured'))?.length).toBeGreaterThan(0)
    expect(held(ringOf('caught'))).toEqual(single(lineOf('caught')))
    expect(held(ringOf('captured'))).toEqual(single(lineOf('captured')))
    expect(held(ringOf('caught'))).not.toEqual(roughly('caught'))
    act(() => useUI.setState({ exporting: false }))
  })

  it('is exact as soon as its shape is selected: the selection traces it, and the ring goes round the outline in that frame', () => {
    // A picture of its own size: nothing has traced this relief.
    act(() => useDoc.getState().updateNodes(['late'], { size: { width: 150, depth: 110, height: 24 } }))
    mount(['late'])
    tints.set('late', VIOLET)
    bareFrame()
    expect(held(ringOf('late'))).toEqual(roughly('late'))
    act(() => useUI.setState({ selection: { nodeIds: ['late'], edgeIds: [] } }))
    frame()
    expect(held(ringOf('late'))).toEqual(single(lineOf('late')))
    expect(held(ringOf('late'))).not.toEqual(roughly('late'))
  })
})

describe('where the ring runs', () => {
  it('holds the footprint of its shape, on the plane the shape stands on, each point with its neighbours', async () => {
    for (const id of SHAPES) tints.set(id, VIOLET)
    mount(SHAPES)
    await settle()
    // A footprint with no notch in it is followed point for point.
    for (const id of CONVEX) expect(held(ringOf(id)), id).toEqual(single(nodeFootprint(node(id))))
    for (const id of SHAPES) {
      const ring = ringOf(id)
      const footprint = lineOf(id)
      expect(held(ring), id).toEqual(single(footprint))
      const position = ring.geometry.getAttribute('position')
      const before = ring.geometry.getAttribute('before')
      const after = ring.geometry.getAttribute('after')
      const edge = ring.geometry.getAttribute('edge')
      const n = footprint.length
      expect(position.count).toBe(n * 2)
      for (let k = 0; k < n; k++) {
        const previous = footprint[(k + n - 1) % n]
        const next = footprint[(k + 1) % n]
        for (const side of [0, 1]) {
          const v = k * 2 + side
          // On the ground under the shape, where its glow lies: not at the top of a standing figure.
          expect(position.getY(v)).toBeCloseTo(RING_LIFT, 6)
          expect([before.getX(v), before.getY(v), before.getZ(v)]).toEqual([Math.fround(previous.x), Math.fround(RING_LIFT), Math.fround(previous.z)])
          expect([after.getX(v), after.getY(v), after.getZ(v)]).toEqual([Math.fround(next.x), Math.fround(RING_LIFT), Math.fround(next.z)])
          expect(edge.getX(v)).toBe(side)
        }
      }
      // One closed band: two triangles for every side of the footprint.
      expect(ring.geometry.getIndex()?.count).toBe(n * 6)
    }
    // A standing figure stands far taller than its ring lies.
    expect(node('actor').size.height).toBeGreaterThan(RING_LIFT * 10)
  })

  it('is one closed line round artwork: round its footprint and all it paints, not round each part of the picture', async () => {
    tints.set('robot', SKY)
    mount(['robot'])
    await settle()
    expect(ringsOf('robot')).toHaveLength(1)
    const line = held(ringOf('robot'))
    expect(line).toEqual(single(lineOf('robot')))
    // The Planning tile paints a thought bubble and two small bubbles that stand off: three parts, one ring.
    const parts = partsOf('robot')
    expect(parts.length).toBeGreaterThan(1)
    // Nothing of the footprint, and nothing the marks of the selection go round, is outside it.
    for (const p of [...nodeFootprint(node('robot')), ...parts.flat()]) expect(pointInOutline(line, p) || distanceTo(line, p) < 1e-3).toBe(true)
  })

  // Every picture is traced: seconds on a busy machine.
  it('is outside what the selection outline goes round, for every built-in picture of every theme', { timeout: 60_000 }, () => {
    const ids = packArtIds()
    expect(ids.length).toBeGreaterThan(400)
    let furthest = 0
    for (const id of ids) {
      const art = packArtwork(id)
      if (!art) continue
      const size = { width: art.width, depth: art.depth, height: art.height ?? 20 }
      const footprint = artFootprint(art, size.width, size.depth)
      const parts = artOutlines(buildRelief(art, size))
      const line = ringRound([footprint, ...parts])
      expect(line.length, id).toBeGreaterThanOrEqual(3)
      for (const p of [...footprint, ...parts.flat()]) if (!pointInOutline(line, p)) furthest = Math.max(furthest, distanceTo(line, p))
    }
    // On the ring's line or inside it, never outside: the ring begins as many pixels out at every zoom, so no
    // zoom brings the two lines together.
    expect(furthest).toBeLessThan(1e-6)
  })

  it('goes round several outlines as one band, whatever order their points come in', () => {
    const square: Vec2[] = [
      { x: -50, z: -50 },
      { x: 50, z: -50 },
      { x: 50, z: 50 },
      { x: -50, z: 50 },
    ]
    // Paint that pokes out of the footprint on the right, and a speck inside it.
    const poke: Vec2[] = [
      { x: 40, z: -10 },
      { x: 60, z: -10 },
      { x: 60, z: 10 },
      { x: 40, z: 10 },
    ]
    const speck: Vec2[] = [
      { x: 0, z: 0 },
      { x: 5, z: 0 },
      { x: 0, z: 5 },
    ]
    const band = ringRound([square, poke, speck])
    expect(band).toHaveLength(6)
    for (const p of [...square, ...poke, ...speck]) expect(pointInOutline(band, p) || distanceTo(band, p) < 1e-9).toBe(true)
    // Clockwise as a footprint runs, with no dent: the line a ring can follow as it is.
    expect(ringLine(band)).toEqual(band)
    expect(ringRound([poke.slice().reverse(), speck, square.slice().reverse()])).toHaveLength(6)
    for (const p of ringEdge(band, 4, 1)) expect(distanceTo(band, p)).toBeGreaterThanOrEqual(4 - 1e-9)
    // Fewer than three distinct points between them are no outline.
    expect(ringRound([[square[0]], [square[0], square[1]]])).toEqual([])
    expect(ringRound([])).toEqual([])
  })

  it('is stretched round a footprint with dents in it: straight across each dent, nowhere inside the shape', () => {
    for (const id of ['cloud', 'robot']) {
      const footprint = nodeFootprint(node(id))
      const line = ringLine(footprint)
      expect(line.length, id).toBeGreaterThanOrEqual(3)
      expect(line.length, id).toBeLessThan(footprint.length)
      // Every point of it is a point of the footprint.
      const known = new Set(footprint.map((p) => `${p.x},${p.z}`))
      for (const p of line) expect(known.has(`${p.x},${p.z}`), id).toBe(true)
      // It runs clockwise and never turns the other way, so no pixel distance out from it can fold it.
      for (let k = 0; k < line.length; k++) {
        const a = line[k]
        const b = line[(k + 1) % line.length]
        const c = line[(k + 2) % line.length]
        expect((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), id).toBeGreaterThan(0)
      }
      // The whole footprint is on it or inside it, and it is nowhere inside the footprint.
      for (const q of footprint) expect(pointInOutline(line, q) || distanceTo(line, q) < 1e-6, id).toBe(true)
      for (const p of along(line)) if (distanceTo(footprint, p) > 1e-6) expect(pointInOutline(footprint, p), id).toBe(false)
    }
    // A footprint with no dent is left exactly as it is.
    for (const id of CONVEX) expect(ringLine(nodeFootprint(node(id))), id).toEqual(nodeFootprint(node(id)))
  })

  it('goes round an outline whichever way that runs', () => {
    const corner: Vec2[] = [
      { x: -100, z: -100 },
      { x: 0, z: -100 },
      { x: 0, z: 0 },
      { x: 100, z: 0 },
      { x: 100, z: 100 },
      { x: -100, z: 100 },
    ]
    const band = [corner[0], corner[1], corner[3], corner[4], corner[5]]
    expect(ringLine(corner)).toEqual(band)
    expect(ringLine(corner.slice().reverse())).toEqual(band)
    for (const outline of [corner, corner.slice().reverse()]) {
      expect(ringEdge(outline, 4, 1).every((p) => !pointInOutline(corner, p) && distanceTo(corner, p) >= 4 - 1e-9)).toBe(true)
    }
    // Fewer than three distinct points are no outline.
    expect(ringLine([corner[0], corner[0], corner[1]])).toEqual([])
  })

  it.each([0.25, 0.5, 1, 2, 4])('lies outside the footprint on every side, clear of the selection outline, at a zoom of %s', async (zoom) => {
    const unitsPerPixel = 1 / zoom
    for (const id of SHAPES) tints.set(id, VIOLET)
    mount(SHAPES)
    await settle()
    for (const id of SHAPES) {
      const footprint = nodeFootprint(node(id))
      const line = lineOf(id)
      const inner = ringEdge(line, RING_INNER_PX, unitsPerPixel)
      const outer = ringEdge(line, RING_OUTER_PX, unitsPerPixel)
      expect(inner).toHaveLength(held(ringOf(id)).length)
      // The selection outline runs on the footprint, and round a picture on the parts it paints; it covers
      // half its width to either side.
      const selection = (SELECTED_LINE_PX / 2) * unitsPerPixel
      for (const outline of [footprint, ...partsOf(id)]) {
        for (const p of along(inner)) {
          expect(pointInOutline(outline, p), `${id} at ${zoom}`).toBe(false)
          // A whole pixel of the sheet shows between the two lines, everywhere.
          expect(distanceTo(outline, p), `${id} at ${zoom}`).toBeGreaterThanOrEqual(selection + unitsPerPixel)
        }
      }
      for (const p of along(outer)) expect(pointInOutline(footprint, p), `${id} at ${zoom}`).toBe(false)
      // The band is as wide as it says everywhere (wider across a corner, as a mitre is), and its inner edge
      // is where it says: no nearer to the line it follows, and no further than a mitre takes it.
      for (let k = 0; k < inner.length; k++) {
        const width = Math.hypot(outer[k].x - inner[k].x, outer[k].z - inner[k].z)
        expect(width, `${id} at ${zoom}`).toBeGreaterThanOrEqual(RING_LINE_PX * unitsPerPixel - 1e-9)
        expect(distanceTo(line, inner[k]), `${id} at ${zoom}`).toBeGreaterThanOrEqual(RING_INNER_PX * unitsPerPixel - 1e-9)
        expect(distanceTo(line, inner[k]), `${id} at ${zoom}`).toBeLessThanOrEqual(RING_INNER_PX * unitsPerPixel * 4 + 1e-9)
      }
    }
  })

  it('keeps its distance from a straight side to the pixel', () => {
    tints.set('box', VIOLET)
    mount(['box'])
    const footprint = held(ringOf('box'))
    const { width, depth } = node('box').size
    for (const zoom of [0.25, 1, 4]) {
      const inner = ringEdge(footprint, RING_INNER_PX, 1 / zoom)
      const outer = ringEdge(footprint, RING_OUTER_PX, 1 / zoom)
      // A box: the ring's corners are the box's, moved out by the same distance both ways.
      expect(Math.max(...inner.map((p) => Math.abs(p.x)))).toBeCloseTo(width / 2 + RING_INNER_PX / zoom, 9)
      expect(Math.max(...inner.map((p) => Math.abs(p.z)))).toBeCloseTo(depth / 2 + RING_INNER_PX / zoom, 9)
      expect(Math.max(...outer.map((p) => Math.abs(p.x)))).toBeCloseTo(width / 2 + RING_OUTER_PX / zoom, 9)
      expect(Math.max(...outer.map((p) => Math.abs(p.z)))).toBeCloseTo(depth / 2 + RING_OUTER_PX / zoom, 9)
    }
  })
})

describe('the ring round a shape that is lit while someone presents (2.8)', () => {
  /** The lit rings in a shape's group: a lens's ring is another object, with another name. */
  function litRingsOf(id: string): RingMesh[] {
    return shape(id).children.filter((child) => child.name === LIT_RING_NAME) as RingMesh[]
  }
  beforeEach(() => {
    stageFrame.width = 1920
    stageFrame.height = 1080
  })
  afterEach(() => {
    stageFrame.width = 1
    stageFrame.height = 1
  })

  it('has nothing in the scene for a shape that is not lit: no object, so no draw call; and goes when the light goes', () => {
    mount(['box', 'cylinder'])
    expect(litRingsOf('box')).toEqual([])
    lits.set('box', 1)
    frame()
    expect(litRingsOf('box')).toHaveLength(1)
    expect(litRingsOf('cylinder')).toEqual([])
    // A lens's ring is not made for it.
    expect(allRings()).toEqual([])
    lits.delete('box')
    frame()
    expect(litRingsOf('box')).toEqual([])
  })

  it('runs outside the place of a lens’s ring, the same gap further out, and stays there when the lens goes', () => {
    tints.set('box', VIOLET)
    lits.set('box', 1)
    mount(['box'])
    expect(band(ringOf('box'))).toEqual({ inner: RING_INNER_PX, outer: RING_OUTER_PX })
    expect(band(litRingsOf('box')[0])).toEqual({ inner: RING_OUTER_PX + RING_GAP_PX, outer: RING_OUTER_PX + RING_GAP_PX + 8 })
    tints.delete('box')
    frame()
    expect(ringsOf('box')).toEqual([])
    expect(band(litRingsOf('box')[0]).inner).toBe(RING_OUTER_PX + RING_GAP_PX)
  })

  it('is 8 px wide on a stage 1920 px wide, keeps that share of any stage and is never thinner than 4 px', () => {
    const wide = (stage: number): number => litBand(stage).outer - litBand(stage).inner
    expect(wide(1920)).toBe(8)
    expect(wide(1280)).toBeCloseTo(5.3333, 3)
    expect(wide(1024)).toBeCloseTo(4.2667, 3)
    for (const stage of [900, 320, 0, Number.NaN]) expect(wide(stage), String(stage)).toBe(4)
    // A ring that is on follows the stage in the frame after the window changed.
    lits.set('box', 1)
    mount(['box'])
    stageFrame.width = 1280
    frame()
    const now = band(litRingsOf('box')[0])
    expect(now.outer - now.inner).toBeCloseTo(5.3333, 3)
  })

  it('is in the colour a selection has on the canvas, amber on a dark one and blue on a light one, and never deepened', () => {
    lits.set('box', 1)
    tints.set('box', VIOLET)
    mount(['box'])
    const { background } = useDoc.getState().doc.settings
    expect(isDark(background)).toBe(true)
    expect(ringColor(litRingsOf('box')[0])).toBe('#ffb627')
    act(() => useDoc.getState().updateSettings({ background: '#f3f5f9' }))
    frame()
    expect(ringColor(litRingsOf('box')[0])).toBe('#1f55e0')
    expect(ringColor(litRingsOf('box')[0])).toBe(selectionColor('#f3f5f9'))
    // The lens's ring on the same shape IS deepened there: the lit ring's colour answers for the canvas already.
    expect(ringColor(ringOf('box'))).toBe(mix(VIOLET, INK_DARK, RING_DEEPEN))
  })

  it('is as strong as the shape is lit, of the shape’s presence and not of its emphasis', () => {
    lits.set('box', 0.5)
    emphasis.set('box', 0.85)
    mount(['box'])
    expect(strength(litRingsOf('box')[0])).toBe(0.5)
    lits.set('box', 1)
    frame()
    expect(strength(litRingsOf('box')[0])).toBe(1)
    layers.set(node('box').layerId, 0.4)
    frame()
    expect(strength(litRingsOf('box')[0])).toBe(0.4)
  })

  it('says where a name beside it begins: at its outer edge and 2 px of air, on any stage', () => {
    for (const stage of [1920, 1280, 1024, 900, 0]) expect(litNameClear(stage), String(stage)).toBe(litBand(stage).outer + 2)
    expect(litNameClear(1920)).toBe(18.25)
    expect(litNameClear(1280)).toBeCloseTo(15.5833, 3)
    expect(litNameClear(1024)).toBeCloseTo(14.5167, 3)
  })

  it('has the name under its shape begin at its outer edge and 2 px in the flat view, at any zoom; a name that is clear of it where it lies stays', () => {
    lits.set('person', 1)
    mount(['person'])
    for (const zoom of [0.73, 1.09, 0.34]) {
      look(zoom)
      frame()
      expect(nameFromEdge('person'), String(zoom)).toBeCloseTo(18.25, 6)
      expect(nameSouth('person'), String(zoom)).toBeCloseTo(node('person').size.depth / 2 + litNameClear(1920) / zoom, 6)
    }
    // At 300 per cent the 8 units the name always keeps are 24 px: outside the ring already.
    look(3)
    frame()
    expect(nameSouth('person')).toBe(node('person').size.depth / 2 + CAPTION_GAP)
  })

  it('takes the name out as it comes, by as much as the shape is lit, and the name is back where it always lies, to the unit, when the light goes', () => {
    const rest = node('person').size.depth / 2 + CAPTION_GAP
    mount(['person'])
    look(0.73)
    frame()
    expect(nameSouth('person')).toBe(rest)
    lits.set('person', 0.5)
    frame()
    expect(nameSouth('person')).toBeCloseTo(rest + 0.5 * (litNameClear(1920) / 0.73 - CAPTION_GAP), 6)
    lits.set('person', 1)
    frame()
    expect(nameSouth('person')).toBeCloseTo(rest + (litNameClear(1920) / 0.73 - CAPTION_GAP), 6)
    lits.delete('person')
    frame()
    expect(nameSouth('person')).toBe(rest)
  })

  it('says how far the name lies from where it rests, for the line that hangs under it: 12 px at 78 per cent on a stage 1920 px wide, nothing at rest, nothing once the shape is taken down', () => {
    const out = litNameClear(1920) / 0.78 - CAPTION_GAP
    mount(['person'])
    look(0.78)
    frame()
    expect(nameStep('person')).toBe(0)
    lits.set('person', 1)
    frame()
    expect(nameStep('person')).toBeCloseTo(out, 6)
    expect(nameStep('person') * 0.78).toBeCloseTo(12.01, 2)
    // It is where the name lies, to the unit.
    expect(nameSouth('person')).toBeCloseTo(node('person').size.depth / 2 + CAPTION_GAP + nameStep('person'), 6)
    lits.set('person', 0.5)
    frame()
    expect(nameStep('person')).toBeCloseTo(out / 2, 6)
    lits.delete('person')
    frame()
    expect(nameStep('person')).toBe(0)
    lits.set('person', 1)
    frame()
    expect(nameStep('person')).toBeCloseTo(out, 6)
    mount([])
    expect(nameStep('person')).toBe(0)
  })

  it('keeps the name as far from it on the screen where the 3D view sees the sheet at a slant', () => {
    lits.set('person', 1)
    mount(['person'])
    look(0.73, 35)
    frame()
    expect(nameFromEdge('person')).toBeCloseTo(18.25, 6)
    // The sheet is seen squashed there: the name lies further south on it for the same pixels.
    expect(nameSouth('person')).toBeGreaterThan(node('person').size.depth / 2 + litNameClear(1920) / 0.73)
  })

  it('moves no name in Basic, where no shape is lit: the name lies in the shape as the drawing has it, with no ring of work and with one, whole or faint', () => {
    const rest = node('person').size.depth / 2 + CAPTION_GAP
    act(() => useUI.setState({ appMode: 'basic' }))
    mount(['person'])
    look(0.5)
    frame()
    expect(nameSouth('person')).toBe(rest)
    workings.set('person', { own: false, strength: 1, beats: true })
    frame()
    expect(nameSouth('person')).toBe(rest)
    workings.set('person', { own: false, strength: 0.4, beats: false })
    frame()
    expect(nameSouth('person')).toBe(rest)
    workings.delete('person')
    frame()
    expect(nameSouth('person')).toBe(rest)
  })

  it('takes no ray: a press on it reaches what is behind', () => {
    lits.set('box', 1)
    mount(['box'])
    // No ray cast in a test can tell: the mesh holds a strip of no width on the outline (the graphics card widens
    // it, ring.ts), which a ray misses whatever the mesh answers. So what lets a press through is asked itself.
    expect(litRingsOf('box')[0].raycast).toBe(noRaycast)
  })

  it('is not worn by a shape that is leaving, and Basic has no piece for it', () => {
    lits.set('box', 1)
    mount(['box'])
    expect(litRingsOf('box')).toHaveLength(1)
    act(() => useUI.setState({ appMode: 'basic' }))
    frame()
    expect(litRingsOf('box')).toEqual([])
    act(() => useUI.setState({ appMode: 'factory' }))
    frame()
    expect(litRingsOf('box')).toHaveLength(1)
    const doc = useDoc.getState().doc
    show(<LeavingNodeMesh node={doc.nodes.box} doc={doc} leaving={{ progress: 0.2 }} />)
    frame()
    expect(shape('box', true).children.filter((child) => child.name === LIT_RING_NAME)).toEqual([])
  })
})
