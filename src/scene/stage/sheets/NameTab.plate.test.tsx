// @vitest-environment jsdom
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { labelFont } from '../../fonts'
import { fontComes } from '../../nodes/fontGate.testkit'
import { closeStage, frame, openStage, show, state } from '../../nodes/ringStage.testkit'
import { stageView } from '../viewState'
import { NameTab } from './NameTab'
import { nameOnRay } from './tabHit'
import { TAB } from './tabSlide'

/**
 * A layer's name tab says where its plate is to whoever asks which name a ray lands on (`nameOnRay`, tabHit.ts):
 * the stage asks, so that a press on the name is the name's where a connector runs across it. The real tab in a
 * scene with no graphics card, facing the camera of the stage; the ray comes straight at a point of the plate.
 */

vi.mock('@react-three/drei', async () => (await import('../../nodes/fontGate.testkit')).gatedDrei)

const RECT = { minX: 0, minZ: 0, maxX: 400, maxZ: 300 }
const HIGH = 1000

function tab(): THREE.Object3D {
  let found: THREE.Object3D | null = null
  state().scene.traverse((object) => {
    if (object.name === 'sheet-tab') found = object
  })
  return (found as THREE.Object3D | null)!
}

/** A ray straight at the point of the tab's own frame (x along the name, y across it), from `HIGH` in front of its plate. */
function straightAt(x: number, y: number) {
  const plate = tab()
  // No picture is drawn here, so nothing has said where the tab and its parts stand in the world: said now.
  plate.updateWorldMatrix(true, true)
  const at = new THREE.Vector3(x, y, 0).applyMatrix4(plate.matrixWorld)
  const out = new THREE.Vector3(0, 0, 1).transformDirection(plate.matrixWorld)
  const from = at.clone().addScaledVector(out, HIGH)
  return { origin: { x: from.x, y: from.y, z: from.z }, direction: { x: -out.x, y: -out.y, z: -out.z } }
}

beforeEach(async () => {
  await openStage()
  useUI.setState({ tool: 'select', gesture: null, presenting: false, diagramTransition: null })
  Object.assign(stageView, { flat: 0, width: 800, height: 600 })
  const layerId = useDoc.getState().doc.layers[0].id
  show(<NameTab layerId={layerId} name="Agents" column={{ rect: RECT, widest: 0, down: 0, tall: 0 }} fill="#222222" hoverFill="#333333" textColor="#ffffff" showing={{ current: 1 }} renderOrder={1} onWidth={() => {}} />)
  await fontComes(labelFont(true, false))
  frame()
})
afterEach(() => {
  closeStage()
  stageView.flat = 1
})

describe("where the plate of a layer's name tab is, for whoever asks which name a ray lands on", () => {
  it('is said for a ray that lands on the plate, with how far along the ray, and for none beside the plate, however near', () => {
    const layerId = useDoc.getState().doc.layers[0].id
    const { width, height } = tab().userData as { width: number; height: number }
    expect(height).toBe(TAB.height)
    const middle = nameOnRay(straightAt(width / 2, height / 2))
    expect(middle?.layerId).toBe(layerId)
    expect(middle?.distance).toBeCloseTo(HIGH, 6)
    expect(nameOnRay(straightAt(1, 1))?.layerId).toBe(layerId)
    expect(nameOnRay(straightAt(width - 1, height - 1))?.layerId).toBe(layerId)
    // Past its ends and its edges: the tab's own press forgives a few pixels there, the plate is not there.
    expect(nameOnRay(straightAt(-2, height / 2))).toBeNull()
    expect(nameOnRay(straightAt(width + 2, height / 2))).toBeNull()
    expect(nameOnRay(straightAt(width / 2, -2))).toBeNull()
    expect(nameOnRay(straightAt(width / 2, height + 2))).toBeNull()
  })

  it('is said only while name tabs take the pointer: not with the Hand tool, in front of a room or in the flat view', () => {
    const { width, height } = tab().userData as { width: number; height: number }
    const middle = () => nameOnRay(straightAt(width / 2, height / 2))
    expect(middle()).not.toBeNull()
    useUI.setState({ tool: 'hand' })
    expect(middle()).toBeNull()
    useUI.setState({ tool: 'connect' })
    expect(middle()).not.toBeNull()
    useUI.setState({ tool: 'select', presenting: true })
    expect(middle()).toBeNull()
    useUI.setState({ presenting: false })
    stageView.flat = 1
    expect(middle()).toBeNull()
  })

  it('is forgotten when the tab goes', () => {
    const { width, height } = tab().userData as { width: number; height: number }
    const at = straightAt(width / 2, height / 2)
    expect(nameOnRay(at)).not.toBeNull()
    show(null)
    expect(nameOnRay(at)).toBeNull()
  })
})
