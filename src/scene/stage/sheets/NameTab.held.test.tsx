// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { GestureKind } from '../../../store/uiStore'
import { labelFont } from '../../fonts'
import { fontComes } from '../../nodes/fontGate.testkit'
import { closeStage, frame, openStage, show, state } from '../../nodes/ringStage.testkit'
import { viewBasis } from '../math'
import { stageView } from '../viewState'
import type { NameColumn } from './namePlate'
import { NameTab } from './NameTab'
import { TAB } from './tabSlide'

/**
 * The name of a layer while that layer is dragged by it: it stays where it hung on its sheet when the drag began,
 * and every other name hangs as the view has it. The real tabs in a scene with no graphics card, read as they are
 * drawn: the group `sheet-tab` is the frame of the plate, x along the name and y across it.
 */

// The eye of the layer in hand is of the page, not of the stage: it has no part in where a plate hangs.
vi.mock('@react-three/drei', async () => ({ ...(await import('../../nodes/fontGate.testkit')).gatedDrei, Html: () => null }))

const SHEET = { minX: 0, minZ: 0, maxX: 400, maxZ: 300 }
const STAGE = { width: 800, height: 600 }
const DEG = Math.PI / 180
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

/** The camera 30 degrees round from the south toward the east, looking 35 degrees down on the middle of the sheet where it lies on the ground. */
function lookDown(): void {
  const camera = new THREE.OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 0.1, 20_000)
  const { right, up, forward } = viewBasis(30 * DEG, 55 * DEG)
  camera.position.copy(forward).multiplyScalar(-3000).add(new THREE.Vector3((SHEET.minX + SHEET.maxX) / 2, 0, (SHEET.minZ + SHEET.maxZ) / 2))
  camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, forward.negate()))
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  act(() => state().set({ camera }))
  frame()
}

/** A point of the plate of a layer's name (x along the name, y across it) in the world, to a millionth. */
function ofPlate(layerId: ID, x: (width: number) => number, y: number): number[] {
  let tab: THREE.Object3D | undefined
  state().scene.traverse((object) => {
    if (object.name === 'sheet-tab' && object.userData.layerId === layerId) tab = object
  })
  tab!.updateWorldMatrix(true, false)
  return new THREE.Vector3(x(tab!.userData.width as number), y, 0).applyMatrix4(tab!.matrixWorld).toArray().map((value) => Math.round(value * 1e6) / 1e6 + 0)
}
/** Where the name ends at its head: at its place on the rim, seen from this side. */
const endOf = (layerId: ID) => ofPlate(layerId, (width) => width, TAB.height)
/** Where the name begins at its foot. */
const footOf = (layerId: ID) => ofPlate(layerId, () => 0, 0)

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
  lookDown()
})
afterEach(() => {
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
