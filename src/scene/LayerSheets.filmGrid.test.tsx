// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Object3D, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layerElevation } from '../model/layers'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { resetDive } from './layerDive'
import { LayerSheets } from './LayerSheets'
import { GRID_DROP } from './stage/sheets/GridPlane'
import { stageView } from './stage/viewState'

/**
 * The grid while a capture runs: drawn for the film that asked for the tools of the canvas, as the canvas draws
 * it, and for no other capture. The real sheets on a stage with no graphics card behind it; the name tabs (text,
 * a font) are left out.
 */

vi.mock('./stage/sheets/NameTab', () => ({ NameTab: () => null }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

/** Draws one frame: every grid sets what shows of it. */
function frame(): void {
  act(() => {
    store.getState().advance(performance.now())
  })
}

/** The heights of the layers whose plane a drawn grid lies under, lowest first. */
function gridsDrawn(): number[] {
  const heights: number[] = []
  store.getState().scene.traverse((o: Object3D) => {
    const material = (o as THREE.Mesh).material
    if (!(material instanceof THREE.ShaderMaterial) || !('uConfine' in material.uniforms)) return
    let drawn = o.visible
    o.traverseAncestors((above) => {
      drawn = drawn && above.visible
    })
    if (drawn) heights.push(Math.round(o.position.y + GRID_DROP))
  })
  return heights.sort((a, b) => a - b)
}

/** The grids drawn in the next frame while the store says this of a capture. */
function gridsUnder(capture: { exporting: boolean; filmShowsTools: boolean }): number[] {
  act(() => useUI.setState(capture))
  frame()
  return gridsDrawn()
}

const AT_WORK = { exporting: false, filmShowsTools: false }
const A_CAPTURE = { exporting: true, filmShowsTools: false }
const A_FILM_THAT_ASKED = { exporting: true, filmShowsTools: true }

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('quay')
  const lower = useDoc.getState().doc.layers[0].id
  useDoc.getState().addLayer({ relativeTo: lower, where: 'above' })
  const [, upper] = useDoc.getState().doc.layers
  useDoc.getState().addNode({ layerId: lower, kind: 'box', label: 'Winch', x: -700, z: 0 })
  useDoc.getState().addNode({ layerId: upper.id, kind: 'box', label: 'Lamp', x: 700, z: 300 })
  useUI.getState().setActiveLayer(lower)
  useUI.setState({ ...AT_WORK, presenting: false })
  resetDive()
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true })
  act(() => {
    store = root.render(<LayerSheets />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  act(() => useUI.setState(AT_WORK))
  stageView.flat = 1
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

/** The height of the ground and of the upper sheet, as the grids are counted. */
function heights(): { ground: number; upper: number } {
  const doc = useDoc.getState().doc
  const [lower, upper] = doc.layers
  return { ground: Math.round(layerElevation(doc, lower.id)), upper: Math.round(layerElevation(doc, upper.id)) }
}

describe.each([
  ['the flat view', 1],
  ['the 3D view', 0],
])('the grid in %s while a capture runs', (_, flat) => {
  beforeEach(() => {
    stageView.flat = flat
  })

  it('is drawn for the film that asked for the tools of the canvas, where the person at work saw it', () => {
    const atWork = gridsUnder(AT_WORK)
    expect(atWork).toEqual([heights().ground])
    expect(gridsUnder(A_FILM_THAT_ASKED)).toEqual(atWork)
  })

  it('is not drawn for any other capture, nor for the next one after a film that asked', () => {
    expect(gridsUnder(A_CAPTURE)).toEqual([])
    expect(gridsUnder(A_FILM_THAT_ASKED)).toHaveLength(1)
    expect(gridsUnder(A_CAPTURE)).toEqual([])
  })

  it('is drawn for a person at work as before, after a film that asked', () => {
    const atWork = gridsUnder(AT_WORK)
    gridsUnder(A_FILM_THAT_ASKED)
    expect(gridsUnder(AT_WORK)).toEqual(atWork)
  })
})

describe('the grid with the upper layer in hand', () => {
  beforeEach(() => {
    act(() => useUI.getState().setActiveLayer(useDoc.getState().doc.layers[1].id))
  })

  it('in the 3D view is drawn for a person at work on the ground and on the sheet in hand, before a film that asked and after it', () => {
    stageView.flat = 0
    const { ground, upper } = heights()
    expect(upper).toBeGreaterThan(ground)
    expect(gridsUnder(AT_WORK)).toEqual([ground, upper])
    expect(gridsUnder(A_CAPTURE)).toEqual([])
    gridsUnder(A_FILM_THAT_ASKED)
    expect(gridsUnder(AT_WORK)).toEqual([ground, upper])
  })

  it.each([
    ['the 3D view', 0],
    ['the flat view', 1],
  ])('in %s is drawn for the film that asked at one height, on the ground, as with the lower layer in hand', (_, flat) => {
    stageView.flat = flat
    const { ground } = heights()
    expect(gridsUnder(A_FILM_THAT_ASKED)).toEqual([ground])
    act(() => useUI.getState().setActiveLayer(useDoc.getState().doc.layers[0].id))
    expect(gridsUnder(A_FILM_THAT_ASKED)).toEqual([ground])
  })
})
