import { OrthographicCamera } from 'three'
import { getRoutes } from '../../geometry/routing'
import { drawing, wire } from '../../model/testing/drawing'
import type { ArchDocument } from '../../model/types'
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

/** The mesh of the marks of a drawing, and what the mesh read: its routes are handed in, and nothing is routed here. */
export function stageOf(doc: ArchDocument, routes: ReturnType<typeof getRoutes>) {
  const seen = { now: 1000, drawn: true, routes, picture: 1, waits: '' }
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

/** "hub" between "feeds", which hands off to it, and "takes", which it hands off to; the mesh of its marks, and what the mesh read. */
export function stage() {
  const doc = drawing(['feeds', 'hub', 'takes'], [wire('in', 'feeds', 'hub'), wire('out', 'hub', 'takes')])
  return stageOf(doc, getRoutes(doc))
}

/**
 * A drawing with its connectors behind a counter: `walks` counts every walk over all of them, and `read` every
 * connector that was asked for, in a walk or by its id.
 */
export function connectorsCounted(drawn: ArchDocument) {
  const count = { walks: 0, read: 0 }
  const edges = new Proxy(drawn.edges, {
    ownKeys: (all) => (count.walks++, Reflect.ownKeys(all)),
    get: (all, id, self) => (count.read++, Reflect.get(all, id, self)),
  })
  return { doc: { ...drawn, edges }, count }
}

const feeds = Array.from({ length: 6 }, (_, at) => `feeds${at}`)
const takes = Array.from({ length: 6 }, (_, at) => `takes${at}`)
const others = Array.from({ length: 500 }, (_, at) => `other${at}`)
const twelve = [...feeds.map((id) => wire(`in:${id}`, id, 'hub')), ...takes.map((id) => wire(`out:${id}`, 'hub', id))]

/**
 * "hub" with six shapes that hand off to it and six that it hands off to: twelve connectors that carry. Asked
 * for more `connectors`, the same twelve at the same places in a drawing of that many: the rest join 500 other
 * shapes, and none of them is at "hub".
 */
export function hubOfTwelve(connectors = twelve.length): ArchDocument {
  const rest = Array.from({ length: connectors - twelve.length }, (_, at) => wire(`other:${at}`, others[at % others.length], others[(at * 7 + 1 + Math.floor(at / others.length)) % others.length]))
  return drawing([...feeds, 'hub', ...takes, ...(rest.length > 0 ? others : [])], [...twelve, ...rest])
}
