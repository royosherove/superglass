import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { cameraIn3d, fittedScale, onStage, poseOfCamera } from '../api/fittedScale'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { FOV_DEG, ISO_AZIMUTH, ISO_POLAR } from '../scene/stage/constants'
import { viewToPose } from '../scene/stage/math'
import { frameContent } from '../scene/stage/rig/framing'
import { keepLayerNames } from '../scene/stage/sheets/nameTabs'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { containScale, stillFit } from './capture'

/**
 * How large a picture of the whole diagram in 3D draws it: what is reckoned without a window (src/api/fittedScale.ts)
 * held against what the camera of the stage and the fit of a still make of the same drawing. The bakery is made up.
 */

const STAGE = { width: 1600, height: 1000 }
const SHORT = ['Customer channels', 'Bakery kitchen', 'Suppliers']
const LONG = ['Customer channels of every branch in the town', 'Bakery kitchen with its ovens and cold rooms', 'Suppliers of flour, butter and packaging']

interface Case {
  names?: readonly string[]
  settings?: Omit<Extract<Op, { op: 'setSettings' }>, 'op'>
  layerNames?: boolean
  picture?: { width: number; height: number }
  /** How many shapes stand on each layer. */
  shapes?: number
  /** How near the two are, as a part of the whole. */
  within?: number
}

function bakery({ names = SHORT, settings = {}, shapes = 5 }: Case): ArchDocument {
  return applyOps(createDocument('Bakery'), [
    { op: 'updateLayer', layer: 'Layer 1', name: names[0] },
    ...names.slice(1).map((name): Op => ({ op: 'addLayer', name })),
    ...names.flatMap((layer, l) => Array.from({ length: shapes }, (_, i): Op => ({ op: 'addShape', id: `s${l}-${i}`, label: `Table ${i}`, layer, position: { x: i * 420, z: (i % 2) * 260 } }))),
    { op: 'setSettings', ...settings },
  ]).doc
}

/** Where the stage's own camera stands on this drawing, and what it looks at. */
function standsAt(doc: ArchDocument, { azimuth, polar } = { azimuth: ISO_AZIMUTH, polar: ISO_POLAR }) {
  useDoc.getState().setDocument(doc)
  useUI.setState({ viewMode: '3d', exporting: true, shownNodeIds: null })
  const framed = frameContent('all', azimuth, polar, STAGE, { spatial: true, lens: true })!
  return viewToPose({ target: framed.target, azimuth, polar, scale: framed.scale, perspective: 1, flat: 0 }, 'perspective', STAGE.height)
}

/** How many pixels of the picture one unit takes at a place, as the stage's camera and the fit of a still draw it. */
function drawnAt(doc: ArchDocument, picture: { width: number; height: number }, at: { x: number; y: number; z: number }, angles?: { azimuth: number; polar: number }): number {
  const pose = standsAt(doc, angles)
  const camera = new THREE.PerspectiveCamera(FOV_DEG, STAGE.width / STAGE.height, 1, 100_000)
  camera.position.set(...pose.position)
  camera.lookAt(...pose.target)
  camera.updateMatrixWorld()
  const squeeze = containScale(STAGE.width / STAGE.height, picture.width / picture.height)
  camera.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(squeeze.x, squeeze.y, 1))
  const fit = stillFit(camera, STAGE, 0, undefined, false, picture.width)!
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
  const [from, to] = [new THREE.Vector3(at.x, at.y, at.z), new THREE.Vector3(at.x, at.y, at.z).add(right)].map((point) => point.project(camera).x)
  return ((to - from) / 2) * picture.width * fit.zoom
}

describe('how large a picture of the whole diagram in 3D draws it', () => {
  afterEach(() => {
    keepLayerNames(true)
    useDoc.getState().setDocument(createDocument())
    useUI.setState({ exporting: false, shownNodeIds: null })
  })

  it.each<[string, Case]>([
    ['the usual names', {}],
    ['larger names', { settings: { layerFontSize: 28 } }],
    ['very large names', { settings: { layerFontSize: 60 } }],
    ['long names', { names: LONG }],
    ['very large long names', { names: LONG, settings: { layerFontSize: 60 } }],
    ['the sheets hidden', { settings: { showLayerPlanes: false } }],
    ['no names of layers', { layerNames: false }],
    // With the shapes alone in the picture the stage's camera stands further off than the one that is reckoned: what is near is drawn a little larger.
    ['no names and the sheets hidden', { layerNames: false, settings: { showLayerPlanes: false }, within: 0.1 }],
    ['a wide low picture', { names: LONG, settings: { layerFontSize: 28 }, picture: { width: 3200, height: 1000 } }],
    ['a picture twice as large', { picture: { width: 3200, height: 2000 } }],
    ['a small drawing', { shapes: 2 }],
    ['a wide drawing with larger names', { shapes: 14, settings: { layerFontSize: 28 } }],
  ])('is reckoned as it is drawn: %s', (_, one) => {
    const doc = bakery(one)
    const { layerNames = true, picture = STAGE, within = 0.03 } = one
    keepLayerNames(layerNames)
    const scale = fittedScale(doc, { ...picture, stage: STAGE, layerNames })!
    for (const id of ['s0-0', 's1-1', `s2-${(one.shapes ?? 5) - 1}`]) {
      const { x, z } = doc.nodes[id].position
      const ratio = scale({ x, y: 0, z }) / drawnAt(doc, picture, { x, y: 0, z })
      expect(Math.abs(ratio - 1), `${id}: ${ratio}`).toBeLessThan(within)
    }
  })

  it.each<[string, Case]>([
    ['a drawing as deep as it is wide', { shapes: 2 }],
    ['a wide one, whose middle is not the middle of its picture', { shapes: 14 }],
    ['one that is taken back for the names of its layers', { names: LONG, shapes: 9 }],
    ['one with larger names of layers', { settings: { layerFontSize: 28 } }],
    ['one whose names face the camera', { settings: { labelMode: 'billboard' } }],
  ])('is looked at by the camera of the stage: %s', (_, one) => {
    const doc = bakery(one)
    const [own, stage] = [cameraIn3d(doc, onStage(doc), STAGE)!, standsAt(doc)]
    const far = Math.hypot(...stage.position.map((at, axis) => at - stage.target[axis]))
    for (const place of ['position', 'target'] as const) own[place].forEach((at, axis) => expect(Math.abs(at - stage[place][axis]) / far, `${place} ${axis}`).toBeLessThan(0.002))
  })

  it.each<[string, { azimuth: number; polar: number }]>([
    ['top', { azimuth: 0, polar: 0 }],
    ['front', { azimuth: 0, polar: Math.PI / 2 }],
    ['side', { azimuth: Math.PI / 2, polar: Math.PI / 2 }],
    ['iso', { azimuth: ISO_AZIMUTH, polar: ISO_POLAR }],
  ])('is reckoned from the camera that was asked as it is drawn: %s', (name, angles) => {
    const doc = bakery({})
    keepLayerNames(true)
    const reckoned = fittedScale(doc, { ...STAGE, stage: STAGE, layerNames: true }, poseOfCamera(doc, name, undefined, STAGE)!)!
    for (const id of ['s0-0', 's1-1', 's2-4']) {
      const { x, z } = doc.nodes[id].position
      const ratio = reckoned({ x, y: 0, z }) / drawnAt(doc, STAGE, { x, y: 0, z }, angles)
      expect(Math.abs(ratio - 1), `${id}: ${ratio}`).toBeLessThan(0.05)
    }
  })

  it('is the usual view also where the diagram opens with a view of its own', () => {
    const doc = bakery({})
    const opened = applyOps(doc, [{ op: 'saveView', name: 'From the street', position: [4000, 2600, 600], target: [800, 200, 100], start: true }]).doc
    const [usual, other] = [doc, opened].map((one) => fittedScale(one, { ...STAGE, stage: STAGE, layerNames: true })!({ x: 0, y: 0, z: 0 }))
    expect(other).toBe(usual)
  })
})
