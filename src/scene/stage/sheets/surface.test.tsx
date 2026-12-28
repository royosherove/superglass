// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Object3D, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { driveByMovie } from '../../../factory/movie/driving'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { resetDive } from '../../layerDive'
import { LayerSheets } from '../../LayerSheets'
import { stageView } from '../viewState'
import { floorTone } from './palette'
import { layerOutOfFocus } from '../../../store/selectors'
import { sheetsEdited, sheetSurface, surfacesKey } from './surface'
import type { SheetsUI } from './surface'

/*
 * The surface of a layer's sheet at rest, said once: by figures, and held against the real sheets on a stage
 * with no graphics card behind it (the name tabs, which need a font, are left out).
 */

vi.mock('./NameTab', () => ({ NameTab: () => null }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

const doc = () => useDoc.getState().doc
const layers = (): [ID, ID] => [doc().layers[0].id, doc().layers[1].id]
/** The interface as it is, seen in 3D or flat. */
const ui = (viewMode: SheetsUI['viewMode'] = '3d'): SheetsUI => ({ ...useUI.getState(), viewMode })

/** Draws one frame: every sheet sets what shows of it. */
function frame(): void {
  act(() => {
    store.getState().advance(performance.now())
  })
}

/** The wash that the stage draws for a layer's sheet: its colour and its strength, or null where no surface is drawn. */
function washDrawn(layerId: ID): { fill: string; fillOpacity: number } | null {
  let drawn: { fill: string; fillOpacity: number } | null = null
  store.getState().scene.traverse((o: Object3D) => {
    if (o.name !== 'layer-sheet' || o.userData.layerId !== layerId || !o.visible) return
    const surface = o.children.find((c) => c.name === 'sheet-fill') as THREE.Mesh | undefined
    if (!surface) return
    const material = surface.material as THREE.MeshBasicMaterial
    drawn = { fill: `#${material.color.getHexString()}`, fillOpacity: material.opacity }
  })
  return drawn
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('sheets')
  const first = doc().layers[0].id
  useDoc.getState().addLayer({ relativeTo: first, where: 'above' })
  useUI.getState().setActiveLayer(first)
  useUI.setState({ exporting: false, presenting: false, showUI: true, focusLayerIds: [] })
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
  stageView.flat = 1
  driveByMovie(false)
  useUI.setState({ exporting: false, presenting: false, showUI: true, focusLayerIds: [] })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the surface of a layer’s sheet at rest', () => {
  it('is a wash of the layer’s colour, stronger on the layer in hand', () => {
    const [first, second] = layers()
    expect(sheetSurface(doc(), first, ui())).toEqual({ fill: doc().layers[0].color, fillOpacity: 0.24 })
    expect(sheetSurface(doc(), second, ui())).toEqual({ fill: doc().layers[1].color, fillOpacity: 0.07 })
  })

  it('has no layer in hand in a picture or a clip, on a presented stage and while a movie plays with the interface hidden', () => {
    const [first] = layers()
    const quiet = { fill: doc().layers[0].color, fillOpacity: 0.07 }
    expect(sheetSurface(doc(), first, { ...ui(), exporting: true })).toEqual(quiet)
    expect(sheetSurface(doc(), first, { ...ui(), presenting: true })).toEqual(quiet)
    driveByMovie(true)
    expect(sheetSurface(doc(), first, { ...ui(), showUI: false })).toEqual(quiet)
    expect(sheetsEdited({ ...ui(), showUI: false })).toBe(false)
    expect(sheetsEdited(ui())).toBe(true)
  })

  it('has half its strength for a layer that is out of focus', () => {
    const [first, second] = layers()
    const focused = { ...ui(), focusLayerIds: [second] }
    expect(layerOutOfFocus(focused, first)).toBe(true)
    expect(layerOutOfFocus(focused, second)).toBe(false)
    expect(layerOutOfFocus(ui(), first)).toBe(false)
    expect(sheetSurface(doc(), first, focused)?.fillOpacity).toBeCloseTo(0.12, 6)
    expect(sheetSurface(doc(), second, focused)?.fillOpacity).toBeCloseTo(0.07, 6)
  })

  it('is the tone of a floor at full strength for a layer made solid', () => {
    const [first, second] = layers()
    useDoc.getState().updateLayer(first, { solid: 1 })
    useDoc.getState().updateLayer(second, { solid: 1 })
    const { background } = doc().settings
    expect(sheetSurface(doc(), first, ui())).toEqual({ fill: floorTone(background, doc().layers[0].color, true), fillOpacity: 1 })
    expect(sheetSurface(doc(), second, ui())).toEqual({ fill: floorTone(background, doc().layers[1].color, false), fillOpacity: 1 })
  })

  it('is none in the flat view, with the sheets hidden, for a layer that is hidden, for one that is outline only and for one that is not there', () => {
    const [first, second] = layers()
    expect(sheetSurface(doc(), first, ui('2d'))).toBeNull()
    expect(sheetSurface(doc(), 'no-such-layer', ui())).toBeNull()
    useDoc.getState().updateLayer(first, { outlineOnly: true })
    useDoc.getState().updateLayer(second, { visible: false })
    expect(sheetSurface(doc(), first, ui())).toBeNull()
    expect(sheetSurface(doc(), second, ui())).toBeNull()
    useDoc.getState().newDocument('sheets')
    expect(sheetSurface(doc(), doc().layers[0].id, { ...ui(), activeLayerId: doc().layers[0].id })).not.toBeNull()
    useDoc.getState().updateSettings({ showLayerPlanes: false })
    expect(sheetSurface(doc(), doc().layers[0].id, ui())).toBeNull()
  })

  it('has one word for what it reads of the interface: the same while none of that turns, another when one does', () => {
    const [first, second] = layers()
    const was = surfacesKey(ui())
    expect(surfacesKey({ ...ui(), activeLayerId: first })).toBe(was)
    expect(surfacesKey(ui('2d'))).not.toBe(was)
    expect(surfacesKey({ ...ui(), activeLayerId: second })).not.toBe(was)
    expect(surfacesKey({ ...ui(), exporting: true })).not.toBe(was)
    expect(surfacesKey({ ...ui(), presenting: true })).not.toBe(was)
    expect(surfacesKey({ ...ui(), focusLayerIds: [second] })).not.toBe(was)
    expect(surfacesKey({ ...ui(), focusLayerIds: [first] })).not.toBe(surfacesKey({ ...ui(), focusLayerIds: [second] }))
  })
})

describe('the surface that is said is the one the stage draws', () => {
  /** Each state of a drawing and of the interface in which a sheet's surface differs. */
  const states: [string, () => void][] = [
    ['as a drawing opens', () => {}],
    ['with the other layer in hand', () => useUI.getState().setActiveLayer(layers()[1])],
    ['in a picture or a clip', () => useUI.setState({ exporting: true })],
    ['on a presented stage', () => useUI.setState({ presenting: true })],
    ['while a movie plays with the interface hidden', () => (driveByMovie(true), useUI.setState({ showUI: false }))],
    ['with the upper layer alone in focus', () => useUI.setState({ focusLayerIds: [layers()[1]] })],
    ['with a layer half solid', () => useDoc.getState().updateLayer(layers()[0], { solid: 0.5 })],
    ['with both layers solid', () => layers().forEach((id) => useDoc.getState().updateLayer(id, { solid: 1 }))],
    ['with a layer half solid that wears more of its colour', () => useDoc.getState().updateLayer(layers()[0], { solid: 0.5, sheetTint: 1 })],
    ['with both layers solid and wearing more of their colour, in a picture or a clip', () => (layers().forEach((id) => useDoc.getState().updateLayer(id, { solid: 1, sheetTint: 1 })), useUI.setState({ exporting: true }))],
    ['with a layer that is outline only', () => useDoc.getState().updateLayer(layers()[0], { outlineOnly: true })],
    ['with a layer hidden', () => useDoc.getState().updateLayer(layers()[1], { visible: false })],
    ['with the sheets hidden', () => useDoc.getState().updateSettings({ showLayerPlanes: false })],
  ]

  it.each(states)('%s, in 3D', (_state, turn) => {
    stageView.flat = 0
    act(turn)
    frame()
    for (const id of layers()) {
      const said = sheetSurface(doc(), id, ui())
      const drawn = washDrawn(id)
      if (said === null) {
        expect(drawn).toBeNull()
        continue
      }
      expect(drawn?.fill).toBe(said.fill)
      expect(drawn?.fillOpacity).toBeCloseTo(said.fillOpacity, 6)
    }
  })

  it('in the flat view no surface is drawn and none is said', () => {
    stageView.flat = 1
    frame()
    for (const id of layers()) {
      expect(washDrawn(id)).toBeNull()
      expect(sheetSurface(doc(), id, ui('2d'))).toBeNull()
    }
  })
})
