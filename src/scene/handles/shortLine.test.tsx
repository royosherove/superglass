// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore, ThreeEvent } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { startBendMove, startEndDrag, startLinePull } from './edgeDrags'
import { EdgeHandles } from './EdgeHandles'
import { useHandleState } from './handleStore'
import type { EndPreview } from './handleStore'

/**
 * The handles of a selected connector and the plate of its text: what a person sees on top takes the press.
 *
 * The real handles in a react-three-fiber scene with no graphics card behind it, under a camera that looks
 * straight down with one pixel per world unit. A ray is cast where a pointer would be and the handle that
 * answers first is pressed: the drag it would start (stood in for here) says which handle took the press.
 */
vi.mock('./edgeDrags', () => ({
  HANDLING_SAYS: { givenBack: 'Let go to remove it' },
  removeBend: vi.fn(),
  startBendMove: vi.fn(),
  startEndDrag: vi.fn(),
  startLinePull: vi.fn(),
}))

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** Two shapes `gap` units apart with 'ab' between them along z = 0, from x = 80: selected, its handles drawn. */
function open(gap: number, change: (doc: ArchDocument) => void): void {
  const doc: ArchDocument = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'base', x: 160 + gap, z: 0 })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  change(doc)
  useDoc.getState().setDocument(doc)
  act(() => {
    store = root.render(<EdgeHandles edgeId="ab" />)
  })
  bridge.store = store
  frame()
  frame()
}

/** The view as near as `pixels` of the screen for one unit of the drawing (it opens with one). */
function zoom(pixels: number): void {
  const camera = state().camera as THREE.OrthographicCamera
  camera.zoom = pixels
  camera.updateProjectionMatrix()
  frame()
  frame()
}

/** The handle that takes a press where a pointer is over the place (x, z) of the sheet, or null when none does. */
function taker(x: number, z: number): string | null {
  const { raycaster, camera, scene } = state()
  raycaster.camera = camera
  raycaster.ray.origin.set(x, 400, z)
  raycaster.ray.direction.set(0, -1, 0)
  // Only what listens for a press answers the pointer (the scene asks no other object): the handles' own targets.
  const handlersOf = (object: THREE.Object3D) =>
    (object as THREE.Object3D & { __r3f?: { handlers: { onPointerDown?: (e: ThreeEvent<PointerEvent>) => void } } }).__r3f?.handlers
  const first = raycaster.intersectObjects(scene.children, true).find((hit) => handlersOf(hit.object)?.onPointerDown)
  if (!first) return null
  for (const drag of [startEndDrag, startBendMove, startLinePull]) vi.mocked(drag).mockClear()
  handlersOf(first.object)?.onPointerDown?.({ stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>)
  const end = vi.mocked(startEndDrag).mock.calls[0]
  if (end) return `end:${end[2]}`
  const bend = vi.mocked(startBendMove).mock.calls[0]
  if (bend) return `waypoint:${bend[2]}`
  return vi.mocked(startLinePull).mock.calls.length > 0 ? 'mid' : 'another'
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  useUI.setState({ viewMode: '2d', panHeld: false, selection: { nodeIds: [], edgeIds: ['ab'] } })
  useHandleState.setState({ hovered: null, pressed: null, dragging: false, endPreview: null, inHand: null, givenBack: null })
  root = createRoot(document.createElement('canvas'))
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the ends of a very short selected connector and its text', () => {
  // The line runs from x = 80 to x = 104: 24 px, which the two end handles (13.5 px each) reach over whole. Its
  // text "kept" stands at x = 92; a press is asked of its plate from x = 72 to x = 112, 11 px either side.
  it('a press on the text is the text\'s: an end takes it only on what is drawn of its handle', () => {
    open(24, (doc) => {
      doc.edges.ab.label = 'kept'
    })
    // The text's middle, 12 px from each end: within the reach of both handles, on neither as drawn (6 px).
    expect(taker(92, 0)).toBeNull()
    expect(taker(90, 3)).toBeNull()
    expect(taker(95, -3)).toBeNull()
    // On the handle as it is drawn (and a pixel more), the handle: it is what is seen on top there.
    expect(taker(85, 0)).toBe('end:source')
    expect(taker(80, 6)).toBe('end:source')
    expect(taker(99, 0)).toBe('end:target')
    // Off the plate (it ends 11 px from the line) the end has all its reach, as ever.
    expect(taker(80, 13)).toBe('end:source')
    expect(taker(104, -13)).toBe('end:target')
  })

  it('with no text the ends take a press from as far as ever', () => {
    open(24, () => {})
    expect(taker(92, 0)).toMatch(/^end:/)
    expect(taker(90, 3)).toBe('end:source')
    expect(taker(95, -3)).toBe('end:target')
  })
})

// While a selected connector's line is too short on the screen to show its text between
// its two end handles, the two handles give way. They are 12 px wide each: "too short" is under 24 px between
// the ends, with the text's plate as drawn within a handle's reach over a text (7 px) of an end's middle.
describe('the end handles of a selected connector too short on the screen to show its text between them', () => {
  // 20 px of line from x = 80 to x = 100; "kept" stands at x = 90 on a plate drawn from x = 74 to x = 106.
  it('give way: they take no press, on the text or at the line\'s ends', () => {
    open(20, (doc) => {
      doc.edges.ab.label = 'kept'
    })
    expect(taker(80, 0)).toBeNull()
    expect(taker(85, 0)).toBeNull()
    expect(taker(90, 0)).toBeNull()
    expect(taker(96, 2)).toBeNull()
    expect(taker(100, 0)).toBeNull()
    // And off the plate, where an end reached before: nothing of an end is left to grab.
    expect(taker(80, 13)).toBeNull()
  })

  it('stay on a connector with no text, at every zoom: nothing is taken from it', () => {
    open(20, () => {})
    expect(taker(80, 0)).toBe('end:source')
    expect(taker(100, 0)).toBe('end:target')
    expect(taker(86, 3)).toBe('end:source')
    zoom(0.2)
    expect(taker(80, 0)).toBe('end:source')
    expect(taker(100, 0)).toBe('end:target')
  })

  // A fifth of a pixel for a unit: 110 units of line are 22 px. "ok" has a plate 4 px wide there, 9 px clear of
  // each end's middle: it is shown between the two handles (they are drawn 6 px from the ends' middles).
  it('stay where the text is shown clear between them, and a press on the text is the text\'s', () => {
    open(110, (doc) => {
      doc.edges.ab.label = 'ok'
    })
    zoom(0.2)
    expect(taker(80, 0)).toBe('end:source')
    expect(taker(190, 0)).toBe('end:target')
    expect(taker(135, 0)).toBeNull()
  })

  // The same 22 px of line with "cloned from": its plate is 15 px wide and comes within 4 px of each end's middle.
  it('give way on the same line with a text that does not fit between them', () => {
    open(110, (doc) => {
      doc.edges.ab.label = 'cloned from'
    })
    zoom(0.2)
    expect(taker(80, 0)).toBeNull()
    expect(taker(190, 0)).toBeNull()
    expect(taker(135, 0)).toBeNull()
  })

  // One pixel a unit again. 60 px of line is not that short: a text wider than the line ("cloned from", 74 px)
  // lies under both handles, and each is still drawn over it and grabbed on what is drawn of it.
  it('stay on a line that is not that short, however long its text: an ordinary connector keeps its end handles', () => {
    open(60, (doc) => {
      doc.edges.ab.label = 'cloned from'
    })
    expect(taker(80, 0)).toBe('end:source')
    expect(taker(84, 0)).toBe('end:source')
    expect(taker(140, 0)).toBe('end:target')
    // 10 px from the end's middle, on the plate: the text's.
    expect(taker(90, 0)).toBeNull()
  })
})

describe('the faint dot in the middle of a leg and a text that stands beside it', () => {
  // 60 px of line from x = 80: the faint dot stands at x = 110. The text "ok" is put at x = 96 (a view zoomed out
  // after the text was put near the end); a press is asked of its plate from x = 83.5 to x = 108.5.
  const beside = (label: string) => (doc: ArchDocument) => {
    doc.edges.ab.label = label
    doc.edges.ab.labelAlong = 16 / 60
  }

  it('over the plate the dot is grabbed on what is drawn of it only: a press on the text is the text\'s', () => {
    open(60, beside('ok'))
    // 6 px from the dot's middle, within its reach (8 px), on the text: the text's.
    expect(taker(104, 0)).toBeNull()
    expect(taker(105, 4)).toBeNull()
    // On the dot as drawn (3.5 px and one more), and beside the plate: the dot's.
    expect(taker(107, 0)).toBe('mid')
    expect(taker(110, 0)).toBe('mid')
    expect(taker(116, 0)).toBe('mid')
  })

  it('with no text it is grabbed from as far as ever', () => {
    open(60, beside(''))
    expect(taker(104, 0)).toBe('mid')
    expect(taker(105, 4)).toBe('mid')
  })
})

describe('a bend point and the text of its connector', () => {
  // 300 px of straight line from x = 80, the text "checks" put in its middle (x = 230). Its plate is drawn from
  // x = 208 to x = 252; a press is asked of a plate a quarter larger, to x = 257.4.
  const bent = (x: number) => (doc: ArchDocument) => {
    doc.edges.ab.label = 'checks'
    doc.edges.ab.routing = 'straight'
    doc.edges.ab.labelAlong = 0.5
    doc.edges.ab.waypoints = [{ x, z: 0 }]
  }

  it('right beside the text is offered and grabbed on its dot: only the plate as it is drawn hides one', () => {
    open(300, bent(255))
    expect(taker(255, 0)).toBe('waypoint:0')
    expect(taker(258, 2)).toBe('waypoint:0')
    // Over the plate its reach is what is drawn of it (4.5 px and one more): further in, the press is the text's.
    expect(taker(248, 0)).toBeNull()
  })

  it('under the text is not offered: the text is dragged aside to get at it', () => {
    open(300, bent(240))
    expect(taker(240, 0)).toBeNull()
  })

  it('clear of the text is grabbed from as far as ever', () => {
    open(300, bent(300))
    expect(taker(300, 0)).toBe('waypoint:0')
    expect(taker(300, 8)).toBe('waypoint:0')
  })
})

// Over nothing the connector itself is drawn to the pointer (carried.ts): its handles draw no line beside it.
describe('the handles of a connector while its end is carried', () => {
  /** How many lines the handles draw over everything (`HandleLine`: a fat line of drei's in the scene). */
  function lines(): number {
    let count = 0
    state().scene.traverse((object) => {
      if ((object as THREE.Object3D & { isLine2?: boolean }).isLine2) count++
    })
    return count
  }

  /** The target end of 'ab' in hand, as its drag says it: over nothing unless `over` says more. */
  function carry(point: Vec3, over: Partial<EndPreview> = {}): void {
    act(() => {
      useHandleState.setState({ pressed: 'end:target', dragging: true, endPreview: { edgeId: 'ab', end: 'target', point, onSheet: true, nodeId: null, side: null, anchor: null, ...over } })
    })
    frame()
    frame()
  }

  it('over nothing they draw no line: the handle stands at the pointer, where the connector as it is drawn ends', () => {
    open(300, () => {})
    carry({ x: 300, y: 12, z: 120 })
    expect(lines()).toBe(0)
    expect(taker(300, 120)).toBe('end:target')
    // The end that stays keeps its handle where it stood.
    expect(taker(80, 0)).toBe('end:source')
  })

  it('over the shape at its other end the handle stands at the pointer too, and they draw the connector\'s plain line once more, over the shape that hides it', () => {
    open(300, () => {})
    carry({ x: 20, y: 12, z: 10 })
    expect(lines()).toBe(1)
    expect(taker(20, 10)).toBe('end:target')
  })

  it('over the middle of a shape they draw its outline twice, as before: the whole shape lights', () => {
    open(300, () => {})
    carry({ x: 460, y: 12, z: 10 }, { nodeId: 'b', side: 'auto' })
    expect(lines()).toBe(2)
  })
})
