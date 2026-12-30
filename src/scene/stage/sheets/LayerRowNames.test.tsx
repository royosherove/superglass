// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bakeryStack } from '../../../model/testing/bakeryStack'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { withShapesOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { chooseLayerNames, resetLayerNames } from '../../../ui/settings/layerNameChoices'
import { labelFont } from '../../fonts'
import { fontComes } from '../../nodes/fontGate.testkit'
import { closeStage, frame, openStage, show, state } from '../../nodes/ringStage.testkit'
import { fitBox, namesOfRows } from '../bounds'
import { FIT_PADDING } from '../constants'
import { frameContent } from '../rig/framing'
import { stageView } from '../viewState'
import { ROW_NAME, rowNameGrowth, rowNamesBox } from './rowNames'
import { LayerRowNames } from './LayerRowNames'

/** The names of the layers beside their rows in the flat view that lays the layers apart: on the real stage with no graphics card, and in what a fit frames. */

vi.mock('@react-three/drei', async (original) => ({ ...(await original<object>()), ...(await import('../../nodes/fontGate.testkit')).gatedDrei }))

const FLAT = { spatial: false, lens: false }
const WINDOW = { width: 1200, height: 800 }

async function onStage(doc: ArchDocument): Promise<void> {
  useDoc.getState().setDocument(doc)
  show(<LayerRowNames />)
  await fontComes(labelFont(false, false))
  frame()
}

/** The names as the stage holds them, from the top of the page. */
function names(): THREE.Object3D[] {
  const found: THREE.Object3D[] = []
  state().scene.traverse((object) => {
    if (object.name === 'sheet-tab') found.push(object)
  })
  return found
}
const said = (): unknown[] => names().map(({ userData }) => userData.text)
const drawn = (): ArchDocument => withShapesOnStage(useDoc.getState().doc)

/** The corner of a name that is nearest to the drawing, and the one that is farthest, on the ground. */
function reach(name: THREE.Object3D): { near: number; far: number; top: number; bottom: number } {
  name.updateWorldMatrix(true, false)
  const at = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyMatrix4(name.matrixWorld)
  const [low, high] = [at(0, 0), at(Number(name.userData.width), Number(name.userData.height))]
  return { near: high.x, far: low.x, top: high.z, bottom: low.z }
}

beforeEach(async () => {
  await openStage()
  useUI.setState({ viewMode: '2d', tool: 'select', gesture: null, presenting: false, shownNodeIds: null, diagramTransition: null })
  Object.assign(stageView, { flat: 1, ...WINDOW })
})
afterEach(() => {
  act(() => resetLayerNames())
  closeStage()
  useUI.setState({ viewMode: '3d' })
})

describe('the names of the layers beside their rows', () => {
  it('stand in the flat view that lays the layers apart, and in no other', async () => {
    await onStage(bakeryStack())
    expect(said()).toEqual(['Shop', 'Kitchen', 'Stores'])
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(names()).toEqual([])
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(names()).toHaveLength(3)
    act(() => useDoc.getState().setDocument(bakeryStack(false)))
    expect(names()).toEqual([])
  })

  it('go where a person lets no name of a layer stay without its sheet, and come back', async () => {
    await onStage(bakeryStack())
    act(() => chooseLayerNames('never'))
    expect(names()).toEqual([])
    act(() => resetLayerNames())
    expect(names()).toHaveLength(3)
  })

  it('stand left of all that is drawn, a connector\'s words too, each in the middle of its row, and take no press', async () => {
    const doc = bakeryStack()
    doc.edges['Shop1-Kitchen1'].label = 'every loaf that is sold before noon, and the trays that come back empty in the evening'
    await onStage(doc)
    const { left } = namesOfRows(drawn())!
    expect(left).toBeLessThan(fitBox(bakeryStack(false), undefined, false).min.x)
    for (const [at, name] of names().entries()) {
      const { near, top, bottom } = reach(name)
      expect(near).toBeCloseTo(left - ROW_NAME.gap)
      expect((top + bottom) / 2).toBeCloseTo([100, 540, 980][at])
      const above = new THREE.Raycaster(new THREE.Vector3(near - 5, 5000, (top + bottom) / 2), new THREE.Vector3(0, -1, 0))
      above.camera = state().camera
      expect(above.intersectObjects(state().scene.children, true)).toEqual([])
    }
  })

  it('are the same names to the stage while a shape moves inside its row', () => {
    useDoc.getState().setDocument(bakeryStack())
    const before = namesOfRows(drawn())
    act(() => useDoc.getState().updateNode('Kitchen2', { label: 'Ovens' }))
    expect(namesOfRows(drawn())).toBe(before)
    act(() => useDoc.getState().updateLayer('Kitchen', { name: 'Bakehouse' }))
    expect(namesOfRows(drawn())!.names[1].text).toBe('Bakehouse')
  })
})

describe('the fit of a flat view with the names of the layers', () => {
  const long = (): ArchDocument => {
    const doc = bakeryStack()
    doc.layers[1].name = 'The bakehouse behind the shop'
    // Wide and low, so that the width of the page is what a fit goes by.
    for (const shape of Object.values(doc.nodes)) if (shape.position.x > 0) shape.position.x = 6000
    return doc
  }

  it('has every name whole on the stage, as large as it is drawn at that scale', () => {
    useDoc.getState().setDocument(long())
    const framed = frameContent('all', 0, 0, WINDOW, FLAT)!
    const { names: rows, left } = namesOfRows(drawn())!
    const growth = rowNameGrowth(rows, framed.scale)
    expect(growth).toBeGreaterThan(2)
    const { minX } = rowNamesBox(rows, left, growth)!
    const edge = framed.target.x - WINDOW.width / 2 / framed.scale
    expect(minX).toBeGreaterThanOrEqual(edge)
    // And no more room than the fit leaves round everything.
    expect((minX - edge) * framed.scale).toBeLessThan(WINDOW.width * FIT_PADDING.content + 4)
  })

  it('of chosen shapes, and of a drawing whose layers lie over one another, goes by what is drawn there alone', () => {
    const nameless = (doc: ArchDocument): ArchDocument => ({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, name: 'Layer 1' })) })
    const over = (doc: ArchDocument): ArchDocument => ({ ...doc, settings: { ...doc.settings, layersApart: undefined } })
    const framed = (doc: ArchDocument, what: 'all' | string[]) => {
      useDoc.getState().setDocument(doc)
      return frameContent(what, 0, 0, WINDOW, FLAT)
    }
    expect(framed(long(), ['Shop1', 'Shop2'])).toEqual(framed(nameless(long()), ['Shop1', 'Shop2']))
    expect(framed(long(), 'all')).not.toEqual(framed(nameless(long()), 'all'))
    expect(framed(over(long()), 'all')).toEqual(framed(over(nameless(long())), 'all'))
  })
})
