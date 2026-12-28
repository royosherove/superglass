import { Box3, BoxGeometry, Color, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import type { BufferGeometry, Material, Object3D, WebGLRenderer } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { shapeThemesVersion } from '../../art/registry'
import { getRoutes } from '../../geometry/routing'
import { backgroundOf } from '../../model/backgroundOf'
import { hoverColor } from '../../model/colors'
import { diagramAsDocument, subDiagramsOf } from '../../model/diagrams'
import { dropHomeLoops, homeLoopsOf } from '../../model/homeLoop'
import { visibleEdges } from '../../model/layers'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { edgeLook } from '../edges/look'
import { segmentsOf } from '../interaction/view/lineSegments'
import { noRaycast } from '../nodes/constants'
import { stageIsAReaders } from '../readersStage'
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
    const colour = new Color(edgeLook(edge, backgroundOf(inside), AT_REST).line)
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

/** The model of a diagram: its shapes, sheets and base as the 3D export makes them, its connectors as lines, on a tray. It shows no loop. */
function assemble(inside: ArchDocument, { buildModel, GLB_SCALE }: Export): Model {
  // The export draws the connectors and the loops of what it is handed: a copy goes to it without either.
  const bare = { ...inside, edges: {} }
  dropHomeLoops(bare, homeLoopsOf(bare).map((loop) => loop.id))
  const built = buildModel(bare, { labels: false, sheetsOfOneSize: true })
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
  const tray = trayUnder(new Box3().setFromObject(group), backgroundOf(inside))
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

/**
 * What a model of that diagram shows of the drawing: the diagram's shapes, connectors, layers and own background,
 * the drawing's settings and the shape themes. A model is good for as long as each of them is the same: an edit of anything
 * else makes no model anew.
 */
function shownBy(doc: ArchDocument, diagramId: ID): readonly unknown[] {
  const diagram = subDiagramsOf(doc)[diagramId]
  return [diagram?.nodes, diagram?.edges, diagram?.layers, diagram?.groundLayerId, diagram?.background, doc.settings, shapeThemesVersion()]
}

/** Whoever asked for a model last, by the word that says whether they still wait for it. */
interface Asker {
  waits: () => boolean
}

const always = (): boolean => true

const sameThings = (one: readonly unknown[], other: readonly unknown[]): boolean => one.every((thing, at) => thing === other[at])

/** Makes the models and keeps the last ones for a next rest. */
export interface ModelMaker {
  /** Asks for the 3D export's code, once: it comes with the first shape that holds a diagram, never with the page. */
  ask: () => void
  /**
   * The model of that diagram of the drawing; null where it is unknown or empty, or where making a model has
   * failed. `holder` is the shape that the pointer rests on: where the stage has a question about the diagram
   * inside a shape (`shows`), it is asked of that shape before anything is made, and a no leaves no model.
   * `waits` says whether the rest that asks still stands: the question is told, and leaves no model once
   * nobody waits for it.
   */
  make: (doc: ArchDocument, diagramId: ID, holder?: ID, waits?: () => boolean) => Promise<Model | null>
  /** Whether that model is the kept one of that diagram and shows the drawing as it is now. */
  good: (model: Model, doc: ArchDocument, diagramId: ID) => boolean
  /** Whether making a model has failed: none is made from then on. On the stage of a reader a failure is that of its shape alone. */
  broken: () => boolean
  /** Says which drawing is on the stage and how often the graphics have come back: at another drawing, another open diagram or new graphics every kept model is freed. */
  shows: (doc: ArchDocument, graphics: number) => void
  /** Says which model is on the stage, or that none is: a model on the stage is freed only once it is off it. */
  stands: (model: Model | null) => void
  /** Frees every kept model; a model that is still being made is freed when it is done. */
  drop: () => void
}

/**
 * `load` brings the 3D export's code. `shows` is asked, where it is given, whether the stage would show the
 * diagram inside a shape: the stage of a reader makes no model of a diagram that it would not open
 * (../readersStage.ts). A kept model was asked about when it was made. The question is handed a word that
 * says whether its answer is still waited for: by the stage that asked, and by the rest that came last.
 */
export function createModelMaker(load: () => Promise<Export> = () => import('../../export/glb'), shows?: (doc: ArchDocument, holder: ID, waits: () => boolean) => Promise<boolean>): ModelMaker {
  let asked: Promise<Export> | null = null
  let broken = false
  /** The kept models by their diagram, the oldest first, each with what it shows of the drawing. */
  const kept = new Map<ID, { of: readonly unknown[]; model: Model }>()
  /** The models being made, by their diagram, each with the rest that asked for it last. */
  const making = new Map<ID, { of: readonly unknown[]; model: Promise<Model | null>; asker: Asker }>()
  /** What `shows` was told last. */
  let stage: string | null = null
  /** How often the kept models were dropped. */
  let drops = 0
  let standing: Model | null = null
  /** The models to free once they are off the stage. */
  const owed = new Set<Model>()

  const ask = (): Promise<Export> => (asked ??= load())

  const free = (model: Model): void => {
    if (model === standing) owed.add(model)
    else model.dispose()
  }

  const drop = (): void => {
    drops++
    for (const { model } of kept.values()) free(model)
    kept.clear()
    making.clear()
  }

  /** The oldest models go until the kept ones hold `MOST_SHAPES_KEPT` shapes; the newest always stays. */
  const keep = (diagramId: ID, of: readonly unknown[], model: Model): void => {
    kept.set(diagramId, { of, model })
    let shapes = [...kept.values()].reduce((sum, entry) => sum + entry.model.shapes, 0)
    for (const [id, entry] of kept) {
      if (shapes <= MOST_SHAPES_KEPT || id === diagramId) break
      free(entry.model)
      kept.delete(id)
      shapes -= entry.model.shapes
    }
  }

  const made = async (doc: ArchDocument, diagramId: ID, of: readonly unknown[], holder: ID | undefined, asker: Asker): Promise<Model | null> => {
    if (broken) return null
    const before = kept.get(diagramId)
    if (before) {
      kept.delete(diagramId)
      if (sameThings(before.of, of)) {
        kept.set(diagramId, before)
        return before.model
      }
      free(before.model)
    }
    const dropsBefore = drops
    // Asked before the document of the diagram is made and before any route of it: a question that fails is a no.
    const waitedFor = (): boolean => drops === dropsBefore && asker.waits()
    if (shows && holder !== undefined && !(await shows(doc, holder, waitedFor).catch(() => false))) return null
    if (drops !== dropsBefore) return null
    const inside = diagramAsDocument(doc, diagramId)
    if (!inside || Object.keys(inside.nodes).length === 0) return null
    try {
      const model = assemble(inside, await ask())
      // The kept models were dropped while the export's code came: this one is of a stage that has gone.
      if (drops !== dropsBefore) {
        model.dispose()
        return null
      }
      keep(diagramId, of, model)
      return model
    } catch (error) {
      // The page of a reader is somebody else's: nothing is written to its console, and the next shape gets its model.
      if (stageIsAReaders()) return null
      if (!broken) console.error('The small model of the diagram inside a shape could not be made.', error)
      broken = true
      return null
    }
  }

  return {
    ask: () => {
      // A failure is said where the model is asked for.
      if (!broken) ask().catch(() => {})
    },
    make(doc, diagramId, holder, waits = always) {
      const of = shownBy(doc, diagramId)
      // A second rest while the model is being made, on another shape of the same diagram, waits for that one,
      // and the question that is asked for it goes on for as long as the rest that came last stands.
      const now = making.get(diagramId)
      if (now && sameThings(now.of, of)) {
        now.asker.waits = waits
        return now.model
      }
      const asker = { waits }
      const model = made(doc, diagramId, of, holder, asker).finally(() => {
        if (making.get(diagramId)?.model === model) making.delete(diagramId)
      })
      making.set(diagramId, { of, model, asker })
      return model
    },
    good(model, doc, diagramId) {
      const entry = kept.get(diagramId)
      return entry?.model === model && sameThings(entry.of, shownBy(doc, diagramId))
    },
    broken: () => broken,
    shows(doc, graphics) {
      const now = JSON.stringify([doc.id, doc.openDiagramId ?? null, graphics])
      if (stage !== null && stage !== now) drop()
      stage = now
    },
    stands(model) {
      standing = model
      for (const waiting of owed) {
        if (waiting === model) continue
        owed.delete(waiting)
        waiting.dispose()
      }
    },
    drop,
  }
}
