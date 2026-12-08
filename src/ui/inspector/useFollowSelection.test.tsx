// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { act, StrictMode, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SIZE_PX } from '../../hereMarker/outline'
import { HOP_PX, standingOf, TIP_FARTHEST, TIP_GAP } from '../../hereMarker/place'
import { createDocument, createNode } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { markBox } from '../../scene/breakpoints/breakRules'
import { bridge } from '../../scene/bridge'
import { setTextBoxes } from '../../scene/factory/stageText'
import { heightDraws, heightHandleAt, plateSide } from '../../scene/handles/heightStand'
import { HEIGHT_REACH } from '../../scene/handles/metrics'
import { beginLayerMotion, layerMotionFrame, resetLayerMotion, TRAVEL_MS } from '../../scene/layerMotion/motion'
import { readPage } from '../../scene/stageRoom/fixedOnPage'
import { room } from '../../scene/stageRoom/room'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { noRoomNotice } from '../stageRoom/noRoomNotice'
import { NO_ROOM_HOLDS_MS, noRoomWords } from '../stageRoom/noRoomWords'
import type { ScreenRect } from './anchor'
import { isClearOfBars } from './placement'
import { useFollowSelection } from './useFollowSelection'

/**
 * The floating selection toolbar finding its place among the other bars of the stage, from its first render on.
 * A DOM has no layout here, so the test supplies one: a stage of 932 by 614 (a window of 1280 by 720), a camera
 * that looks straight down on it (a point of the world at x, z is drawn at 466 + x, 307 + z), a bar that is 685
 * wide with its quick fills and 481 without, and the other bars of the AI factory interface in the 3D view with
 * a tall card: no place on that stage is clear for all of the bar, and there is one for the bar without its
 * quick fills, to the right of the card.
 *
 * The bar is mounted in strict mode, as the app mounts everything: in development its effects then run twice
 * over for the same element, and the second run must not take what the first left behind for the whole bar.
 */

const STAGE = { width: 932, height: 614 }
const WHOLE = 685
const NARROW = 481
const HEIGHT = 38
const OTHERS: Record<string, ScreenRect> = {
  card: { left: 12, top: 12, right: 372, bottom: 506 },
  camera: { left: 662, top: 520, right: 920, bottom: 558 },
  zoom: { left: 662, top: 564, right: 920, bottom: 602 },
  playback: { left: 12, top: 564, right: 623, bottom: 602 },
}

/** What each of them is to the stage's room, which reads the bars it knows by their own names (`READ_AS_FIXED` of src/stageRoom). */
const READ_AS: Record<string, string> = { card: 'factory-card', camera: 'chrome-viewbar__bar', zoom: 'chrome-viewbar__bar', playback: 'factory-playback__bar' }

function rectOf(box: ScreenRect): DOMRect {
  return { ...box, x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top, toJSON: () => box } as DOMRect
}

/** A bar as the app mounts it: it follows the selection, and draws again when it changes side. */
function Bar({ drawn = 0 }: { drawn?: number }) {
  const bar = useRef<HTMLDivElement>(null)
  const side = useFollowSelection(bar)
  return (
    <>
      <div ref={bar} data-testid="bar" data-opens={side} data-drawn={drawn} />
      {Object.keys(OTHERS).map((name) => (
        <div key={name} className={READ_AS[name]} data-stage-bar data-other={name} />
      ))}
    </>
  )
}

let overlay: HTMLDivElement
let root: Root | null
const saved: Array<[string, PropertyDescriptor | undefined]> = []

const bar = () => overlay.querySelector<HTMLElement>('[data-testid="bar"]')!
/** Where the bar stands: its corner from the transform it was given, its width as the stylesheet would make it. */
function standing(): { x: number; y: number; width: number; compact: boolean; side: string | undefined } {
  const el = bar()
  const [, x, y] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(el.style.transform) ?? []
  return { x: Number(x), y: Number(y), width: el.offsetWidth, compact: el.dataset.compact === 'true', side: el.dataset.side }
}
const clear = (at: { x: number; y: number; width: number }) =>
  isClearOfBars(at, { width: at.width, height: HEIGHT }, Object.values(OTHERS)) && at.x >= 8 && at.x + at.width <= STAGE.width - 8
/**
 * One frame, and whatever the bar draws because of it, before the next: the page as the browser would have told
 * it since, then the room's one pass of a frame (`room.pass`: a pass without a canvas).
 */
const frame = () =>
  act(() => {
    readPage()
    room.pass()
  })
const frames = () => {
  for (let i = 0; i < 3; i++) frame()
}
/** Two frames: the pass of the one in which a selection is made tells no place, the pass of the next places the bar. */
const madeAndPlaced = () => {
  frame()
  frame()
}
/** The same shape selected anew: the room asks the bar's first wish afresh for a selection, and for nothing less. */
const reselect = () => {
  act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
  frame()
  act(() => useUI.setState({ selection: { nodeIds: ['a'], edgeIds: [] } }))
  madeAndPlaced()
}

function mount() {
  const made = createRoot(overlay)
  root = made
  act(() =>
    made.render(
      <StrictMode>
        <Bar />
      </StrictMode>,
    ),
  )
  // The bar is placed by the pass of the second frame after it is mounted: in the first its selection is made, and by the next the selection's marker has taken its place for good.
  madeAndPlaced()
}
/** The bar drawn again with nothing about the stage, the selection or the document changed. */
const drawAgain = (drawn: number) =>
  act(() =>
    root?.render(
      <StrictMode>
        <Bar drawn={drawn} />
      </StrictMode>,
    ),
  )

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The layout a browser would have worked out.
  const fake = (name: string, get: (this: HTMLElement) => unknown) => {
    saved.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)])
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get })
  }
  fake('offsetParent', function () {
    return this.parentElement
  })
  fake('offsetWidth', function () {
    return this.dataset.compact === 'true' ? NARROW : WHOLE
  })
  fake('offsetHeight', function () {
    return HEIGHT
  })
  // No frame comes by itself: the reader of the page asks for one where a browser would, and the cases bring each.
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const other = this.getAttribute('data-other')
    return rectOf(other ? OTHERS[other] : { left: 0, top: 0, right: STAGE.width, bottom: STAGE.height })
  })

  const camera = new THREE.OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 0.1, 5000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  bridge.store = { getState: () => ({ camera, size: STAGE, gl: { domElement: document.createElement('canvas') }, invalidate: () => {} }) } as unknown as RootStore

  const doc = createDocument('Follow test')
  // In the middle of the stage, right of the card: drawn at about 540 to 660 across.
  doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', x: 134, z: 0, label: 'Alpha' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', viewMode: '2d', selection: { nodeIds: ['a'], edgeIds: [] } })

  overlay = document.createElement('div')
  document.body.append(overlay)
  root = null
})

afterEach(() => {
  act(() => root?.unmount())
  overlay.remove()
  bridge.store = null
  for (const [name, descriptor] of saved.splice(0)) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the selection toolbar among the other bars of the AI factory stage', () => {
  it('has no clear place for all of it on this stage, and one without its quick fills', () => {
    // The premise of the tests below, tried at every place of the stage.
    const anywhere = (width: number) => {
      for (let y = 8; y <= STAGE.height - HEIGHT - 8; y++) {
        for (let x = 8; x <= STAGE.width - width - 8; x++) if (clear({ x, y, width })) return true
      }
      return false
    }
    expect(anywhere(WHOLE)).toBe(false)
    expect(anywhere(NARROW)).toBe(true)
  })

  it('comes without its quick fills, clear of every bar and on the stage, from its first render', () => {
    mount()
    const first = standing()
    expect(bar().dataset.placed).toBe('true')
    expect(first.compact).toBe(true)
    expect(first.width).toBe(NARROW)
    expect(clear(first)).toBe(true)
  })

  it('stays without them, and where it is, through frames in which nothing changes and through a render of its own', () => {
    mount()
    const first = standing()
    frames()
    expect(standing()).toEqual(first)

    // Drawn again, it is measured whole and has to find its place again, though nothing else has changed.
    drawAgain(1)
    expect(standing()).toEqual(first)
    frames()
    drawAgain(2)
    frames()
    expect(standing()).toEqual(first)
  })

  it('stays without them, and clear, when it changes side', () => {
    mount()
    frames()
    expect(standing().side).toBe('above')
    // The shape goes up to the top edge of the stage: there is no room above it any more.
    act(() => useDoc.getState().updateNodes(['a'], { position: { x: 134, z: -270 } }))
    frame()
    const below = standing()
    expect(below.side).toBe('below')
    expect(bar().dataset.opens).toBe('below')
    expect(below.compact).toBe(true)
    expect(below.width).toBe(NARROW)
    expect(clear(below)).toBe(true)
    frames()
    expect(standing()).toEqual(below)
  })

  // WITH THE STAGE'S ROOM a better place coming free moves nothing (rule 6 of src/stageRoom/place.ts). Before the seam the bar had its quick fills back at once.
  it('keeps its place and its form when the other bars leave room for all of it, and has its quick fills back for the next selection', () => {
    mount()
    const first = standing()
    expect(first.compact).toBe(true)
    // The card goes (another view is opened): the stage is free above the shape.
    const card = OTHERS.card
    OTHERS.card = { left: 12, top: 12, right: 372, bottom: 60 }
    try {
      frames()
      expect(standing()).toEqual(first)
      reselect()
      const whole = standing()
      expect(whole.compact).toBe(false)
      expect(whole.width).toBe(WHOLE)
      expect(clear(whole)).toBe(true)
    } finally {
      OTHERS.card = card
    }
  })

  // WITH THE STAGE'S ROOM Basic has no rule of its own. Before the seam the bar kept all of it there, lying on the card.
  it('stands clear of every bar in Basic too: without its quick fills on this stage', () => {
    useUI.setState({ appMode: 'basic' })
    mount()
    frames()
    expect(bar().dataset.placed).toBe('true')
    expect(standing().compact).toBe(true)
    expect(clear(standing())).toBe(true)
  })
})

describe("the selection toolbar beside the handle for a shape's height, in the 3D view", () => {
  /** Turns the camera of these tests to look down on the stage at a slant, from the south: the handle is offered. */
  function lookAtASlant() {
    const camera = bridge.root!.camera
    camera.position.set(0, 1000, 1000)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
  }
  /** Where on the stage the foot of the handle of a shape is drawn, asked where the handle itself asks. */
  function footOnStage(id: string): { x: number; y: number } {
    const { doc } = useDoc.getState()
    const handle = heightHandleAt(doc.nodes[id], doc.nodes[id].size.height, { camera: bridge.root!.camera, viewportHeight: STAGE.height })!
    const drawn = new THREE.Vector3(handle.foot.x, handle.foot.y, handle.foot.z).project(bridge.root!.camera)
    return { x: (drawn.x + 1) * (STAGE.width / 2), y: (1 - drawn.y) * (STAGE.height / 2) }
  }
  /** How far down the stage that foot is drawn. */
  const footOf = (id: string): number => footOnStage(id).y
  /** The room the handle of a shape takes at its most, capsule and plate, as the handle's own place says it. */
  function drawnBy(id: string): ScreenRect[] {
    const foot = footOnStage(id)
    return heightDraws(foot, plateSide(foot.x, STAGE.width))
  }
  /** How far over what it keeps clear of the bar ends (UPRIGHT_CLEARANCE of the hook). */
  const CLEARANCE = 8
  /** Where the bar has stood over ONE shape since the handle came: so far over the corner the handle stands at. */
  const overCorner = (corner: number): number => Math.round(corner - HEIGHT_REACH - CLEARANCE - HEIGHT)
  /** Which of them a bar that stands there lies on. */
  const liesOn = (at: { x: number; y: number; width: number }, boxes: ScreenRect[]): ScreenRect[] =>
    boxes.filter((on) => at.x < on.right && at.x + at.width > on.left && at.y < on.bottom && at.y + HEIGHT > on.top)
  /** Where a bar that lies on some of them ends once it is as little higher as clears those. */
  const clearOf = (at: { x: number; y: number; width: number }, boxes: ScreenRect[]): number =>
    Math.floor(Math.min(...liesOn(at, boxes).map((on) => on.top))) - HEIGHT
  /** Runs a case with no tall card in the way: the bar is free to stand right over the shape. */
  function withoutTheCard(run: () => void) {
    const card = OTHERS.card
    OTHERS.card = { left: 12, top: 12, right: 372, bottom: 60 }
    try {
      run()
    } finally {
      OTHERS.card = card
    }
  }

  it('stands clear of the capsule and of its plate, which reach up the screen from the foot of the handle', () => {
    withoutTheCard(() => {
      useUI.setState({ appMode: 'basic', viewMode: '3d' })
      lookAtASlant()
      mount()
      frames()
      expect(standing().side).toBe('above')
      expect(standing().y + HEIGHT).toBeLessThanOrEqual(footOf('a') - HEIGHT_REACH)
    })
  })

  // This handle moves the bar nowhere that the first cut's did not, but off the one handle of several
  // shapes and its words; then as little as clears them, and never from over the selection to under it.
  it("stands over ONE shape where it has stood since the handle came, wherever the shape is: also at the stage's right edge, where the plate stands on the left and a line higher", () => {
    withoutTheCard(() => {
      useUI.setState({ appMode: 'basic', viewMode: '3d' })
      lookAtASlant()
      mount()
      const plates = new Set<string>()
      // Across the stage, the handle far from its right edge and at it: the camera slides nothing up or down.
      for (let x = -240; x <= 380; x += 20) {
        act(() => useDoc.getState().updateNode('a', { position: { x, z: 0 } }))
        frames()
        const foot = footOnStage('a')
        plates.add(plateSide(foot.x, STAGE.width))
        expect({ x, side: standing().side, y: standing().y }).toEqual({ x, side: 'above', y: overCorner(foot.y) })
      }
      expect([...plates].sort()).toEqual(['above', 'aboveLeft'])
    })
  })

  it('keeps that room over the corner where the camera looks straight down too, though no handle is offered there: it stands still while the view turns', () => {
    withoutTheCard(() => {
      useUI.setState({ appMode: 'basic', viewMode: '3d' })
      mount()
      frames()
      const { doc } = useDoc.getState()
      expect(heightHandleAt(doc.nodes.a, doc.nodes.a.size.height, { camera: bridge.root!.camera, viewportHeight: STAGE.height })).toBeNull()
      // Straight down the corner is the one furthest right and furthest up the stage: half the shape's depth up.
      const corner = STAGE.height / 2 + doc.nodes.a.position.z - doc.nodes.a.size.depth / 2
      expect(standing()).toMatchObject({ side: 'above', y: overCorner(corner) })
    })
  })

  describe('over SEVERAL shapes, which have one handle at the one selected last', () => {
    /** Lays "Alpha" and "Beta" and answers the bar's place without their handle (the move arrows off) and with it. */
    function placed(alpha: { x: number; z: number }, beta: { x: number; z: number }) {
      act(() => {
        useDoc.getState().updateNode('a', { position: alpha })
        useDoc.getState().updateNode('b', { position: beta })
        useUI.setState({ gizmo: false })
      })
      frames()
      const asEver = standing()
      act(() => useUI.setState({ gizmo: true }))
      frames()
      return { asEver, now: standing(), draws: drawnBy('b') }
    }
    /** Both selected, "Beta" last, at a slant, on a stage with no card. */
    function withBoth(run: () => void) {
      withoutTheCard(() => {
        act(() => useDoc.getState().addNode({ id: 'b', layerId: useDoc.getState().doc.layers[0].id, kind: 'box', x: 0, z: 0, label: 'Beta' }))
        useUI.setState({ appMode: 'basic', viewMode: '3d', gizmo: true, selection: { nodeIds: ['a', 'b'], edgeIds: [] } })
        lookAtASlant()
        mount()
        run()
      })
    }

    // WITH THE STAGE'S ROOM the handle's reach is said without the bar's width (ui/stageRoom/barInRoom.ts): the bar stands
    // as little higher as clears the handle and its words wherever they reach up past its lower edge, and where
    // that place is off the stage or on another bar it is sent to one that is clear of them. Before the seam it
    // stood higher only where it would have lain on them, and stayed lying on them where the higher place was no place.
    it('stands where it stood before they had a handle, unless the handle or its words reach up past its lower edge there: then as little higher as clears them, on the same side of the selection', () => {
      withBoth(() => {
        const met = { asEver: 0, higher: 0, sent: 0, plateLeft: 0 }
        // "Beta" from the top of the stage to its foot and from its left to its right edge; "Alpha" beside it,
        // further up the stage and further down.
        for (let z = -360; z <= 240; z += 24) {
          for (const x of [-260, -40, 180, 330]) {
            for (const [dx, dz] of [[-150, 0], [-150, -90], [-150, 120], [150, 200]]) {
              const { asEver, now, draws } = placed({ x: x + dx, z: z + dz }, { x, z })
              const here = `Beta at ${x}, ${z}, Alpha ${dx}, ${dz} from it`
              if (plateSide(footOnStage('b').x, STAGE.width) === 'aboveLeft') met.plateLeft++
              expect(liesOn(now, draws), here).toEqual([])
              const reach = Math.floor(Math.min(...draws.map((on) => on.top)))
              if (liesOn(asEver, draws).length === 0 && (asEver.side !== 'above' || reach >= asEver.y + HEIGHT)) {
                expect({ here, ...now }).toEqual({ here, ...asEver })
                met.asEver++
              } else if (now.side === asEver.side && now.x === asEver.x) {
                expect({ here, y: now.y }).toEqual({ here, y: reach - HEIGHT })
                met.higher++
              } else {
                met.sent++
              }
            }
          }
        }
        // Every kind was met, and the first far more often than the others.
        expect(met.asEver).toBeGreaterThan(met.higher)
        expect(met.higher).toBeGreaterThan(0)
        expect(met.sent).toBeGreaterThan(0)
        expect(met.plateLeft).toBeGreaterThan(0)
      })
    })

    // WITH THE STAGE'S ROOM the bar is never laid on what the selection carries (`selection.own`). Before the seam it
    // stayed over the shapes here, lying on the words of their handle.
    it('goes under shapes near the top of the stage, where there is no room over the words of their handle: it is never laid on them', () => {
      withBoth(() => {
        // No card at all on this stage: nothing but its top edge is in the bar's way.
        OTHERS.card = { left: 0, top: 0, right: 0, bottom: 0 }
        // "Beta" so far up the stage that the bar has just room over the two, and none 64 px higher.
        const { doc } = useDoc.getState()
        const reach = doc.nodes.b.size.depth / 2 + doc.nodes.b.size.height
        const z = (100 - STAGE.height / 2) * Math.SQRT2 + reach
        const { asEver, now, draws } = placed({ x: -150, z }, { x: 0, z })
        expect(asEver.side).toBe('above')
        expect(liesOn(asEver, draws)).not.toEqual([])
        expect(clearOf(asEver, draws)).toBeLessThan(8)
        expect(now.side).toBe('below')
        expect(liesOn(now, draws)).toEqual([])
      })
    })

    it('stands where it stood before they had a handle where the camera looks straight down and in the flat view: there is none', () => {
      withoutTheCard(() => {
        act(() => useDoc.getState().addNode({ id: 'b', layerId: useDoc.getState().doc.layers[0].id, kind: 'box', x: 134, z: -80, label: 'Beta' }))
        useUI.setState({ appMode: 'basic', viewMode: '3d', gizmo: false, selection: { nodeIds: ['a', 'b'], edgeIds: [] } })
        mount()
        frames()
        const asEver = standing()
        act(() => useUI.setState({ gizmo: true }))
        frames()
        expect(standing()).toEqual(asEver)
        act(() => useUI.setState({ viewMode: '2d' }))
        frames()
        expect(standing()).toEqual(asEver)
      })
    })
  })

  it('stands clear of the one handle of several shapes, at the one selected last, while their move arrows show', () => {
    withoutTheCard(() => {
      // "Beta" stands further up the stage than "Alpha": selected last, it carries the handle.
      act(() => useDoc.getState().addNode({ id: 'b', layerId: useDoc.getState().doc.layers[0].id, kind: 'box', x: 134, z: -80, label: 'Beta' }))
      useUI.setState({ appMode: 'basic', viewMode: '3d', gizmo: true, selection: { nodeIds: ['a', 'b'], edgeIds: [] } })
      lookAtASlant()
      mount()
      frames()
      expect(standing().side).toBe('above')
      expect(standing().y + HEIGHT).toBeLessThanOrEqual(footOf('b') - HEIGHT_REACH)
      const clear = standing().y
      // With the move arrows off several shapes have no handles, and the bar stands nearer.
      act(() => useUI.setState({ gizmo: false }))
      frames()
      expect(standing().y).toBeGreaterThan(clear)
    })
  })

  it('stands as near as in the flat view over a text, which has no height and no handle for one', () => {
    mount()
    frames()
    const flat = standing()
    act(() => {
      useDoc.getState().updateNode('a', { kind: 'text' })
      useUI.setState({ viewMode: '3d' })
    })
    frames()
    expect(standing().y).toBe(flat.y)
  })

  it('stands as near as in the flat view over a shape on a locked layer, which has no handles', () => {
    mount()
    frames()
    const flat = standing()
    act(() => {
      useDoc.getState().apply((doc) => {
        doc.layers[0].locked = true
      })
      useUI.setState({ viewMode: '3d' })
    })
    frames()
    expect(standing().y).toBe(flat.y)
  })
})

describe('the selection toolbar over a shape that has a breakpoint (scene/breakpoints)', () => {
  /** Where the north-west corner of the selected shape is drawn: the camera of these tests looks straight down. */
  const corner = (): { x: number; y: number } => {
    const bounds = footprintBounds(useDoc.getState().doc.nodes.a)
    return { x: STAGE.width / 2 + bounds.minX, y: STAGE.height / 2 + bounds.minZ }
  }
  /** The stage says where its marks stand, as the marks do in every frame they are drawn in. */
  const marksAt = (...boxes: ReturnType<typeof markBox>[]): void => {
    setTextBoxes('breaks', boxes)
    frames()
  }
  /** From here on the bar's shadow is faint on a mark under it: the page paints it 10 px down and blurred over 32 px (`--shadow-pop`). */
  const SHADOW_IS_FAINT = 28
  let card: ScreenRect

  beforeEach(() => {
    // No tall card in the way: the bar is free to stand right over the shape.
    card = OTHERS.card
    OTHERS.card = { left: 12, top: 12, right: 372, bottom: 60 }
    useUI.setState({ appMode: 'basic' })
    mount()
    frames()
  })
  afterEach(() => {
    OTHERS.card = card
    setTextBoxes('breaks', [])
  })

  it('stands so far over the mark of the shape in hand that its shadow is faint there, from the frame the breakpoint is set in, and as near as ever once it is cleared', () => {
    const bare = standing()
    expect(bare.side).toBe('above')
    const mark = markBox(corner(), false)
    marksAt(mark)
    expect(standing().side).toBe('above')
    expect(standing().y + HEIGHT).toBeLessThanOrEqual(mark.y - SHADOW_IS_FAINT)
    expect(standing().y).toBeLessThan(bare.y)
    marksAt()
    expect(standing().y).toBe(bare.y)
  })

  it('stands further off the larger mark of the breakpoint a run stands at', () => {
    marksAt(markBox(corner(), false))
    const plain = standing().y
    const stopped = markBox(corner(), true)
    marksAt(stopped)
    expect(standing().y).toBeLessThan(plain)
    expect(standing().y + HEIGHT).toBeLessThanOrEqual(stopped.y - SHADOW_IS_FAINT)
  })

  it('moves for no mark of another shape', () => {
    const bare = standing().y
    marksAt(markBox({ x: corner().x - 300, y: corner().y + 200 }, false))
    expect(standing().y).toBe(bare)
  })
})

describe('the selection toolbar over the marker on what is selected (scene/hereMarker)', () => {
  /** A marker of the middle size over the selected shape, its tip `gap` px over the middle of the shape's upper edge: the camera of these tests looks straight down. */
  const markerOver = (gap: number = TIP_GAP) => {
    const bounds = footprintBounds(useDoc.getState().doc.nodes.a)
    const tip = { x: STAGE.width / 2 + (bounds.minX + bounds.maxX) / 2, y: STAGE.height / 2 + bounds.minZ - gap }
    return { x: tip.x - 16, y: tip.y - 42, width: 32, height: 42 }
  }
  /** The stage says where the marker stands, as the marker does in every frame it is drawn in. */
  const markerAt = (...boxes: ReturnType<typeof markerOver>[]): void => {
    setTextBoxes('here', boxes)
    frames()
  }
  /** The bar keeps the marker's hop and the reach of its own shadow clear of the marker (`HERE_CLEARANCE`). */
  const CLEAR = HOP_PX + 16
  let card: ScreenRect

  beforeEach(() => {
    // No tall card in the way: the bar is free to stand right over the shape.
    card = OTHERS.card
    OTHERS.card = { left: 12, top: 12, right: 372, bottom: 60 }
    useUI.setState({ appMode: 'basic' })
    mount()
    frames()
  })
  afterEach(() => {
    OTHERS.card = card
    setTextBoxes('here', [])
    setTextBoxes('breaks', [])
  })

  it('stands over the marker of the selection, a hop and the reach of its shadow clear of it, from the frame the marker stands in, and as near as ever once the marker is gone', () => {
    const bare = standing()
    expect(bare.side).toBe('above')
    const marker = markerOver()
    markerAt(marker)
    expect(standing().side).toBe('above')
    expect(standing().y + HEIGHT).toBeCloseTo(marker.y - CLEAR, 0)
    expect(standing().y).toBeLessThan(bare.y)
    markerAt()
    expect(standing().y).toBe(bare.y)
  })

  it('stands as far over a marker that stands higher, over its shape\'s name', () => {
    const marker = markerOver(TIP_GAP + 19)
    markerAt(marker)
    expect(standing().y + HEIGHT).toBeCloseTo(marker.y - CLEAR, 0)
  })

  it('moves for no marker that stands on another shape: one pointed out, or gone to while the selection stays', () => {
    const bare = standing().y
    markerAt({ ...markerOver(), x: markerOver().x - 300 })
    expect(standing().y).toBe(bare)
  })

  it('stands clear of both where the shape in hand wears a breakpoint\'s mark, as high as the higher of the mark and the marker asks, whichever of the two came first', () => {
    const bounds = footprintBounds(useDoc.getState().doc.nodes.a)
    const edge = STAGE.height / 2 + bounds.minZ
    const mark = markBox({ x: STAGE.width / 2 + bounds.minX, y: edge }, false)
    // The marker stands over the mark, as src/hereMarker/place.ts lifts it.
    const marker = markerOver(edge - mark.y + TIP_GAP)
    const says = (kind: 'breaks' | 'here', box: typeof mark): void => {
      setTextBoxes(kind, [box])
      frames()
    }
    says('here', marker)
    says('breaks', mark)
    const markLast = standing().y
    expect(markLast + HEIGHT).toBeCloseTo(Math.min(marker.y - CLEAR, mark.y - 28), 0)
    setTextBoxes('here', [])
    setTextBoxes('breaks', [])
    frames()
    says('breaks', mark)
    says('here', marker)
    expect(standing().y).toBe(markLast)
  })

  // WITH THE STAGE'S ROOM a link's plate is one of the things the room reads (`rim-plate` of `READ_AS_FIXED`: the book 'doors', where
  // the plates say they stand) and the marker is the selection's pin: the bar is laid on neither, by the one function. Before the
  // seam the hook read the links itself (`rimLinksOnPage`) and kept off every place the marker had stood at.
  it('sent from over the selection and from under it by links at the rim of a diagram inside (scene/inside), stands clear of the links and of the marker too: not on the marker, which is the nearest place clear of the links alone', () => {
    useUI.setState({ appMode: 'factory' })
    const marker = markerOver()
    markerAt(marker)
    /** A link's plate under the bar as it stands. */
    const linkUnder = (bar: { x: number; y: number }) => ({ x: bar.x + 40, y: bar.y + 8, width: 120, height: 20 })
    const over = linkUnder(standing())
    setTextBoxes('doors', [over])
    frames()
    // The bar has gone to the other side of the selection: a second link takes that place too.
    const under = linkUnder(standing())
    setTextBoxes('doors', [over, under])
    frames()
    const at = standing()
    const placed = bar().dataset.placed
    setTextBoxes('doors', [])
    const liesOn = (box: typeof over): boolean => at.x < box.x + box.width && at.x + at.width > box.x && at.y < box.y + box.height && at.y + HEIGHT > box.y
    expect(placed).toBe('true')
    expect(under.y).toBeGreaterThan(marker.y)
    expect([over, under].some(liesOn)).toBe(false)
    expect(liesOn(marker)).toBe(false)
  })

  // WITH THE STAGE'S ROOM THE RING IS CUT AT THE NAME: the name of a selected shape is laid out without the bar over its own
  // selection (src/scene/stageRoom/noRing.test.ts), so the marker, which keeps off that name, has one place whatever the bar
  // does, and the room keeps no memory of where a marker stood. Before the seam the name answered the bar, the marker the
  // name, and the hook kept the bar off every place the marker had stood at.
  it('rests where links take every place over the marker and under the shape: the marker keeps off its shape’s name, the name answers no bar, and the bar is on neither the links, the marker nor its shape', () => {
    useUI.setState({ appMode: 'factory' })
    const bounds = footprintBounds(useDoc.getState().doc.nodes.a)
    const item = { x: STAGE.width / 2 + bounds.minX, y: STAGE.height / 2 + bounds.minZ, width: bounds.maxX - bounds.minX, height: bounds.maxZ - bounds.minZ }
    type Box = typeof item
    const barOn = (at: { x: number; y: number; width: number }, box: Box): boolean => at.x < box.x + box.width && at.x + at.width > box.x && at.y < box.y + box.height && at.y + HEIGHT > box.y
    /** The shape's readable name, a line's room over the shape and in the marker's way. */
    const name = { x: item.x, y: item.y - 40, width: item.width, height: 16 }
    /** The marker by its own rule (src/hereMarker/place.ts), which keeps it off its shape's name. */
    const marker = standingOf({ item, own: name, ring: 0, marks: [], sign: null, size: SIZE_PX.medium, stage: STAGE, was: 'down' })!.box
    markerAt(marker)
    // Links at the rim of a diagram inside (scene/inside) take every place over the marker and every place under the shape.
    const over = standing()
    const links = [
      { x: over.x + 40, y: 0, width: 120, height: over.y + 28 },
      { x: over.x + 40, y: item.y + item.height + 4, width: 120, height: STAGE.height },
    ]
    setTextBoxes('doors', links)
    frames()
    const places: string[] = []
    for (let drawing = 0; drawing < 12; drawing++) {
      markerAt(marker)
      places.push(`${bar().dataset.placed} ${bar().style.transform}`)
    }
    const at = standing()
    const placed = bar().dataset.placed
    setTextBoxes('doors', [])
    expect(new Set(places).size).toBe(1)
    expect(placed).toBe('true')
    expect(links.some((link) => barOn(at, link))).toBe(false)
    expect(barOn(at, marker)).toBe(false)
    expect(barOn(at, item)).toBe(false)
  })

  it('moves for no marker further from the selection than its own marker can stand', () => {
    const bare = standing().y
    markerAt(markerOver(TIP_FARTHEST + 2))
    expect(standing().y).toBe(bare)
  })
})

describe('the selection toolbar over a shape that wears a start or an end flag (scene/startEnd)', () => {
  /** Where the north-west corner of the selected shape is drawn: the camera of these tests looks straight down. */
  const corner = (): { x: number; y: number } => {
    const bounds = footprintBounds(useDoc.getState().doc.nodes.a)
    return { x: STAGE.width / 2 + bounds.minX, y: STAGE.height / 2 + bounds.minZ }
  }
  /** A Large flag whose pole stands on a point of the stage: its foot is its box's lower left corner. */
  const flagAt = (foot: { x: number; y: number }) => ({ x: foot.x, y: foot.y - 46, width: 38, height: 46 })
  /** The stage says where its flags stand, as the flags do in every frame they are drawn in. */
  const flagsAt = (...boxes: ReturnType<typeof flagAt>[]): void => {
    setTextBoxes('starts', boxes)
    frames()
  }
  /** The room the bar keeps over a mark of the shape in hand (`MARK_CLEARANCE`). */
  const CLEAR = 28
  let card: ScreenRect

  beforeEach(() => {
    // No tall card in the way: the bar is free to stand right over the shape.
    card = OTHERS.card
    OTHERS.card = { left: 12, top: 12, right: 372, bottom: 60 }
    useUI.setState({ appMode: 'basic' })
    mount()
    frames()
  })
  afterEach(() => {
    OTHERS.card = card
    setTextBoxes('starts', [])
  })

  it('stands clear over the flag of the shape in hand, from the frame the flag stands in, and as near as ever once the flag is gone', () => {
    const bare = standing()
    expect(bare.side).toBe('above')
    const flag = flagAt(corner())
    flagsAt(flag)
    expect(standing().side).toBe('above')
    expect(standing().y + HEIGHT).toBeLessThanOrEqual(flag.y - CLEAR)
    flagsAt()
    expect(standing().y).toBe(bare.y)
  })

  it('moves for no flag of another shape', () => {
    const bare = standing().y
    flagsAt(flagAt({ x: corner().x - 300, y: corner().y + 200 }))
    expect(standing().y).toBe(bare)
  })
})

describe('the selection toolbar while a shape of the selection travels to another layer (scene/layerMotion)', () => {
  afterEach(() => resetLayerMotion())

  it('is away while the shape is on its way, and placed anew one drawing after the pass in which it has landed', () => {
    mount()
    const first = standing()
    beginLayerMotion({ travels: [{ id: 'a', from: 0, to: 240, layers: 1 }] }, 1000)
    // The keeper is told of every frame of the stage, and the time of a course begins with its first (the sheets' frame callback, not mounted here).
    layerMotionFrame(1000)
    frame()
    expect(bar().dataset.placed).toBe('false')
    layerMotionFrame(1000 + TRAVEL_MS / 2)
    frame()
    expect(bar().dataset.placed).toBe('false')
    layerMotionFrame(1000 + TRAVEL_MS)
    frame()
    // The room is told of the selection again in this pass: as one that is made, it is placed by the next.
    expect(bar().dataset.placed).toBe('false')
    frame()
    expect(bar().dataset.placed).toBe('true')
    expect(standing()).toEqual(first)
  })
})

describe('the word on "Reverse", the second thing the selection toolbar does without (barSteps.ts)', () => {
  /** What the word adds to a bar that has it: such a bar is 737 wide, 685 without the word and 481 without its quick fills too. */
  const WORD = 52
  const steps = () => ({ trimmed: bar().dataset.trimmed === 'true', compact: bar().dataset.compact === 'true', width: bar().offsetWidth })
  /** The card of the cases above, put back after each of these. */
  let tall: ScreenRect
  // THE STAGES ARE 730 AND 680 WIDE where they were 740 and 690: the room takes a form that is as wide as the stage
  // (src/stageRoom/place.ts), where the bar before the seam kept 8 px at each edge. Narrower than the form, both give it up.
  /** Runs a case on a stage so wide, as a side panel dragged wider leaves it. */
  function onAStage(width: number, run: () => void) {
    const whole = STAGE.width
    STAGE.width = width
    try {
      run()
    } finally {
      STAGE.width = whole
    }
  }

  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.dataset.compact === 'true') return NARROW
        return this.dataset.trimmed === 'true' ? WHOLE : WHOLE + WORD
      },
    })
    // Basic, on a stage with no tall card: there the stage's width alone decides.
    useUI.setState({ appMode: 'basic' })
    tall = OTHERS.card
    OTHERS.card = { left: 12, top: 12, right: 372, bottom: 60 }
  })
  afterEach(() => {
    OTHERS.card = tall
  })

  it('keeps the word on a stage with room for all of the bar', () => {
    mount()
    frames()
    expect(steps()).toEqual({ trimmed: false, compact: false, width: WHOLE + WORD })
  })

  it('gives up the word alone, and no control, on a stage too narrow for the bar with it', () => {
    onAStage(730, () => {
      mount()
      frames()
      expect(steps()).toEqual({ trimmed: true, compact: false, width: WHOLE })
    })
  })

  it('gives up what else it can do without only on a stage too narrow for the bar without the word', () => {
    onAStage(680, () => {
      mount()
      frames()
      expect(steps()).toEqual({ trimmed: true, compact: true, width: NARROW })
    })
  })

  it('takes back first its controls and then the word as the stage widens, and stays so when it is drawn again', () => {
    onAStage(680, () => {
      mount()
      frames()
      STAGE.width = 730
      frames()
      expect(steps()).toEqual({ trimmed: true, compact: false, width: WHOLE })
      drawAgain(1)
      frames()
      expect(steps()).toEqual({ trimmed: true, compact: false, width: WHOLE })
      STAGE.width = 932
      frames()
      expect(steps()).toEqual({ trimmed: false, compact: false, width: WHOLE + WORD })
    })
  })

  describe('among the other bars of the AI factory stage', () => {
    /** A card that leaves the bar without its word a clear place beside it, and the bar with its word none. */
    const BESIDE = { left: 12, top: 12, right: 200, bottom: 506 }
    let card: ScreenRect

    beforeEach(() => {
      card = OTHERS.card
      OTHERS.card = BESIDE
      useUI.setState({ appMode: 'factory' })
    })
    afterEach(() => {
      OTHERS.card = card
    })

    it('has no clear place for the bar with its word on this stage, and one without it', () => {
      const anywhere = (width: number) => {
        for (let y = 8; y <= STAGE.height - HEIGHT - 8; y++) {
          for (let x = 8; x <= STAGE.width - width - 8; x++) if (clear({ x, y, width })) return true
        }
        return false
      }
      expect(anywhere(WHOLE + WORD)).toBe(false)
      expect(anywhere(WHOLE)).toBe(true)
    })

    it('gives up the word alone for a clear place, from its first render and through a render of its own', () => {
      mount()
      expect(steps()).toEqual({ trimmed: true, compact: false, width: WHOLE })
      expect(clear(standing())).toBe(true)
      drawAgain(1)
      frames()
      expect(steps()).toEqual({ trimmed: true, compact: false, width: WHOLE })
      expect(clear(standing())).toBe(true)
    })

    // WITH THE STAGE'S ROOM a bar that is sent tries every place with all of it before it gives up a part (rule 4 of
    // src/stageRoom/place.ts). Before the seam it gave up the word to stay over the selection.
    it('keeps its word and goes to the other side of the selection, where the bar with its word stands clear there', () => {
      // A card that ends above the selection's foot: the bar with its word has a clear place under the selection, and without it over it.
      OTHERS.card = { ...BESIDE, right: 215, bottom: 300 }
      mount()
      frames()
      expect(steps()).toEqual({ trimmed: false, compact: false, width: WHOLE + WORD })
      expect(standing().side).toBe('below')
      expect(clear(standing())).toBe(true)
      const stood = standing()
      drawAgain(1)
      frames()
      expect(standing()).toEqual(stood)
      // With no card in its way it stays where it stands: a better place coming free moves nothing.
      OTHERS.card = { ...BESIDE, bottom: 60 }
      frames()
      expect(standing()).toEqual(stood)
    })

    // WITH THE STAGE'S ROOM: as the case above. Before the seam the bar gave up the picture on “When” to stay over the selection.
    it('keeps the picture on “When” and goes to the other side of the selection, where the whole bar stands clear there', () => {
      /** What the picture adds to a bar that has it. */
      const PICTURE = 20
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get(this: HTMLElement) {
          if (this.dataset.compact === 'true') return NARROW
          if (this.dataset.trimmed === 'true') return WHOLE
          return this.dataset.plain === 'true' ? WHOLE + WORD : WHOLE + WORD + PICTURE
        },
      })
      // A card that the whole bar would lie on over the selection, and stands clear of under it.
      OTHERS.card = { ...BESIDE, right: 175, bottom: 300 }
      mount()
      frames()
      expect({ plain: bar().dataset.plain === 'true', ...steps() }).toEqual({ plain: false, trimmed: false, compact: false, width: WHOLE + WORD + PICTURE })
      expect(standing().side).toBe('below')
      expect(clear(standing())).toBe(true)
    })

    // WITH THE STAGE'S ROOM a bar is never given back whole where it is not clear (rule 5 of src/stageRoom/place.ts).
    // Before the seam the bar had its word back here and stood whole on the card.
    it('is not on the page for a press on a stage with no clear place for it with any of its steps, says so in the status line, and comes back when there is one', () => {
      const playback = OTHERS.playback
      const beside = { ...BESIDE, right: 215, bottom: 300 }
      try {
        OTHERS.card = beside
        mount()
        frames()
        expect(bar().dataset.placed).toBe('true')
        // A card over the whole upper stage and a playback bar up to it: no bar stands clear, with any of its steps.
        OTHERS.card = { left: 12, top: 12, right: 920, bottom: 506 }
        OTHERS.playback = { ...playback, top: 520 }
        const said = () => [noRoomNotice()].filter((words) => words !== null)
        vi.useFakeTimers()
        frames()
        expect(bar().dataset.placed).toBe('false')
        expect(bar().dataset.roomGave).toBe('hide')
        // Said once the answer has held, and taken back the moment the bar stands again (ui/stageRoom/noRoomWords.ts).
        expect(said()).toEqual([])
        act(() => void vi.advanceTimersByTime(NO_ROOM_HOLDS_MS))
        expect(said()).toEqual([noRoomWords(room.last()!.places.get('selection-bar')!.said!)])
        OTHERS.card = beside
        OTHERS.playback = playback
        frames()
        expect(bar().dataset.placed).toBe('true')
        expect(clear(standing())).toBe(true)
        expect(said()).toEqual([])
      } finally {
        vi.useRealTimers()
        OTHERS.playback = playback
      }
    })

    // A case met in the running app: Escape with the sentence up left it beside the next selection's tools.
    it('takes the sentence of no room back when the bar leaves the page, and a bar that comes back to a place says nothing', () => {
      const { card, playback } = OTHERS
      const said = () => [noRoomNotice()].filter((words) => words !== null)
      try {
        mount()
        OTHERS.card = { left: 12, top: 12, right: 920, bottom: 506 }
        OTHERS.playback = { ...playback, top: 520 }
        vi.useFakeTimers()
        frames()
        act(() => void vi.advanceTimersByTime(NO_ROOM_HOLDS_MS))
        expect(said()).toHaveLength(1)
        act(() => root?.unmount())
        expect(said()).toEqual([])
        vi.useRealTimers()
        OTHERS.card = card
        OTHERS.playback = playback
        mount()
        frames()
        expect(bar().dataset.placed).toBe('true')
        expect(said()).toEqual([])
      } finally {
        vi.useRealTimers()
        OTHERS.card = card
        OTHERS.playback = playback
      }
    })

    // WITH THE STAGE'S ROOM a better place coming free moves nothing. Before the seam the bar had its word back at once.
    it('keeps its place and its form when the other bars leave room for all of it, and has its word back for the next selection', () => {
      mount()
      const first = standing()
      OTHERS.card = { ...BESIDE, bottom: 60 }
      frames()
      expect(steps()).toEqual({ trimmed: true, compact: false, width: WHOLE })
      expect(standing()).toEqual(first)
      reselect()
      expect(steps()).toEqual({ trimmed: false, compact: false, width: WHOLE + WORD })
      expect(clear(standing())).toBe(true)
    })
  })
})

describe('the selection toolbar at a press on another shape: the room tells its place one drawing later (scene/stageRoom/room.ts)', () => {
  const press = (id: string) => act(() => useUI.setState({ selection: { nodeIds: [id], edgeIds: [] } }))

  beforeEach(() => {
    useDoc.getState().apply((doc) => {
      doc.nodes.b = createNode({ id: 'b', layerId: doc.layers[0].id, kind: 'box', x: 300, z: 120, label: 'Beta' })
    })
  })

  it('is out of sight where the selection before had it, without leaving the page, until the pass that tells its own place', () => {
    mount()
    const before = standing()
    press('b')
    // The app's bar is drawn again at every selection, with the other shape's tools in it.
    drawAgain(1)
    expect(bar().dataset.waits).toBe('true')
    // The pass of the frame in which the selection is made tells no place.
    frame()
    expect(bar().dataset.waits).toBe('true')
    expect(bar().dataset.placed).toBe('true')
    expect(standing()).toEqual(before)
    frame()
    expect(bar().dataset.waits).toBe('false')
    expect(bar().dataset.placed).toBe('true')
    expect(standing()).not.toEqual(before)
  })

  it('is in sight again from the frame of the press where the room stands it at the very box it had for the shape before: it is told its place in that pass, and stays', () => {
    useDoc.getState().apply((doc) => {
      // A copy that lies on its original: its tools have the original's place to the px.
      doc.nodes.c = { ...doc.nodes.a, id: 'c' }
    })
    mount()
    const before = standing()
    press('c')
    drawAgain(1)
    expect(bar().dataset.waits).toBe('true')
    frame()
    expect(bar().dataset.waits).toBe('false')
    expect(bar().dataset.placed).toBe('true')
    expect(standing()).toEqual(before)
  })

  it('is in sight at once where the selection comes back before a frame: it stands for that one', () => {
    mount()
    const before = standing()
    press('b')
    drawAgain(1)
    press('a')
    drawAgain(2)
    expect(bar().dataset.waits).toBe('false')
    expect(standing()).toEqual(before)
  })

  it('is in sight from the pass that first places it, and through a render of its own', () => {
    mount()
    expect(bar().dataset.waits).toBe('false')
    drawAgain(1)
    expect(bar().dataset.waits).toBe('false')
  })

  it('waits no longer once a pass has told it that it has no place: the selection cleared while it waits', () => {
    mount()
    press('b')
    drawAgain(1)
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
    drawAgain(2)
    frame()
    expect(bar().dataset.waits).toBe('false')
    expect(bar().dataset.placed).toBe('false')
  })

  it('waits anew when it is taken off the page and comes back (a drag, a name typed, another tool), until the pass that places it', () => {
    mount()
    act(() => root?.unmount())
    const again = createRoot(overlay)
    root = again
    act(() =>
      again.render(
        <StrictMode>
          <Bar />
        </StrictMode>,
      ),
    )
    expect(bar().dataset.waits).toBe('true')
    expect(bar().dataset.placed).not.toBe('true')
    madeAndPlaced()
    expect(bar().dataset.waits).toBe('false')
    expect(bar().dataset.placed).toBe('true')
  })

  it('asks for the frame whose pass ends the wait, in the render that begins it: it never waits on a frame that somebody else may ask for', () => {
    const asked = vi.fn()
    const stage = bridge.store!.getState()
    bridge.store = { getState: () => ({ ...stage, invalidate: asked }) } as unknown as RootStore
    mount()
    asked.mockClear()
    press('b')
    drawAgain(1)
    expect(asked).toHaveBeenCalled()
  })
})
