import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { heightOfPicture } from '../api/heightOfPicture'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { FOV_DEG, ISO_AZIMUTH, ISO_POLAR } from '../scene/stage/constants'
import { viewToPose } from '../scene/stage/math'
import { frameContent } from '../scene/stage/rig/framing'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { containScale, stillFit } from './capture'

/** The height that fits a drawing (src/api/heightOfPicture.ts) held against the frame that a picture of that size is given. */

const STAGE = { width: 1600, height: 1000 }
const ANGLES = {
  iso: { azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
  top: { azimuth: 0, polar: 0 },
  front: { azimuth: 0, polar: Math.PI / 2 },
  side: { azimuth: Math.PI / 2, polar: Math.PI / 2 },
}

/** How large the drawing on the stage is drawn in a picture of that height, from that camera. */
function largeAt(name: keyof typeof ANGLES, height: number): number {
  const { azimuth, polar } = ANGLES[name]
  const framed = frameContent('all', azimuth, polar, STAGE, { spatial: true, lens: true })!
  const pose = viewToPose({ target: framed.target, azimuth, polar, scale: framed.scale, perspective: 1, flat: 0 }, 'perspective', STAGE.height)
  const camera = new THREE.PerspectiveCamera(FOV_DEG, STAGE.width / STAGE.height, 1, 100_000)
  if (polar === 0) camera.up.set(0, 0, -1)
  camera.position.set(...pose.position)
  camera.lookAt(...pose.target)
  camera.updateMatrixWorld()
  const squeeze = containScale(STAGE.width / STAGE.height, STAGE.width / height)
  camera.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(squeeze.x, squeeze.y, 1))
  return stillFit(camera, STAGE, 0, undefined, false, STAGE.width)!.zoom * squeeze.x
}

function onTheStage(id: string): ArchDocument {
  const own = loadSample(id)!
  useDoc.getState().setDocument({ ...own, settings: { ...own.settings, labelMode: 'billboard' } })
  useUI.setState({ viewMode: '3d', exporting: true, shownNodeIds: null })
  return useDoc.getState().doc
}

describe('the height of a 3D picture that fits its drawing', () => {
  afterEach(() => {
    useDoc.getState().setDocument(createDocument())
    useUI.setState({ exporting: false, shownNodeIds: null })
  })

  it.each(
    ['workflow-3d', 'ticket-to-pull-request', 'agentcore-on-aws', 'threats-by-trust', 'attack-tree', 'c4-in-layers', 'household-budget'].flatMap((id) => (Object.keys(ANGLES) as (keyof typeof ANGLES)[]).map((camera) => [id, camera] as const)),
  )('leaves no band in the picture of %s from %s: a higher one draws it no larger, a lower one smaller', (id, camera) => {
    const height = heightOfPicture(onTheStage(id), null, STAGE.width, { flat: false, camera })!
    const widest = largeAt(camera, 2 * height)
    expect(largeAt(camera, height * 1.05) / widest).toBeGreaterThan(0.999)
    // The least height is a fifth of the width, whatever is drawn.
    if (height > STAGE.width / 5) expect(largeAt(camera, height * 0.95) / widest).toBeLessThan(0.999)
  })
})
