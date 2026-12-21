import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { stackOf } from '../model/testing/storeyStack'
import { ISO_POLAR } from '../scene/stage/constants'
import { viewBasis } from '../scene/stage/math'
import { frameContent } from '../scene/stage/rig/framing'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { framedPoints, stagePoints, stillFit } from './capture'

const STAGE = { width: 1600, height: 900 }
const EAST = Math.PI / 2

/** A yard under two hundred wings of one storey, on the stage in the 3D view: a box on the yard and on three of the wings. */
function manyWings() {
  const wings = [...Array(200).keys()].map((at) => (at === 0 ? 'wing0' : `wing${at}+`))
  useDoc.getState().setDocument(
    stackOf(
      ['yard', ...wings],
      [
        ['yard', 60],
        ['wing0', 60],
        ['wing90', 60],
        ['wing199', 60],
      ],
    ),
  )
  useUI.setState({ viewMode: '3d' })
  return useDoc.getState().doc
}

/** The stage's camera seen from the east, looking down on the stack by 20 degrees. */
function fromTheEast() {
  const camera = new THREE.PerspectiveCamera(35, STAGE.width / STAGE.height, 1, 100000)
  const tilt = THREE.MathUtils.degToRad(20)
  camera.position.set(Math.cos(tilt), Math.sin(tilt), 0).multiplyScalar(5000).add(new THREE.Vector3(0, 120, 0))
  camera.lookAt(0, 120, 0)
  camera.updateMatrixWorld()
  return camera
}

describe('a drawing with two hundred layers on one storey', () => {
  afterEach(() => useDoc.getState().setDocument(createDocument()))

  it('is no speck in a fitted still: from the lowest to the highest its shapes take at least a seventh of the height of the picture', () => {
    const doc = manyWings()
    const camera = fromTheEast()
    const fit = stillFit(camera, STAGE, 0, stagePoints())!
    const heights = framedPoints(doc, false, new Set(), null).map((point) => point.clone().project(camera).y)
    expect(((Math.max(...heights) - Math.min(...heights)) / 2) * fit.zoom).toBeGreaterThanOrEqual(1 / 7)
  })

  it('is no speck on a fitted stage: its shapes take at least a seventh of the height of the stage', () => {
    const doc = manyWings()
    const { scale } = frameContent('all', EAST, ISO_POLAR, STAGE, { spatial: true, lens: false })!
    const { up } = viewBasis(EAST, ISO_POLAR)
    const heights = framedPoints(doc, false, new Set(), null).map((point) => point.dot(up))
    expect(((Math.max(...heights) - Math.min(...heights)) * scale) / STAGE.height).toBeGreaterThanOrEqual(1 / 7)
  })
})
