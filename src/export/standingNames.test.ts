import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cornersOfBoard, nameBoards } from '../api/pictureNames'
import { applyOps } from '../api/ops'
import { FIT_MARGIN } from '../geometry/fitMargin'
import { sankeyLaid } from '../geometry/sankeyLaid'
import { createDocument } from '../model/defaults'
import { documentAsDrawn } from '../model/linkedDiagram'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { signSide } from '../scene/cornerMarks/zoneSignRules'
import { nodeLabelFrame } from '../scene/overlay/labelFrame'
import { FOV_DEG } from '../scene/stage/constants'
import { keepLayerNames } from '../scene/stage/sheets/nameTabs'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { stillFit } from './capture'

/** The names of shapes that stand up in a 3D picture: where they are reckoned, and that the frame of the picture holds them. */

/** A low picture, which the names over a row of shapes reach out of first. */
const STAGE = { width: 1600, height: 300 }

/** A camera of the stage from so many degrees round and over the ground. */
function cameraFrom(round: number, over: number, at = new THREE.Vector3(600, 0, 200)): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(FOV_DEG, STAGE.width / STAGE.height, 1, 1_000_000)
  const [turn, up] = [round, over].map(THREE.MathUtils.degToRad)
  camera.position.set(Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)).multiplyScalar(6000).add(at)
  // Straight above no side is ahead: the picture stands as from the front.
  if (over === 90) camera.up.set(0, 0, -1)
  camera.lookAt(at)
  camera.updateMatrixWorld()
  return camera
}

/** Three shapes of a bakery in a row on one layer; the first two have names of several lines. */
function bakery(labelMode: 'flat' | 'billboard'): ArchDocument {
  return applyOps(createDocument('Bakery'), [
    ...['The shelf on which the loaves of the morning cool down', 'The large oven that bakes the rye bread', 'Mixer'].map((label, at) => ({ op: 'addShape' as const, id: `s${at}`, label, position: { x: at * 600, z: 0 } })),
    { op: 'setSettings', labelMode, showLayerPlanes: false },
  ]).doc
}

describe('the names that stand up in a 3D picture', () => {
  beforeEach(() => keepLayerNames(false))

  afterEach(() => {
    keepLayerNames(true)
    useDoc.getState().setDocument(createDocument())
    useUI.setState({ viewMode: '3d', shownNodeIds: null })
  })

  it.each([true, false])('stand where the scene stands them in every example, from a low camera: %s', (low) => {
    for (const { id } of SAMPLES) {
      const sample = loadSample(id)!
      const doc = documentAsDrawn(low ? sample : { ...sample, settings: { ...sample.settings, labelMode: 'billboard' } }, null)
      const boards = new Map(nameBoards(doc, low, signSide).map((board) => [board.id, board]))
      for (const node of Object.values(doc.nodes)) {
        if (!doc.layers.find((layer) => layer.id === node.layerId)?.visible || node.label.trim() === '' || sankeyLaid(doc, node.id)) continue
        const frame = nodeLabelFrame(doc, node, { in3d: true, low })
        const board = boards.get(node.id)
        expect(board !== undefined, `${id} ${node.id}`).toBe(frame.right === null)
        // A tag begins under its words, by the room that it gives them and its rim.
        if (board) expect(Math.abs(board.foot.y - frame.anchor.y), `${id} ${node.id} ${node.kind}`).toBeLessThan(frame.backed ? frame.padY + 2 : 0.01)
        if (board) expect(Math.hypot(board.foot.x - frame.anchor.x, board.foot.z - frame.anchor.z), `${id} ${node.id} ${node.kind}`).toBeLessThan(1)
      }
    }
  })

  it.each<[string, 'flat' | 'billboard', number, number]>([
    ['the front', 'flat', 0, 0],
    ['the side', 'flat', 90, 0],
    ['a low corner', 'flat', 35, 15],
    ['the usual corner, with names that face the camera', 'billboard', 35, 35],
    ['straight above, with names that face the camera', 'billboard', 0, 90],
  ])('are whole inside the margin of a fitted picture from %s', (_, labelMode, round, over) => {
    const doc = bakery(labelMode)
    useDoc.getState().setDocument(doc)
    useUI.setState({ viewMode: '3d' })
    const camera = cameraFrom(round, over)
    const fit = stillFit(camera, STAGE)!
    const axes = { right: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion) }
    const reach = nameBoards(doc, over < 20).flatMap((board) => cornersOfBoard(board, axes)).map(({ x, y, z }) => {
      const at = new THREE.Vector3(x, y, z).project(camera)
      return Math.max(Math.abs(at.x * fit.zoom + fit.x), Math.abs(at.y * fit.zoom + fit.y))
    })
    expect(reach).toHaveLength(12)
    expect(Math.max(...reach)).toBeLessThanOrEqual(1 - FIT_MARGIN + 1e-9)
  })

  it('leave a picture as it was where they lie, and where the view is flat', () => {
    const camera = cameraFrom(35, 35)
    const [lying, standing] = (['flat', 'billboard'] as const).map((labelMode) => {
      useDoc.getState().setDocument(bakery(labelMode))
      return (['3d', '2d'] as const).map((viewMode) => {
        useUI.setState({ viewMode })
        return stillFit(camera, STAGE)
      })
    })
    expect(lying[0]).not.toEqual(standing[0])
    expect(lying[0]).toEqual(lying[1])
    expect(lying[1]).toEqual(standing[1])
  })

  it('of shapes that are out of sight are not counted', () => {
    useDoc.getState().setDocument(bakery('flat'))
    const camera = cameraFrom(0, 0)
    useUI.setState({ shownNodeIds: ['s2'] })
    const short = stillFit(camera, STAGE, 0, [new THREE.Vector3(0, 0, 0), new THREE.Vector3(600, 10, 0)])!
    useUI.setState({ shownNodeIds: null })
    const whole = stillFit(camera, STAGE, 0, [new THREE.Vector3(0, 0, 0), new THREE.Vector3(600, 10, 0)])!
    // The middle of what is framed lies higher where the tall names count.
    expect(-whole.y / whole.zoom).toBeGreaterThan(-short.y / short.zoom)
  })
})
