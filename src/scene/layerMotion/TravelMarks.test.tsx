// @vitest-environment jsdom
import { act } from 'react'
import type { BufferGeometry, Object3D, Side, Color as ThreeColor } from 'three'
import { Color, DoubleSide, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inkFor } from '../../model/colors'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ORDER, WIDTH } from '../layerCarry/plates'
import { mountOnStage } from '../layerCarry/testing'
import type { TestStage } from '../layerCarry/testing'
import { LayerSheets } from '../LayerSheets'
import { actIsOver } from '../stage/sheets/pulseTesting'
import { sheetColors } from '../stage/sheets/palette'
import { stageView } from '../stage/viewState'
import { travelsNow, TRAVEL_MS } from './motion'
import { MOST_MARKED, RING } from './ring'

/**
 * The marks of a shape on its way to another layer, drawn by the real component on a stage with no graphics card
 * behind it (the sheets' component mounts them): the ring of the flat view, and in 3D the outline of the place
 * the shape left with its upright line. Five layers 240 apart, bottom to top `l0` (the ground) to `l4`, each
 * with a colour of its own; the shape `a` is 120 by 80 and stands at 300, 200 on `l0`. The stage shows 2 pixels
 * a unit, so the ring's reach in units is half of `RING.out`. The wall's clock, which a travel goes by, is the test's own.
 */

const COLOURS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#a855f7']
const view = { ...stageView }
let stage: TestStage
let clock: number

const send = (ids: readonly ID[], layerId: ID): Promise<void> =>
  act(async () => {
    useDoc.getState().moveNodesToLayer(ids, layerId)
    await actIsOver()
  })

function frameAt(now: number): void {
  clock = now
  stage.frame()
}

type MarkLine = Object3D & { geometry: BufferGeometry; material: { color: ThreeColor; opacity: number; linewidth: number; depthTest: boolean; visible: boolean; side: Side } }
const marks = (name: string) => stage.named(name) as MarkLine[]
const rings = () => marks('travel-ring')

/**
 * Whether the stage draws a mark: the line, everything it hangs in and what it is painted with are all in the
 * picture, and the line is not turned inside out. A wide line is a strip that faces the camera: where what it
 * hangs in mirrors it, three.js takes the strip for the back of a surface and paints none of a one-sided line.
 */
function drawn(mark: MarkLine | undefined): boolean {
  if (!mark || !mark.material.visible) return false
  for (let at: Object3D | null = mark; at; at = at.parent) if (!at.visible) return false
  mark.updateWorldMatrix(true, false)
  return mark.material.side === DoubleSide || mark.matrixWorld.determinant() >= 0
}

/** How far outside the shape `a` the ring stands on each side, in pixels of the page. */
function standsOut(ring: MarkLine): { left: number; right: number; top: number; bottom: number } {
  const ends = ring.geometry.getAttribute('instanceStart').array
  const xs = [ends[0], ends[6], ends[12], ends[18]]
  const zs = [ends[2], ends[8], ends[14], ends[20]]
  const px = (units: number) => +(units * stageView.scale).toFixed(3)
  return { left: px(240 - Math.min(...xs)), right: px(Math.max(...xs) - 360), top: px(160 - Math.min(...zs)), bottom: px(Math.max(...zs) - 240) }
}
const allSides = (px: number) => ({ left: px, right: px, top: px, bottom: px })

beforeEach(() => {
  clock = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  const doc = createDocument('Ring')
  doc.layers = COLOURS.map((color, i) => ({ ...createLayer(`Layer ${i}`, i, `l${i}`), color }))
  doc.groundLayerId = 'l0'
  doc.settings = { ...doc.settings, layerSpacing: 240, showLayerPlanes: false, showGrid: false }
  doc.nodes.a = createNode({ id: 'a', layerId: 'l0', kind: 'box', x: 300, z: 200, size: { width: 120, depth: 80 }, label: '' })
  for (let i = 0; i < MOST_MARKED; i++) doc.nodes[`more${i}`] = createNode({ id: `more${i}`, layerId: 'l0', kind: 'box', x: 600 + i * 200, z: 900, label: '' })
  // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on every layer.
  for (const layer of doc.layers) doc.nodes[`stays-${layer.id}`] = createNode({ id: `stays-${layer.id}`, layerId: layer.id, kind: 'box', x: 600, z: 1400, label: '' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', viewMode: '2d', exporting: false, presenting: false, diagramTransition: null, shownNodeIds: null, selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setActiveLayer('l0')
  Object.assign(stageView, { flat: 1, scale: 2 })
  stage = mountOnStage(<LayerSheets />)
})

afterEach(() => {
  stage.unmount()
  Object.assign(stageView, view)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useUI.setState({ exporting: false })
})

describe('the ring round a shape that is sent to another layer, in the flat view', () => {
  it('is not there at rest', () => {
    stage.frame()
    expect(rings()).toEqual([])
  })

  it('is whole in the first frame: its full reach outside the shape on every side, at its width, drawn over everything', async () => {
    await send(['a'], 'l1')
    frameAt(1000)
    expect(rings()).toHaveLength(1)
    const [ring] = rings()
    expect(drawn(ring)).toBe(true)
    expect(standsOut(ring)).toEqual(allSides(RING.out))
    expect(ring.material.linewidth).toBe(RING.width)
    expect(ring.material.opacity).toBe(1)
    expect(ring.material.depthTest).toBe(false)
  })

  it('is placed when it is mounted, before any frame is drawn', async () => {
    await send(['a'], 'l1')
    expect(drawn(rings()[0])).toBe(true)
    expect(standsOut(rings()[0])).toEqual(allSides(RING.out))
  })

  it('is at its full reach in the first frame that draws it, however late that frame comes, and closes from there', async () => {
    await send(['a'], 'l1')
    frameAt(1200)
    expect(standsOut(rings()[0])).toEqual(allSides(RING.out))
    frameAt(1200 + TRAVEL_MS / 2)
    expect(standsOut(rings()[0])).toEqual(allSides(RING.out / 2))
  })

  it('closes onto the shape over the travel, and is gone when the shape has landed', async () => {
    await send(['a'], 'l1')
    frameAt(1000)
    frameAt(1000 + TRAVEL_MS / 2)
    expect(standsOut(rings()[0])).toEqual(allSides(RING.out / 2))
    frameAt(1000 + TRAVEL_MS * 0.75)
    expect(standsOut(rings()[0]).left).toBeCloseTo(RING.out / 16, 3)
    // By the clock the shape has landed: the ring draws nothing in that frame, though React has not taken it off yet.
    frameAt(1000 + TRAVEL_MS)
    expect(rings().some(drawn)).toBe(false)
    frameAt(1001 + TRAVEL_MS)
    expect(rings()).toEqual([])
  })

  it('stays the full way out while more than a layer is still to go', async () => {
    await send(['a'], 'l3')
    for (const share of [0, 0.25, 0.5]) {
      frameAt(1000 + TRAVEL_MS * share)
      expect(standsOut(rings()[0])).toEqual(allSides(RING.out))
    }
    frameAt(1000 + TRAVEL_MS * 0.9)
    expect(standsOut(rings()[0]).left).toBeLessThan(RING.out)
  })

  it('wears the colour of the layer the shape lands on, as that layer\'s sheet wears it in hand', async () => {
    const background = useDoc.getState().doc.settings.background
    const worn = (layer: number) => new Color(sheetColors(background, COLOURS[layer], true, false).border).getHexString()
    await send(['a'], 'l1')
    frameAt(1000)
    expect(rings()[0].material.color.getHexString()).toBe(worn(1))
    await send(['a'], 'l2')
    frameAt(1010)
    expect(rings()[0].material.color.getHexString()).toBe(worn(2))
    expect(worn(2)).not.toBe(worn(1))
  })

  it('never jumps back out and never goes away while four acts come 70 ms apart, and closes once', async () => {
    const seen: { t: number; out: number; visible: boolean }[] = []
    const look = (t: number) => {
      frameAt(t)
      const [ring] = rings()
      seen.push({ t, out: drawn(ring) ? standsOut(ring).left : 0, visible: drawn(ring) })
    }
    for (let press = 0; press < 4; press++) {
      clock = 1000 + press * 70
      await send(['a'], `l${press + 1}`)
      for (let t = 0; t < 70; t += 10) look(1000 + press * 70 + t)
    }
    const last = 1000 + 3 * 70
    for (let t = 70; t < TRAVEL_MS; t += 10) look(last + t)
    expect(seen.every((frame) => frame.visible)).toBe(true)
    // While the keys come the ring is out, to the pixel; from the last key on it only closes.
    expect(seen.filter((frame) => frame.t < last).every((frame) => frame.out > RING.out - 1)).toBe(true)
    const closing = seen.filter((frame) => frame.t >= last)
    for (let i = 1; i < closing.length; i++) expect(closing[i].out).toBeLessThanOrEqual(closing[i - 1].out)
    expect(closing[closing.length - 1].out).toBeLessThan(1)
    look(last + TRAVEL_MS)
    expect(seen[seen.length - 1].visible).toBe(false)
  })

  it('goes back out in the next layer\'s colour at a second act that comes while it is closing, and closes again over that travel', async () => {
    const background = useDoc.getState().doc.settings.background
    const worn = (layer: number) => new Color(sheetColors(background, COLOURS[layer], true, false).border).getHexString()
    await send(['a'], 'l1')
    frameAt(1000)
    frameAt(1250)
    expect(standsOut(rings()[0]).left).toBeLessThan(RING.out / 4)
    // A slower hand: more than a layer is to go again, to another layer. The ring says which, as for a first press.
    await send(['a'], 'l2')
    frameAt(1250)
    expect(standsOut(rings()[0])).toEqual(allSides(RING.out))
    expect(rings()[0].material.color.getHexString()).toBe(worn(2))
    frameAt(1250 + TRAVEL_MS * 0.9)
    expect(standsOut(rings()[0]).left).toBeLessThan(1)
  })

  it('is drawn at a spread of 0 too, where no height changes', async () => {
    await act(async () => {
      useDoc.getState().updateSettings({ layerSpacing: 0 })
      await actIsOver()
    })
    await send(['a'], 'l1')
    frameAt(1000)
    expect(standsOut(rings()[0])).toEqual(allSides(RING.out))
  })

  it('marks each of twelve shapes sent at once, and none of thirteen', async () => {
    const twelve = Array.from({ length: MOST_MARKED }, (_, i) => `more${i}`)
    await send(twelve, 'l1')
    frameAt(1000)
    expect(rings()).toHaveLength(MOST_MARKED)
    frameAt(1000 + TRAVEL_MS)
    frameAt(1001 + TRAVEL_MS)
    clock = 3000
    await send([...twelve, 'a'], 'l2')
    frameAt(3000)
    expect(rings()).toEqual([])
  })

  it('is not drawn in 3D', async () => {
    stageView.flat = 0
    await send(['a'], 'l1')
    frameAt(1000)
    expect(rings().some(drawn)).toBe(false)
  })

  it('is not drawn for a shape that "show only" has taken off the stage', async () => {
    act(() => useUI.setState({ shownNodeIds: ['more0'] }))
    await send(['a'], 'l1')
    frameAt(1000)
    expect(rings()).toEqual([])
  })

  it('is not drawn in a capture that begins while the shape travels', async () => {
    await send(['a'], 'l1')
    frameAt(1100)
    expect(drawn(rings()[0])).toBe(true)
    act(() => useUI.setState({ exporting: true }))
    frameAt(1101)
    expect(rings()).toEqual([])
  })

  it('is not drawn for a person who asked for less motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }))
    await send(['a'], 'l1')
    frameAt(1000)
    expect(rings()).toEqual([])
  })

  it('takes no pointer', async () => {
    await send(['a'], 'l1')
    frameAt(1000)
    const hits: unknown[] = []
    ;(rings()[0] as unknown as { raycast: (ray: unknown, into: unknown[]) => void }).raycast({}, hits)
    expect(hits).toEqual([])
  })
})

describe('the place a shape left, marked in 3D while the shape is on its way to another layer', () => {
  const outlines = () => marks('travel-outline')
  const uprights = () => marks('travel-upright')
  const both = () => [...outlines(), ...uprights()]

  /** The room a mark's line takes up in the scene, through everything it hangs in: from and to, along each axis. */
  function span(mark: MarkLine): { x: [number, number]; y: [number, number]; z: [number, number] } {
    mark.updateWorldMatrix(true, false)
    const ends = mark.geometry.getAttribute('instanceStart').array
    const points: Vector3[] = []
    for (let i = 0; i < ends.length; i += 3) points.push(new Vector3(ends[i], ends[i + 1], ends[i + 2]).applyMatrix4(mark.matrixWorld))
    // Rounded to a thousandth of a unit; adding 0 makes a zero below nothing a plain zero.
    const along = (axis: 'x' | 'y' | 'z'): [number, number] => {
      const values = points.map((point) => Math.round(point[axis] * 1000) / 1000 + 0)
      return [Math.min(...values), Math.max(...values)]
    }
    return { x: along('x'), y: along('y'), z: along('z') }
  }

  beforeEach(() => {
    stageView.flat = 0
  })

  it('is not there at rest', () => {
    stage.frame()
    expect(both()).toEqual([])
  })

  it('is whole when it is mounted, before any frame: the outline of the shape where it stood, and an upright line from there to where it lands', async () => {
    await send(['a'], 'l1')
    const [outline] = outlines()
    const [upright] = uprights()
    expect(drawn(outline)).toBe(true)
    expect(span(outline)).toEqual({ x: [240, 360], y: [0, 0], z: [160, 240] })
    expect(drawn(upright)).toBe(true)
    expect(span(upright)).toEqual({ x: [300, 300], y: [0, 240], z: [200, 200] })
    for (const line of both()) expect(line.material.opacity).toBe(1)
  })

  it('is drawn for a shape that is sent down as for one that is sent up: its outline on the sheet it left, and the line down from there to where it lands', async () => {
    await send(['a'], 'l2')
    frameAt(1000)
    frameAt(1000 + TRAVEL_MS)
    frameAt(1001 + TRAVEL_MS)
    clock = 3000
    await send(['a'], 'l1')
    frameAt(3000)
    const [outline] = outlines()
    const [upright] = uprights()
    expect(drawn(outline)).toBe(true)
    expect(span(outline)).toEqual({ x: [240, 360], y: [480, 480], z: [160, 240] })
    expect(drawn(upright)).toBe(true)
    expect(span(upright)).toEqual({ x: [300, 300], y: [240, 480], z: [200, 200] })
    for (const line of both()) expect(line.material.opacity).toBe(1)
  })

  it('wears the carry\'s outline and its ink, with an upright line as wide as the flat view\'s ring, under names of its own', async () => {
    await send(['a'], 'l1')
    frameAt(1000)
    expect(outlines()[0].material.linewidth).toBe(WIDTH.outline)
    expect(uprights()[0].material.linewidth).toBe(RING.width)
    const ink = new Color(inkFor(useDoc.getState().doc.settings.background)).getHexString()
    for (const line of both()) {
      expect(line.material.color.getHexString()).toBe(ink)
      expect(line.material.depthTest).toBe(false)
      expect(line.renderOrder).toBe(ORDER.outline)
    }
    expect([...marks('carry-outline'), ...marks('carry-upright')]).toEqual([])
  })

  it('is at its full strength in the first frame that draws it, however late that frame comes, fades as the shape nears its landing place and is gone when it has landed', async () => {
    await send(['a'], 'l1')
    frameAt(1200)
    for (const line of both()) expect(line.material.opacity).toBe(1)
    frameAt(1200 + TRAVEL_MS / 2)
    for (const line of both()) expect(line.material.opacity).toBeCloseTo(0.5, 6)
    expect(span(outlines()[0]).y).toEqual([0, 0])
    // By the clock the shape has landed: the marks draw nothing in that frame, though React has not taken them off yet.
    frameAt(1200 + TRAVEL_MS)
    expect(both().some(drawn)).toBe(false)
    frameAt(1201 + TRAVEL_MS)
    expect(both()).toEqual([])
  })

  it('stays at the place the shape first left when a second act sends it on, and its line reaches the new landing place', async () => {
    await send(['a'], 'l1')
    frameAt(1000)
    frameAt(1000 + TRAVEL_MS / 2)
    await send(['a'], 'l2')
    frameAt(1000 + TRAVEL_MS / 2)
    expect(span(outlines()[0]).y).toEqual([0, 0])
    expect(span(uprights()[0]).y).toEqual([0, 480])
    // The shape is drawn half a layer up: three quarters of the way from the place it left are still to go.
    for (const line of both()) expect(line.material.opacity).toBeCloseTo(0.75, 6)
  })

  it('is not drawn for a shape that an act sends back to the place it left, though the shape is still on its way there', async () => {
    await send(['a'], 'l1')
    frameAt(1000)
    frameAt(1100)
    await send(['a'], 'l0')
    frameAt(1100)
    expect(travelsNow()).toEqual(['a'])
    expect(both().some(drawn)).toBe(false)
  })

  it('is not drawn at a spread of 0, where the shape leaves no height', async () => {
    await act(async () => {
      useDoc.getState().updateSettings({ layerSpacing: 0 })
      await actIsOver()
    })
    await send(['a'], 'l1')
    frameAt(1000)
    expect(travelsNow()).toEqual(['a'])
    expect(both().some(drawn)).toBe(false)
  })

  it('marks each of twelve shapes sent at once, and none of thirteen', async () => {
    const twelve = Array.from({ length: MOST_MARKED }, (_, i) => `more${i}`)
    await send(twelve, 'l1')
    frameAt(1000)
    expect(outlines().filter(drawn)).toHaveLength(MOST_MARKED)
    expect(uprights().filter(drawn)).toHaveLength(MOST_MARKED)
    frameAt(1000 + TRAVEL_MS)
    frameAt(1001 + TRAVEL_MS)
    clock = 3000
    await send([...twelve, 'a'], 'l2')
    frameAt(3000)
    expect(both()).toEqual([])
  })

  it('is as strong for each of twelve shapes sent at once: a frame is a picture of one moment, though the wall\'s clock runs on while it is drawn', async () => {
    await send(Array.from({ length: MOST_MARKED }, (_, i) => `more${i}`), 'l1')
    frameAt(1000)
    // From here on whoever reads the clock finds it a millisecond later than the reader before.
    clock = 1100
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 1))
    stage.frame()
    const strengths = new Set(both().map((line) => line.material.opacity))
    expect(strengths.size).toBe(1)
    const [strength] = strengths
    expect(strength).toBeGreaterThan(0.5)
    expect(strength).toBeLessThan(1)
  })

  it('is not drawn in the flat view', async () => {
    stageView.flat = 1
    await send(['a'], 'l1')
    frameAt(1000)
    expect(both().some(drawn)).toBe(false)
  })

  it('shares the picture with the ring while the view turns: each by its share of the view', async () => {
    stageView.flat = 0.25
    await send(['a'], 'l1')
    frameAt(1000)
    expect(rings()[0].material.opacity).toBe(0.25)
    for (const line of both()) expect(line.material.opacity).toBe(0.75)
  })

  it('is not drawn in a capture that begins while the shape travels', async () => {
    await send(['a'], 'l1')
    frameAt(1100)
    expect(both().every(drawn)).toBe(true)
    act(() => useUI.setState({ exporting: true }))
    frameAt(1101)
    expect(both()).toEqual([])
  })

  it('is not drawn for a person who asked for less motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }))
    await send(['a'], 'l1')
    frameAt(1000)
    expect(both()).toEqual([])
  })

  it('takes no pointer', async () => {
    await send(['a'], 'l1')
    frameAt(1000)
    const hits: unknown[] = []
    for (const line of both()) (line as unknown as { raycast: (ray: unknown, into: unknown[]) => void }).raycast({}, hits)
    expect(hits).toEqual([])
  })
})
