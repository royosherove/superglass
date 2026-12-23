// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createEdge, createLayer, createNode } from '../../model/defaults'
import { MONO_ADVANCE } from '../../look/mono'
import type { ArchDocument, EdgeItem, Vec3 } from '../../model/types'
import { tiny } from '../../samples/testing'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { clearShares, LABEL_MAGNET_PX, LABEL_SAYS, placedShare, seenClearShares, shareNearest, tidyShare, widerClear } from '../../ui/connectors/look/labelPlace'
import { arrowSize, EDGE_LABEL, estimateLabel } from '../edges/look'
import { connectorTextSize } from '../../model/textSize'
import { onLabel } from '../interaction/edgeBody'
import { cancelHandleDrag } from './drag'
import { useHandleState } from './handleStore'
import { END_TAKEN_PX, overLabel, startLabelDrag, underLabel } from './labelDrag'
import { DRAG_THRESHOLD } from './metrics'

/**
 * A label dragged along its line, against the real drag (drag.ts), the real stores and the document's own
 * router. The scene is a stand-in camera that looks straight down with one pixel per world unit: a pointer at
 * client (x, y) is over the plan's point (x, z = y). A test that zooms in sets `scene.zoom` (pixels a unit): the
 * pointer at client (x, y) is then over the plan's point (x / zoom, z = y / zoom).
 */
const scene = vi.hoisted(() => ({ zoom: 1 }))
vi.mock('../bridge', () => ({
  bridge: {
    camera: null,
    // What `pixelScale` reads: a flat camera under which a pixel covers 1 / zoom units (and, for the handles'
    // look at what the pointer rests on, a scene that has heard of no pointer yet).
    get root() {
      return {
        camera: { isOrthographicCamera: true, top: 360, bottom: -360, zoom: scene.zoom },
        size: { height: 720 },
        internal: { lastEvent: { current: null } },
        events: {},
      }
    },
    store: null,
    pointer: { clientX: 0, clientY: 0, overStage: false },
  },
  pointerRay: (x: number, y: number) => ({ origin: { x: x / scene.zoom, y: 5000, z: y / scene.zoom }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x: x / scene.zoom, y: planeY, z: y / scene.zoom }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x * scene.zoom, y: p.z * scene.zoom, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

type Pointer = 'mouse' | 'pen' | 'touch'

function press(x: number, y: number, pointerType: Pointer = 'mouse'): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType, clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType, ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number, init: PointerEventInit = {}): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y, ...init }))
}

/** The size of the text on a connector while neither it nor its drawing says one. */
const USUAL = connectorTextSize(undefined, {})
const doc = (): ArchDocument => useDoc.getState().doc
const edge = (id = 'e_ab'): EdgeItem => doc().edges[id]
const along = (id = 'e_ab'): number | undefined => edge(id).labelAlong
const put = (id = 'e_ab'): boolean => Object.hasOwn(edge(id), 'labelAlong')
const past = (): number => useDoc.getState().past.length
const labelAt = (id = 'e_ab'): Vec3 => getRoutes(doc()).get(id)!.labelAt
/** What the toasts say now, oldest first. */
const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

/** Where the line of Client > Route starts, and how long it is once Route stands 400 units further east. */
const FROM = -120
const LENGTH = 485
/** The share of that line at a place of the plan, as it is stored. */
const shareAt = (x: number): number => tidyShare((x - FROM) / LENGTH)

/**
 * The tiny example with Route moved 400 units east: Client > Route runs level from (-120, 0) to (365, 0), one
 * leg of 485 units with its text in the middle at (122.5, 0). 8% of it is 38.8 units: a label is put between
 * x = -81.2 and x = 326.2. `east` says how far Route moves instead: 40 units make a line of 125.
 */
function load(share?: number, change: (edge: EdgeItem, doc: ArchDocument) => void = () => {}, east = 400): ArchDocument {
  const fresh = tiny()
  fresh.nodes.n_b.position.x += east
  fresh.nodes.n_c.position.x += east
  fresh.edges.e_ab.label = 'checks'
  if (share !== undefined) fresh.edges.e_ab.labelAlong = share
  change(fresh.edges.e_ab, fresh)
  useDoc.getState().setDocument(fresh)
  return doc()
}

beforeEach(() => {
  scene.zoom = 1
  load()
  useUI.setState({ selection: { nodeIds: [], edgeIds: ['e_ab'] }, viewMode: '2d', gesture: null, toasts: [] })
  useHandleState.setState({ hovered: null, pressed: null, dragging: false, endPreview: null, inHand: null, givenBack: null })
})

// A test that fails in the middle of a drag must not leave the next one a press that is still held.
afterEach(() => void cancelHandleDrag())

describe("a press on a label's plate", () => {
  it('writes nothing while it does not travel: it is the click that selects', () => {
    const before = doc()
    expect(startLabelDrag(press(122.5, 0), 'e_ab')).toBe(true)
    expect(useHandleState.getState().pressed).toBe('label')
    fire('pointermove', 124, 1)
    expect(doc()).toBe(before)
    fire('pointerup', 124, 1)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(useHandleState.getState()).toMatchObject({ pressed: null, dragging: false })
    expect(useUI.getState().gesture).toBeNull()
  })

  it('becomes a drag after 3 px with a mouse, 4 with a pen, 8 with a finger', () => {
    expect(DRAG_THRESHOLD).toEqual({ mouse: 3, pen: 4, touch: 8 })
    for (const [pointer, travel] of [['mouse', 3], ['pen', 4], ['touch', 8]] as const) {
      const before = load()
      startLabelDrag(press(122.5, 0, pointer), 'e_ab')
      fire('pointermove', 122.5, travel - 1, { pointerType: pointer })
      expect(useHandleState.getState().dragging, `${pointer} at ${travel - 1} px`).toBe(false)
      expect(doc()).toBe(before)
      fire('pointermove', 122.5, travel, { pointerType: pointer })
      expect(useHandleState.getState().dragging, `${pointer} at ${travel} px`).toBe(true)
      expect(useUI.getState().gesture).toBe('move')
      fire('pointerup', 122.5, 0, { pointerType: pointer })
    }
  })

  it('is not taken for a connector with no text, or one that is not there', () => {
    load(undefined, (e) => {
      e.label = '  '
    })
    expect(startLabelDrag(press(122.5, 0), 'e_ab')).toBe(false)
    expect(startLabelDrag(press(122.5, 0), 'e_gone')).toBe(false)
    expect(useHandleState.getState().pressed).toBeNull()
  })
})

describe('a label dragged along its line', () => {
  it('stands at the place of the line nearest the pointer, in one undo step, and nothing else is written', () => {
    const before = doc()
    startLabelDrag(press(122.5, 0), 'e_ab')
    fire('pointermove', 0, 20)
    expect(along()).toBe(shareAt(0))
    expect(along()).toBe(0.24742)
    fire('pointermove', -23, 30)
    // 97 of 485 units along; on the line, under the pointer.
    expect(along()).toBe(0.2)
    expect(labelAt().x).toBeCloseTo(-23, 6)
    expect(labelAt().z).toBe(0)
    fire('pointerup', -23, 30)
    expect(along()).toBe(0.2)
    expect(past()).toBe(1)
    const { labelAlong: _now, ...rest } = edge()
    expect(rest).toEqual(before.edges.e_ab)
    expect(doc().nodes).toBe(before.nodes)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect(put()).toBe(false)
  })

  it('is never in the first or the last 8% of the line', () => {
    // Route 600 units east: a line of 685 units from x = -120 to x = 565, its text in the middle at 222.5. 8% of
    // it is 54.8 units: more than the plate and what takes a press at an end ask for at a pixel a unit.
    load(undefined, undefined, 600)
    startLabelDrag(press(222.5, 0), 'e_ab')
    fire('pointermove', -119, 0)
    expect(along()).toBe(0.08)
    fire('pointermove', -400, -300)
    expect(along()).toBe(0.08)
    expect(labelAt().x).toBeCloseTo(-65.2, 6)
    fire('pointermove', 564, 0)
    expect(along()).toBe(0.92)
    fire('pointermove', 900, 50)
    expect(along()).toBe(0.92)
    expect(labelAt().x).toBeCloseTo(510.2, 6)
    fire('pointerup', 900, 50)
    expect(along()).toBe(0.92)
  })

  it('is let go clear of what takes a press at an end of the line: its plate is seen 26 px from it, whatever the zoom', () => {
    // The handle on a selected connector's end takes a press 13.5 px from the end, an end that is not selected
    // 14 px, and the shape's connection dot, 14 px off the side on the line, up to 24 px: all measured on the screen.
    expect(END_TAKEN_PX).toBe(26)
    const reach = estimateLabel('checks', USUAL).width / 2 + EDGE_LABEL.padX
    for (const zoom of [1, 0.5, 1.34]) {
      scene.zoom = zoom
      load()
      // 8% of the 485 units is 38.8: less than the plate's reach and the 26 px, at each of these zooms.
      expect(reach + END_TAKEN_PX / zoom, `zoom ${zoom}`).toBeGreaterThan(0.08 * LENGTH)
      startLabelDrag(press(122.5 * zoom, 0), 'e_ab')
      fire('pointermove', -400 * zoom, -300)
      // The plate's near edge, in pixels from where the line starts; then from where it ends.
      expect((labelAt().x - reach - FROM) * zoom, `zoom ${zoom}`).toBeCloseTo(END_TAKEN_PX, 1)
      expect(along(), `zoom ${zoom}`).toBeCloseTo((reach + END_TAKEN_PX / zoom) / LENGTH, 4)
      fire('pointermove', 900 * zoom, 50)
      expect((FROM + LENGTH - labelAt().x - reach) * zoom, `zoom ${zoom}`).toBeCloseTo(END_TAKEN_PX, 1)
      fire('pointerup', 900 * zoom, 50)
      expect(past(), `zoom ${zoom}`).toBe(1)
    }
    // Zoomed out until the line is too short on the screen for the plate and both reaches: it stands in the
    // middle, which is the app's place, and nothing is stored.
    scene.zoom = 0.1
    const before = load()
    expect(LENGTH * 0.1).toBeLessThan(2 * (END_TAKEN_PX + reach * 0.1))
    startLabelDrag(press(122.5 * 0.1, 0), 'e_ab')
    fire('pointermove', -400, 0)
    expect(put()).toBe(false)
    fire('pointerup', -400, 0)
    expect(doc()).toBe(before)
  })

  it("goes back to the app's place within 8 px of it, and is the app's to place again", () => {
    const before = doc()
    startLabelDrag(press(122.5, 0), 'e_ab')
    fire('pointermove', 0, 0)
    expect(put()).toBe(true)
    // 7.5 px from the middle, wherever the pointer is beside the line: back on it, and nothing stored.
    // 8.5 px: its own place again.
    fire('pointermove', 115, 12)
    expect(put()).toBe(false)
    expect(labelAt()).toMatchObject({ x: 122.5, z: 0 })
    fire('pointermove', 114, 12)
    expect(along()).toBe(shareAt(114))
    fire('pointermove', 130, -4)
    expect(put()).toBe(false)
    // Let go there, nothing changed: no undo step, and the document is the one it was.
    fire('pointerup', 130, -4)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
  })

  it("dragged back to the app's place loses its own: the key goes, in one undo step", () => {
    const before = load(0.2)
    // A fifth of the way along: at x = -23.
    expect(labelAt().x).toBeCloseTo(-23, 6)
    startLabelDrag(press(-23, 0), 'e_ab')
    fire('pointermove', 50, 0)
    expect(along()).toBe(shareAt(50))
    fire('pointermove', 120, 3)
    expect(put()).toBe(false)
    fire('pointerup', 120, 3)
    expect(put()).toBe(false)
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect(along()).toBe(0.2)
  })

  it('Escape in the middle puts it back, with nothing to undo', () => {
    for (const share of [undefined, 0.2]) {
      const before = load(share)
      const at = labelAt()
      startLabelDrag(press(at.x, at.z), 'e_ab')
      fire('pointermove', 300, 10)
      expect(along()).toBe(shareAt(300))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(doc()).toBe(before)
      expect(past()).toBe(0)
      expect(useHandleState.getState()).toMatchObject({ pressed: null, dragging: false })
      // The pointer goes on moving with the button down: nothing follows it any more.
      fire('pointermove', 0, 10)
      fire('pointerup', 0, 10)
      expect(doc()).toBe(before)
    }
  })

  it('let go where it was picked up is no change: nothing to undo', () => {
    const before = load(0.2)
    startLabelDrag(press(-23, 0), 'e_ab')
    fire('pointermove', 200, 0)
    expect(along()).not.toBe(0.2)
    fire('pointermove', -23, 0)
    fire('pointerup', -23, 0)
    expect(along()).toBe(0.2)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
  })

  it('keeps the pointer where it took hold of the plate: the label does not jump to it', () => {
    // The press is 20 px east of the label's middle and 2 px off the line. 10 px west moves the label 10 px west.
    startLabelDrag(press(142.5, 2), 'e_ab')
    fire('pointermove', 132.5, 2)
    expect(labelAt().x).toBeCloseTo(112.5, 2)
    expect(along()).toBe(shareAt(112.5))
    fire('pointerup', 132.5, 2)
  })

  it('on a line too short for 8% to clear its plate, stops where the plate reaches the arrowhead, and 26 px short of an end with none', () => {
    // 125 units from Client to Route, from x = -120 to x = 5: 8% is 10 units, and half the plate of "checks" is
    // about 22. The line starts with no head and ends with an arrowhead 15 units long. Seen at 4 px a unit, where
    // the 26 px that an end takes are 6.5 units: less than the arrowhead, more than nothing.
    scene.zoom = 4
    load(undefined, undefined, 40)
    const reach = estimateLabel('checks', USUAL).width / 2 + EDGE_LABEL.padX
    const head = arrowSize(edge().style.width).length
    expect(edge().style).toMatchObject({ arrowStart: 'none', arrowEnd: 'arrow' })
    expect(reach).toBeGreaterThan(0.08 * 125)
    expect(head).toBe(15)
    startLabelDrag(press(-57.5 * 4, 0), 'e_ab')
    fire('pointermove', -300 * 4, 0)
    expect(along()).toBeCloseTo((reach + END_TAKEN_PX / 4) / 125, 4)
    expect(labelAt().x - reach - END_TAKEN_PX / 4).toBeCloseTo(-120, 2)
    fire('pointermove', 300 * 4, 0)
    expect(along()).toBe(tidyShare(1 - (reach + head) / 125))
    expect(labelAt().x + reach + head).toBeCloseTo(5, 2)
    fire('pointerup', 300 * 4, 0)
    scene.zoom = 1
    // A text longer than its line stands in the middle of it, which is the app's place: nothing is stored.
    load(undefined, (e) => {
      e.label = 'a text that is a good deal longer than the line it stands on'
    }, 40)
    const before = doc()
    startLabelDrag(press(-57.5, 0), 'e_ab')
    fire('pointermove', -300, 0)
    expect(put()).toBe(false)
    fire('pointerup', -300, 0)
    expect(doc()).toBe(before)
  })

  it('stops a text in the monospace font where a plate as wide as its letters reaches the arrowhead', () => {
    // The same short line of 125 units at 4 px a unit, its text in the monospace font: six letters, each wider.
    scene.zoom = 4
    load(undefined, (e) => {
      e.style.font = 'mono'
    }, 40)
    const usual = estimateLabel('checks', USUAL).width / 2 + EDGE_LABEL.padX
    const reach = (6 * USUAL * MONO_ADVANCE) / 2 + EDGE_LABEL.padX
    const head = arrowSize(edge().style.width).length
    expect(reach).toBeGreaterThan(usual + 5)
    startLabelDrag(press(-57.5 * 4, 0), 'e_ab')
    fire('pointermove', 300 * 4, 0)
    expect(along()).toBe(tidyShare(1 - (reach + head) / 125))
    expect(labelAt().x + reach + head).toBeCloseTo(5, 2)
    fire('pointerup', 300 * 4, 0)
    scene.zoom = 1
  })

  it('stops where its plate reaches a bar, which takes as much of the line as the line is wide', () => {
    // The same short line of 125 units, 12 wide, with a bar at its far end: the bar is 12 units along the line,
    // more than the 6.5 units that 26 px are at 4 px a unit. Counted as no head, the plate lay 5.5 units onto it.
    scene.zoom = 4
    load(undefined, (e) => {
      e.style = { ...e.style, width: 12, arrowEnd: 'bar' }
    }, 40)
    const reach = estimateLabel('checks', USUAL).width / 2 + EDGE_LABEL.padX
    expect(edge().style).toMatchObject({ arrowStart: 'none', arrowEnd: 'bar', width: 12 })
    startLabelDrag(press(-57.5 * 4, 0), 'e_ab')
    fire('pointermove', 300 * 4, 0)
    expect(along()).toBe(tidyShare(1 - (reach + 12) / 125))
    expect(labelAt().x + reach + 12).toBeCloseTo(5, 2)
    // The near end has no head: 26 px short of it, as before.
    fire('pointermove', -300 * 4, 0)
    expect(along()).toBeCloseTo((reach + END_TAKEN_PX / 4) / 125, 4)
    fire('pointerup', -300 * 4, 0)
  })

  it('follows a line of any kind through its bend points, and stays on it', () => {
    for (const routing of ['orthogonal', 'straight', 'curved'] as const) {
      load(undefined, (e) => {
        e.routing = routing
        e.waypoints = [{ x: 0, z: 70 }, { x: 200, z: 70 }]
      })
      const line = getRoutes(doc()).get('e_ab')!
      const at = line.labelAt
      startLabelDrag(press(at.x, at.z), 'e_ab')
      const seen = new Set<number>()
      for (const [x, y] of [[-110, 20], [0, 60], [100, 90], [220, 50], [350, -10]]) {
        fire('pointermove', x, y)
        const now = getRoutes(doc()).get('e_ab')!
        // The line is the line it was: a label's place changes nothing of the route.
        expect(now.points, routing).toEqual(line.points)
        if (!put()) continue
        const share = along()!
        seen.add(share)
        expect(share, routing).toBeGreaterThanOrEqual(0.08)
        expect(share, routing).toBeLessThanOrEqual(0.92)
        expect(now.labelAt, routing).toEqual(now.pointAt(share))
      }
      expect(seen.size, routing).toBeGreaterThanOrEqual(3)
      fire('pointerup', 350, -10)
      expect(past(), routing).toBe(1)
    }
  })

  it('is measured along the line as it rises to another layer, and holds when a shape moves', () => {
    load(undefined, (_e, d) => {
      d.layers.push(createLayer('Upper', 1, 'l_up'))
      d.nodes.n_up = createNode({ id: 'n_up', layerId: 'l_up', x: 60, z: 220, label: 'Above' })
      d.edges.e_up = createEdge({ id: 'e_up', source: 'n_a', target: 'n_up', label: 'rises' })
    })
    const line = getRoutes(doc()).get('e_up')!
    startLabelDrag(press(line.labelAt.x, line.labelAt.z), 'e_up')
    const far = line.pointAt(0.8)
    fire('pointermove', far.x, far.z)
    fire('pointerup', far.x, far.z)
    const share = along('e_up')!
    expect(share).toBeGreaterThanOrEqual(0.08)
    expect(share).toBeLessThanOrEqual(0.92)
    expect(labelAt('e_up')).toEqual(getRoutes(doc()).get('e_up')!.pointAt(share))
    expect(past()).toBe(1)
    // The shape above moves: the line is routed anew and the label is at the same share of it.
    useDoc.getState().updateNode('n_up', { position: { x: 200, z: 300 } })
    expect(along('e_up')).toBe(share)
    const moved = getRoutes(doc()).get('e_up')!
    expect(moved.labelAt).toEqual(moved.pointAt(share))
    expect(moved.length).not.toBeCloseTo(line.length, 0)
  })
})

describe("a text whose own place lies where a dragged text may not stand (the app's place on a short leg at an end)", () => {
  const ZOOM = 1.34
  /**
   * The tiny example as its flat view opens (1.34 px a unit) with Route put south-east of Client, so that
   * Client > Route leaves east and arrives north: a right-angled line of two legs, 87 and 77 px. The app puts
   * the text in the middle of the longer leg, the first: 0.278 of the line, where the plate lies within the 26 px
   * that an end takes. A dragged text stands from 0.354 on: 11.8 px further along.
   */
  function corner(share?: number): ArchDocument {
    scene.zoom = ZOOM
    return load(
      share,
      (e, d) => {
        d.nodes.n_b.position.x = -55
        d.nodes.n_b.position.z = 112
        e.source.side = 'e'
        e.target.side = 'n'
      },
      0,
    )
  }
  /** What the line is, where the app puts its text, and where a dragged text may first stand, by this test's own numbers. */
  function measured() {
    const line = getRoutes(doc()).get('e_ab')!
    const block = estimateLabel('checks', USUAL)
    const plate = { halfWidth: block.width / 2 + EDGE_LABEL.padX, halfHeight: block.height / 2 + EDGE_LABEL.padY }
    const see = (p: Vec3) => ({ x: p.x * ZOOM, y: p.z * ZOOM, unitsPerPixel: 1 / ZOOM })
    const heads = { start: 0, end: arrowSize(edge().style.width).length }
    const clear = widerClear(clearShares(line, plate, heads), seenClearShares(line, plate, END_TAKEN_PX, see))
    const px = line.length * ZOOM
    /** The pointer over the line at a share of it, and `along` pixels further on. */
    const at = (share: number, along = 0): [number, number] => {
      const p = line.pointAt(Math.min(1, Math.max(0, share + along / px)))
      return [p.x * ZOOM, p.z * ZOOM]
    }
    return { line, px, at, from: placedShare(0, clear), to: placedShare(1, clear) }
  }

  it('lies short of where a dragged text may stand, by more than the magnet reaches', () => {
    corner()
    const { line, px, from, to } = measured()
    expect(line.points).toHaveLength(3)
    expect(edge().style).toMatchObject({ arrowStart: 'none', arrowEnd: 'arrow' })
    const home = shareNearest(line, line.labelAt)
    expect(home).toBeCloseTo(0.278, 2)
    expect(from).toBeCloseTo(0.354, 2)
    expect(to).toBeCloseTo(0.755, 2)
    expect((from - home) * px).toBeGreaterThan(LABEL_MAGNET_PX + 3)
  })

  it('is not thrown the other way by a press that travels a little towards the near end: nothing is stored', () => {
    const before = corner()
    const { line, at } = measured()
    const home = shareNearest(line, line.labelAt)
    startLabelDrag(press(...at(home)), 'e_ab')
    fire('pointermove', ...at(home, -6))
    expect(useHandleState.getState().dragging).toBe(true)
    expect(put()).toBe(false)
    expect(doc()).toBe(before)
    // And far past the near end, where the pointer is off the line altogether: still the app's place.
    fire('pointermove', at(0)[0] - 60, at(0)[1] + 9)
    expect(put()).toBe(false)
    expect(labelAt()).toEqual(line.labelAt)
    fire('pointerup', at(0)[0] - 60, at(0)[1] + 9)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(toasts()).toEqual([])
  })

  it("stays the app's until the pointer's place is clear, then stands under the pointer: never past it", () => {
    corner()
    const { line, px, at, from } = measured()
    const home = shareNearest(line, line.labelAt)
    startLabelDrag(press(...at(home)), 'e_ab')
    // 9 px on towards the corner: past the magnet, short of where a dragged text may stand.
    expect(home + (LABEL_MAGNET_PX + 1) / px).toBeLessThan(from)
    fire('pointermove', ...at(home, LABEL_MAGNET_PX + 1))
    expect(put()).toBe(false)
    // 2 px into what is clear: the text is there, under the pointer.
    fire('pointermove', ...at(from, 2))
    expect(along()).toBeCloseTo(from + 2 / px, 4)
    const under = line.pointAt(from + 2 / px)
    expect(Math.hypot(labelAt().x - under.x, labelAt().z - under.z) * ZOOM).toBeLessThan(0.1)
    fire('pointerup', ...at(from, 2))
    expect(past()).toBe(1)
  })

  it("dragged out and back onto the app's place has no place of its own, and let go there nothing changed", () => {
    const before = corner()
    const { line, at } = measured()
    const home = shareNearest(line, line.labelAt)
    startLabelDrag(press(...at(home)), 'e_ab')
    fire('pointermove', ...at(0.6))
    expect(along()).toBeCloseTo(0.6, 3)
    fire('pointermove', ...at(home))
    expect(put()).toBe(false)
    expect(labelAt()).toEqual(line.labelAt)
    fire('pointerup', ...at(home))
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
  })

  it("a text put elsewhere is given back to the app there, in one undo step, and a toast says so", () => {
    const before = corner(0.6)
    const { line, at } = measured()
    const { labelAlong: _put, ...asRouted } = edge()
    const home = shareNearest(line, getRoutes({ ...doc(), edges: { ...doc().edges, e_ab: asRouted } }).get('e_ab')!.labelAt)
    expect(home).toBeCloseTo(0.278, 2)
    startLabelDrag(press(...at(0.6)), 'e_ab')
    // Onto the app's place, 6 px short of it, and past the end of the line: the app's each time.
    for (const to of [at(home), at(home, -6), [at(0)[0] - 80, at(0)[1]] as [number, number]]) {
      fire('pointermove', ...to)
      expect(put(), `${to}`).toBe(false)
    }
    fire('pointerup', ...at(home, -6))
    expect(put()).toBe(false)
    expect(past()).toBe(1)
    expect(toasts()).toEqual([LABEL_SAYS.back])
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect(along()).toBe(0.6)
  })
})

describe('a text a person put where a dragged text may not stand at the present zoom', () => {
  /** Client > Route with Route 300 units east: one level leg of 385 units from x = -120, its text in the middle. */
  const LINE = 385
  const xAt = (share: number): number => FROM + share * LINE
  const reach = estimateLabel('checks', USUAL).width / 2 + EDGE_LABEL.padX

  it('put near an end while zoomed in, is not thrown the other way by a small drag once the view is zoomed out', () => {
    // As near the line's start as it goes at 2.32 px a unit: the plate 26 px from the end there.
    scene.zoom = 2.32
    load(undefined, undefined, 300)
    startLabelDrag(press(xAt(0.5) * 2.32, 0), 'e_ab')
    fire('pointermove', -900, 0)
    fire('pointerup', -900, 0)
    const stood = along()!
    expect(stood).toBeCloseTo((reach + END_TAKEN_PX / 2.32) / LINE, 4)
    expect(past()).toBe(1)
    // The view is zoomed out to 1.34 px a unit, where the drawing opens: 26 px are more of the line now, and a
    // dragged text may stand only 10 px and more further along than this one does.
    scene.zoom = 1.34
    const before = doc()
    const from = (reach + END_TAKEN_PX / 1.34) / LINE
    const short = (from - stood) * LINE * 1.34
    expect(short).toBeGreaterThan(LABEL_MAGNET_PX + 2)
    /** The pointer over the line, so many pixels further along than where the text stands. */
    const at = (px: number): [number, number] => [xAt(stood) * 1.34 + px, 0]
    // 4 px towards the start one pixel a step, back, 4 px the other way, back: the text stays where the person
    // put it and nothing is written (it jumped 10.9 px towards the middle and was stored there).
    startLabelDrag(press(...at(0)), 'e_ab')
    for (const px of [-1, -2, -3, -4, -3, -2, -1, 0, 1, 2, 3, 4, 3, 2, 1, 0]) {
      fire('pointermove', ...at(px))
      expect(along(), `${px} px`).toBe(stood)
      expect(doc(), `${px} px`).toBe(before)
    }
    expect(useHandleState.getState().dragging).toBe(true)
    fire('pointerup', ...at(0))
    expect(doc()).toBe(before)
    expect(past()).toBe(1)
    expect(toasts()).toEqual([])
    // Far past the line's start it stays as well.
    startLabelDrag(press(...at(0)), 'e_ab')
    fire('pointermove', ...at(-300))
    expect(along()).toBe(stood)
    // Towards the middle it stays until the pointer's place is clear, then stands under the pointer.
    fire('pointermove', ...at(short - 2))
    expect(along()).toBe(stood)
    fire('pointermove', ...at(short + 3))
    expect(along()).toBeCloseTo(from + 3 / 1.34 / LINE, 4)
    expect(labelAt().x * 1.34).toBeCloseTo(at(short + 3)[0], 1)
    fire('pointermove', ...at(120))
    expect(labelAt().x * 1.34).toBeCloseTo(at(120)[0], 1)
    // Back on its own side of what is clear: where it stood, and let go there nothing changed.
    fire('pointermove', ...at(3))
    expect(along()).toBe(stood)
    fire('pointerup', ...at(3))
    expect(doc()).toBe(before)
    expect(past()).toBe(1)
    // Let go where it is clear it is put there, in one undo step, and one Mod+Z puts it back where it stood.
    startLabelDrag(press(...at(0)), 'e_ab')
    fire('pointermove', ...at(60))
    fire('pointerup', ...at(60))
    expect(along()).toBeCloseTo(stood + 60 / 1.34 / LINE, 4)
    expect(past()).toBe(2)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect(along()).toBe(stood)
  })

  it('the same at the far end of the line, and it is still given back on the app\'s place', () => {
    scene.zoom = 2.32
    load(undefined, undefined, 300)
    startLabelDrag(press(xAt(0.5) * 2.32, 0), 'e_ab')
    fire('pointermove', 2000, 0)
    fire('pointerup', 2000, 0)
    const stood = along()!
    expect(stood).toBeGreaterThan(0.9)
    scene.zoom = 1.34
    const before = doc()
    const at = (px: number): [number, number] => [xAt(stood) * 1.34 + px, 0]
    startLabelDrag(press(...at(0)), 'e_ab')
    for (const px of [4, -4, 40]) {
      fire('pointermove', ...at(px))
      expect(along(), `${px} px`).toBe(stood)
    }
    fire('pointerup', ...at(40))
    expect(doc()).toBe(before)
    // Dragged onto the app's place, the middle of the line, it is the app's again: one undo step, one sentence.
    startLabelDrag(press(...at(0)), 'e_ab')
    fire('pointermove', xAt(0.5) * 1.34 + 3, 0)
    expect(put()).toBe(false)
    fire('pointerup', xAt(0.5) * 1.34 + 3, 0)
    expect(put()).toBe(false)
    expect(past()).toBe(2)
    expect(toasts()).toEqual([LABEL_SAYS.back])
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('with a place of its own on a line that has no room at the present zoom, keeps it through a press that travels 4 px, and one sentence is said', () => {
    // Put at 0.3 of the 385 units. Seen at 0.14 px a unit the line is 54 px: nothing is clear of both ends, and
    // the text stands 10.8 px from the app's place, the middle.
    const ZOOM = 0.14
    scene.zoom = ZOOM
    const before = load(0.3, undefined, 300)
    expect(LINE * ZOOM).toBeLessThan(2 * (END_TAKEN_PX + reach * ZOOM))
    expect((0.5 - 0.3) * LINE * ZOOM).toBeCloseTo(10.8, 1)
    const at = (px: number): [number, number] => [xAt(0.3) * ZOOM + px, 0]
    // 4 px towards the app's place is within the magnet of it (6.8 px); 4 px the other way is not. Either way the
    // text stays, nothing is written, and the app says why once. (It went to the app's place, lost its own, and
    // two sentences were said.)
    for (const travel of [4, -4]) {
      useUI.setState({ toasts: [] })
      startLabelDrag(press(...at(0)), 'e_ab')
      fire('pointermove', ...at(travel))
      expect(useHandleState.getState().dragging, `${travel} px`).toBe(true)
      expect(along(), `${travel} px`).toBe(0.3)
      expect(toasts(), `${travel} px`).toEqual([LABEL_SAYS.zoomIn])
      fire('pointermove', ...at(travel / 2))
      fire('pointerup', ...at(travel / 2))
      expect(doc(), `${travel} px`).toBe(before)
      expect(past(), `${travel} px`).toBe(0)
      expect(toasts(), `${travel} px`).toEqual([LABEL_SAYS.zoomIn])
    }
    // Far along the line, past the app's place and off its end: where the person put it, still.
    useUI.setState({ toasts: [] })
    startLabelDrag(press(...at(0)), 'e_ab')
    for (const px of [30, 200, -200]) {
      fire('pointermove', ...at(px))
      expect(along(), `${px} px`).toBe(0.3)
    }
    fire('pointerup', ...at(-200))
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([LABEL_SAYS.zoomIn])
    // A drag that carries it onto the app's place gives it back: one undo step, and the one sentence that is true
    // then stands alone (what was said while the text was held is taken down).
    useUI.setState({ toasts: [] })
    startLabelDrag(press(...at(0)), 'e_ab')
    fire('pointermove', ...at(5))
    expect(along()).toBe(0.3)
    expect(toasts()).toEqual([LABEL_SAYS.zoomIn])
    fire('pointermove', ...at(10.8))
    expect(put()).toBe(false)
    expect(labelAt().x).toBeCloseTo(xAt(0.5), 6)
    fire('pointerup', ...at(10.8))
    expect(put()).toBe(false)
    expect(past()).toBe(1)
    expect(toasts()).toEqual([LABEL_SAYS.back])
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect(along()).toBe(0.3)
    // Onto the app's place and off it again in one press: where the person put it, and nothing changed. While
    // the text goes back nothing is said of a text that cannot move: the sentence is for one that stays.
    useUI.setState({ toasts: [] })
    startLabelDrag(press(...at(0)), 'e_ab')
    fire('pointermove', ...at(10.8))
    expect(put()).toBe(false)
    expect(toasts()).toEqual([])
    fire('pointermove', ...at(40))
    expect(along()).toBe(0.3)
    fire('pointerup', ...at(40))
    expect(past()).toBe(0)
    expect(toasts()).toEqual([LABEL_SAYS.zoomIn])
  })
})

describe('a short line of several legs whose own place for the text is not its middle', () => {
  /** Route south-east of Client, east out and north in: two legs, 35 and 31 px at 0.777 px a unit. */
  function corner(zoom: number): ArchDocument {
    scene.zoom = zoom
    return load(
      undefined,
      (e, d) => {
        d.nodes.n_b.position.x = -75
        d.nodes.n_b.position.z = 95
        e.source.side = 'e'
        e.target.side = 'n'
      },
      0,
    )
  }

  it('holds the text where the app put it and says why: it is not let go in the middle with its plate on both ends', () => {
    const ZOOM = 0.777
    const before = corner(ZOOM)
    const line = getRoutes(doc()).get('e_ab')!
    expect(line.points).toHaveLength(3)
    const home = shareNearest(line, line.labelAt)
    // The app's place is the middle of the first leg: more than the magnet's reach from the middle of the line.
    expect(Math.abs(0.5 - home) * line.length * ZOOM).toBeGreaterThan(LABEL_MAGNET_PX + 2)
    const at = (share: number): [number, number] => {
      const p = line.pointAt(share)
      return [p.x * ZOOM, p.z * ZOOM]
    }
    startLabelDrag(press(...at(home)), 'e_ab')
    // Along the line to its middle and past it (it was stored at exactly 0.5, the plate 14 and 22 px from the ends).
    for (const share of [0.35, 0.45, 0.5, 0.55, 0.7, 0.95]) {
      fire('pointermove', ...at(share))
      expect(put(), `pointer at ${share}`).toBe(false)
      expect(labelAt(), `pointer at ${share}`).toEqual(line.labelAt)
    }
    expect(toasts()).toEqual([LABEL_SAYS.zoomIn])
    fire('pointerup', ...at(0.95))
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(toasts()).toEqual([LABEL_SAYS.zoomIn])
  })

  it('nearer, has room on the same line: the text is put past the corner with its plate 26 px and more from both ends', () => {
    const ZOOM = 2
    corner(ZOOM)
    const line = getRoutes(doc()).get('e_ab')!
    const home = shareNearest(line, line.labelAt)
    const block = estimateLabel('checks', USUAL)
    const plate = { halfWidth: (block.width / 2 + EDGE_LABEL.padX) * ZOOM, halfHeight: (block.height / 2 + EDGE_LABEL.padY) * ZOOM }
    /** How far the plate is seen from an end of the line when the text stands at a share of it. */
    const gap = (share: number, end: 0 | 1): number => {
      const p = line.pointAt(share)
      const c = line.pointAt(end)
      return Math.hypot(Math.max(0, Math.abs(p.x - c.x) * ZOOM - plate.halfWidth), Math.max(0, Math.abs(p.z - c.z) * ZOOM - plate.halfHeight))
    }
    const at = (share: number): [number, number] => {
      const p = line.pointAt(share)
      return [p.x * ZOOM, p.z * ZOOM]
    }
    startLabelDrag(press(...at(home)), 'e_ab')
    const stored = new Set<number>()
    for (let share = 0; share <= 1.0001; share += 0.02) {
      fire('pointermove', ...at(Math.min(1, share)))
      if (!put()) continue
      stored.add(along()!)
      expect(gap(along()!, 0), `pointer at ${share}`).toBeGreaterThanOrEqual(END_TAKEN_PX - 0.05)
      expect(gap(along()!, 1), `pointer at ${share}`).toBeGreaterThanOrEqual(END_TAKEN_PX - 0.05)
    }
    expect(stored.size).toBeGreaterThan(5)
    fire('pointerup', ...at(1))
    expect(past()).toBe(1)
    expect(toasts()).toEqual([])
  })
})

describe('a text on a line too short on the screen for it to stand clear of both ends', () => {
  it('stays where the app put it and says why, once in a drag: nearer, it moves and nothing is said', () => {
    // The tiny example as its flat view opens: Client > Route is 85 units, 114 px at 1.34 px a unit. The plate of
    // "checks" and the 26 px at each end leave nothing that is further than the magnet from the middle.
    scene.zoom = 1.34
    const before = load(undefined, undefined, 0)
    startLabelDrag(press(-77.5 * 1.34, 0), 'e_ab')
    fire('pointermove', -300, 0)
    expect(put()).toBe(false)
    expect(toasts()).toEqual([LABEL_SAYS.zoomIn])
    fire('pointermove', 300, 0)
    fire('pointermove', -300, 4)
    expect(put()).toBe(false)
    expect(toasts()).toEqual([LABEL_SAYS.zoomIn])
    fire('pointerup', -300, 4)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    // A text of two letters has room on the same line at the same zoom: it moves, and nothing is said.
    useUI.setState({ toasts: [] })
    load(undefined, (e) => {
      e.label = 'ok'
    }, 0)
    startLabelDrag(press(-77.5 * 1.34, 0), 'e_ab')
    fire('pointermove', -300, 0)
    expect(put()).toBe(true)
    fire('pointerup', -300, 0)
    expect(toasts()).toEqual([])
    // Zoomed in to 4 px a unit, "checks" moves too.
    scene.zoom = 4
    load(undefined, undefined, 0)
    startLabelDrag(press(-77.5 * 4, 0), 'e_ab')
    fire('pointermove', -300 * 4, 0)
    expect(put()).toBe(true)
    fire('pointerup', -300 * 4, 0)
    expect(toasts()).toEqual([])
  })

  it('does not promise that zooming in helps where the text is as long as its connector', () => {
    load(undefined, (e) => {
      e.label = 'a text that is a good deal longer than the line it stands on'
    }, 40)
    for (const zoom of [1, 8]) {
      scene.zoom = zoom
      useUI.setState({ toasts: [] })
      startLabelDrag(press(-57.5 * zoom, 0), 'e_ab')
      fire('pointermove', -300 * zoom, 0)
      expect(put(), `zoom ${zoom}`).toBe(false)
      expect(toasts(), `zoom ${zoom}`).toEqual([LABEL_SAYS.noRoom])
      fire('pointerup', -300 * zoom, 0)
    }
  })
})

describe('the faint dot of a leg and the label (EdgeHandles.tsx asks `underLabel`)', () => {
  /** The flat view's camera: straight down, north up. */
  function topDown(): THREE.Camera {
    const camera = new THREE.OrthographicCamera(-640, 640, 400, -400, 1, 100000)
    camera.position.set(0, 2000, 0)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    return camera
  }
  const text = { label: 'checks' }
  const block = estimateLabel('checks', USUAL)
  const halfWidth = block.width / 2 + EDGE_LABEL.padX
  const halfHeight = block.height / 2 + EDGE_LABEL.padY

  it('is under the plate where the app puts a label, the middle of its leg, and free once the label is put elsewhere', () => {
    const line = getRoutes(doc()).get('e_ab')!
    // One leg of 485 units: its faint dot stands in its middle, which is where the label stands.
    const middle = line.pointAt(0.5)
    expect(Math.hypot(line.labelAt.x - middle.x, line.labelAt.z - middle.z)).toBeLessThan(0.01)
    expect(underLabel(edge(), line.labelAt, middle, topDown())).toBe(true)
    load(0.2)
    const put = getRoutes(doc()).get('e_ab')!
    expect(underLabel(edge(), put.labelAt, put.pointAt(0.5), topDown())).toBe(false)
    expect(underLabel(edge(), put.labelAt, put.pointAt(0.2), topDown())).toBe(true)
  })

  it('reaches as far as a press counts as on the plate, across and up, and a connector with no text has no plate', () => {
    const at: Vec3 = { x: 122.5, y: 0, z: 0 }
    const camera = topDown()
    expect(underLabel(text, at, { ...at, x: at.x + halfWidth }, camera)).toBe(true)
    expect(underLabel(text, at, { ...at, x: at.x - halfWidth }, camera)).toBe(true)
    expect(underLabel(text, at, { ...at, x: at.x + halfWidth * 1.25 + 1 }, camera)).toBe(false)
    expect(underLabel(text, at, { ...at, x: at.x - halfWidth * 1.25 - 1 }, camera)).toBe(false)
    expect(underLabel(text, at, { ...at, z: at.z - halfHeight }, camera)).toBe(true)
    expect(underLabel(text, at, { ...at, z: at.z + halfHeight * 1.25 + 1 }, camera)).toBe(false)
    // The plate is wider than it is high: as far to the north as it reaches to the east is off it.
    expect(underLabel(text, at, { ...at, z: at.z - halfWidth }, camera)).toBe(false)
    // Every place agrees with the press's own test.
    for (const [dx, dz] of [[0, 0], [10, 3], [-20, -8], [30, 0], [0, 12], [26, 11]]) {
      expect(underLabel(text, at, { x: at.x + dx, y: 0, z: at.z + dz }, camera), `${dx}, ${dz}`).toBe(onLabel(text, { across: dx, up: dz }))
    }
    expect(underLabel({ label: '  ' }, at, at, camera)).toBe(false)
    expect(underLabel({ label: '' }, at, at, camera)).toBe(false)
  })

  it('is measured as the label is seen in the 3D view, where the plate faces the camera', () => {
    const camera = new THREE.PerspectiveCamera(35, 1.6, 1, 100000)
    camera.position.set(600, 500, 700)
    camera.lookAt(0, 0, 0)
    const axis = (x: number, y: number, z: number, by: number): Vec3 => {
      const v = new THREE.Vector3(x, y, z).applyQuaternion(camera.quaternion).multiplyScalar(by)
      return { x: v.x, y: v.y, z: v.z }
    }
    const middle: Vec3 = { x: 0, y: 0, z: 0 }
    expect(underLabel(text, middle, axis(1, 0, 0, halfWidth), camera)).toBe(true)
    expect(underLabel(text, middle, axis(1, 0, 0, halfWidth * 1.25 + 1), camera)).toBe(false)
    expect(underLabel(text, middle, axis(0, 1, 0, halfHeight), camera)).toBe(true)
    expect(underLabel(text, middle, axis(0, 1, 0, halfHeight * 1.25 + 1), camera)).toBe(false)
    // Nearer to the camera or further from it on the same line of sight is the same place on the screen.
    expect(underLabel(text, middle, axis(0, 0, 1, 300), camera)).toBe(true)
    // On the ground the plate does not lie flat there: a place its width away to the east is seen beside it.
    expect(underLabel(text, middle, { x: halfWidth * 3, y: 0, z: 0 }, camera)).toBe(false)
  })

  it('a bend point beside the plate is grabbed on its dot only where the pointer is over the plate (`overLabel`)', () => {
    // The flat view: the pointer's ray comes straight down. Over the plate wherever a place under it is.
    const at: Vec3 = { x: 122.5, y: 0, z: 0 }
    const flat = topDown()
    const down = (x: number, z: number) => ({ origin: { x, y: 5000, z }, direction: { x: 0, y: -1, z: 0 } })
    for (const [dx, dz] of [[0, 0], [10, 3], [-20, -8], [30, 0], [0, 12], [26, 11], [0, -40], [60, 0]]) {
      expect(overLabel(text, at, down(at.x + dx, at.z + dz), flat), `${dx}, ${dz}`).toBe(onLabel(text, { across: dx, up: dz }))
    }
    expect(overLabel({ label: '' }, at, down(at.x, at.z), flat)).toBe(false)
    // The 3D view: a ray from the eye through a place of the plate is over it; through a place beside it is not.
    const camera = new THREE.PerspectiveCamera(35, 1.6, 1, 100000)
    camera.position.set(600, 500, 700)
    camera.lookAt(0, 0, 0)
    const middle: Vec3 = { x: 0, y: 0, z: 0 }
    const through = (x: number, y: number, by: number) => {
      const to = new THREE.Vector3(x, y, 0).applyQuaternion(camera.quaternion).multiplyScalar(by)
      const direction = to.sub(camera.position).normalize()
      return { origin: { x: camera.position.x, y: camera.position.y, z: camera.position.z }, direction: { x: direction.x, y: direction.y, z: direction.z } }
    }
    expect(overLabel(text, middle, through(0, 0, 0), camera)).toBe(true)
    expect(overLabel(text, middle, through(1, 0, halfWidth), camera)).toBe(true)
    expect(overLabel(text, middle, through(1, 0, halfWidth * 1.25 + 1), camera)).toBe(false)
    expect(overLabel(text, middle, through(0, 1, halfHeight), camera)).toBe(true)
    expect(overLabel(text, middle, through(0, 1, halfHeight * 1.25 + 1), camera)).toBe(false)
    // With no scene there is no plate to be over: the handle keeps its reach.
    expect(overLabel(text, middle, through(0, 0, 0), null)).toBe(false)
  })
})
