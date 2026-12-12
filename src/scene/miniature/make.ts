import { Box3, BoxGeometry, Color, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import type { BufferGeometry, Material, Object3D, WebGLRenderer } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { getRoutes } from '../../geometry/routing'
import { hoverColor } from '../../model/colors'
import { diagramAsDocument } from '../../model/diagrams'
import { visibleEdges } from '../../model/layers'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { edgeLook } from '../edges/look'
import { segmentsOf } from '../interaction/view/lineSegments'
import { noRaycast } from '../nodes/constants'
import { LINE_PX, MOST_SHAPES_KEPT, RIM_OF_BASE, SEE_THROUGH_ORDER, SOLID_ORDER, TRAY_ORDER } from './measures'

/** The part of the 3D export that the model is made with. */
type Export = Pick<typeof import('../../export/glb'), 'buildModel' | 'GLB_SCALE'>

/** A small model of one diagram, in that diagram's own units, about the diagram's own origin. */
export interface Model {
  group: Group
  /** The corners of everything in it, the tray too, about its origin. */
  corners: Vec3[]
  /** How many shapes the diagram holds. */
  shapes: number
  /** Frees its geometries and materials. */
  dispose: () => void
}

const AT_REST = { selected: false, hovered: false }

/** The materials of a drawn thing, none for a group. */
const materialsOf = (object: Object3D): Material[] => [(object as Mesh).material ?? []].flat()

/** The connectors of the diagram as one set of plain lines along their routes, each in its own colour, as wide on the screen at every size. */
function linesOf(inside: ArchDocument): LineSegments2 | null {
  const routes = getRoutes(inside)
  const places: number[] = []
  const colours: number[] = []
  for (const edge of visibleEdges(inside)) {
    const route = routes.get(edge.id)
    if (!route) continue
    const segments = segmentsOf(route.samples.flatMap((point) => [point.x, point.y, point.z]), false)
    const colour = new Color(edgeLook(edge, inside.settings.background, AT_REST).line)
    for (const value of segments) places.push(value)
    for (let end = 0; end < segments.length / 3; end++) colours.push(colour.r, colour.g, colour.b)
  }
  if (places.length === 0) return null
  const geometry = new LineSegmentsGeometry().setPositions(places).setColors(colours)
  const lines = new LineSegments2(geometry, new LineMaterial({ linewidth: LINE_PX, vertexColors: true, transparent: true }))
  lines.renderOrder = SOLID_ORDER
  return lines
}

/** The tray under everything of the model, in the colour of the outline round a shape under the pointer. */
function trayUnder(box: Box3, background: string): Mesh {
  const size = box.getSize(new Vector3())
  const rim = RIM_OF_BASE * Math.max(size.x, size.z)
  const material = new MeshBasicMaterial({ color: hoverColor(background), toneMapped: false, transparent: true })
  const tray = new Mesh(new BoxGeometry(size.x + 2 * rim, rim, size.z + 2 * rim), material)
  tray.position.set((box.min.x + box.max.x) / 2, box.min.y - rim / 2, (box.min.z + box.max.z) / 2)
  tray.renderOrder = TRAY_ORDER
  // Everything of the stage is drawn by now: with the depth cleared here, nothing nearer the eye cuts the model.
  tray.onBeforeRender = (renderer: WebGLRenderer) => renderer.clearDepth()
  // It clears the depth for the rest of the model, so it is drawn whenever any of the model is.
  tray.frustumCulled = false
  return tray
}

/** The model of a diagram: its shapes, sheets and base as the 3D export makes them, its connectors as lines, on a tray. */
function assemble(inside: ArchDocument, { buildModel, GLB_SCALE }: Export): Model {
  const built = buildModel({ ...inside, edges: {} }, { labels: false })
  const group = new Group()
  // The export is in metres; the model is in the diagram's own units.
  const body = new Group()
  body.scale.setScalar(1 / GLB_SCALE)
  body.add(built.root)
  group.add(body)
  body.traverse((part) => {
    const materials = materialsOf(part)
    if (materials.length === 0) return
    part.renderOrder = materials.some((material) => material.transparent) ? SEE_THROUGH_ORDER : SOLID_ORDER
    // Only what is see-through is sorted after the stage: the solid parts are marked so too, and stay solid to the eye.
    for (const material of materials) material.transparent = true
  })
  const lines = linesOf(inside)
  if (lines) group.add(lines)
  const tray = trayUnder(new Box3().setFromObject(group), inside.settings.background)
  group.add(tray)
  group.traverse((part) => {
    part.raycast = noRaycast
  })
  const own: Array<BufferGeometry | Material> = [tray.geometry, ...materialsOf(tray), ...(lines ? [lines.geometry, lines.material] : [])]
  const box = new Box3().setFromObject(group)
  const corners = [box.min.x, box.max.x].flatMap((x) => [box.min.y, box.max.y].flatMap((y) => [box.min.z, box.max.z].map((z) => ({ x, y, z }))))
  return {
    group,
    corners,
    shapes: Object.keys(inside.nodes).length,
    dispose: () => {
      built.dispose()
      for (const resource of own) resource.dispose()
    },
  }
}

/** Makes the models and keeps the last ones for a next rest. */
export interface ModelMaker {
  /** Asks for the 3D export's code, once: it comes with the first shape that holds a diagram, never with the page. */
  ask: () => void
  /** The model of that diagram of the drawing; null where it is unknown or empty, or where making a model has failed. */
  make: (doc: ArchDocument, diagramId: ID) => Promise<Model | null>
  /** Frees every kept model. */
  drop: () => void
}

/** `load` brings the 3D export's code. */
export function createModelMaker(load: () => Promise<Export> = () => import('../../export/glb')): ModelMaker {
  let asked: Promise<Export> | null = null
  let broken = false
  /** The kept models by their diagram, the oldest first, each with the drawing it was made of. */
  const kept = new Map<ID, { doc: ArchDocument; model: Model }>()
  /** The models being made, by their diagram. */
  const making = new Map<ID, { doc: ArchDocument; model: Promise<Model | null> }>()

  const ask = (): Promise<Export> => (asked ??= load())

  /** The oldest models go until the kept ones hold `MOST_SHAPES_KEPT` shapes; the newest always stays. */
  const keep = (diagramId: ID, doc: ArchDocument, model: Model): void => {
    kept.set(diagramId, { doc, model })
    let shapes = [...kept.values()].reduce((sum, entry) => sum + entry.model.shapes, 0)
    for (const [id, entry] of kept) {
      if (shapes <= MOST_SHAPES_KEPT || id === diagramId) break
      entry.model.dispose()
      kept.delete(id)
      shapes -= entry.model.shapes
    }
  }

  const made = async (doc: ArchDocument, diagramId: ID): Promise<Model | null> => {
    if (broken) return null
    const before = kept.get(diagramId)
    if (before) {
      kept.delete(diagramId)
      // A drawing that changed since may show another diagram inside: its model is made anew.
      if (before.doc === doc) {
        kept.set(diagramId, before)
        return before.model
      }
      before.model.dispose()
    }
    const inside = diagramAsDocument(doc, diagramId)
    if (!inside || Object.keys(inside.nodes).length === 0) return null
    try {
      const model = assemble(inside, await ask())
      keep(diagramId, doc, model)
      return model
    } catch (error) {
      if (!broken) console.error('The small model of the diagram inside a shape could not be made.', error)
      broken = true
      return null
    }
  }

  return {
    ask: () => {
      // A failure is said where the model is asked for.
      ask().catch(() => {})
    },
    make(doc, diagramId) {
      // A second rest while the model is being made, on another shape of the same diagram, waits for that one.
      const now = making.get(diagramId)
      if (now?.doc === doc) return now.model
      const model = made(doc, diagramId).finally(() => {
        if (making.get(diagramId)?.model === model) making.delete(diagramId)
      })
      making.set(diagramId, { doc, model })
      return model
    },
    drop() {
      for (const { model } of kept.values()) model.dispose()
      kept.clear()
    },
  }
}
