import { OrthographicCamera } from 'three'
import { getRoutes } from '../../geometry/routing'
import { drawing, wire } from '../../model/testing/drawing'
import { createFlowMesh } from './dotMesh'
import type { FlowFigures } from './dotMesh'

/*
 * What the rows of the marks on the drawing stand on: a camera that looks straight down and the mesh with
 * everything handed in and every read counted. No WebGL: nothing is drawn, and the time is handed in.
 */

export const HEIGHT = 800

/** A camera that looks straight down; a pixel of the stage covers `1 / zoom` units of the drawing. */
export function cameraAbove(zoom: number): OrthographicCamera {
  const camera = new OrthographicCamera(-640, 640, HEIGHT / 2, -HEIGHT / 2, 1, 5000)
  camera.position.set(200, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(200, 0, 0)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}

/** "hub" between "feeds", which hands off to it, and "takes", which it hands off to; the mesh of its marks, and what the mesh read. */
export function stage() {
  const doc = drawing(['feeds', 'hub', 'takes'], [wire('in', 'feeds', 'hub'), wire('out', 'hub', 'takes')])
  const seen = { now: 1000, drawn: true, routes: getRoutes(doc), picture: 1, waits: '' }
  const read = { doc: 0, routes: 0, onStage: 0, picture: 0, clock: 0 }
  const dots = createFlowMesh({
    clock: () => (read.clock++, seen.now),
    drawn: () => seen.drawn,
    doc: () => (read.doc++, doc),
    routes: () => (read.routes++, seen.routes),
    onStage: () => (read.onStage++, () => true),
    wearsWait: (connector) => connector === seen.waits,
    picture: () => (read.picture++, seen.picture),
  })
  const flow = dots.mesh.userData.flow as FlowFigures
  return { doc, seen, read, dots, flow }
}
