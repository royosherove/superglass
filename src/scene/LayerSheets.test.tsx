// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Mesh, MeshBasicMaterial, Object3D, Texture, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { photoAddress, pngHead } from '../art/testing/madePhotos'
import { SHEETS_GROUP } from '../export/shapesAlone'
import { driveByMovie } from '../factory/movie/driving'
import { entry, factsOf } from '../files/table'
import { fileWords } from '../files/words'
import { createDocument, createNode } from '../model/defaults'
import { rectUnion } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { layerElevation } from '../model/layers'
import { thereIn } from '../model/phases'
import { parseDocument } from '../model/validate'
import { full } from '../persistence/testing/documents'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixtureMoved } from '../model/phasesFixture'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { OUTLINE_POSITION, slideSheets } from '../ui/layers/sheetSolid'
import { chooseLayerNames, resetLayerNames } from '../ui/settings/layerNameChoices'
import { resetDive } from './layerDive'
import { sheetGives } from './layerRaise/sheetGive'
import { LayerSheets } from './LayerSheets'
import { picturesOnTheirWay } from './nodes/imageTextures'
import { GRID_RENDER_ORDER } from './stage/sheets/GridPlane'
import { GROUND_PICTURE, groundPictureOnItsWay, hideGroundPicture } from './stage/sheets/groundPictureShown'
import { SHEET_RENDER_ORDER } from './stage/sheets/LayerSheet'
import { noRaycast } from './stage/sheets/noRaycast'
import { OUTLINE, sheetTone } from './stage/sheets/palette'
import { goTo } from './stage/sheets/pulseTesting'
import { layerSheet } from './stage/sheets/sheetBox'
import { endStepBack, isSteppingBack, STEP_BACK, stepBackShare } from './stage/sheets/stepBack'
import { stageView } from './stage/viewState'

/**
 * Which sheets are on the stage: in 3D one sheet for each visible layer, the active
 * layer's told from the others; in the flat view NO sheet, the active layer's neither, so that the flat view of
 * every diagram is what it was before the active sheet was made plain. The real component on a stage with no
 * graphics card behind it; the name tabs (text, a font) are left out, but for the plate each is handed.
 */

/** The plate that each layer's name tab was last handed. */
const plates = vi.hoisted(() => new Map<string, unknown>())
/** How often a sheet was drawn: each time that it is, its name tab is handed its plate. */
const sheetsDrawn = vi.hoisted(() => ({ times: 0 }))

vi.mock('./stage/sheets/NameTab', () => ({ NameTab: ({ layerId, fill }: { layerId: string; fill: unknown }) => (sheetsDrawn.times++, plates.set(layerId, fill), null) }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

/** Draws one frame: every sheet sets what shows of it. */
function frame(): void {
  act(() => {
    store.getState().advance(performance.now())
  })
}

/** The groups of the scene with this name, and whether each is drawn. */
function groups(name: string): { layerId: string; active: boolean; drawn: boolean }[] {
  const found: { layerId: string; active: boolean; drawn: boolean }[] = []
  store.getState().scene.traverse((o: Object3D) => {
    if (o.name === name) found.push({ layerId: String(o.userData.layerId), active: o.userData.active === true, drawn: o.visible })
  })
  return found
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('sheets')
  const first = useDoc.getState().doc.layers[0].id
  useDoc.getState().addLayer({ relativeTo: first, where: 'above' })
  useUI.getState().setActiveLayer(first)
  useUI.setState({ exporting: false, presenting: false })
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
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the sheets on the stage', () => {
  it('in 3D: one sheet for each visible layer, and the active layer\'s is the one told from the others', () => {
    // From the flat view, where a frame has taken every sheet off, so that what is drawn is this frame's doing.
    stageView.flat = 1
    frame()
    expect(groups('layer-sheet').filter((s) => s.drawn)).toEqual([])
    stageView.flat = 0
    frame()
    const sheets = groups('layer-sheet')
    const [first, second] = useDoc.getState().doc.layers
    expect(sheets.map((s) => s.layerId).sort()).toEqual([first.id, second.id].sort())
    expect(sheets.every((s) => s.drawn)).toBe(true)
    expect(sheets.filter((s) => s.active).map((s) => s.layerId)).toEqual([first.id])
    // another layer becomes the active one: its sheet is the one, and only it
    act(() => useUI.getState().setActiveLayer(second.id))
    frame()
    expect(groups('layer-sheet').filter((s) => s.active).map((s) => s.layerId)).toEqual([second.id])
  })

  it('in the flat view: no sheet is drawn, the active layer\'s neither, whichever layer is the active one', () => {
    stageView.flat = 1
    frame()
    expect(groups('layer-sheet')).toHaveLength(2)
    expect(groups('layer-sheet').filter((s) => s.drawn)).toEqual([])
    // nothing stands in for a sheet there: the scene holds no other group of a sheet's kind
    expect(groups('layer-sheet-flat')).toEqual([])
    const drawnMeshes = () => {
      let n = 0
      store.getState().scene.traverse((o: Object3D) => {
        if (!(o as THREE.Mesh).isMesh) return
        for (let up: Object3D | null = o; up; up = up.parent) if (!up.visible) return
        n++
      })
      return n
    }
    const before = drawnMeshes()
    act(() => useUI.getState().setActiveLayer(useDoc.getState().doc.layers[1].id))
    frame()
    expect(groups('layer-sheet').filter((s) => s.drawn)).toEqual([])
    expect(groups('layer-sheet-flat')).toEqual([])
    // making another layer the active one adds nothing to what the flat stage draws
    expect(drawnMeshes()).toBe(before)
  })

  it('in a picture or a clip, and while presenting: no sheet is drawn as the active one', () => {
    stageView.flat = 0
    act(() => useUI.setState({ exporting: true }))
    frame()
    expect(groups('layer-sheet').filter((s) => s.active)).toEqual([])
    act(() => useUI.setState({ exporting: false, presenting: true }))
    frame()
    expect(groups('layer-sheet').filter((s) => s.active)).toEqual([])
    act(() => useUI.setState({ presenting: false }))
  })

  it('while a movie plays with the interface hidden: no sheet is drawn as the active one, as in the movie\'s file; it is back with the interface', () => {
    stageView.flat = 0
    driveByMovie(true)
    try {
      act(() => useUI.setState({ showUI: false }))
      frame()
      expect(groups('layer-sheet').filter((s) => s.active)).toEqual([])
      act(() => useUI.setState({ showUI: true }))
      frame()
      expect(groups('layer-sheet').filter((s) => s.active)).toHaveLength(1)
    } finally {
      driveByMovie(false)
      useUI.setState({ showUI: true })
    }
  })

  /** The parts of one layer's sheet as the scene holds them. */
  function partsOf(layerId: string): { fill: THREE.Mesh; mask: THREE.Mesh | undefined } {
    let fill: THREE.Mesh | undefined
    let mask: THREE.Mesh | undefined
    store.getState().scene.traverse((o: Object3D) => {
      if (o.name !== 'layer-sheet' || o.userData.layerId !== layerId) return
      fill = o.children.find((c) => c.name === 'sheet-fill') as THREE.Mesh | undefined
      mask = o.children.find((c) => c.name === 'sheet-mask') as THREE.Mesh | undefined
    })
    if (!fill) throw new Error('no sheet')
    return { fill, mask }
  }
  const materialOf = (mesh: THREE.Mesh) => mesh.material as THREE.MeshBasicMaterial
  /** A ray straight down onto the sheets, as the pointer casts one. */
  function hits(mesh: THREE.Mesh): number {
    store.getState().scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(mesh)
    // Off the middle, where the two triangles of the sheet meet and both would answer.
    const at = box.min.clone().lerp(box.max, 0.3)
    const found: THREE.Intersection[] = []
    mesh.raycast(new THREE.Raycaster(new THREE.Vector3(at.x, box.max.y + 500, at.z + (box.max.z - box.min.z) * 0.2), new THREE.Vector3(0, -1, 0)), found)
    return found.length
  }

  it('a see-through sheet is the sheet of before: one wash, nothing written into the depth buffer, no hold on the pointer', () => {
    stageView.flat = 0
    frame()
    const [first, second] = useDoc.getState().doc.layers
    for (const layer of [first, second]) {
      const { fill, mask } = partsOf(layer.id)
      expect(mask).toBeUndefined()
      expect(materialOf(fill).depthWrite).toBe(false)
      expect(materialOf(fill).transparent).toBe(true)
      expect(hits(fill)).toBe(0)
    }
    // The wash of today: 0.24 of the active layer's colour on a dark diagram, 0.07 of every other's.
    expect(materialOf(partsOf(first.id).fill).opacity).toBeCloseTo(0.24, 6)
    expect(materialOf(partsOf(second.id).fill).opacity).toBeCloseTo(0.07, 6)
  })

  it('a layer made solid has a floor: the wash at full strength, what is under it kept out, and the pointer held', () => {
    stageView.flat = 0
    const [, second] = useDoc.getState().doc.layers
    act(() => useDoc.getState().updateLayer(second.id, { solid: 1 }))
    frame()
    const { fill, mask } = partsOf(second.id)
    expect(materialOf(fill).opacity).toBe(1)
    expect(mask).toBeDefined()
    const cover = materialOf(mask as THREE.Mesh)
    expect(cover.colorWrite).toBe(false)
    expect(cover.depthWrite).toBe(true)
    expect(cover.alphaHash).toBe(false)
    expect(cover.opacity).toBe(1)
    // After everything of its own sheet, before the next sheet up.
    expect((mask as THREE.Mesh).renderOrder).toBeGreaterThan(fill.renderOrder + 5)
    expect((mask as THREE.Mesh).renderOrder).toBeLessThan(fill.renderOrder + 6)
    expect(hits(fill)).toBe(1)
    // The mask itself never answers a ray: the floor does.
    expect(hits(mask as THREE.Mesh)).toBe(0)
  })

  it('in between it is a mix: the wash grows with the number, nothing under the sheet is kept out, and the pointer goes through', () => {
    stageView.flat = 0
    const [, second] = useDoc.getState().doc.layers
    const washes: number[] = []
    for (const solid of [0.25, 0.5, 0.75]) {
      act(() => useDoc.getState().updateLayer(second.id, { solid }))
      frame()
      const { fill, mask } = partsOf(second.id)
      expect(mask).toBeUndefined()
      expect(hits(fill)).toBe(0)
      washes.push(materialOf(fill).opacity)
    }
    expect(washes[0]).toBeCloseTo(0.07 + 0.25 * 0.93, 6)
    expect(washes[1] - washes[0]).toBeCloseTo(washes[2] - washes[1], 6)
  })

  /** How many parts of the sheets on the stage would be drawn as a grain of pixels. */
  function grainy(): number {
    let n = 0
    store.getState().scene.traverse((o: Object3D) => {
      const material = (o as THREE.Mesh).material as THREE.Material | undefined
      if (material && (material.alphaHash || material.alphaToCoverage)) n++
    })
    return n
  }

  it('no part of a sheet is drawn as a grain of pixels: at any number, and while a floor fades into the flat view', () => {
    const [, second] = useDoc.getState().doc.layers
    stageView.flat = 0
    for (const solid of [0.05, 0.25, 0.5, 0.75, 0.95, 1]) {
      act(() => useDoc.getState().updateLayer(second.id, { solid }))
      frame()
      expect(grainy(), `solid ${solid}`).toBe(0)
    }
    for (const flat of [0.001, 0.25, 0.5, 0.75, 0.99]) {
      stageView.flat = flat
      frame()
      expect(grainy(), `a floor, the view ${flat} of the way to flat`).toBe(0)
    }
  })

  it('a floor keeps what is under it out of sight at the very moments at which it holds the pointer: while it is whole, and never while it fades', () => {
    const [, second] = useDoc.getState().doc.layers
    act(() => useDoc.getState().updateLayer(second.id, { solid: 1 }))
    for (const [flat, whole] of [[0, true], [0.0005, true], [0.002, false], [0.5, false], [0.998, false], [0, true]] as const) {
      stageView.flat = flat
      frame()
      const { fill, mask } = partsOf(second.id)
      const writesDepth = mask !== undefined && mask.visible && materialOf(mask).depthWrite
      expect(writesDepth, `the mask, the view ${flat} of the way to flat`).toBe(whole)
      expect(hits(fill) === 1, `the pointer, the view ${flat} of the way to flat`).toBe(whole)
    }
  })

  it('a layer that is outline only has nothing of its surface: no wash, no mask, nothing that catches a shadow, and a striped border; one notch right it is the sheet of before', () => {
    stageView.flat = 0
    act(() => useDoc.getState().apply((d) => void (d.settings.showShadows = true)))
    frame()
    const [first, second] = useDoc.getState().doc.layers
    /** How many surfaces one layer's sheet has, whether it has the line of light, and its border's line. */
    const sheetOf = (layerId: string) => {
      const parts: Object3D[] = []
      store.getState().scene.traverse((o: Object3D) => {
        if (o.name === 'layer-sheet' && o.userData.layerId === layerId) parts.push(...o.children)
      })
      const border = parts.find((part) => part.name === 'sheet-border') as unknown as { material: { dashed: boolean; dashSize: number; gapSize: number; linewidth: number } }
      const { dashed, dashSize, gapSize, linewidth } = border.material
      return { surfaces: parts.filter((part) => (part as THREE.Mesh).geometry?.type === 'PlaneGeometry').length, glow: parts.some((part) => part.name === 'sheet-glow'), dashed, dashSize, gapSize, linewidth }
    }
    // The sheets of before, with shadows on: the wash and what catches the shadows; the layer in hand has its line of light.
    const before = [sheetOf(first.id), sheetOf(second.id)]
    expect(before[0]).toMatchObject({ surfaces: 2, glow: true, dashed: false, linewidth: 4 })
    expect(before[1]).toMatchObject({ surfaces: 2, glow: false, dashed: false, linewidth: 1 })
    act(() => slideSheets([first.id, second.id], OUTLINE_POSITION))
    frame()
    expect(sheetOf(first.id)).toEqual({ surfaces: 0, glow: false, dashed: true, dashSize: OUTLINE.dash, gapSize: OUTLINE.gap, linewidth: 4 })
    expect(sheetOf(second.id)).toEqual({ surfaces: 0, glow: false, dashed: true, dashSize: OUTLINE.dash, gapSize: OUTLINE.gap, linewidth: OUTLINE.borderWidth })
    act(() => slideSheets([first.id, second.id], 0))
    frame()
    expect(sheetOf(first.id)).toMatchObject({ surfaces: 2, glow: true, dashed: false, linewidth: 4 })
    expect(sheetOf(second.id)).toMatchObject({ surfaces: 2, glow: false, dashed: false, linewidth: 1 })
  })

  it('a floor that is not drawn holds nothing: in the flat view, and with "Show sheets" off', () => {
    const [, second] = useDoc.getState().doc.layers
    act(() => useDoc.getState().updateLayer(second.id, { solid: 1 }))
    stageView.flat = 1
    frame()
    expect(groups('layer-sheet').filter((s) => s.drawn)).toEqual([])
    expect(hits(partsOf(second.id).fill)).toBe(0)
    stageView.flat = 0
    frame()
    expect(hits(partsOf(second.id).fill)).toBe(1)
    act(() => useDoc.getState().updateSettings({ showLayerPlanes: false }))
    frame()
    expect(groups('layer-sheet')).toEqual([])
  })
})

describe('the grid lies on the sheet of the layer in hand, and with "Show sheets" off no ghost of a grid is left', () => {
  /** The grids on the stage: whether each is drawn, the height it lies at and the box it is held to in 3D. */
  function grids(): { drawn: boolean; height: number; box: Rect2 }[] {
    const found: { drawn: boolean; height: number; box: Rect2 }[] = []
    store.getState().scene.traverse((o: Object3D) => {
      const material = (o as THREE.Mesh).material
      if (!(material instanceof THREE.ShaderMaterial) || !('uConfine' in material.uniforms)) return
      let drawn = o.visible
      o.traverseAncestors((above) => {
        drawn = drawn && above.visible
      })
      const { x: minX, y: minZ, z: maxX, w: maxZ } = material.uniforms.uRect.value as THREE.Vector4
      found.push({ drawn, height: o.position.y, box: { minX, minZ, maxX, maxZ } })
    })
    return found
  }
  const heightOf = (layerId: string) => layerElevation(useDoc.getState().doc, layerId)
  const showSheets = (on: boolean) => act(() => useDoc.getState().updateSettings({ showLayerPlanes: on }))

  /** A shape on each layer, apart, so that the two sheets lie apart and the ground is wider than either. */
  function twoSheetsApart(): { ground: Rect2; sheets: Rect2[] } {
    const [first, second] = useDoc.getState().doc.layers
    act(() => {
      useDoc.getState().addNode({ layerId: first.id, kind: 'box', label: 'Below', x: -900, z: 0 })
      useDoc.getState().addNode({ layerId: second.id, kind: 'box', label: 'Above', x: 900, z: 400 })
    })
    const doc = useDoc.getState().doc
    const sheets = [first, second].map((layer) => layerSheet(doc, layer.id))
    return { ground: rectUnion(sheets[0], sheets[1]), sheets }
  }

  it('in 3D with the lowest layer in hand: one grid, on the ground under every sheet that shows', () => {
    const [first] = useDoc.getState().doc.layers
    const { ground, sheets } = twoSheetsApart()
    expect(ground).not.toEqual(sheets[0])
    stageView.flat = 0
    frame()
    expect(grids().map((g) => g.drawn)).toEqual([true])
    expect(grids()[0].height).toBeCloseTo(heightOf(first.id), 0)
    expect(grids()[0].box).toEqual(ground)
  })

  it('in 3D with an upper layer in hand: the grid of its sheet goes with that layer, and the ground under the whole drawing has one too', () => {
    const [first, second] = useDoc.getState().doc.layers
    const { ground, sheets } = twoSheetsApart()
    stageView.flat = 0
    act(() => useUI.getState().setActiveLayer(second.id))
    frame()
    const [onGround, inHand] = grids().sort((a, b) => a.height - b.height)
    expect(grids().map((g) => g.drawn)).toEqual([true, true])
    expect(onGround.height).toBeCloseTo(heightOf(first.id), 0)
    expect(onGround.box).toEqual(ground)
    expect(inHand.height).toBeCloseTo(heightOf(second.id), 0)
    expect(inHand.box).toEqual(sheets[1])
    // With "Show sheets" off neither is drawn.
    showSheets(false)
    frame()
    expect(grids().filter((g) => g.drawn)).toEqual([])
  })

  it('the ground is where the lowest layer that shows lies: with the layer under it hidden, the layer in hand carries the one grid on its own sheet', () => {
    const [first, second] = useDoc.getState().doc.layers
    const { sheets } = twoSheetsApart()
    stageView.flat = 0
    act(() => {
      useUI.getState().setActiveLayer(second.id)
      useDoc.getState().updateLayer(first.id, { visible: false })
    })
    frame()
    expect(grids().map((g) => g.drawn)).toEqual([true])
    expect(grids()[0].height).toBeCloseTo(heightOf(second.id), 0)
    expect(grids()[0].box).toEqual(sheets[1])
  })

  it('the grid of the ground is of the 3D view alone: in the flat view one whiteboard is drawn, whichever layer is in hand', () => {
    const [, second] = useDoc.getState().doc.layers
    stageView.flat = 1
    act(() => useUI.getState().setActiveLayer(second.id))
    frame()
    expect(grids().filter((g) => g.drawn)).toHaveLength(1)
  })

  it('in 3D with "Show sheets" off: no grid is drawn, and it is back with the sheets', () => {
    stageView.flat = 0
    showSheets(false)
    frame()
    expect(grids().filter((g) => g.drawn)).toEqual([])
    showSheets(true)
    frame()
    expect(grids().map((g) => g.drawn)).toEqual([true])
  })

  it('"Show sheets" changes nothing of the document\'s grid: shown and snapped to as before', () => {
    const { showGrid, snapToGrid, gridSize } = useDoc.getState().doc.settings
    showSheets(false)
    expect(useDoc.getState().doc.settings).toMatchObject({ showGrid, snapToGrid, gridSize })
  })

  it('in the flat view the grid is the whiteboard, with "Show sheets" on or off: no sheet is drawn there either way', () => {
    stageView.flat = 1
    frame()
    expect(grids().map((g) => g.drawn)).toEqual([true])
    showSheets(false)
    frame()
    expect(grids().map((g) => g.drawn)).toEqual([true])
  })

  it('while a movie plays with the interface hidden no grid is drawn, in 3D or flat, as in the movie\'s file; it is back with the interface', () => {
    driveByMovie(true)
    try {
      for (const flat of [0, 1]) {
        stageView.flat = flat
        act(() => useUI.setState({ showUI: false }))
        frame()
        expect(grids().filter((g) => g.drawn), `flat ${flat}`).toEqual([])
        act(() => useUI.setState({ showUI: true }))
        frame()
        expect(grids().map((g) => g.drawn), `flat ${flat}`).toEqual([true])
      }
    } finally {
      driveByMovie(false)
      useUI.setState({ showUI: true })
    }
  })

  it('with the grid switched off none is mounted, whatever the sheets do', () => {
    stageView.flat = 0
    act(() => useDoc.getState().updateSettings({ showGrid: false }))
    frame()
    expect(grids()).toEqual([])
    showSheets(false)
    frame()
    expect(grids()).toEqual([])
  })
})

describe('the other layers step back when a layer is asked for (stage/sheets/stepBack.ts)', () => {
  afterEach(() => {
    endStepBack()
    useUI.setState({ appMode: 'factory', viewMode: '2d', exporting: false, presenting: false })
    useUI.getState().clearSelection()
  })

  const lower = () => useDoc.getState().doc.layers[0].id
  const upper = () => useDoc.getState().doc.layers[1].id
  /** A time at which a step that has just begun holds the others all the way back. */
  const allTheWayBack = () => performance.now() + STEP_BACK.goes

  it('begins when another layer becomes the one in hand by an act about layers', async () => {
    expect(isSteppingBack()).toBe(false)
    await goTo(upper())
    expect(isSteppingBack()).toBe(true)
  })

  it('ends at once when the layer in hand then follows the selection to a layer that stepped back: the one in hand is never drawn stepped back', async () => {
    const id = useDoc.getState().addNode({ layerId: lower() })
    await goTo(upper())
    expect(stepBackShare(lower(), allTheWayBack())).toBeLessThan(1)
    await act(async () => {
      useUI.getState().select({ nodeIds: [id] })
      useUI.getState().setActiveLayer(lower())
    })
    expect(isSteppingBack()).toBe(false)
    expect(stepBackShare(lower(), allTheWayBack())).toBe(1)
  })

  it('ends at once when the layer the others stepped back for is taken back: no layer of the stack would be spared', async () => {
    await act(async () => {
      const made = useDoc.getState().addLayer({ relativeTo: upper(), where: 'above' })
      useUI.getState().setActiveLayer(made)
    })
    expect(isSteppingBack()).toBe(true)
    await act(async () => {
      useDoc.getState().undo()
      useUI.getState().setActiveLayer(upper())
    })
    expect(isSteppingBack()).toBe(false)
  })

  it('goes on for the layer in hand when a second act about layers asks for another: the step is that layer\'s now', async () => {
    await goTo(upper())
    await goTo(lower())
    expect(stepBackShare(lower(), allTheWayBack())).toBe(1)
    expect(stepBackShare(upper(), allTheWayBack())).toBeLessThan(1)
  })

  it('does not begin when the layer in hand only followed the selection: a drawing does not blink when it is clicked', async () => {
    const id = useDoc.getState().addNode({ layerId: upper() })
    await act(async () => {
      useUI.getState().select({ nodeIds: [id] })
      useUI.getState().setActiveLayer(upper())
    })
    expect(isSteppingBack()).toBe(false)
  })

  it('does not begin when the act made the layer the one in hand first and selected its shape after: a shape added on another layer', async () => {
    const id = useDoc.getState().addNode({ layerId: upper() })
    await act(async () => {
      useUI.getState().setActiveLayer(upper())
      useUI.getState().select({ nodeIds: [id] })
    })
    expect(isSteppingBack()).toBe(false)
  })

  it('begins for the keys after "Select all": a selection across the layers is not what the layer followed', async () => {
    const ids = [useDoc.getState().addNode({ layerId: lower() }), useDoc.getState().addNode({ layerId: upper() })]
    await act(async () => useUI.getState().select({ nodeIds: ids }))
    await goTo(upper())
    expect(isSteppingBack()).toBe(true)
  })

  it('is AI factory\'s alone: nothing steps back in Basic', async () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    await goTo(upper())
    expect(isSteppingBack()).toBe(false)
  })

  it('is the flat stage\'s alone, as the layer\'s words are: nothing begins in 3D, nor while the view turns', async () => {
    stageView.flat = 0
    act(() => useUI.setState({ viewMode: '3d' }))
    await goTo(upper())
    expect(isSteppingBack()).toBe(false)
    // the flat view was asked for and the stage has not turned yet
    act(() => useUI.setState({ viewMode: '2d' }))
    await goTo(lower())
    expect(isSteppingBack()).toBe(false)
    // 3D was asked for and the stage is still drawn flat
    stageView.flat = 1
    act(() => useUI.setState({ viewMode: '3d' }))
    await goTo(upper())
    expect(isSteppingBack()).toBe(false)
  })

  it('ends at once when a picture or a clip is made, and when the stage is presented', async () => {
    await goTo(upper())
    act(() => useUI.setState({ exporting: true }))
    expect(isSteppingBack()).toBe(false)
    act(() => useUI.setState({ exporting: false }))
    await goTo(lower())
    expect(isSteppingBack()).toBe(true)
    act(() => useUI.setState({ presenting: true }))
    expect(isSteppingBack()).toBe(false)
  })
})

describe('a hidden layer keeps its name tag in the 3D view, so that the layer can still be found and shown again', () => {
  /** The top layer, hidden, with the stage drawn once in 3D. */
  function hideUpper(): string {
    const id = useDoc.getState().doc.layers[1].id
    act(() => useDoc.getState().updateLayer(id, { visible: false }))
    stageView.flat = 0
    frame()
    return id
  }
  /** What the scene holds for one layer: the names of its group and of that group's parts. */
  function held(layerId: string): { group: string; parts: string[] }[] {
    const found: { group: string; parts: string[] }[] = []
    store.getState().scene.traverse((o: Object3D) => {
      if ((o.name === 'layer-sheet' || o.name === 'layer-tag') && o.userData.layerId === layerId) found.push({ group: o.name, parts: o.children.map((c) => c.name).filter(Boolean) })
    })
    return found
  }

  it('its tag is drawn and nothing of its sheet: no wash, no border, nothing that could take the pointer', () => {
    const id = hideUpper()
    expect(held(id)).toEqual([{ group: 'layer-tag', parts: [] }])
    expect(groups('layer-tag')).toEqual([{ layerId: id, active: false, drawn: true }])
    expect(groups('layer-sheet').map((s) => s.layerId)).toEqual([useDoc.getState().doc.layers[0].id])
  })

  it('also when it is the layer in hand: the tag stays, and no sheet lights up for it', () => {
    const id = hideUpper()
    act(() => useUI.getState().setActiveLayer(id))
    frame()
    expect(held(id)).toEqual([{ group: 'layer-tag', parts: [] }])
  })

  it('shown again it has its sheet back', () => {
    const id = hideUpper()
    act(() => useDoc.getState().updateLayer(id, { visible: true }))
    frame()
    expect(held(id).map((h) => h.group)).toEqual(['layer-sheet'])
    expect(held(id)[0].parts).toContain('sheet-fill')
  })

  it('not in a picture or a clip, and not while presenting: the tag is the editor\'s own', () => {
    const id = hideUpper()
    act(() => useUI.setState({ exporting: true }))
    frame()
    expect(held(id)).toEqual([])
    act(() => useUI.setState({ exporting: false, presenting: true }))
    frame()
    expect(held(id)).toEqual([])
    act(() => useUI.setState({ presenting: false }))
    frame()
    expect(held(id).map((h) => h.group)).toEqual(['layer-tag'])
  })

  it('not in the flat view: nothing changes there', () => {
    hideUpper()
    stageView.flat = 1
    frame()
    expect(groups('layer-tag').filter((tag) => tag.drawn)).toEqual([])
  })
})

describe('the names of the layers are on the stage with the sheets shown or hidden, unless a person switched them off in Settings', () => {
  const showSheets = (on: boolean) => {
    act(() => useDoc.getState().updateSettings({ showLayerPlanes: on }))
    stageView.flat = 0
    frame()
  }
  /** Every group of a layer on the stage, bottom layer first: its name, its parts, and whether it is drawn and in hand. */
  function layersHeld(): { group: string; layerId: string; parts: string[]; active: boolean; drawn: boolean }[] {
    const found: ReturnType<typeof layersHeld> = []
    store.getState().scene.traverse((o: Object3D) => {
      if (!/^layer-(sheet|tag|name)$/.test(o.name)) return
      found.push({ group: o.name, layerId: String(o.userData.layerId), parts: o.children.map((c) => c.name).filter(Boolean), active: o.userData.active === true, drawn: o.visible })
    })
    const order = useDoc.getState().doc.layers.map((layer) => layer.id)
    return found.sort((a, b) => order.indexOf(a.layerId) - order.indexOf(b.layerId))
  }
  const ids = () => useDoc.getState().doc.layers.map((layer) => layer.id)

  afterEach(() => act(() => resetLayerNames()))

  it('each shown layer has one group `layer-name`, drawn, with nothing of a sheet in it; the layer in hand is still told', () => {
    showSheets(false)
    const [first, second] = ids()
    expect(layersHeld()).toEqual([
      { group: 'layer-name', layerId: first, parts: [], active: true, drawn: true },
      { group: 'layer-name', layerId: second, parts: [], active: false, drawn: true },
    ])
  })

  it('a name is the tab of its layer as with the sheets shown: on the same plate, the filled plate of the layer in hand too', () => {
    showSheets(true)
    const [first, second] = ids()
    const withSheets = [plates.get(first), plates.get(second)]
    plates.clear()
    showSheets(false)
    expect([plates.get(first), plates.get(second)]).toEqual(withSheets)
    expect(plates.get(first)).not.toEqual(plates.get(second))
  })

  it('a solid layer hides nothing and holds no press: no part of a sheet is in the scene', () => {
    const [, second] = ids()
    act(() => useDoc.getState().updateLayer(second, { solid: 1 }))
    showSheets(false)
    const parts: string[] = []
    store.getState().scene.traverse((o: Object3D) => void (o.name.startsWith('sheet-') && parts.push(o.name)))
    expect(parts).toEqual([])
  })

  it('a hidden layer keeps its fainter tag, `layer-tag`, while a person edits, and not in a picture', () => {
    const [first, second] = ids()
    act(() => useDoc.getState().updateLayer(second, { visible: false }))
    showSheets(false)
    expect(layersHeld().map((held) => [held.group, held.layerId])).toEqual([['layer-name', first], ['layer-tag', second]])
    expect(plates.get(second)).not.toEqual(plates.get(first))
    act(() => useUI.setState({ exporting: true }))
    frame()
    expect(layersHeld().map((held) => [held.group, held.layerId, held.active])).toEqual([['layer-name', first, false]])
  })

  it('in a picture and while presenting the names of the layers that show are drawn, none as the layer in hand', () => {
    showSheets(false)
    for (const state of [{ exporting: true }, { exporting: false, presenting: true }]) {
      act(() => useUI.setState(state))
      frame()
      expect(layersHeld().map((held) => [held.group, held.active, held.drawn])).toEqual([['layer-name', false, true], ['layer-name', false, true]])
    }
  })

  it('switched off in Settings with the sheets hidden nothing of a layer is left; switched on again the names are back', () => {
    showSheets(false)
    act(() => chooseLayerNames('never'))
    frame()
    expect(layersHeld()).toEqual([])
    act(() => chooseLayerNames('always'))
    frame()
    expect(layersHeld().map((held) => held.group)).toEqual(['layer-name', 'layer-name'])
  })

  it('with the sheets shown the switch takes the names alone: every sheet stands with the same parts and none has a tab; switched on again the tabs are back', () => {
    showSheets(true)
    const shown = layersHeld()
    expect(shown.map((held) => held.group)).toEqual(['layer-sheet', 'layer-sheet'])
    plates.clear()
    act(() => chooseLayerNames('never'))
    frame()
    expect([layersHeld(), plates.size]).toEqual([shown, 0])
    act(() => chooseLayerNames('always'))
    frame()
    expect([layersHeld(), [...plates.keys()].sort()]).toEqual([shown, ids().sort()])
  })

  it('with the sheets shown and the names switched off a hidden layer has no tag either', () => {
    act(() => useDoc.getState().updateLayer(ids()[1], { visible: false }))
    showSheets(true)
    act(() => chooseLayerNames('never'))
    frame()
    expect(layersHeld().map((held) => [held.group, held.layerId])).toEqual([['layer-sheet', ids()[0]]])
  })

  it('in the flat view no name is drawn, with the switch on or off', () => {
    showSheets(false)
    stageView.flat = 1
    frame()
    expect(layersHeld().filter((held) => held.drawn)).toEqual([])
  })
})

describe('the sheet of a layer that is pulled lower than it can go', () => {
  /** How high the group of each layer's sheet stands, by the layer's id. */
  function sheetsStand(): Record<string, number> {
    const found: Record<string, number> = {}
    store.getState().scene.traverse((o: Object3D) => {
      if (o.name === 'layer-sheet') found[String(o.userData.layerId)] = o.position.y
    })
    return found
  }
  /** How far the grid stands from the height of its layer. */
  const gridStands = () => store.getState().scene.getObjectByName('layer-grid')!.position.y
  const layerIds = () => useDoc.getState().doc.layers.map((layer) => layer.id)

  beforeEach(() => {
    stageView.flat = 0
    frame()
  })

  afterEach(() => layerIds().forEach((layerId) => sheetGives(layerId, 0)))

  it('stands lower by what the drag says, with the grid that lies on it, while every other sheet stands where it stood, and is back at its place in the frame after the drag says nothing', () => {
    const [inHand] = layerIds()
    const [sheets, grid] = [sheetsStand(), gridStands()]
    expect(Object.keys(sheets).sort()).toEqual(layerIds().sort())
    sheetGives(inHand, 4)
    frame()
    expect([sheetsStand(), gridStands()]).toEqual([{ ...sheets, [inHand]: sheets[inHand] - 4 }, grid - 4])
    sheetGives(inHand, 0)
    frame()
    expect([sheetsStand(), gridStands()]).toEqual([sheets, grid])
  })

  it('leaves the grid on the sheet of the layer in hand where the sheet of another layer gives', () => {
    const [, other] = layerIds()
    const [sheets, grid] = [sheetsStand(), gridStands()]
    sheetGives(other, 4)
    frame()
    expect([sheetsStand(), gridStands()]).toEqual([{ ...sheets, [other]: sheets[other] - 4 }, grid])
  })
})

describe('the sheet of a layer under a shape that stands in another place from a later phase on', () => {
  const DRAWN = FIXTURE_MOVED.later[0].position
  const hold = (phase: ID | null): void => {
    const { doc } = useDoc.getState()
    act(() => useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc, phase, null) }))
    frame()
  }
  /** The one sheet of the drawing as the scene has it: how far it reaches, and how high it stands. */
  const sheet = (): { minX: number; maxX: number; minZ: number; maxZ: number; y: number } => {
    let found: Object3D | undefined
    store.getState().scene.traverse((o: Object3D) => {
      if (o.name === 'layer-sheet') found = o
    })
    const fill = found!.getObjectByName('sheet-fill')!
    const { x, z } = fill.position
    return { minX: x - fill.scale.x / 2, maxX: x + fill.scale.x / 2, minZ: z - fill.scale.y / 2, maxZ: z + fill.scale.y / 2, y: found!.position.y }
  }
  const sheetOfTheFile = (): object => {
    const { doc } = useDoc.getState()
    return layerSheet(doc, doc.layers[0].id)
  }

  beforeEach(() => {
    stageView.flat = 0
    act(() => useDoc.getState().setDocument(phasesFixtureMoved()))
    frame()
  })
  afterEach(() => hold(null))

  it('with that phase shown reaches under the shape where it is drawn, at the height at which the layer stands', () => {
    const before = sheet()
    expect(before.maxZ).toBeLessThan(DRAWN.z)
    hold(FIXTURE_PHASES.pilot)
    expect(sheet().maxZ).toBeGreaterThan(DRAWN.z)
    expect(sheet().y).toBe(before.y)
  })

  it.each([
    ['no phase', null],
    ['the first phase', FIXTURE_PHASES.today],
  ])('with %s shown is the sheet of the file, as before a phase was shown', (_, phase) => {
    hold(FIXTURE_PHASES.pilot)
    hold(phase)
    expect(sheet()).toMatchObject(sheetOfTheFile())
  })
})

describe('how often the sheets are drawn anew', () => {
  /** One shape of the drawing moved by one unit, twenty times over, as a drag moves it; and how often a sheet was drawn for it. */
  const drawnForTwentyMoves = (shape: ID): number => {
    const before = sheetsDrawn.times
    for (let move = 0; move < 20; move++) act(() => useDoc.getState().apply((doc) => void (doc.nodes[shape].position.x += 1)))
    return sheetsDrawn.times - before
  }

  beforeEach(() => {
    stageView.flat = 0
    const doc = createDocument('a thousand shapes')
    for (let at = 0; at < 1000; at++) {
      const shape = createNode({ id: `n${at}`, layerId: doc.layers[0].id, x: (at % 40) * 200, z: Math.floor(at / 40) * 200 })
      doc.nodes[shape.id] = shape
    }
    act(() => useDoc.getState().setDocument(doc))
    frame()
  })

  it('a shape of a thousand that is dragged inside its sheet draws no sheet anew; one that carries the edge of its sheet does', () => {
    expect(drawnForTwentyMoves('n500')).toBe(0)
    expect(drawnForTwentyMoves('n39')).toBeGreaterThan(0)
  })
})

describe('the colour and style that a drawing says for its grid', () => {
  /** What each grid on the stage is drawn in, and whether it is drawn. */
  function grids(): { ink: string; minor: number; major: number; dots: number; rows: number; drawn: boolean }[] {
    const found: { ink: string; minor: number; major: number; dots: number; rows: number; drawn: boolean }[] = []
    store.getState().scene.traverse((o: Object3D) => {
      const material = (o as THREE.Mesh).material
      if (!(material instanceof THREE.ShaderMaterial) || !('uConfine' in material.uniforms)) return
      let drawn = o.visible
      o.traverseAncestors((above) => {
        drawn = drawn && above.visible
      })
      const u = material.uniforms
      found.push({ ink: `#${(u.uColor.value as THREE.Color).getHexString()}`, minor: u.uMinor.value, major: u.uMajor.value, dots: u.uDots.value, rows: u.uRows.value, drawn })
    })
    return found
  }
  const says = (settings: Parameters<ReturnType<typeof useDoc.getState>['updateSettings']>[0]) => act(() => useDoc.getState().updateSettings(settings))
  /** The 3D view with the upper layer in hand: the grid of its sheet and the grid of the ground. */
  function twoGrids(): void {
    stageView.flat = 0
    act(() => useUI.getState().setActiveLayer(useDoc.getState().doc.layers[1].id))
    frame()
  }
  const OWN = { gridColor: '#3d6dff', gridStyle: 'dots' }
  const IN_OWN = { ink: '#3d6dff', minor: 0.6, major: 1, dots: 1, rows: 0, drawn: true }

  it('gives way to the usual grid on a sheet that wears so much of its colour that it does not read there, and stays on the ground', () => {
    twoGrids()
    const upper = useDoc.getState().doc.layers[1]
    act(() => useDoc.getState().updateLayer(upper.id, { solid: 1, sheetTint: 1 }))
    frame()
    const usual = grids().map((grid) => grid.ink)
    const floor = sheetTone(useDoc.getState().doc.settings.background, upper.color, true, 1, false, 1)
    says({ gridColor: floor })
    frame()
    expect(grids().map((grid) => grid.ink)).toEqual([usual[0], floor])
    act(() => useDoc.getState().updateLayer(upper.id, { sheetTint: undefined }))
    frame()
    expect(grids().map((grid) => grid.ink)).toEqual([floor, floor])
  })
  const AS_ROWS = { gridColor: '#3d6dff', gridStyle: 'scanlines' }
  const IN_ROWS = { ink: '#3d6dff', minor: 0.5, major: 1, dots: 0, rows: 1, drawn: true }

  it('is what both grids of the 3D view and the whiteboard of the flat view are drawn in', () => {
    twoGrids()
    const usual = grids()
    expect(usual).toHaveLength(2)
    expect(usual.map((grid) => grid.dots)).toEqual([0, 0])
    says(OWN)
    frame()
    expect(grids()).toEqual([IN_OWN, IN_OWN])
    stageView.flat = 1
    frame()
    expect(grids().filter((grid) => grid.drawn)).toEqual([IN_OWN])
    says({ gridStyle: 'lines' })
    frame()
    expect(grids().filter((grid) => grid.drawn)).toEqual([{ ...IN_OWN, minor: 0.5, dots: 0 }])
  })

  it('as scanlines both grids of the 3D view and the whiteboard of the flat view are the rows alone, in the ink and the strengths of the lines', () => {
    twoGrids()
    const usual = grids()
    expect(usual.map((grid) => grid.rows)).toEqual([0, 0])
    says({ gridStyle: 'scanlines' })
    frame()
    expect(grids()).toEqual(usual.map((grid) => ({ ...grid, rows: 1 })))
    says(AS_ROWS)
    frame()
    expect(grids()).toEqual([IN_ROWS, IN_ROWS])
    stageView.flat = 1
    frame()
    expect(grids().filter((grid) => grid.drawn)).toEqual([IN_ROWS])
    for (const [style, sign] of [['lines', { rows: 0 }], ['scanlines', {}], ['dots', { ...IN_OWN }], ['scanlines', {}], ['hatch', { rows: 0 }]] as const) {
      says({ gridStyle: style })
      frame()
      expect(grids().filter((grid) => grid.drawn), style).toEqual([{ ...IN_ROWS, ...sign }])
    }
  })

  it('a colour that does not read on the canvas, a style that is no word of the list and a drawing that says neither again are drawn as the usual grid', () => {
    twoGrids()
    const usual = grids()
    says({ gridColor: useDoc.getState().doc.settings.background, gridStyle: 'hatch' })
    frame()
    expect(grids()).toEqual(usual)
    says(OWN)
    says({ gridColor: undefined, gridStyle: undefined })
    frame()
    expect(grids()).toEqual(usual)
  })

  it('is drawn the same under the icon set Hand-drawn as under any other', () => {
    twoGrids()
    says(OWN)
    frame()
    const drawn = grids()
    says({ shapeTheme: 'hand-drawn' })
    frame()
    expect(grids()).toEqual(drawn)
    expect(drawn).toEqual([IN_OWN, IN_OWN])
  })

  it('is laid when the drawing says it and by no frame after', () => {
    twoGrids()
    says(OWN)
    frame()
    const materials: THREE.ShaderMaterial[] = []
    store.getState().scene.traverse((o: Object3D) => {
      const material = (o as THREE.Mesh).material
      if (material instanceof THREE.ShaderMaterial && 'uDots' in material.uniforms) materials.push(material)
    })
    for (const material of materials) {
      Object.assign(material.uniforms.uDots, { value: 7 })
      Object.assign(material.uniforms.uRows, { value: 9 })
    }
    frame()
    frame()
    expect(materials.map((material) => [material.uniforms.uDots.value, material.uniforms.uRows.value])).toEqual([[7, 9], [7, 9]])
  })

  it('is in no picture and no clip, and in no movie that plays with the interface hidden: as absent as the usual grid', () => {
    says(OWN)
    for (const flat of [0, 1]) {
      stageView.flat = flat
      frame()
      expect(grids().map((grid) => grid.drawn), `flat ${flat}`).toEqual([true])
      act(() => useUI.setState({ exporting: true }))
      frame()
      expect(grids().filter((grid) => grid.drawn), `a picture, flat ${flat}`).toEqual([])
      act(() => useUI.setState({ exporting: false }))
      driveByMovie(true)
      try {
        act(() => useUI.setState({ showUI: false }))
        frame()
        expect(grids(), `a movie, flat ${flat}`).toEqual([])
      } finally {
        act(() => useUI.setState({ showUI: true }))
        driveByMovie(false)
      }
    }
  })
})

describe('the picture that a drawing names for its canvas', () => {
  /** A made picture of 64 by 32 with its bytes inside the drawing, and one that claims a PNG over the bytes of a page ("<html>" by the numbers of its letters). */
  const WEAVE = entry('weave.png', factsOf(pngHead(64, 32)), { data: photoAddress(pngHead(64, 32)) })
  const NO_PICTURE = entry('claimed.png', { ...factsOf(Uint8Array.from([60, 104, 116, 109, 108, 62])), type: 'image/png' }, { data: photoAddress(Uint8Array.from([60, 104, 116, 109, 108, 62])) })

  /** The loader of textures is stood in for: it answers the picture of 64 by 32 that a browser would read. */
  beforeEach(() => {
    vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_address, loaded) => {
      const texture = new THREE.Texture()
      texture.image = { width: 64, height: 32 }
      queueMicrotask(() => loaded?.(texture as Texture<HTMLImageElement>))
      return texture as Texture<HTMLImageElement>
    })
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Draws frames until the count and the turn of a new picture have answered. */
  async function frames(count = 6): Promise<void> {
    for (let n = 0; n < count; n++) {
      await act(async () => {
        store.getState().advance(performance.now())
        await Promise.resolve()
      })
    }
  }

  /** The drawing names `file` for its canvas, with what else its settings say. */
  async function names(file: typeof WEAVE, more: Record<string, unknown> = {}): Promise<void> {
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, files: { f1: file }, settings: { ...s.doc.settings, backgroundPicture: 'f1', ...more } } })))
    await frames()
  }

  const meshes = (): Mesh[] => {
    const found: Mesh[] = []
    store.getState().scene.traverse((o: Object3D) => void ((o as Mesh).isMesh && found.push(o as Mesh)))
    return found
  }
  const picture = (): Mesh | undefined => meshes().find((mesh) => mesh.name === GROUND_PICTURE)
  const tiles = (): { repeat: number[]; offset: number[] } => {
    const map = ((picture() as Mesh).material as MeshBasicMaterial).map as Texture
    return { repeat: map.repeat.toArray(), offset: map.offset.toArray() }
  }
  /** The box of every sheet that shows. */
  const ground = (): Rect2 => useDoc.getState().doc.layers.reduce<Rect2 | null>((box, layer) => rectUnion(box, layerSheet(useDoc.getState().doc, layer.id)), null) as Rect2
  const said = () => useUI.getState().toasts.map((toast) => toast.message)

  it.each([
    ['the 3D view', 0],
    ['the flat view', 1],
  ])('in %s: the meshes of today where none is named, and one mesh more where one is: under the lowest sheet and the grid, drawn before both', async (_, flat) => {
    stageView.flat = flat
    await frames()
    const before = meshes().length
    expect(picture()).toBeUndefined()
    await names(WEAVE)
    expect(meshes()).toHaveLength(before + 1)
    const mesh = picture() as Mesh
    const box = ground()
    const lowest = Math.min(...useDoc.getState().doc.layers.map((layer) => layerElevation(useDoc.getState().doc, layer.id)))
    // Under the lowest sheet (half a unit under its layer) and under the grid (a third under it).
    expect(mesh.position.toArray()).toEqual([(box.minX + box.maxX) / 2, lowest - 0.8, (box.minZ + box.maxZ) / 2])
    expect(mesh.scale.toArray()).toEqual([box.maxX - box.minX, box.maxZ - box.minZ, 1])
    expect(mesh.renderOrder).toBeLessThan(SHEET_RENDER_ORDER)
    expect(mesh.renderOrder).toBeLessThan(GRID_RENDER_ORDER)
    expect(mesh.visible).toBe(true)
    // It takes no pointer, writes no depth and paints no colour of its own under the see-through parts of the picture.
    const material = mesh.material as MeshBasicMaterial
    expect(mesh.raycast).toBe(noRaycast)
    expect([material.transparent, material.depthWrite, material.color.getHexString()]).toEqual([true, false, 'ffffff'])
    expect([(material.map as Texture).wrapS, (material.map as Texture).wrapT]).toEqual([THREE.RepeatWrapping, THREE.RepeatWrapping])
  })

  it('repeats at the width that the file says, and at 40 where it says none: no word is written into the file', async () => {
    stageView.flat = 0
    await names(WEAVE, { backgroundPictureTile: 200 })
    const box = ground()
    // The picture is twice as wide as deep: a tile of 200 is 100 deep.
    expect(tiles().repeat).toEqual([(box.maxX - box.minX) / 200, (box.maxZ - box.minZ) / 100])
    await names(WEAVE, { backgroundPictureTile: undefined })
    expect(tiles().repeat).toEqual([(box.maxX - box.minX) / 40, (box.maxZ - box.minZ) / 20])
    expect(useDoc.getState().doc.settings.backgroundPictureTile).toBeUndefined()
  })

  it('stays with the sheets hidden, with the grid off, in a picture or a clip and while presenting', async () => {
    stageView.flat = 0
    await names(WEAVE, { showLayerPlanes: false, showGrid: false })
    expect(picture()?.visible).toBe(true)
    act(() => useUI.setState({ exporting: true, presenting: true }))
    await frames(2)
    expect(picture()?.visible).toBe(true)
  })

  it('a tile stays where it is when a shape far to the west makes the ground grow', async () => {
    stageView.flat = 0
    await names(WEAVE)
    const was = { box: ground(), tiles: tiles() }
    const layerId = useDoc.getState().doc.layers[0].id
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { far: { ...createNode({ kind: 'box', layerId }), id: 'far', position: { x: -5_013, y: 0, z: 7 } } } } })))
    await frames(2)
    const now = { box: ground(), tiles: tiles() }
    expect(now.box.minX).toBeLessThan(was.box.minX)
    /** Where the origin of the drawing lies in its tile, as a share of the tile. */
    const atOrigin = ({ box, tiles: { repeat, offset } }: typeof was) => {
      const u = offset[0] + (repeat[0] * (0 - box.minX)) / (box.maxX - box.minX)
      const v = offset[1] + (repeat[1] * (box.maxZ - 0)) / (box.maxZ - box.minZ)
      return [u, v].map((share) => Number((((share % 1) + 1) % 1).toFixed(4)) % 1)
    }
    expect(atOrigin(was)).toEqual([0, 0])
    expect(atOrigin(now)).toEqual([0, 0])
  })

  it('lies under the whole ground under a cut too: a cut closes no eye', async () => {
    stageView.flat = 0
    await names(WEAVE)
    const whole = picture()?.scale.toArray()
    act(() => useUI.setState({ layerCutId: useDoc.getState().doc.layers[0].id }))
    await frames(2)
    expect(picture()?.scale.toArray()).toEqual(whole)
  })

  it('a drawing that says the picture and a run of two colours draws what the picture alone draws', async () => {
    stageView.flat = 0
    await names(WEAVE)
    const alone = { meshes: meshes().length, tiles: tiles(), at: picture()?.position.toArray() }
    await names(WEAVE, { backgroundFrom: '#102030', backgroundTo: '#405060' })
    expect({ meshes: meshes().length, tiles: tiles(), at: picture()?.position.toArray() }).toEqual(alone)
    expect(store.getState().scene.background).toBeNull()
  })

  it('is hidden for as long as a picture of the stage over another background lasts, and back after it, whoever else hid it meanwhile', async () => {
    stageView.flat = 0
    await names(WEAVE)
    const first = hideGroundPicture()
    const second = hideGroundPicture()
    frame()
    expect(picture()?.visible).toBe(false)
    first()
    first()
    frame()
    expect(picture()?.visible).toBe(false)
    second()
    frame()
    expect(picture()?.visible).toBe(true)
  })

  it('is on its way from the moment the drawing names it until it is drawn, and never where a sentence says that it is left out', async () => {
    stageView.flat = 0
    const scene = () => store.getState().scene
    expect(groundPictureOnItsWay(scene())).toBe(false)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, files: { f1: WEAVE }, settings: { ...s.doc.settings, backgroundPicture: 'f1' } } })))
    expect(groundPictureOnItsWay(scene())).toBe(true)
    await frames()
    expect(picture()).toBeDefined()
    expect(groundPictureOnItsWay(scene())).toBe(false)
    await names(NO_PICTURE)
    expect(groundPictureOnItsWay(scene())).toBe(false)
  })

  it('is awaited by whoever keeps a picture of the stage from the commit in which the drawing names it until it is drawn, and never where it is left out', async () => {
    stageView.flat = 0
    const scene = () => store.getState().scene
    expect(picturesOnTheirWay(scene())).toBe(false)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, files: { f1: WEAVE }, settings: { ...s.doc.settings, backgroundPicture: 'f1' } } })))
    expect(picturesOnTheirWay(scene())).toBe(true)
    await frames()
    expect([picture() !== undefined, picturesOnTheirWay(scene())]).toEqual([true, false])
    await names(NO_PICTURE)
    expect(picturesOnTheirWay(scene())).toBe(false)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, files: {}, settings: { ...s.doc.settings, backgroundPicture: undefined } } })))
    expect(picturesOnTheirWay(scene())).toBe(false)
  })

  it('is one of the group of sheets: a picture of chosen shapes alone, which leaves that group out, leaves it out', async () => {
    stageView.flat = 0
    await names(WEAVE)
    const above: string[] = []
    picture()?.traverseAncestors((o) => void above.push(o.name))
    expect(above).toContain(SHEETS_GROUP)
  })

  it('an inner diagram has the same picture, counted from its own origin and as wide as its own ground', async () => {
    stageView.flat = 0
    act(() => useDoc.getState().setDocument(parseDocument(full()).doc))
    await names(WEAVE)
    const outer = picture()?.scale.toArray()
    act(() => void useDoc.getState().enterDiagram('n_a'))
    await frames()
    const mesh = picture() as Mesh
    const box = ground()
    expect(mesh.scale.toArray()).toEqual([box.maxX - box.minX, box.maxZ - box.minZ, 1])
    expect(mesh.scale.toArray()).not.toEqual(outer)
    const { repeat, offset } = tiles()
    const share = (count: number) => Number((((count % 1) + 1) % 1).toFixed(4)) % 1
    expect([share(offset[0] + (repeat[0] * (0 - box.minX)) / (box.maxX - box.minX)), share(offset[1] + (repeat[1] * box.maxZ) / (box.maxZ - box.minZ))]).toEqual([0, 0])
  })

  it('bytes that are no picture under the name of a PNG: no mesh, no texture, and one sentence however many frames are drawn', async () => {
    stageView.flat = 0
    await frames()
    const before = meshes().length
    await names(NO_PICTURE)
    await frames(12)
    expect(meshes()).toHaveLength(before)
    expect(THREE.TextureLoader.prototype.load).not.toHaveBeenCalled()
    expect(said()).toEqual([fileWords.canvasNotDrawn('claimed.png', 'no-picture')])
  })
})
