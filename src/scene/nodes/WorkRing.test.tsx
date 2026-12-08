// @vitest-environment jsdom
import { act } from 'react'
import { Group, Mesh, OrthographicCamera, Vector3 } from 'three'
import type * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The ring round a shape that is working on something (`WorkRing` of NodeRing.tsx; its rules are
 * src/runDebug/working.ts): what is in the scene for it and what it is painted with, on the stage the tests of
 * a shape's other two rings are played on (ringStage.testkit.tsx), with the same stand-ins for what a shape is
 * told (ringLooks.testkit.tsx).
 */

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)

import { INK_DARK, INK_LIGHT, mix } from '../../model/colors'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { stageFrame } from '../factory/frame'
import { LINE_SIGN_ORDER } from '../factory/signRules'
import { setTextBoxes } from '../factory/stageText'
import { NAME_ORDER, nameDrawOrder } from '../names/nameRules'
import { ORDER, noRaycast, RING_DEEPEN, RING_GAP_PX, RING_ORDER, WORK_NAME_OUTLINE_PX, WORK_RING_ORDER, WORK_WASH_ORDER } from './constants'
import { CAPTION_GAP } from './labelLayout'
import { LeavingNodeMesh } from './NodeMesh'
import { LIT_RING_NAME, litBand, RING_INNER_PX, RING_OUTER_PX, ringColor, ringGround, ringPoints, WORK_GROUND_NAME, WORK_RING_COLOR, WORK_RING_NAME, workBand, workStrength, workWash } from './ring'
import type { RingMesh } from './ring'
import { beat, emphasis, layers, lits, tints, VIOLET, workings } from './ringLooks.testkit'
import { allRings, band, bareFrame, closeStage, frame, look, mount, nameSouth, node, openStage, ringOf, shape, show, state, strength } from './ringStage.testkit'

beforeEach(openStage)
afterEach(closeStage)

describe('the ring round a shape that is working on something', () => {
  const WHOLE = { own: false, strength: 1, beats: true }
  const GREEN = '#2fc55e'

  /** A camera that looks straight down on the stage, a pixel of an 800 by 600 stage for every unit. */
  function above(): THREE.Camera {
    const camera = new OrthographicCamera(-400, 400, 300, -300, 1, 2000)
    camera.position.set(0, 1000, 0)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    return camera
  }
  /** Has a ring decide what it draws, as the renderer has it do before it draws the first of its two meshes: its ground's. */
  function drawnBy(ring: RingMesh, camera: THREE.Camera): void {
    ring.updateWorldMatrix(true, false)
    ;(ringGround(ring)!.onBeforeRender as unknown as (renderer: null, scene: null, camera: THREE.Camera) => void)(null, null, camera)
  }
  /** Which of its triangles the mesh of a ring's ground draws: the ground's, after the outline's and the band's; none where the ground is not washed. */
  const groundDrawn = (ring: RingMesh) => ({ ...ringGround(ring)!.geometry.drawRange })

  /** The rings of work in a shape's group: a lens's ring and the lit one are other objects, with other names. */
  function workRingsOf(id: string, leaving = false): RingMesh[] {
    return shape(id, leaving).children.filter((child) => child.name === WORK_RING_NAME) as RingMesh[]
  }
  const wide = (ring: RingMesh): number => band(ring).outer - band(ring).inner
  /** The colour of the hairline a ring wears outside its edges; null for a ring that wears none. */
  const ringInk = (ring: RingMesh): string | null => (ring.material.uniforms.hairline.value > 0 ? `#${(ring.material.uniforms.ink.value as THREE.Color).getHexString()}` : null)

  beforeEach(() => {
    workings.clear()
    beat.full = 1
    stageFrame.width = 1280
    stageFrame.height = 720
  })
  afterEach(() => {
    workings.clear()
    beat.full = 1
    stageFrame.width = 1
    stageFrame.height = 1
  })

  it('has nothing in the scene for a shape that does not work: no object, so no draw call; and goes when the work ends', () => {
    mount(['box', 'cylinder'])
    expect(workRingsOf('box')).toEqual([])
    workings.set('box', WHOLE)
    frame()
    expect(workRingsOf('box')).toHaveLength(1)
    expect(workRingsOf('cylinder')).toEqual([])
    // Neither a lens's ring nor the lit one is made for it.
    expect(allRings()).toEqual([])
    expect(shape('box').children.filter((child) => child.name === LIT_RING_NAME)).toEqual([])
    workings.delete('box')
    frame()
    expect(workRingsOf('box')).toEqual([])
  })

  it('is one green for every shape, the tone of what goes well, and that green deepened 42% towards ink on a light diagram', () => {
    expect(WORK_RING_COLOR).toBe(GREEN)
    workings.set('box', WHOLE).set('robot', { ...WHOLE, own: true })
    mount(['box', 'robot'])
    expect(ringColor(workRingsOf('box')[0])).toBe(GREEN)
    expect(ringColor(workRingsOf('robot')[0])).toBe(GREEN)
    act(() => useDoc.getState().updateSettings({ background: '#f3f5f9' }))
    frame()
    expect(ringColor(workRingsOf('box')[0])).toBe(mix(GREEN, INK_DARK, RING_DEEPEN))
  })

  it('takes the innermost place that is free: at the shape, where the lit ring would begin beside a lens’s ring, outside the lit ring round a lit shape', () => {
    expect(workBand(1280, false, false, false, 0)).toEqual({ inner: RING_INNER_PX, outer: RING_INNER_PX + 3 })
    expect(workBand(1280, true, false, false, 0).inner).toBe(RING_OUTER_PX + RING_GAP_PX)
    expect(workBand(1280, false, true, false, 0).inner).toBe(litBand(1280).outer + RING_GAP_PX)
    expect(workBand(1280, true, true, false, 0).inner).toBe(litBand(1280).outer + RING_GAP_PX)
    // And so it is drawn, in the frame in which the other rings come and go.
    tints.set('box', VIOLET)
    workings.set('box', WHOLE)
    mount(['box'])
    expect(band(ringOf('box'))).toEqual({ inner: RING_INNER_PX, outer: RING_OUTER_PX })
    expect(band(workRingsOf('box')[0]).inner).toBe(RING_OUTER_PX + RING_GAP_PX)
    lits.set('box', 1)
    frame()
    expect(band(workRingsOf('box')[0]).inner).toBe(litBand(1280).outer + RING_GAP_PX)
    tints.delete('box')
    lits.delete('box')
    frame()
    expect(band(workRingsOf('box')[0]).inner).toBe(RING_INNER_PX)
  })

  it('beats between 3 px and 4.5 px wide and between three quarters and all of its strength, by the stage’s one beat, and nothing is made in a frame', () => {
    expect(workStrength(0)).toBe(0.75)
    expect(workStrength(1)).toBe(1)
    workings.set('box', WHOLE)
    beat.full = 0
    mount(['box'])
    const ring = workRingsOf('box')[0]
    const { geometry, material } = ring
    expect(wide(ring)).toBe(3)
    expect(strength(ring)).toBeCloseTo(0.75, 12)
    beat.full = 0.5
    bareFrame()
    expect(wide(ring)).toBeCloseTo(3.75, 12)
    expect(strength(ring)).toBeCloseTo(0.875, 12)
    beat.full = 1
    bareFrame()
    expect(wide(ring)).toBe(4.5)
    expect(strength(ring)).toBe(1)
    expect(workRingsOf('box')[0]).toBe(ring)
    expect(ring.geometry).toBe(geometry)
    expect(ring.material).toBe(material)
  })

  it('is the wider one round the shape that works on the piece of work in hand: 4 px to 7 px', () => {
    workings.set('box', { ...WHOLE, own: true })
    beat.full = 0
    mount(['box'])
    expect(wide(workRingsOf('box')[0])).toBe(4)
    beat.full = 1
    bareFrame()
    expect(wide(workRingsOf('box')[0])).toBe(7)
  })

  it('stands steady at the foot where its look says it does not beat: a shape at work while another holds the piece in hand, and the faint ring after the work', () => {
    workings.set('box', { ...WHOLE, beats: false }).set('cylinder', { own: false, strength: 0.3, beats: false })
    beat.full = 0.8
    mount(['box', 'cylinder'])
    expect(wide(workRingsOf('box')[0])).toBe(3)
    expect(strength(workRingsOf('box')[0])).toBeCloseTo(0.75, 12)
    expect(wide(workRingsOf('cylinder')[0])).toBe(3)
    expect(strength(workRingsOf('cylinder')[0])).toBeCloseTo(0.3 * 0.75, 12)
    beat.full = 0.2
    bareFrame()
    expect(wide(workRingsOf('box')[0])).toBe(3)
    expect(strength(workRingsOf('cylinder')[0])).toBeCloseTo(0.3 * 0.75, 12)
  })

  it('at its top never passes half the gap to the nearest neighbour as the largest example shows it at 15 per cent: 7.8 px', () => {
    expect(workBand(1280, false, false, false, 1).outer).toBe(7.75)
    expect(workBand(1280, false, false, false, 1).outer).toBeLessThanOrEqual(7.8)
    // The one ring of the piece in hand may reach further.
    expect(workBand(1280, false, false, true, 1).outer).toBe(10.25)
  })

  it('asks for its own next frame while the beat still plays, and for none once the beat stands or where it does not beat', () => {
    mount([])
    // Listened for before the shape is there: its pieces keep the function they were given when they were drawn.
    const asked = vi.spyOn(state(), 'invalidate')
    workings.set('box', WHOLE)
    beat.full = 0.4
    mount(['box'])
    asked.mockClear()
    bareFrame()
    expect(asked).toHaveBeenCalled()
    // The beat stands: 1 and nothing else says so.
    beat.full = 1
    bareFrame()
    asked.mockClear()
    for (let k = 0; k < 3; k++) bareFrame()
    expect(asked).not.toHaveBeenCalled()
    // A ring that stands steady asks for nothing, whatever the beat does elsewhere.
    workings.set('box', { ...WHOLE, beats: false })
    beat.full = 0.4
    bareFrame()
    asked.mockClear()
    for (let k = 0; k < 3; k++) bareFrame()
    expect(asked).not.toHaveBeenCalled()
  })

  it('is as strong as its shape is there, not as far as the shape has stepped back, and fades with its layer', () => {
    workings.set('box', WHOLE)
    emphasis.set('box', 0.25)
    mount(['box'])
    expect(strength(workRingsOf('box')[0])).toBe(1)
    layers.set(node('box').layerId, 0.4)
    frame()
    expect(strength(workRingsOf('box')[0])).toBe(0.4)
  })

  it('is part of the picture and takes no ray: drawn after the work of a run and before what is printed at a shape, and a press on it reaches what is behind', () => {
    tints.set('box', VIOLET)
    workings.set('box', WHOLE)
    mount(['box'])
    const ring = workRingsOf('box')[0]
    // The run's tiles are drawn at 50, a connector's tags at 55, a shape's numbers at 60 and the sign of a wait at 62.
    expect(ring.renderOrder).toBe(WORK_RING_ORDER)
    expect(WORK_RING_ORDER).toBeGreaterThan(50)
    expect(WORK_RING_ORDER).toBeLessThan(55)
    // A lens's ring stays where the rings are drawn, under the work.
    expect(ringOf('box').renderOrder).toBe(RING_ORDER)
    expect(ring.material.depthTest).toBe(true)
    expect(ring.raycast).toBe(noRaycast)
  })

  it('wears a hairline of the canvas’s ink outside both its edges, 1 px of the stage, which follows the canvas; a lens’s ring and the lit one wear none', () => {
    tints.set('box', VIOLET)
    lits.set('box', 1)
    workings.set('box', WHOLE)
    mount(['box'])
    const ring = workRingsOf('box')[0]
    expect(ring.material.uniforms.hairline.value).toBe(1)
    expect(ringInk(ring)).toBe(INK_LIGHT)
    // The colour keeps its band: the hairline is outside it.
    expect(wide(ring)).toBe(4.5)
    expect(ringInk(ringOf('box'))).toBeNull()
    expect(ringInk(shape('box').children.find((child) => child.name === LIT_RING_NAME) as RingMesh)).toBeNull()
    act(() => useDoc.getState().updateSettings({ background: '#f3f5f9' }))
    frame()
    expect(ringInk(workRingsOf('box')[0])).toBe(INK_DARK)
  })

  it('is worn in Basic too, where the data flow says which shape holds a dot, and not by a shape that is leaving', () => {
    workings.set('box', WHOLE)
    mount(['box'])
    expect(workRingsOf('box')).toHaveLength(1)
    act(() => useUI.setState({ appMode: 'basic' }))
    frame()
    expect(workRingsOf('box')).toHaveLength(1)
    expect(wide(workRingsOf('box')[0])).toBe(4.5)
    workings.delete('box')
    frame()
    expect(workRingsOf('box')).toEqual([])
    workings.set('box', WHOLE)
    act(() => useUI.setState({ appMode: 'factory' }))
    frame()
    expect(workRingsOf('box')).toHaveLength(1)
    const doc = useDoc.getState().doc
    show(<LeavingNodeMesh node={doc.nodes.box} doc={doc} leaving={{ progress: 0.2 }} />)
    frame()
    expect(workRingsOf('box', true)).toEqual([])
  })

  it('moves no name: the name under a working shape lies where it always lies, with the ring whole, through its beat, round the piece in hand and when the work has ended', () => {
    const rest = node('person').size.depth / 2 + CAPTION_GAP
    mount(['person'])
    look(0.5)
    frame()
    expect(nameSouth('person')).toBe(rest)
    workings.set('person', WHOLE)
    frame()
    expect(workRingsOf('person')).toHaveLength(1)
    expect(nameSouth('person')).toBe(rest)
    beat.full = 0
    workings.set('person', { ...WHOLE, own: true })
    frame()
    expect(nameSouth('person')).toBe(rest)
    workings.delete('person')
    frame()
    expect(nameSouth('person')).toBe(rest)
  })

  it('is not drawn where a readable name stands: as it is drawn its material reads the names of the stage’s book, those in hand and the others, each box with the air of a name round it; a lens’s ring and the lit one are drawn whole', () => {
    const boxesOf = (ring: RingMesh): number[][] => (ring.material.uniforms.names.value as THREE.Vector4[]).slice(0, ring.material.uniforms.nameCount.value).map((box) => box.toArray())
    const drawn = (ring: RingMesh): void => drawnBy(ring, above())
    setTextBoxes('hand', [{ x: 100, y: 200, width: 60, height: 12 }])
    setTextBoxes('names', [{ x: 300, y: 40, width: 80, height: 12 }, { x: 10, y: 20, width: 30, height: 12 }])
    workings.set('box', WHOLE)
    tints.set('box', VIOLET)
    lits.set('box', 1)
    mount(['box'])
    frame()
    const [ring] = workRingsOf('box')
    expect(ring.material.defines).toHaveProperty('CLEAR_OF_NAMES')
    expect(ring.material.fragmentShader).toMatch(/#ifdef CLEAR_OF_NAMES[\s\S]*discard;[\s\S]*#endif/)
    drawn(ring)
    expect(boxesOf(ring)).toEqual([
      [98, 198, 162, 214],
      [298, 38, 382, 54],
      [8, 18, 42, 34],
    ])
    // A name that has gone, or moved, is read at the next drawing.
    setTextBoxes('names', [{ x: 10, y: 60, width: 30, height: 12 }])
    drawn(ring)
    expect(boxesOf(ring)).toEqual([
      [98, 198, 162, 214],
      [8, 58, 42, 74],
    ])
    setTextBoxes('hand', [])
    setTextBoxes('names', [])
    drawn(ring)
    expect(boxesOf(ring)).toEqual([])
    for (const other of [ringOf('box'), shape('box').children.find((child) => child.name === LIT_RING_NAME) as RingMesh]) {
      expect(other.material.defines).not.toHaveProperty('CLEAR_OF_NAMES')
      expect(other.material.uniforms.names).toBeUndefined()
    }
  })

  it('where the names leave less than half of the ring, the shape’s own ground is washed in the ring’s colour, at the top of the shape, and beats with it; under a name that stands on the shape itself it is drawn whole', () => {
    stageFrame.width = 800
    stageFrame.height = 600
    workings.set('box', WHOLE)
    mount(['box'])
    frame()
    const [ring] = workRingsOf('box')
    const n = ringPoints(ring)
    const camera = above()
    // Where the camera puts the shape on the stage: the box of its outline, in pixels.
    ring.updateWorldMatrix(true, false)
    const at = ring.geometry.getAttribute('position')
    const xs: number[] = []
    const ys: number[] = []
    for (let k = 0; k < n; k++) {
      const p = new Vector3().fromBufferAttribute(at, 2 * k).applyMatrix4(ring.matrixWorld).project(camera)
      xs.push(((p.x + 1) / 2) * 800)
      ys.push(((1 - p.y) / 2) * 600)
    }
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const band = 6 * n
    // The mesh holds the ground after the band: a point for each point of the line and one in their middle, at the top
    // of the shape; and after it the eight corners of the outline round the shape's own name.
    expect(at.count).toBe(3 * n + 1 + 8)
    expect(at.getY(2 * n)).toBeGreaterThan(at.getY(0))
    expect(ring.geometry.getIndex()!.count).toBe(band + 3 * n + 24)

    // No name near: the band alone.
    drawnBy(ring, camera)
    expect(ring.userData.mark).toBe('ring')
    expect(ring.userData.left).toBe(1)
    expect(ring.geometry.drawRange).toEqual({ start: 24, count: band })
    expect(groundDrawn(ring).count).toBe(0)

    // Far out a name is wider than the shape: one under it and one over it take the band's two long runs.
    setTextBoxes('names', [
      { x: left - 60, y: bottom + 3, width: right - left + 120, height: 16 },
      { x: left - 60, y: top - 19, width: right - left + 120, height: 16 },
    ])
    drawnBy(ring, camera)
    expect(ring.userData.left).toBeLessThan(0.5)
    expect(ring.userData.mark).toBe('ground')
    // The band stays the ring's own mesh's; the ground is its ground's mesh's, from the same points and with the same paint.
    expect(ring.geometry.drawRange).toEqual({ start: 24, count: band })
    expect(groundDrawn(ring)).toEqual({ start: 24 + band, count: Number.POSITIVE_INFINITY })
    expect(ringGround(ring)!.geometry.getAttribute('position')).toBe(at)
    expect(ringGround(ring)!.geometry.getIndex()).toBe(ring.geometry.getIndex())
    expect(ringGround(ring)!.material).toBe(ring.material)
    expect(ring.material.uniforms.washWhole.value).toBe(0)
    // It beats as the ring beats: fuller at the top of a beat than at its foot.
    beat.full = 0
    frame()
    expect(ring.material.uniforms.wash.value).toBe(workWash(0))
    beat.full = 1
    frame()
    expect(ring.material.uniforms.wash.value).toBe(workWash(1))
    expect(workWash(1)).toBeGreaterThan(workWash(0))

    // A neighbour's name stands on the shape itself: without the wash under it the shape would wear nothing.
    setTextBoxes('names', [{ x: left - 60, y: top - 12, width: right - left + 120, height: bottom - top + 24 }])
    drawnBy(ring, camera)
    expect(ring.userData.left).toBe(0)
    expect(ring.userData.mark).toBe('groundWhole')
    expect(ring.material.uniforms.washWhole.value).toBe(1)

    // What is printed over the ring counts as the names do: a line under the shape and a card over it.
    setTextBoxes('names', [])
    setTextBoxes('badges', [{ x: left - 60, y: bottom + 3, width: right - left + 120, height: 16 }])
    setTextBoxes('plates', [{ x: left - 60, y: top - 19, width: right - left + 120, height: 16 }])
    drawnBy(ring, camera)
    expect(ring.userData.mark).toBe('ground')

    // The names gone again: the band alone, as it was.
    setTextBoxes('badges', [])
    setTextBoxes('plates', [])
    drawnBy(ring, camera)
    expect(ring.userData.mark).toBe('ring')
    expect(ring.geometry.drawRange).toEqual({ start: 24, count: band })
    expect(groundDrawn(ring).count).toBe(0)
    // A lens's ring holds no ground and decides nothing.
    tints.set('box', VIOLET)
    frame()
    expect(ringOf('box').geometry.getAttribute('position').count).toBe(2 * ringPoints(ringOf('box')))
    expect(ringGround(ringOf('box'))).toBeUndefined()
  })

  it('the ground is drawn under every name’s letters, by a mesh of its own under the ring’s: before the first readable name, whatever the ring’s own place is, and it goes round what the shape becomes', () => {
    workings.set('box', WHOLE)
    mount(['box'])
    frame()
    const [ring] = workRingsOf('box')
    const ground = ringGround(ring)!
    expect(ring.children).toEqual([ground])
    expect(ground.name).toBe(WORK_GROUND_NAME)
    // The names are drawn from 45 on (scene/names/nameRules.ts), the signs on the lines at 44, the work of a run at 50.
    expect(ground.renderOrder).toBe(WORK_WASH_ORDER)
    expect(WORK_WASH_ORDER).toBeLessThan(nameDrawOrder(0))
    expect(nameDrawOrder(0)).toBe(NAME_ORDER)
    expect(WORK_WASH_ORDER).toBeGreaterThan(LINE_SIGN_ORDER)
    // It is drawn before the band, of a ring as it is and of a selected shape's: so it is the one that decides for both.
    expect(WORK_WASH_ORDER).toBeLessThan(Math.min(WORK_RING_ORDER, ORDER.glow + 1))
    expect(ring.onBeforeRender).toBe(Mesh.prototype.onBeforeRender)
    expect(ground.onBeforeRender).not.toBe(Mesh.prototype.onBeforeRender)
    expect(ground.raycast).toBe(noRaycast)
    // The shape is selected: the band is drawn after its glow, the ground stays under the names.
    act(() => useUI.setState({ selection: { nodeIds: ['box'], edgeIds: [] } }))
    frame()
    expect(ring.renderOrder).toBe(ORDER.glow + 1)
    expect(ground.renderOrder).toBe(WORK_WASH_ORDER)
    // Resized: both go round what the shape is now, one set of points for the two.
    const before = ring.geometry
    const washed = ground.geometry
    const gone = vi.fn()
    washed.addEventListener('dispose', gone)
    act(() => useDoc.getState().updateNodes(['box'], { size: { width: 220, height: 60, depth: 90 } }))
    frame()
    const [now] = workRingsOf('box')
    expect(now).toBe(ring)
    expect(ring.geometry).not.toBe(before)
    expect(ringGround(ring)).toBe(ground)
    expect(gone).toHaveBeenCalledTimes(1)
    expect(ground.geometry).not.toBe(washed)
    expect(ground.geometry.getAttribute('position')).toBe(ring.geometry.getAttribute('position'))
    expect(ground.geometry.drawRange.count).toBe(0)
  })

  it('far out, where the ground that is washed is less than 24 px across, the ring draws an outline round its shape’s own readable name: where the names say it stands, only while it is shown, and never closer in', () => {
    stageFrame.width = 800
    stageFrame.height = 600
    workings.set('box', WHOLE)
    mount(['box'])
    frame()
    const [ring] = workRingsOf('box')
    const n = ringPoints(ring)
    /** A camera that looks straight down, `units` of the drawing for every pixel of an 800 by 600 stage. */
    const far = (units: number): THREE.Camera => {
      const camera = new OrthographicCamera(-400 * units, 400 * units, 300 * units, -300 * units, 1, 20000)
      camera.position.set(0, 10000, 0)
      camera.up.set(0, 0, -1)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      return camera
    }
    /** The box of the shape's outline on the stage, in pixels. */
    const onStage = (camera: THREE.Camera) => {
      ring.updateWorldMatrix(true, false)
      const at = ring.geometry.getAttribute('position')
      const xs: number[] = []
      const ys: number[] = []
      for (let k = 0; k < n; k++) {
        const p = new Vector3().fromBufferAttribute(at, 2 * k).applyMatrix4(ring.matrixWorld).project(camera)
        xs.push(((p.x + 1) / 2) * 800)
        ys.push(((1 - p.y) / 2) * 600)
      }
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
    }
    /** The shape's own name under it and a neighbour's name on the shape itself, as far out as `camera` is: the names keep their size. */
    const names = (camera: THREE.Camera) => {
      const { left, right, top, bottom } = onStage(camera)
      const own = { x: Math.round((left + right) / 2) - 30, y: Math.round(bottom) + 3, width: 60, height: 16 }
      setTextBoxes('hand', [own])
      setTextBoxes('names', [{ x: left - 10, y: top - 10, width: right - left + 20, height: bottom - top + 11 }])
      return { own, across: Math.max(right - left, bottom - top) }
    }
    // What the names leave in the scene for whoever looks: a mesh `name:<shape id>` in the group `shape-names`.
    const group = new Group()
    group.name = 'shape-names'
    const plate = new Mesh()
    plate.name = 'name:box'
    const shown = { value: 1 }
    plate.material = { uniforms: { opacity: shown } } as unknown as THREE.Material
    group.add(plate)
    state().scene.add(group)
    const outline = () => ({ named: ring.userData.named, start: ring.geometry.drawRange.start, count: ring.geometry.drawRange.count })

    // Ten units for a pixel: the shape is a few pixels across, its ground is washed whole under the neighbour's name.
    const camera = far(10)
    const { own, across } = names(camera)
    expect(across).toBeLessThan(WORK_NAME_OUTLINE_PX.small)
    plate.userData = { box: own }
    drawnBy(ring, camera)
    expect(ring.userData.mark).toBe('groundWhole')
    // The outline's triangles stand first in the mesh: all of it is drawn, round the box the name says.
    expect(outline()).toEqual({ named: own, start: 0, count: 24 + 6 * n })
    expect(groundDrawn(ring)).toEqual({ start: 24 + 6 * n, count: Number.POSITIVE_INFINITY })
    expect((ring.material.uniforms.nameBox.value as THREE.Vector4).toArray()).toEqual([own.x, own.y, own.x + own.width, own.y + own.height])

    // The name is not shown (it has gone, or "Readable names" is off): the ground alone.
    shown.value = 0
    drawnBy(ring, camera)
    expect(ring.userData.mark).toBe('groundWhole')
    expect(outline()).toEqual({ named: null, start: 24, count: 6 * n })
    expect(groundDrawn(ring)).toEqual({ start: 24 + 6 * n, count: Number.POSITIVE_INFINITY })
    shown.value = 1
    plate.visible = false
    drawnBy(ring, camera)
    expect(outline().named).toBeNull()
    plate.visible = true
    drawnBy(ring, camera)
    expect(outline().named).toBe(own)

    // Another name stands whole inside the outline: the line would go round both.
    const { left, right, top, bottom } = onStage(camera)
    setTextBoxes('names', [
      { x: left - 10, y: top - 10, width: right - left + 20, height: bottom - top + 11 },
      { x: own.x + 10, y: own.y + 2, width: 30, height: 12 },
    ])
    drawnBy(ring, camera)
    expect(ring.userData.mark).toBe('groundWhole')
    expect(outline()).toEqual({ named: null, start: 24, count: 6 * n })

    // Closer in the ground is 24 px across or more: the mark on the shape tells by itself.
    const near = far(2)
    const closer = names(near)
    expect(closer.across).toBeGreaterThanOrEqual(WORK_NAME_OUTLINE_PX.small)
    plate.userData = { box: closer.own }
    drawnBy(ring, near)
    expect(ring.userData.mark).not.toBe('ring')
    expect(outline()).toEqual({ named: null, start: 24, count: 6 * n })

    // A leaving shape's ring and a ring with no names in its drawing find no name.
    state().scene.remove(group)
    const again = names(camera)
    drawnBy(ring, camera)
    expect(ring.userData.mark).toBe('groundWhole')
    expect(again.across).toBeLessThan(WORK_NAME_OUTLINE_PX.small)
    expect(outline().named).toBeNull()
    setTextBoxes('hand', [])
    setTextBoxes('names', [])
  })
})
