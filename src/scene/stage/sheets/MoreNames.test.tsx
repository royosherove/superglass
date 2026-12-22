// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stackOf } from '../../../model/testing/storeyStack'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { chooseLayerNames, resetLayerNames } from '../../../ui/settings/layerNameChoices'
import { labelFont } from '../../fonts'
import { LayerSheets } from '../../LayerSheets'
import { fontComes } from '../../nodes/fontGate.testkit'
import { closeStage, frame, openStage, show, state } from '../../nodes/ringStage.testkit'
import { stageView } from '../viewState'
import { MORE_NAMES, NAMES_IN_COLUMN } from './namePlate'
import { lookFrom, tabs } from './NameTab.testkit'
import { nameOnRay } from './tabHit'
import { TAB } from './tabSlide'

/**
 * The plate that counts the names that a column of layer names leaves out (MoreNames.tsx), on the real stage with
 * no graphics card: the sheets of a drawing whose layers all lie on one storey, each sheet over the others.
 */

// The sheets draw with more of the library than the stand-ins hold: the rest of it is the real one.
vi.mock('@react-three/drei', async (original) => ({ ...(await original<object>()), ...(await import('../../nodes/fontGate.testkit')).gatedDrei }))

const HIGH = 1000
const STEP = TAB.height + TAB.gap

/** A drawing of so many sheds on one storey, on the stage, seen from `azimuth` degrees round; the lowest shed is in hand. */
async function sheds(count: number, azimuth = 0): Promise<void> {
  const doc = stackOf([...Array(count).keys()].map((at) => (at === 0 ? 'shed0' : `shed${at}+`)))
  useDoc.getState().setDocument(doc)
  useUI.setState({ activeLayerId: doc.layers[0].id })
  show(<LayerSheets />)
  await fontComes(labelFont(true, false))
  frame()
  lookFrom(azimuth, 35)
  frame()
}

/** The plates that count, as the stage holds them. */
function counts(): THREE.Object3D[] {
  const found: THREE.Object3D[] = []
  state().scene.traverse((object) => {
    if (object.name === MORE_NAMES) found.push(object)
  })
  return found
}

/** A ray straight at a point of the frame of a plate (x along it, y across it), from `HIGH` in front of it. */
function straightAt(plate: THREE.Object3D, x: number, y: number) {
  plate.updateWorldMatrix(true, true)
  const at = new THREE.Vector3(x, y, 0).applyMatrix4(plate.matrixWorld)
  const out = new THREE.Vector3(0, 0, 1).transformDirection(plate.matrixWorld)
  const from = at.clone().addScaledVector(out, HIGH)
  return { origin: from, direction: out.clone().negate() }
}

/** How many things of the stage take a press that comes straight at that point of a plate. */
function takers(plate: THREE.Object3D, x: number, y: number): number {
  const { origin, direction } = straightAt(plate, x, y)
  const ray = new THREE.Raycaster(origin, direction)
  ray.camera = state().camera
  return ray.intersectObjects(state().scene.children, true).length
}

beforeEach(async () => {
  await openStage()
  useUI.setState({ tool: 'select', gesture: null, presenting: false, diagramTransition: null })
  Object.assign(stageView, { flat: 0, width: 800, height: 600 })
})
afterEach(() => {
  act(() => resetLayerNames())
  closeStage()
  stageView.flat = 1
})

describe('the plate that says how many more layers a column of names holds', () => {
  it('stands under a column of 200 names: twelve name tabs and one plate that reads 188 more layers', async () => {
    await sheds(200)
    expect(tabs()).toHaveLength(NAMES_IN_COLUMN)
    expect(counts().map((plate) => plate.userData.says)).toEqual(['188 more layers'])
  })

  it('reads 1 more layer under a column of thirteen', async () => {
    await sheds(NAMES_IN_COLUMN + 1)
    expect(tabs()).toHaveLength(NAMES_IN_COLUMN)
    expect(counts().map((plate) => plate.userData.says)).toEqual(['1 more layer'])
  })

  it('is not there under a column of twelve, which is drawn whole', async () => {
    await sheds(NAMES_IN_COLUMN)
    expect(tabs()).toHaveLength(NAMES_IN_COLUMN)
    expect(counts()).toHaveLength(0)
  })

  it('goes with the names of the layers: none where they are switched off', async () => {
    await sheds(200)
    act(() => useDoc.getState().updateSettings({ showLayerPlanes: false }))
    act(() => chooseLayerNames('never'))
    frame()
    expect([tabs().length, counts().length]).toEqual([0, 0])
  })

  it('hangs one gap under the lowest name, in the frame of that tab, as high as a name and no name tab itself', async () => {
    await sheds(200)
    const [plate] = counts()
    const host = plate.parent!
    expect(host.name).toBe('sheet-tab')
    expect(host.userData.layerId).toBe(useDoc.getState().doc.layers[0].id)
    expect([plate.position.y, plate.userData.height]).toEqual([-STEP, TAB.height])
    expect(plate.userData.layerId).toBeUndefined()
    // No tab hangs lower: the plate is the last of its column.
    const lowest = Math.min(...tabs().map((tab) => tab.getWorldPosition(new THREE.Vector3()).y))
    expect(plate.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(lowest)
  })

  it('begins where its name begins seen square to a side, and ends where that name ends seen from the corner', async () => {
    await sheds(200, 0)
    expect(counts()[0].position.x).toBeCloseTo(0, 6)
    lookFrom(40, 35)
    frame()
    const [plate] = counts()
    expect(plate.position.x + Number(plate.userData.width)).toBeCloseTo(Number(plate.parent!.userData.width), 6)
  })

  it('takes no press: a ray at its middle or at its upper edge finds nothing, where a ray at the name above finds that name', async () => {
    await sheds(200)
    const [plate] = counts()
    const host = plate.parent!
    const { width, height } = plate.userData as { width: number; height: number }
    expect(takers(host, Number(host.userData.width) / 2, height / 2)).toBe(1)
    expect(takers(plate, width / 2, height / 2)).toBe(0)
    expect(takers(plate, width / 2, height - 1)).toBe(0)
    expect(takers(plate, 1, 1)).toBe(0)
    for (const [x, y] of [
      [width / 2, height / 2],
      [width / 2, height - 1],
    ]) {
      const { origin, direction } = straightAt(plate, x, y)
      expect(nameOnRay({ origin, direction })).toBeNull()
    }
  })

  it('is in no list of the names: each of the twelve tabs answers a ray at its own plate, twelve layers in all', async () => {
    await sheds(200)
    const answered = tabs().map((tab) => {
      const { origin, direction } = straightAt(tab, Number(tab.userData.width) / 2, TAB.height / 2)
      return nameOnRay({ origin, direction })?.layerId
    })
    expect(new Set(answered).size).toBe(NAMES_IN_COLUMN)
    expect(answered).toEqual(tabs().map((tab) => tab.userData.layerId))
  })

  it('is not drawn while the name above it is dragged, and is drawn again when the drag ends', async () => {
    await sheds(200)
    const drawn = () => counts()[0].children[0].visible
    expect(drawn()).toBe(true)
    act(() => useUI.setState({ gesture: 'layerMove' }))
    frame()
    expect(drawn()).toBe(false)
    act(() => useUI.setState({ gesture: null }))
    frame()
    expect(drawn()).toBe(true)
  })

  it('shows as much as the tab above it shows', async () => {
    await sheds(200)
    const [plate] = counts()
    const opacityOf = (group: THREE.Object3D) => {
      let found: number | null = null
      group.traverse((object) => {
        const mesh = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
        if (found === null && mesh.isMesh && mesh.material.isMeshBasicMaterial) found = mesh.material.opacity
      })
      return found
    }
    expect(opacityOf(plate)).not.toBeNull()
    expect(opacityOf(plate)).toBe(opacityOf(plate.parent!))
  })
})
