// @vitest-environment jsdom
import { act } from 'react'
import type * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { GestureKind } from '../../../store/uiStore'
import { bridge } from '../../bridge'
import { labelFont } from '../../fonts'
import { fontComes } from '../../nodes/fontGate.testkit'
import { closeStage, frame, openStage, show, state } from '../../nodes/ringStage.testkit'
import { stageView } from '../viewState'
import type { NameColumn } from './namePlate'
import { NameTab } from './NameTab'
import { lookFrom, lookNearFrom, ofPlate, SHEET, STAGE, tabs } from './NameTab.testkit'
import { TAB } from './tabSlide'

/**
 * The name of a layer while that layer is dragged by it: it stays where it hung on its sheet when the drag began
 * and follows the pointer along its own line, and every other name hangs as the view has it. The real tabs in a scene with no graphics card, read as they are
 * drawn: the group `sheet-tab` is the frame of the plate, x along the name and y across it.
 */

// The eye of the layer in hand is of the page, not of the stage: it has no part in where a plate hangs.
vi.mock('@react-three/drei', async () => ({ ...(await import('../../nodes/fontGate.testkit')).gatedDrei, Html: () => null }))
// The drag is stood in for: a test says where its pointer is on the page.
const drag = vi.hoisted(() => ({ pointer: null as { x: number; y: number } | null, travel: null as { x: number; z: number } | null }))
vi.mock('../../layerRaise/drag', () => ({ followLayerDrag: () => () => false, layerDragPointer: () => drag.pointer }))
// So is the move across the plane: a test says how far its pointer has gone on the plane.
vi.mock('../../layerMove/drag', () => ({ followLayerMove: () => () => false, layerMoveTravel: () => drag.travel }))
// A press on a name takes the pointer from the stage: there is no stage to take it from here.
vi.mock('../../interaction', () => ({ interaction: { claimPointer: () => {} } }))

/** A sheet this high has its near corner over the top of the picture and the far end of that edge still in it. */
const OUT_OF_THE_TOP = 450
/** How far the layer above stands over the dragged one. */
const STOREY = 20
const PITCH = TAB.height + TAB.gap

interface Hung {
  layerId: ID
  elevation: number
  column: NameColumn
}

const alone = (rect = SHEET): NameColumn => ({ rect, widest: 0, down: 0, tall: 0 })

/** The tabs of these layers, each on a sheet at its height, and a frame drawn. */
function hang(names: Hung[]): void {
  show(
    <>
      {names.map(({ layerId, elevation, column }) => (
        <group key={layerId} position-y={elevation}>
          <NameTab layerId={layerId} name={layerId} column={column} fill="#222222" hoverFill="#333333" textColor="#ffffff" showing={{ current: 1 }} renderOrder={1} onWidth={() => {}} />
        </group>
      ))}
    </>,
  )
  frame()
}

const tabOf = (layerId: ID): THREE.Object3D => tabs().find((tab) => tab.userData.layerId === layerId)!

/** A point of the plate of a layer's name (x along the name, y across it) in the world, to a millionth. */
function onPlate(layerId: ID, x: (width: number) => number, y: number): number[] {
  const tab = tabOf(layerId)
  return ofPlate(tab, state().camera, x(tab.userData.width as number), y)
    .world.toArray()
    .map((value) => Math.round(value * 1e6) / 1e6 + 0)
}
/** Where the name ends at its head: at its place on the rim, seen from this side. */
const endOf = (layerId: ID) => onPlate(layerId, (width) => width, TAB.height)
/** Where the name begins at its foot. */
const footOf = (layerId: ID) => onPlate(layerId, () => 0, 0)

const gestureIs = (gesture: GestureKind | null, activeLayerId?: ID) => act(() => useUI.setState(activeLayerId === undefined ? { gesture } : { activeLayerId, gesture }))

let dragged: ID
let above: ID
/** The two sheets, one a storey over the other, with the lower one `up` over the ground. */
const raisedBy = (up: number): Hung[] => [
  { layerId: dragged, elevation: up, column: alone() },
  { layerId: above, elevation: up + STOREY, column: alone() },
]

beforeEach(async () => {
  await openStage()
  useUI.setState({ tool: 'select', gesture: null, presenting: false, diagramTransition: null })
  Object.assign(stageView, { flat: 0, ...STAGE })
  dragged = useDoc.getState().doc.layers[0].id
  above = useDoc.getState().addLayer()
  hang(raisedBy(0))
  await fontComes(labelFont(true, false))
  // From 30 degrees round from the south toward the east, 35 degrees down on the sheet where it lies on the ground.
  lookFrom(30, 35)
})
afterEach(() => {
  drag.travel = null
  closeStage()
  stageView.flat = 1
})

describe('the name of a layer that is dragged by it', () => {
  it('stays at its place on its sheet where its corner leaves the picture, and the name of the layer above slides along its edge there as with no drag', () => {
    expect(endOf(dragged)).toEqual([SHEET.minX, 0, SHEET.maxZ])
    gestureIs('layerRaise', dragged)
    hang(raisedBy(OUT_OF_THE_TOP))
    expect(endOf(dragged)).toEqual([SHEET.minX, OUT_OF_THE_TOP, SHEET.maxZ])
    expect(endOf(above)[0]).toBeGreaterThan(SHEET.minX + 1)
  })

  it('takes the place that the view gives it in the frame after the drag has ended', () => {
    hang(raisedBy(OUT_OF_THE_TOP))
    const slid = endOf(dragged)
    expect(slid[0]).toBeGreaterThan(SHEET.minX + 1)
    hang(raisedBy(0))
    gestureIs('layerRaise', dragged)
    hang(raisedBy(OUT_OF_THE_TOP))
    gestureIs(null)
    frame()
    expect(endOf(dragged)).toEqual(slid)
  })

  it('goes as far across its plane as the pointer of a move has gone, from where it hung, and no other name goes; after the move it hangs where the view has it', () => {
    const [hung, over] = [footOf(dragged), footOf(above)]
    gestureIs('layerMove', dragged)
    for (const travel of [{ x: 37.5, z: -22 }, { x: -130, z: 64.25 }]) {
      drag.travel = travel
      frame()
      expect(footOf(dragged), JSON.stringify(travel)).toEqual([hung[0] + travel.x, hung[1], hung[2] + travel.z])
      expect(footOf(above)).toEqual(over)
    }
    drag.travel = null
    gestureIs(null)
    frame()
    expect(footOf(dragged)).toEqual(hung)
  })

  it('slides as every name does while a gesture of another kind holds', () => {
    hang(raisedBy(OUT_OF_THE_TOP))
    const slid = endOf(dragged)
    hang(raisedBy(0))
    for (const gesture of ['move', 'pan', 'orbit', 'lift'] as const) {
      gestureIs(gesture, dragged)
      hang(raisedBy(OUT_OF_THE_TOP))
      expect(endOf(dragged), gesture).toEqual(slid)
      gestureIs(null)
      hang(raisedBy(0))
    }
  })
})

describe('the name of a dragged layer whose sheet lay on one plane with another', () => {
  const OTHER_SHEET = { minX: -100, minZ: 0, maxX: 300, maxZ: 400 }
  const BOTH = { minX: -100, minZ: 0, maxX: 400, maxZ: 400 }
  /** The two names as a column at the corner of the box around both sheets: the dragged one under the other. */
  const together: () => Hung[] = () => [
    { layerId: dragged, elevation: 0, column: { rect: BOTH, widest: 0, down: PITCH, tall: PITCH } },
    { layerId: above, elevation: 0, column: { rect: BOTH, widest: 0, down: 0, tall: PITCH } },
  ]
  /** The layers spread apart: each name alone on its own sheet. */
  const apart: () => Hung[] = () => [
    { layerId: dragged, elevation: 0, column: alone() },
    { layerId: above, elevation: 80, column: alone(OTHER_SHEET) },
  ]

  it('keeps its place in the column when the layers are spread apart as the drag begins, while the other name goes to its own sheet', () => {
    hang(together())
    const pressed = footOf(dragged)
    gestureIs('layerRaise', dragged)
    hang(apart())
    expect(footOf(dragged)).toEqual(pressed)
    expect(endOf(above)).toEqual([OTHER_SHEET.minX, 80, OTHER_SHEET.maxZ])
  })

  it('steps to the corner of its own sheet in the frame after the letting go', () => {
    hang(together())
    gestureIs('layerRaise', dragged)
    hang(apart())
    gestureIs(null)
    frame()
    expect(endOf(dragged)).toEqual([SHEET.minX, 0, SHEET.maxZ])
  })

  it('stands in its column where it was pressed in the frame after Escape has laid the layers together again', () => {
    hang(together())
    const pressed = footOf(dragged)
    gestureIs('layerRaise', dragged)
    hang(apart())
    gestureIs(null)
    hang(together())
    expect(footOf(dragged)).toEqual(pressed)
  })
})

describe('the name of a dragged layer, across the page', () => {
  /** Where the stage lies on the page: its corner is not the corner of the page. */
  const CORNER = { left: 40, top: 20 }
  /** How high the sheet of the dragged layer is raised: far enough that its upright line leans on the screen of a camera in perspective. */
  const RAISED = 150
  const PRESS = { pointerId: 1, pointerType: 'mouse', button: 0, shiftKey: true }

  /** Where the middle of the plate of a layer's name is on the page, in pixels. */
  function middleOf(layerId: ID): { x: number; y: number } {
    const tab = tabOf(layerId)
    const { screen } = ofPlate(tab, state().camera, (tab.userData.width as number) / 2, TAB.height / 2)
    return { x: CORNER.left + STAGE.width / 2 + screen.x, y: CORNER.top + STAGE.height / 2 - screen.y }
  }

  /** A press of the main button on the middle of the name of the dragged layer, as the scene hands it to the tab: answers where on the page it was. */
  function pressMiddle(): { x: number; y: number } {
    const tab = tabOf(dragged)
    const at = middleOf(dragged)
    // The tab's sensor is its last part (NameTab.tsx).
    const sensor = tab.children.at(-1) as unknown as { __r3f: { handlers: { onPointerDown: (e: unknown) => void } } }
    const point = ofPlate(tab, state().camera, (tab.userData.width as number) / 2, TAB.height / 2).world
    act(() => sensor.__r3f.handlers.onPointerDown({ nativeEvent: { ...PRESS, clientX: at.x, clientY: at.y }, point, stopPropagation: () => {} }))
    return at
  }

  /** The drag says that its pointer is here on the page, and a frame is drawn. */
  function pointerAt(x: number, y: number): void {
    drag.pointer = { x, y }
    frame()
  }

  beforeEach(() => {
    bridge.store = { getState: state } as unknown as typeof bridge.store
    vi.spyOn(state().gl.domElement, 'getBoundingClientRect').mockReturnValue({ ...CORNER, ...STAGE } as DOMRect)
  })
  afterEach(() => {
    // The press is over: nothing of it waits on the window for the next test.
    window.dispatchEvent(Object.assign(new window.Event('pointercancel'), PRESS))
    drag.pointer = null
    bridge.store = null
  })

  it('keeps the point that was pressed under the pointer where its sheet has risen on a line that leans on the screen, and follows a pointer that goes to a side by as much', () => {
    lookNearFrom(30, 35)
    const pressed = pressMiddle()
    gestureIs('layerRaise', dragged)
    hang(raisedBy(RAISED))
    // With no pointer said the name has gone with its sheet alone: aside, as far as the upright line leans.
    expect(Math.abs(middleOf(dragged).x - pressed.x)).toBeGreaterThan(5)
    const withSheet = middleOf(dragged).y
    for (const aside of [0, 90, -140]) {
      pointerAt(pressed.x + aside, pressed.y - 200)
      expect(middleOf(dragged).x, `${aside} px aside`).toBeCloseTo(pressed.x + aside, 6)
      expect(middleOf(dragged).y, `${aside} px aside`).toBeCloseTo(withSheet, 6)
    }
  })

  it('leaves the name of the layer above where the view has it', () => {
    lookNearFrom(30, 35)
    const pressed = pressMiddle()
    gestureIs('layerRaise', dragged)
    hang(raisedBy(RAISED))
    const stood = endOf(above)
    pointerAt(pressed.x + 90, pressed.y - 200)
    expect(endOf(above)).toEqual(stood)
  })

  it('is where the view has it in the frame after the drag has ended', () => {
    lookNearFrom(30, 35)
    hang(raisedBy(RAISED))
    const usual = endOf(dragged)
    hang(raisedBy(0))
    const pressed = pressMiddle()
    gestureIs('layerRaise', dragged)
    hang(raisedBy(RAISED))
    pointerAt(pressed.x + 90, pressed.y - 200)
    expect(endOf(dragged)).not.toEqual(usual)
    gestureIs(null)
    drag.pointer = null
    frame()
    expect(endOf(dragged)).toEqual(usual)
  })

  it('hangs where it hangs with its sheet alone in a view with no perspective, with the pointer straight up the page from the press', () => {
    const pressed = pressMiddle()
    gestureIs('layerRaise', dragged)
    hang(raisedBy(RAISED))
    const withSheet = endOf(dragged)
    pointerAt(pressed.x, pressed.y - 200)
    expect(endOf(dragged)).toEqual(withSheet)
    pointerAt(pressed.x + 90, pressed.y - 200)
    expect(middleOf(dragged).x).toBeCloseTo(pressed.x + 90, 6)
  })
})
