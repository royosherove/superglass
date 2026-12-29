import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import { layerElevation } from '../../../model/layers'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { diveFollowsCamera, ghostedLayerIds, layerPresence, layerStrengths, setDiveFollowsCamera, setDiveWay, setLayersLaid, unrevealedLayerIds } from '../../layerDive'
import type { DiveWay } from '../../layerDive'
import { cleanStart, driveDive, exportBegan, exportEnded, forgetDive } from './dive'
import type { DiveFrame } from './dive'
import type { RigCamera } from './RigCamera'

/** Three layers, 300 apart, with a drawing about 1000 wide on each. */
function stack(): ArchDocument {
  const doc = createDocument()
  doc.settings.layerSpacing = 300
  doc.layers[0].id = 'bottom'
  doc.groundLayerId = 'bottom'
  doc.layers.push(createLayer('Middle', 1, 'middle'), createLayer('Top', 2, 'top'))
  for (const layer of ['bottom', 'middle', 'top'])
    for (const x of [-500, 0, 500]) {
      const node = createNode({ id: `${layer}_${x}`, layerId: layer, x, z: 0 })
      doc.nodes[node.id] = node
    }
  return doc
}

const LAYERS = ['bottom', 'middle', 'top']
const AT_REST: DiveFrame = { dive: true, reveal: false, zoom: null, travelling: false }

type Place = DiveWay['stood'][number]
let camera: Place
let WHOLE: Place
let NEAR: Place
let NEARER: Place

const rig = {
  get active() {
    return { position: { y: camera.y }, fov: 35, aspect: 1.5 }
  },
  forward: (out: { set: (x: number, y: number, z: number) => unknown }) => out.set(0, camera.forwardY, 0),
  invalidate: vi.fn(),
} as unknown as RigCamera

/** Draws `frames` frames with the camera at `at`: as many as an easing takes, unless it is said. */
function stands(at: Place, frame: Partial<DiveFrame> = {}, frames = 60): number[] {
  camera = at
  for (let n = 0; n < frames; n += 1) driveDive(rig, { ...AT_REST, ...frame }, 1 / 30)
  return LAYERS.map((id) => layerPresence(id))
}

beforeEach(() => {
  useDoc.getState().setDocument(stack())
  const top = layerElevation(useDoc.getState().doc, 'top')
  WHOLE = { y: top + 4000, forwardY: -1 }
  NEAR = { y: top + 20, forwardY: -1 }
  NEARER = { y: top - 280, forwardY: -1 }
  setDiveFollowsCamera(false)
  forgetDive()
  stands(WHOLE)
})

afterEach(() => {
  exportEnded()
  setDiveWay(null)
  setLayersLaid(null)
  setDiveFollowsCamera(false)
})

describe('the fade in an export', () => {
  it('follows a camera that is taken to another height, to the end of the export, and leaves the fade of the stage', () => {
    exportBegan(rig)
    expect(stands(WHOLE)).toEqual([1, 1, 1])
    expect(diveFollowsCamera()).toBe(false)
    expect(stands(NEAR)[2]).toBeLessThan(0.1)
    stands(WHOLE)
    expect(diveFollowsCamera()).toBe(true)
    stands(NEAR)
    exportEnded()
    expect([diveFollowsCamera(), layerPresence('top')]).toEqual([false, 1])
  })

  it('stays as the stage has it where the camera only turns', () => {
    stands(NEAR, { zoom: 'in' })
    const faded = LAYERS.map((id) => layerPresence(id))
    expect(faded[2]).toBeLessThan(0.1)
    exportBegan(rig)
    expect(stands({ ...NEAR })).toEqual(faded)
    expect(diveFollowsCamera()).toBe(false)
  })
})

describe('the fade of the person after an export', () => {
  it('stays as they left it where the camera is put back to where it stood, and starts clean where it is sent on', () => {
    const faded = stands(NEAR, { zoom: 'in' })
    expect(faded[2]).toBeLessThan(0.1)
    exportBegan(rig)
    stands(WHOLE)
    exportEnded()
    cleanStart()
    expect(stands(NEAR)).toEqual(faded)
    exportBegan(rig)
    exportEnded()
    cleanStart()
    expect(stands(NEARER)).toEqual([1, 1, 1])
  })

  it('starts clean where the camera is sent to the same place later', () => {
    stands(NEAR, { zoom: 'in' })
    exportBegan(rig)
    exportEnded()
    stands(NEAR, {}, 1)
    cleanStart()
    expect(stands(NEAR)).toEqual([1, 1, 1])
  })

  /** A recording that ends in another diagram is shown, and the diagram `backTo` comes onto the stage as it is over. */
  function shownIntoAnother(backTo: string | null): void {
    const { doc } = useDoc.getState()
    const opened = (diagram: string | null) => useDoc.setState({ doc: { ...doc, openDiagramId: diagram ?? undefined } })
    exportBegan(rig)
    opened('inside')
    forgetDive()
    stands(WHOLE)
    opened(backTo)
    exportEnded()
    forgetDive()
    cleanStart()
  }

  it('stays as they left it too where the recording ended in another diagram and theirs is back', () => {
    const faded = stands(NEAR, { zoom: 'in' })
    const ghosts = ghostedLayerIds()
    expect(ghosts).toEqual(['middle', 'top'])
    shownIntoAnother(null)
    expect(useUI.getState().ghostLayerIds).toEqual(ghosts)
    expect(stands(NEAR, {}, 1)).toEqual(faded)
    expect(stands(NEAR)).toEqual(faded)
  })

  it('starts clean in a diagram that is not the one they left', () => {
    stands(NEAR, { zoom: 'in' })
    shownIntoAnother('elsewhere')
    expect(stands(NEAR)).toEqual([1, 1, 1])
  })
})

describe('the fade of a recording in which the view went out to a neighbour', () => {
  it('stays whole in every picture from the going out to the way home, as before it', () => {
    const stood = [WHOLE]
    exportBegan(rig)
    setDiveWay({ stood, upTo: 1, out: false })
    expect(stands(WHOLE)).toEqual([1, 1, 1])
    setDiveWay({ stood, upTo: 1, out: true })
    for (const at of [NEAR, NEARER, NEAR]) expect(stands(at, {}, 3)).toEqual([1, 1, 1])
    setDiveWay({ stood, upTo: 1, out: false })
    expect(stands(WHOLE)).toEqual([1, 1, 1])
    expect(diveFollowsCamera()).toBe(false)
  })

  it('stays as faint as it was where the camera of the recording had zoomed in before', () => {
    const stood = [WHOLE, NEAR]
    exportBegan(rig)
    setDiveWay({ stood, upTo: 2, out: false })
    const before = stands(NEAR)
    expect(before[2]).toBeLessThan(0.1)
    expect(before[0]).toBe(1)
    setDiveWay({ stood, upTo: 2, out: true })
    expect(stands(NEARER)).toEqual(before)
    expect(stands(WHOLE)).toEqual(before)
  })

  it('is the same at a moment that is pulled to as at one that is played to, from before it and from after it', () => {
    const stood = [WHOLE, NEAR]
    exportBegan(rig)
    // Pulled to from the press: no picture was drawn between.
    setDiveWay({ stood, upTo: 1, out: true })
    expect(stands(NEARER)).toEqual([1, 1, 1])
    // On to the end, where the camera has zoomed in, and back.
    setDiveWay({ stood, upTo: 2, out: false })
    expect(stands(NEAR)[2]).toBeLessThan(0.1)
    setDiveWay({ stood, upTo: 1, out: true })
    expect(stands(NEARER)).toEqual([1, 1, 1])
  })

  it('goes back to what the stage had, faint layers too, where the camera had not moved before the view went out', () => {
    const faded = stands(NEAR, { zoom: 'in' })
    exportBegan(rig)
    setDiveFollowsCamera(true)
    stands(WHOLE)
    setDiveWay({ stood: [NEAR], upTo: 1, out: true })
    expect(stands(NEARER)).toEqual(faded)
  })

  it('is nothing to the stage while nothing is exported: a zoom fades the layers as ever', () => {
    setDiveWay({ stood: [WHOLE], upTo: 1, out: true })
    expect(stands(NEAR, { zoom: 'in' })[2]).toBeLessThan(0.1)
  })
})

describe('the layers of a recording that says how strong each was', () => {
  const strong = (layer: string, fade: number, fadeTo = fade, shown = 1) => ({ layer, fade, fadeTo, shown, shownTo: shown })

  it('are so in the next picture wherever the camera stands, and those of the person are back at the end', () => {
    const faded = stands(NEAR, { zoom: 'in' })
    exportBegan(rig)
    setLayersLaid([strong('middle', 0.25)])
    for (const at of [NEAR, WHOLE, NEARER]) expect(stands(at, {}, 1)).toEqual([1, 0.25, 1])
    setLayersLaid([])
    expect(stands(NEAR, {}, 1)).toEqual([1, 1, 1])
    setLayersLaid(null)
    exportEnded()
    expect(LAYERS.map((id) => layerPresence(id))).toEqual(faded)
  })

  it('pass over a layer that the drawing does not hold', () => {
    exportBegan(rig)
    setLayersLaid([strong('never-drawn', 0, 0, 0), strong('__proto__', 0), strong('middle', 0.25)])
    expect(stands(NEAR, {}, 1)).toEqual([1, 0.25, 1])
    expect([ghostedLayerIds(), layerPresence('never-drawn')]).toEqual([['middle'], 1])
  })

  it('are a ghost and out of sight by what was noted, on the way back to whole until past the slack', () => {
    exportBegan(rig)
    setLayersLaid([strong('top', 0.5, 0), strong('middle', 0.5, 1), strong('bottom', 1, 1, 0)])
    stands(WHOLE, {}, 1)
    expect([ghostedLayerIds().toSorted(), unrevealedLayerIds()]).toEqual([['bottom', 'middle'], ['bottom']])
  })

  it('leave a clip that dives as it is once they are taken back, and are nothing to the stage while nothing is exported', () => {
    exportBegan(rig)
    const dive = [WHOLE, NEAR, NEARER].map((at) => stands(at, {}, 3))
    exportEnded()
    exportBegan(rig)
    setLayersLaid([strong('top', 0)])
    stands(NEAR)
    setLayersLaid(null)
    exportEnded()
    exportBegan(rig)
    expect([WHOLE, NEAR, NEARER].map((at) => stands(at, {}, 3))).toEqual(dive)
    exportEnded()
    setLayersLaid([strong('top', 0)])
    expect(stands(WHOLE)).toEqual([1, 1, 1])
  })
})

describe('how strong the layers stand, for a recording', () => {
  it('is not known until a drawing that came has been drawn, then names each layer that is not whole with where it eases to', () => {
    forgetDive()
    expect(layerStrengths()).toBeNull()
    stands(WHOLE, {}, 1)
    expect(layerStrengths()?.strengths).toEqual([])
    stands(NEAR, { zoom: 'in' }, 1)
    const { strengths } = layerStrengths()!
    const top = strengths.find(({ layer }) => layer === 'top')!
    expect([top.fade < 1, top.fadeTo < 0.1, top.shown, top.shownTo, strengths.some(({ layer }) => layer === 'bottom')]).toEqual([true, true, 1, 1, false])
  })
})
