import * as THREE from 'three'
import { getRoutes } from '../../geometry/routing'
import { diagramAsDocument, flattenToRoot } from '../../model/diagrams'
import type { Box3 } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, CameraPose, ID, Projection, StationId } from '../../model/types'
import { diveSteepness, fadeDistances, ghostNext } from '../layerDive'
import { boxCorners, fitBox, shapesBox, visibleElevations } from '../stage/bounds'
import { nameTabsOnStage } from '../stage/sheets/nameTabs'
import { ANGLE_EPSILON, FIT_PADDING, FULL_TAN, ISO_AZIMUTH, ISO_POLAR, MAX_POLAR, MIN_SCALE } from '../stage/constants'
import {
  clamp,
  distanceForScale,
  easeInOut,
  frameCorners,
  mixViews,
  nearestTurn,
  poseToView,
  scaleForDistance,
  viewBasis,
  viewProjector,
  viewToPose,
} from '../stage/math'
import type { Framing, Placement, View, Viewport } from '../stage/math'
import type { Beat, Cursor } from '../../factory/engine/types'
import { shapesHeld } from '../../factory/story/beatLights'

/**
 * The camera of a story (docs/design/ai-factory-story.md, 4.6): one pose for each step, planned for the whole
 * story at once, and the pose for any playhead between two steps. Pure: no React, no stores, no camera objects.
 * The live telling reads it (`src/ui/factory/story/telling.ts`).
 *
 * For a step, in this order:
 * 1. what must be in the picture: the box of its shapes with the names under them, and the routes it travels;
 * 2. from the angle given: Story never turns the view;
 * 3. how close: the box with `SHOT.spare` round it in the part of the stage above the caption's room, no
 *    closer than `SHOT.closest`, no further than the whole diagram;
 * 4. through the layers: closer, as far as the box keeps `SHOT.throughSpare`, until the layers above the step
 *    are ghosts. A pose never stops inside a fade: a layer above that the camera cannot pass is whole, and so
 *    is the step's own layer, unless the stage holds that one whole itself (`ShotOptions.fades`);
 * 5. stillness: a step that is already in the picture, with no new layer to pass, keeps the pose before.
 */

/** The camera for one step: where it stands, in which diagram, and whether it stayed where the step before left it. */
export interface Shot {
  pose: CameraPose
  /** The diagram the pose is in: '' the main one, else the station whose diagram it is. */
  scope: StationId
  /** The pose of the step before was kept: the step is already in the picture. */
  held: boolean
}

/** What the picture is drawn through. */
export interface Lens {
  /** The 3D view. False is the flat view: every pose looks straight down, north up, in parallel projection. */
  spatial: boolean
  projection: Projection
  /**
   * The stage, in CSS pixels. `SHOT.closest` and the caption's room count these pixels, so a picture larger
   * than a stage (2560 x 1440, 3840 x 2160) is planned for a stage of its shape (1920 x 1080, say) and drawn at
   * a pixel ratio: planned for its own pixels it reaches 160% before it has passed a layer.
   */
  viewport: { width: number; height: number }
}

/** The angle a story is seen from: the person's, when the camera began to follow. Story never turns the view. */
export interface ShotAngle {
  azimuth: number
  polar: number
}

export interface ShotOptions {
  /** Go closer to pass the layers above a step. Off while recording, in the flat view, and when layers do not fade. */
  through: boolean
  /**
   * How layers fade for this camera (the 3D view through the lens, with fading on and following the story's
   * camera). True: every layer by the fade's plain rule (ARCHITECTURE 4.9), so a pose stays far enough for the
   * layer of its own step to be whole. 'above': the stage holds the layers of a step whole itself (the highest
   * layer the step touches and those below it), so only the layers above it fade and a pose comes as close as
   * point 3 says. False: nothing fades. Left out: true wherever layers can fade, which is the safe side.
   */
  fades?: boolean | 'above'
  /**
   * The pixels the caption and the bars take along the bottom of this stage, measured from its bottom edge to
   * the top of the tallest caption. Left out: `SHOT.captionRoom`, which is what a picture with no bars needs.
   */
  captionRoom?: number
}

/** The numbers of 4.6. */
export const SHOT = {
  /** Room left round the box of a step, as a share of its size. */
  spare: 0.45,
  /** Pixels kept free along the bottom of the stage, for the caption and the bars; half of a short stage at the most. */
  captionRoom: 150,
  /** No closer than this: screen pixels a unit at the point looked at (160%). */
  closest: 1.6,
  /** Room left round the box when the camera goes closer to pass a layer. */
  throughSpare: 0.12,
  /** Room the box of a step needs inside the picture in hand for the camera to stay where it is. */
  stillSpare: 0.1,
  /** The share of a step's glide by which the camera has arrived. */
  arrive: 0.6,
} as const

/**
 * How far inside the distance at which a layer is a ghost the camera goes to pass it, and how far outside the
 * distance at which a layer starts to fade it stays to keep it solid, as a share of that distance: a pose does
 * not sit on the very edge of a fade (the stage's own fit keeps the same hair).
 */
const FADE_EDGE = 0.01
/** How far past the edge of the picture a corner may land and still count as in it, in pixels (as `viewHolds`). */
const FRAME_SLACK = 0.5
/** The smallest stage a pose is planned for, in pixels a side. */
const SMALLEST_STAGE = 8

/* ---------------------------------------------------------------- the diagram a beat is in */

const scopeDocuments = new WeakMap<ArchDocument, Map<StationId, ArchDocument | null>>()

/**
 * The diagram a scope names, as a document of its own: '' the main one, else the diagram inside the station,
 * walked from the root one shape at a time. Null when there is none. The same object for the same document and
 * scope, so its routes are worked out once.
 */
export function diagramOf(doc: ArchDocument, scope: StationId): ArchDocument | null {
  let known = scopeDocuments.get(doc)
  if (!known) {
    known = new Map()
    scopeDocuments.set(doc, known)
  }
  const found = known.get(scope)
  if (found !== undefined) return found
  const root = flattenToRoot(doc)
  let at: ArchDocument | null = root
  if (scope !== '') {
    for (const nodeId of scope.split('/')) {
      const inside: ID | undefined = at.nodes[nodeId]?.explodesTo
      at = inside ? diagramAsDocument(root, inside) : null
      if (!at) break
    }
  }
  known.set(scope, at)
  return at
}

/* ---------------------------------------------------------------- how the picture is drawn */

/** A lens and an angle as the framing maths wants them. */
interface Sight {
  azimuth: number
  polar: number
  /** tan(fov / 2) of the lens; null for a parallel projection. */
  tanHalf: number | null
  projection: Projection
  spatial: boolean
  viewport: Viewport
  /** Pixels kept free along the bottom of the stage: the caption's room. */
  room: number
}

function sightOf(angle: ShotAngle, lens: Lens, captionRoom?: number): Sight {
  const side = (n: number) => (Number.isFinite(n) && n >= SMALLEST_STAGE ? n : SMALLEST_STAGE)
  const viewport = { width: side(lens.viewport.width), height: side(lens.viewport.height) }
  // On a very short stage the step matters more than the bars: the room is never more than half of it.
  const asked = captionRoom !== undefined && Number.isFinite(captionRoom) ? captionRoom : SHOT.captionRoom
  const room = clamp(asked, 0, viewport.height / 2)
  // The flat view can only show a straight-down, north-up, parallel picture: anything else would leave it.
  if (!lens.spatial) return { azimuth: 0, polar: 0, tanHalf: null, projection: 'orthographic', spatial: false, viewport, room }
  const polar = clamp(Number.isFinite(angle.polar) ? angle.polar : ISO_POLAR, 0, MAX_POLAR)
  // Straight above, a pose has no heading to carry: north is up.
  const azimuth = polar < ANGLE_EPSILON ? 0 : Number.isFinite(angle.azimuth) ? angle.azimuth : ISO_AZIMUTH
  const lensed = lens.projection === 'perspective'
  return { azimuth, polar, tanHalf: lensed ? FULL_TAN : null, projection: lensed ? 'perspective' : 'orthographic', spatial: true, viewport, room }
}

function poseOf(framing: Framing, sight: Sight): CameraPose {
  const view: View = {
    target: framing.target,
    azimuth: sight.azimuth,
    polar: sight.polar,
    scale: framing.scale,
    perspective: sight.tanHalf === null ? 0 : 1,
    flat: sight.spatial ? 0 : 1,
  }
  return viewToPose(view, sight.projection, sight.viewport.height)
}

/**
 * Whether a set of corners lies inside the picture a placement draws: the outline they make on screen, with
 * `spare` of its own size added on every side, inside the stage, and the outline itself above the caption's room.
 */
function holds(placement: Placement, sight: Sight, corners: readonly THREE.Vector3[], spare: number): boolean {
  const project = viewProjector(placement, sight.viewport, sight.tanHalf)
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const corner of corners) {
    const at = project(corner)
    if (!at) return false
    left = Math.min(left, at.x)
    right = Math.max(right, at.x)
    top = Math.min(top, at.y)
    bottom = Math.max(bottom, at.y)
  }
  if (!Number.isFinite(left)) return false
  const across = Math.max(0, spare) * (right - left)
  const down = Math.max(0, spare) * (bottom - top)
  const { width, height } = sight.viewport
  return (
    left - across >= -FRAME_SLACK &&
    right + across <= width + FRAME_SLACK &&
    top - down >= -FRAME_SLACK &&
    bottom + down <= height + FRAME_SLACK &&
    bottom <= height - sight.room + FRAME_SLACK
  )
}

/** How many times the picture is moved up the stage to where it belongs: through a lens one move is not exact. */
const CENTRING_ROUNDS = 4

/**
 * The framing that holds a set of corners with `spare` round them and the caption's room free under them. As
 * `frameCorners` has it, the spare counts toward the room: the two are not added. Unlike it, the room is kept
 * at the bottom alone, so nothing of the stage is given away at the top: the corners are fitted to a stage just
 * low enough for the spare above them, themselves and the room to fit the real one (the same lens through a
 * lower window), held to the closest and the furthest zoom there is, and then moved up the stage: to the middle
 * of the part above the room, or as high as the spare above them allows.
 */
function frameAbove(corners: readonly THREE.Vector3[], sight: Sight, spare: number): Framing {
  const { width, height } = sight.viewport
  const padding = Math.max(0, spare)
  const fit = Math.min(height, ((height - sight.room) * (1 + 2 * padding)) / (1 + padding))
  const tanHalf = sight.tanHalf === null ? null : (sight.tanHalf * fit) / height
  const fitted = frameCorners(corners, sight.azimuth, sight.polar, { width, height: fit }, padding, tanHalf, 0)
  const scale = clamp(fitted.scale, MIN_SCALE, SHOT.closest)
  const target = fitted.target.clone()
  if (sight.room <= 0 || corners.length === 0) return { target, scale }
  const { up } = viewBasis(sight.azimuth, sight.polar)
  for (let round = 0; round < CENTRING_ROUNDS; round++) {
    const project = viewProjector({ target, azimuth: sight.azimuth, polar: sight.polar, scale }, sight.viewport, sight.tanHalf)
    let top = Infinity
    let bottom = -Infinity
    for (const corner of corners) {
      const at = project(corner)
      if (!at) return { target, scale }
      top = Math.min(top, at.y)
      bottom = Math.max(bottom, at.y)
    }
    const tall = bottom - top
    const middle = Math.max((height - sight.room) / 2, padding * tall + tall / 2)
    const low = (top + bottom) / 2 - middle
    if (Math.abs(low) < 0.25) break
    // Looking lower lifts the picture: the camera moves down its own screen, at the same distance.
    target.addScaledVector(up, -low / scale)
  }
  return { target, scale }
}

/* ---------------------------------------------------------------- what a step needs in the picture */

interface Subject {
  box: Box3
  corners: THREE.Vector3[]
  /** Where in the stack (bottom to top) the highest layer it touches is. */
  top: number
}

/** Whether a shape of a diagram is drawn: it is there, on a layer that is shown. The layers are read when it is first asked. */
export function drawnIn(doc: Pick<ArchDocument, 'nodes' | 'layers'>): (id: ID) => boolean {
  let shown: Set<ID> | undefined
  return (id) => {
    shown ??= new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
    const node = doc.nodes[id]
    return node !== undefined && shown.has(node.layerId)
  }
}

/**
 * What a set of shapes and connectors needs in the picture: the box of the shapes with the names under them and
 * the routes of the connectors. Only what is drawn counts: a shape on a hidden layer is not there to frame, and
 * neither is a connector with an end on one. Null when nothing of it is drawn.
 */
function subjectOf(doc: ArchDocument, nodes: Iterable<ID>, edges: Iterable<ID>, spatial: boolean): Subject | null {
  const stack = new Map<ID, number>()
  doc.layers.forEach((layer, index) => {
    if (layer.visible) stack.set(layer.id, index)
  })
  const drawn = drawnIn(doc)
  const ids = [...new Set(nodes)].filter(drawn)
  if (ids.length === 0) return null
  const box = shapesBox(doc, ids, spatial)
  const min = { ...box.min }
  const max = { ...box.max }
  const routes = getRoutes(doc)
  for (const id of new Set(edges)) {
    const edge = doc.edges[id]
    if (!edge || !drawn(edge.source.nodeId) || !drawn(edge.target.nodeId)) continue
    // The drawn path rounds these corners off, so it stays inside them.
    for (const point of routes.get(id)?.points ?? []) {
      min.x = Math.min(min.x, point.x)
      min.y = Math.min(min.y, point.y)
      min.z = Math.min(min.z, point.z)
      max.x = Math.max(max.x, point.x)
      max.y = Math.max(max.y, point.y)
      max.z = Math.max(max.z, point.z)
    }
  }
  let top = -1
  for (const id of ids) top = Math.max(top, stack.get(doc.nodes[id].layerId) ?? -1)
  const whole = { min, max }
  return { box: whole, corners: boxCorners(whole), top }
}

/* ---------------------------------------------------------------- layers that fade as the camera nears them */

interface Fades {
  /** For every layer that can fade: the distances along the line of sight at which it starts to and at which it is a ghost. */
  bands: Map<ID, { start: number; end: number }>
  /** How much of the line of sight goes down: the cosine of the tilt. */
  down: number
  /** The view is steep enough for a layer to turn to a ghost. Nearer level a layer fades only in part: it can be kept whole, never passed. */
  passes: boolean
}

/** The fade of a diagram's layers for a line of sight, or null when nothing fades: without a lens, in a stack with no spread, looking along the sheets. */
function fadesOf(doc: ArchDocument, sight: Sight): Fades | null {
  if (sight.tanHalf === null || doc.settings.layerSpacing <= 0) return null
  const down = Math.cos(sight.polar)
  // The dive's own rule: the nearer level the view, the less of a layer fades, little by little. Where none of it does, nothing is reckoned.
  const steep = down > 0 ? diveSteepness({ forwardY: -down }) : 0
  if (!(steep > 0)) return null
  const bands = fadeDistances(doc, { tanHalfFov: FULL_TAN, aspect: sight.viewport.width / sight.viewport.height })
  return bands.size > 0 ? { bands, down, passes: ghostNext(false, 1 - steep) } : null
}

/** How far the eye of a framing is from a layer's plane, along the line of sight (what `layerDive` measures a fade by). */
function sightDistance(doc: ArchDocument, fades: Fades, framing: Framing, viewport: Viewport, layerId: ID): number {
  return distanceForScale(framing.scale, viewport.height, FULL_TAN) + (framing.target.y - layerElevation(doc, layerId)) / fades.down
}

/** The diagram of one scope, seen through one lens: everything the framing of a step in it needs. */
interface Stage {
  doc: ArchDocument
  sight: Sight
  /** Null when layers do not fade for this camera. */
  fades: Fades | null
  /** The stage holds the layers of a step whole itself, whatever the distance: only the layers above a step fade. */
  kept: boolean
  /** Everything in the picture: the furthest a pose goes. */
  whole: Framing
}

/** Whether a layer is a ghost for a framing; `edge` moves the line inside the fade by that share. Never in a view too level to make one. */
function isGhost(stage: Stage, framing: Framing, layerId: ID, edge = 0): boolean {
  const band = stage.fades?.bands.get(layerId)
  if (!stage.fades || !band || !stage.fades.passes) return false
  return sightDistance(stage.doc, stage.fades, framing, stage.sight.viewport, layerId) <= band.end * (1 - edge)
}

/** Whether a layer is whole for a framing: not fading at all. A layer that never fades is. */
function isSolid(stage: Stage, framing: Framing, layerId: ID): boolean {
  const band = stage.fades?.bands.get(layerId)
  if (!stage.fades || !band) return true
  return sightDistance(stage.doc, stage.fades, framing, stage.sight.viewport, layerId) >= band.start
}

/** The visible layers above a place in the stack, the lowest first. */
function layersAbove(doc: ArchDocument, top: number): ID[] {
  return doc.layers.filter((layer, index) => index > top && layer.visible).map((layer) => layer.id)
}

/**
 * The layer the camera would pass next: the highest of the given layers (lowest first) that is not a ghost for
 * a framing. Layers turn to ghosts from the top down and start to fade in the same order, so when this one is
 * whole every layer under it is.
 */
function nextToPass(stage: Stage, framing: Framing, above: readonly ID[]): ID | undefined {
  for (let i = above.length - 1; i >= 0; i--) if (!isGhost(stage, framing, above[i])) return above[i]
  return undefined
}

/** No layer above stands half faded: each is a ghost or whole. */
function clearAbove(stage: Stage, framing: Framing, above: readonly ID[]): boolean {
  const next = nextToPass(stage, framing, above)
  return next === undefined || isSolid(stage, framing, next)
}

/** The framing, moved back along the line of sight until the given layers are solid. The picture only gets wider. */
function keepSolid(stage: Stage, framing: Framing, layers: readonly ID[]): Framing {
  const fades = stage.fades
  if (!fades) return framing
  const { viewport } = stage.sight
  let short = 0
  for (const id of layers) {
    const band = fades.bands.get(id)
    if (band) short = Math.max(short, band.start * (1 + FADE_EDGE) - sightDistance(stage.doc, fades, framing, viewport, id))
  }
  if (short <= 0) return framing
  const distance = distanceForScale(framing.scale, viewport.height, FULL_TAN) + short
  return { target: framing.target, scale: Math.max(MIN_SCALE, scaleForDistance(distance, viewport.height, FULL_TAN)) }
}

function stageOf(doc: ArchDocument, sight: Sight, fading: boolean | 'above'): Stage {
  const stage: Stage = { doc, sight, fades: fading ? fadesOf(doc, sight) : null, kept: fading === 'above', whole: { target: new THREE.Vector3(), scale: 1 } }
  // As the stage's own fit: the sheets, or the layers' names where they once stood, are part of the picture in the 3D view, and already keep the shapes inside their edges.
  const sheets = sight.spatial && nameTabsOnStage(doc) && visibleElevations(doc).length > 0
  const corners = boxCorners(fitBox(doc, undefined, sight.spatial, null, Math.cos(sight.azimuth) < 0))
  const fitted = frameAbove(corners, sight, sheets ? FIT_PADDING.sheets : FIT_PADDING.content)
  // "Everything" means every layer: the whole diagram is seen from outside the fade, unless the stage holds its layers whole.
  stage.whole = stage.kept ? fitted : keepSolid(stage, fitted, [...(stage.fades?.bands.keys() ?? [])])
  return stage
}

/** The pose for a subject by points 3 and 4 of 4.6. */
function frameSubject(stage: Stage, subject: Subject, through: boolean): Framing {
  const { sight, doc } = stage
  const at = (spare: number): Framing => frameAbove(subject.corners, sight, spare)
  let framing = at(SHOT.spare)
  const above = layersAbove(doc, subject.top)
  if (stage.fades) {
    // Layers turn to ghosts from the top down as the camera closes in, so a count says which.
    const passed = (to: Framing, edge = 0) => above.filter((id) => isGhost(stage, to, id, edge)).length
    if (through && stage.fades.passes && passed(framing) < above.length) {
      // As close as the box allows passes this many of them. Where that is no more than are passed already, the camera stays back.
      const most = passed(at(SHOT.throughSpare), FADE_EDGE)
      if (most > passed(framing)) {
        // The furthest pose that passes as many: no closer than the layers ask for.
        let near: number = SHOT.throughSpare
        let far: number = SHOT.spare
        for (let i = 0; i < 24; i++) {
          const between = (near + far) / 2
          if (passed(at(between), FADE_EDGE) >= most) near = between
          else far = between
        }
        framing = at(near)
      }
    }
    // A pose does not stop inside a fade. The layer above that the camera cannot pass stays whole, and with it
    // every layer below; with none in the way the step's own layer does, unless the stage holds that one whole.
    const next = nextToPass(stage, framing, above)
    if (next !== undefined) framing = keepSolid(stage, framing, [next])
    else if (!stage.kept) framing = keepSolid(stage, framing, [doc.layers[subject.top].id])
  }
  // No further than the whole diagram, which has the subject in it. Where the stage holds the layers of a step
  // whole, that picture is taken for every layer: for this step, from where the layers above it are whole too.
  const furthest = stage.kept ? keepSolid(stage, stage.whole, above) : stage.whole
  if (framing.scale < furthest.scale * (1 - 1e-9)) return { target: furthest.target.clone(), scale: furthest.scale }
  return framing
}

/**
 * Point 5: the subject lies inside the picture in hand with room to spare, on a layer that is whole there, no
 * layer above it stands half faded there, and no layer its own pose would pass is still in the way.
 */
function stays(stage: Stage, before: Framing, subject: Subject, own: Framing, through: boolean): boolean {
  const { sight, doc } = stage
  const placement: Placement = { target: before.target, azimuth: sight.azimuth, polar: sight.polar, scale: before.scale }
  if (!holds(placement, sight, subject.corners, SHOT.stillSpare)) return false
  if (!stage.fades) return true
  if (!stage.kept && !isSolid(stage, before, doc.layers[subject.top].id)) return false
  const above = layersAbove(doc, subject.top)
  if (!clearAbove(stage, before, above)) return false
  if (!through) return true
  return above.every((id) => !isGhost(stage, own, id) || isGhost(stage, before, id))
}

/** How the planner reckons with fading layers: not at all, by the plain rule (`fades`, or `through`, which is nothing without it), or above a step only. */
function reckonsFade(opts: Partial<ShotOptions> | undefined): boolean | 'above' {
  if (opts?.fades === 'above') return 'above'
  return opts?.through === true || opts?.fades !== false
}

/* ---------------------------------------------------------------- the plan */

/** Which shapes a camera keeps in the picture for a beat: the path of a film asks it here, of the planner. */
export { shapesHeld }

/**
 * One shot for each beat, in the order given: `shots[i]` is the camera of `beats[i]`. A beat is framed in the
 * diagram its `scope` names. One with no shapes to show (a caption with nothing moving, shapes that are gone or
 * hidden) keeps the pose its diagram was last seen from, or shows the whole diagram when it is the first there.
 * Stillness is judged against the pose a diagram was last seen from, so a story that comes back out of a shape
 * finds the picture it left. Plan the whole list of beats: `poseAt` looks a beat up by its `index`.
 */
export function planShots(doc: ArchDocument, beats: readonly Beat[], angle: ShotAngle, lens: Lens, opts: ShotOptions): Shot[] {
  const sight = sightOf(angle, lens, opts.captionRoom)
  const through = opts.through === true
  const stages = new Map<StationId, Stage | null>()
  const stageFor = (scope: StationId): Stage | null => {
    let stage = stages.get(scope)
    if (stage === undefined) {
      const diagram = diagramOf(doc, scope)
      stage = diagram ? stageOf(diagram, sight, reckonsFade(opts)) : null
      stages.set(scope, stage)
    }
    return stage
  }
  /** The pose each diagram was last seen from. */
  const last = new Map<StationId, { framing: Framing; pose: CameraPose }>()
  const shots: Shot[] = []
  for (const beat of beats) {
    const stage = stageFor(beat.scope)
    const before = last.get(beat.scope)
    const subject = stage ? subjectOf(stage.doc, shapesHeld(beat, drawnIn(stage.doc)), beat.edges, sight.spatial) : null
    if (!stage || !subject) {
      if (before) {
        shots.push({ pose: before.pose, scope: beat.scope, held: true })
        continue
      }
      // Nothing to frame and nothing seen yet: everything, in the diagram that is there.
      const shown = stage ?? stageFor('')
      const framing = shown ? shown.whole : { target: new THREE.Vector3(), scale: 1 }
      const pose = poseOf(framing, sight)
      if (stage) last.set(beat.scope, { framing, pose })
      shots.push({ pose, scope: beat.scope, held: false })
      continue
    }
    const own = frameSubject(stage, subject, through)
    if (before && stays(stage, before.framing, subject, own, through)) {
      shots.push({ pose: before.pose, scope: beat.scope, held: true })
      continue
    }
    const pose = poseOf(own, sight)
    last.set(beat.scope, { framing: own, pose })
    shots.push({ pose, scope: beat.scope, held: false })
  }
  return shots
}

/**
 * The route (point 7): everything told up to beat `upTo` (included) that lies in the diagram `scope`, in one
 * picture. Null when nothing of it is there. Its layers stay whole; it does not go through any.
 */
export function routeShot(
  doc: ArchDocument,
  beats: readonly Beat[],
  upTo: number,
  scope: StationId,
  angle: ShotAngle,
  lens: Lens,
  opts?: Pick<ShotOptions, 'fades' | 'captionRoom'>,
): Shot | null {
  const diagram = diagramOf(doc, scope)
  if (!diagram) return null
  const sight = sightOf(angle, lens, opts?.captionRoom)
  const nodes: ID[] = []
  const edges: ID[] = []
  const drawn = drawnIn(diagram)
  for (const beat of beats) {
    if (beat.index > upTo) break
    if (beat.scope !== scope) continue
    nodes.push(...shapesHeld(beat, drawn))
    edges.push(...beat.edges)
  }
  const subject = subjectOf(diagram, nodes, edges, sight.spatial)
  if (!subject) return null
  const stage = stageOf(diagram, sight, reckonsFade(opts))
  return { pose: poseOf(frameSubject(stage, subject, false), sight), scope, held: false }
}

/** Everything in the diagram `scope`, in one picture: the furthest any shot goes. Null when the scope names no diagram. */
export function wholeShot(doc: ArchDocument, scope: StationId, angle: ShotAngle, lens: Lens, opts?: Pick<ShotOptions, 'fades' | 'captionRoom'>): Shot | null {
  const diagram = diagramOf(doc, scope)
  if (!diagram) return null
  const sight = sightOf(angle, lens, opts?.captionRoom)
  return { pose: poseOf(stageOf(diagram, sight, reckonsFade(opts)).whole, sight), scope, held: false }
}

/* ---------------------------------------------------------------- between two steps */

/** A pose as a view, with the stage height that turns the view back into the same pose. Nothing is clamped. */
function readPose(pose: CameraPose): { view: View; height: number } {
  const target = new THREE.Vector3(...pose.target)
  const offset = new THREE.Vector3(...pose.position).sub(target)
  const distance = Math.max(offset.length(), 1e-6)
  const polar = Math.acos(clamp(offset.y / distance, -1, 1))
  const azimuth = Math.hypot(offset.x, offset.z) < distance * 1e-6 ? 0 : Math.atan2(offset.x, offset.z)
  const parallel = pose.projection === 'orthographic' && pose.zoom > 0
  // A parallel pose says its scale and stands where the lens would show the same: that gives the height it was made for.
  const height = parallel ? distance * 2 * pose.zoom * FULL_TAN : 1000
  const scale = parallel ? pose.zoom : scaleForDistance(distance, height, FULL_TAN)
  return { view: { target, azimuth, polar, scale, perspective: parallel ? 0 : 1, flat: 0 }, height }
}

function samePose(a: CameraPose, b: CameraPose): boolean {
  return (
    a === b ||
    (a.projection === b.projection &&
      a.zoom === b.zoom &&
      a.position.every((n, i) => n === b.position[i]) &&
      a.target.every((n, i) => n === b.target[i]))
  )
}

/**
 * The pose for a playhead part-way through a beat: between the shot before and the beat's own, target and angles
 * blended in a line and the zoom geometrically (`mixViews`), eased, and arrived by `SHOT.arrive` of the glide, so
 * the camera is there before the work is. Going into or out of a diagram inside a shape is a cut: the beat's own
 * pose from the start. Null for a moment (a time cursor), and for a beat with no shot.
 */
export function poseAt(shots: readonly Shot[], cursor: Cursor): CameraPose | null {
  if (cursor.at !== 'beat') return null
  const index = cursor.beat.index
  const shot = shots[index]
  if (!shot) return null
  const before = index > 0 ? shots[index - 1] : undefined
  if (!before || before.scope !== shot.scope || before.pose.projection !== shot.pose.projection || samePose(before.pose, shot.pose)) return shot.pose
  const progress = Number.isFinite(cursor.progress) ? cursor.progress : 1
  const t = easeInOut(clamp(progress / SHOT.arrive, 0, 1))
  if (t <= 0) return before.pose
  if (t >= 1) return shot.pose
  const from = readPose(before.pose)
  const to = readPose(shot.pose)
  to.view.azimuth = nearestTurn(from.view.azimuth, to.view.azimuth)
  return viewToPose(mixViews(from.view, to.view, t), shot.pose.projection, to.height)
}

/**
 * Whether a box lies inside the picture of a pose: the outline it makes on the stage, with `spare` of its own
 * size free on every side, and the outline itself clear of the caption's room along the bottom
 * (`SHOT.captionRoom`, or the room the shots were planned with).
 */
export function takesIn(pose: CameraPose, lens: Lens, box: Box3, spare: number, captionRoom?: number): boolean {
  // The flat view draws every pose straight down and parallel; the 3D view draws a pose through its own projection.
  const drawn: Lens = { ...lens, projection: pose.projection === 'perspective' ? 'perspective' : 'orthographic' }
  const stage = sightOf({ azimuth: 0, polar: 0 }, drawn).viewport
  // Read as the stage reads a pose it is given.
  const placed = poseToView(pose, stage.height)
  const sight = sightOf(placed, drawn, captionRoom)
  return holds({ target: placed.target, azimuth: sight.azimuth, polar: sight.polar, scale: placed.scale }, sight, boxCorners(box), spare)
}
