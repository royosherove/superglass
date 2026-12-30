import { create } from 'zustand'
import { goingSelected } from '../commands/selectedByGoing'
import { canEnter, diagramDepth, flattenToRoot, subDiagramsOf, trailOf } from '../model/diagrams'
import { contentBounds } from '../model/geometry'
import { opensItsLink } from '../model/linkedDiagram'
import { startViewOf } from '../model/startView'
import type { ArchDocument, CameraPose, DiagramContent, ID, Projection } from '../model/types'
import { apartOnStage } from '../store/apartOnStage'
import { historyStep, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { ViewMode } from '../store/uiStore'
import { goToView } from '../ui/inspector/views'
import { openWay } from '../visited/standing'
import { bridge, invalidate } from './bridge'
import type { CameraApi, FitOptions } from './bridge'
import { resetDive } from './layerDive'
import { followLinkOf } from './linkFollower'
import { stageShowsFrom } from './poseShows'
import { handedToTheStage } from './readersStage'
import { stageView } from './stage/viewState'

/**
 * Exploding a shape into its own diagram, and collapsing that diagram back into the shape
 * (docs/ARCHITECTURE.md §4.10). This is the one place that choreographs it:
 *
 *   explode:  the camera closes in on the shape, a veil in the background colour comes down once the move is
 *             under way, the stage swaps to the shape's diagram, and that diagram bursts open from the middle
 *             as the veil lifts.
 *   collapse: the diagram shrinks back toward the middle under the veil, the stage swaps back,
 *             and the camera pulls away from the shape to where it was before.
 *
 * Everything else (commands, the inspector, the breadcrumb, double-clicks) calls `openDiagramOf` /
 * `closeDiagram` / `closeTo` and never touches `useDoc.enterDiagram` directly.
 *
 * Undo and redo are the one other way a different diagram comes onto the stage (a history step restores the
 * diagram that was open when it was made). This file follows the document store for that: it frames what
 * arrived, keeps the camera memory in step, and says where the change was.
 *
 * `useUI.diagramTransition` is set only while input is held back: it clears when the veil lifts. The burst and the
 * camera's way back that follow are for the eye, and give way to whatever is asked for next: Esc pressed again
 * while the camera is still pulling back goes up another level, another shape can be opened at once, and Esc
 * straight after going in comes back out. `useDiagramTransition`'s `steady` (and `whenDiagramSteady`) say when
 * those are over too. A capture that begins before then gets the stage as it will be: the rest of the move is
 * finished at once.
 */

interface TransitionState {
  /** The veil over the stage is down (the swap happens behind it). */
  veil: boolean
  /**
   * False from the moment a diagram starts to open or close (an undo or redo that puts another diagram on the
   * stage included) until the stage is at rest again: the burst and the camera's way back are part of it.
   */
  steady: boolean
}

/** Read by the veil element of a stage (the app's stands in SceneCanvas), and by whoever needs the stage at rest. */
export const useDiagramTransition = create<TransitionState>()(() => ({ veil: false, steady: true }))

/** Resolves when no diagram is opening or closing any more, the part that is only for the eye included. */
export function whenDiagramSteady(): Promise<void> {
  if (useDiagramTransition.getState().steady) return Promise.resolve()
  return new Promise((resolve) => {
    const stop = useDiagramTransition.subscribe((state) => {
      if (!state.steady) return
      stop()
      resolve()
    })
  })
}

/**
 * Scale applied to everything on the stage, about `centre`, by the content group (StageContent.tsx).
 * 1 except while a diagram is bursting open or shrinking away.
 */
export const stageContent = { scale: 1, centre: { x: 0, y: 0, z: 0 } }

/** On the way in the camera leads: this much of its move toward the shape is seen before the veil starts down. */
const LEAD_MS = 120
const VEIL_MS = 190
const BURST_MS = 340
const BURST_FROM = 0.72
/**
 * The close-in on the shape that is about to open. It eases out (fast at first, which the rig's fit does when
 * asked), so most of the move is seen before the veil hides the rest.
 */
const CLOSE_IN: FitOptions & { ease: 'out' } = { animate: true, padding: 0.35, ease: 'out' }

/** How a diagram was being looked at when it was left for the diagram inside one of its shapes. */
interface Level {
  /** Where the camera was; null when there was no camera to ask. */
  pose: CameraPose | null
  viewMode: ViewMode
  projection: Projection
  /** The stage's mode was a start view's then, and nobody's own turn (`modeFromStartView`). */
  modeGiven: boolean
  /** That visit gave the shape its (empty) diagram: left untouched, it is taken back on the way out. */
  created: boolean
  /** The size of the stage then: a pose shows another part of the drawing on another stage. */
  stage: string
}

/**
 * One entry per level entered, by depth: what to return to. A hole where nothing is known. Of the drawing on the
 * stage alone (`letGoOfTheLevels`).
 */
const levels: Array<Level | undefined> = []

/**
 * How each diagram inside was looked at when a collapse last left it, by the shapes that open it from the top
 * one down: opened `asLeft` ("Go back"), it comes back in that view. Of the drawing `leftIn` alone: another
 * drawing's views are dropped the first time one of its own is kept.
 */
const leftViews = new Map<string, Level>()
let leftIn: ID | null = null

const wayKey = (doc: ArchDocument): string => openWay(doc).join('/')

/** Keeps how the open diagram is looked at, as a collapse leaves it; nothing where nothing is known of that. */
function keepViewLeft(doc: ArchDocument, level: Level | undefined): void {
  if (leftIn !== doc.id) leftViews.clear()
  leftIn = doc.id
  if (level) leftViews.set(wayKey(doc), { ...level, created: false })
}

/** How the open diagram was looked at when a collapse last left it, where that is kept. */
function viewLeft(doc: ArchDocument): Level | undefined {
  return leftIn === doc.id ? leftViews.get(wayKey(doc)) : undefined
}
/**
 * True while an explode or a collapse holds input back, from its start until its veil lifts: another one cannot
 * begin meanwhile. Once the veil is up, what is left of it is only for the eye and does not hold up the next.
 */
let busy = false
/**
 * Counts the explodes, collapses and landings begun. What is left of an older one (its burst, the camera's way
 * back) gives way to a newer one: only the latest tidies the stage and selects the shape it came out of.
 */
let begun = 0

/** Openings, closings and landings that are still running; the stage is steady when there are none. */
let moves = 0

function moveStarts(): void {
  if (moves++ === 0) useDiagramTransition.setState({ steady: false })
}

function moveEnds(): void {
  if (--moves === 0) useDiagramTransition.setState({ steady: true })
}

/**
 * The view the camera is on its way to after a diagram was left, for as long as that move is in flight: where it
 * was at that level, or the whole diagram in frame when that is not known or was in another view.
 */
let heading: Level | null = null

/**
 * True while the stage's mode (flat or 3D, and the projection of the 3D view) is one that a start view gave it
 * on a way in, and nobody has turned it since. A way back up then puts the level it reaches back in the mode it
 * was left in (`closeTo`): the person finds it as they left it. Whoever turns the mode inside, a person or an
 * agent, has chosen it: leaving a diagram keeps the mode then, as always.
 */
let modeFromStartView = false
/** True while this file turns the stage's mode itself: a start view shown on a way in, a level put back in its own. */
let turningMode = false

/**
 * Another drawing has taken the stage: the levels kept and the word of the mode are of the drawing that left, and
 * nothing of them is put onto this one. A drawing that comes onto the stage standing inside a shape, as a tab
 * that is brought to the front may, goes back up as where nothing is known: framed whole, in the mode it is in.
 */
function letGoOfTheLevels(): void {
  levels.length = 0
  modeFromStartView = false
}

/** A turn of the stage's mode that is this file's own, and nobody's choice of another mode. */
async function ownTurn(turn: () => unknown): Promise<void> {
  turningMode = true
  try {
    await turn()
  } finally {
    turningMode = false
  }
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3
}

/** Counts the scale animations started: only the latest one moves the stage, an earlier one just ends. */
let scaling = 0

/** Animates the stage content's scale from `from` to `to` about the middle of the open diagram. */
function animateScale(from: number, to: number, ms: number): Promise<void> {
  const mine = ++scaling
  const box = contentBounds(apartOnStage(useDoc.getState().doc))
  stageContent.centre = {
    x: (box.min.x + box.max.x) / 2,
    y: (box.min.y + box.max.y) / 2,
    z: (box.min.z + box.max.z) / 2,
  }
  if (ms <= 0 || typeof requestAnimationFrame === 'undefined') {
    stageContent.scale = to
    invalidate()
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    const start = performance.now()
    const tick = (now: number) => {
      if (mine !== scaling) {
        resolve()
        return
      }
      const t = Math.min(1, (now - start) / ms)
      stageContent.scale = from + (to - from) * easeOutCubic(t)
      invalidate()
      if (t < 1) requestAnimationFrame(tick)
      else resolve()
    }
    requestAnimationFrame(tick)
  })
}

function settleEditor(): void {
  const ui = useUI.getState()
  ui.setTool('select')
  ui.setGesture(null)
  resetDive()
}

/**
 * The swap is done: the veil lifts and the editor takes input again. What follows (the burst, the camera pulling
 * back) is only for the eye, so keys typed from here on reach the diagram that has just come onto the stage, and
 * the next explode or collapse may begin.
 */
function liftVeil(): void {
  useDiagramTransition.setState({ veil: false })
  useUI.getState().setDiagramTransition(null)
  busy = false
}

/** Leaves the stage content at its full size, unless a newer move has taken the stage over. */
function fullSize(mine: number): void {
  if (mine !== begun) return
  stageContent.scale = 1
  invalidate()
}

/**
 * Selects the shape a collapse came out of, once the camera is back, and answers whether it did. Not when the
 * user has selected something else in the meantime (the stage takes input again as soon as the veil lifts), or
 * has moved on.
 */
function selectCameFrom(nodeId: ID | null): boolean {
  const { selection } = useUI.getState()
  if (!nodeId || selection.nodeIds.length > 0 || selection.edgeIds.length > 0) return false
  if (!useDoc.getState().doc.nodes[nodeId]) return false
  useUI.getState().select({ nodeIds: [nodeId] })
  return true
}

/**
 * Sends the camera to the view of the diagram that has come back onto the stage: where it was at that level, or
 * the whole diagram in frame. Until it arrives, or something else moves it, that view is where the user is: an
 * undo or an explode that comes meanwhile remembers it, not a point along the way.
 */
async function returnTo(camera: CameraApi, level: Level & { pose: CameraPose }, animate: boolean): Promise<void> {
  const mine: Level = { ...level, created: false }
  heading = mine
  try {
    await camera.setPose(level.pose, { animate })
  } finally {
    if (heading === mine) heading = null
  }
}

/** The view as it is now, to come back to: where the camera is, or where it is heading on its way back. */
function currentLevel(created: boolean): Level {
  if (heading) return { ...heading, created }
  const { viewMode, projection } = useUI.getState()
  return { pose: bridge.camera?.getPose() ?? null, viewMode, projection, modeGiven: modeFromStartView, created, stage: stageSize() }
}

const stageSize = (): string => `${stageView.width} x ${stageView.height}`

/** A drawing that is framed close shows all of itself at every size of its frame, so a pose of another size is not gone back to. */
function ofThisSize(level: Level): boolean {
  const { close, forAPhone } = handedToTheStage()
  return !(close || forAPhone) || level.stage === stageSize()
}

/** True where the stage is looked at as it was at that level: the same view (flat or 3D) and, in 3D, the same projection. */
function sameMode(level: Level): boolean {
  const { viewMode, projection } = useUI.getState()
  return level.viewMode === viewMode && (viewMode === '2d' || level.projection === projection)
}

/**
 * True when the camera can go back to where it was for that level without changing how the user looks at the
 * stage now (`sameMode`). A pose saved in another view would drag the view mode and the projection along with
 * it; leaving a diagram must never change either, but for a mode that a start view gave (`backInItsMode`).
 */
function sameView(level: Level): level is Level & { pose: CameraPose } {
  return level.pose !== null && sameMode(level)
}

/**
 * Puts the stage back in the mode a level was left in, where a start view on the way in turned it since and
 * nobody else has: the level is found as it was left, and its mode is whoever's it was then.
 */
async function backInItsMode(level: Level): Promise<void> {
  if (!modeFromStartView) return
  if (!sameMode(level)) {
    await ownTurn(() => {
      useUI.getState().setViewMode(level.viewMode)
      useUI.getState().setProjection(level.projection)
    })
  }
  modeFromStartView = level.modeGiven
}

/** How near two figures of two poses are when they are one: a millionth, far under a pixel of any window. */
const SAME = 1e-6

/**
 * True where two poses show one picture: the eye on the same line of sight, looking the same way, as far along
 * it through a lens, at the same zoom. The point the camera turns about may differ: a moment after a framing
 * the rig slides it along the line of sight onto the drawing, and the picture does not move.
 */
function samePicture(a: CameraPose, b: CameraPose): boolean {
  if (a.projection !== b.projection) return false
  const lineA = a.position.map((n, axis) => n - a.target[axis])
  const lineB = b.position.map((n, axis) => n - b.target[axis])
  const reachA = Math.hypot(...lineA)
  const reachB = Math.hypot(...lineB)
  if (!(reachA > 0) || !(reachB > 0)) return false
  const way = lineB.map((n) => n / reachB)
  if (lineA.some((n, axis) => Math.abs(n / reachA - way[axis]) > SAME)) return false
  const moved = a.position.map((n, axis) => n - b.position[axis])
  const along = moved.reduce((sum, n, axis) => sum + n * way[axis], 0)
  const across = Math.hypot(...moved.map((n, axis) => n - along * way[axis]))
  const slack = SAME * Math.max(1, reachB)
  if (across > slack || (b.projection === 'perspective' && Math.abs(along) > slack)) return false
  return Math.abs(a.zoom - b.zoom) <= SAME * Math.max(1, Math.abs(b.zoom))
}

/**
 * Explodes a shape of the open diagram into its own diagram.
 * With `create` (the default) a shape that has no diagram yet gets an empty one first (one undo step); when
 * the visit leaves it untouched, it is taken back again on the way out.
 * With `asLeft` the diagram comes onto the stage in the view a collapse last left it in, where one is kept and
 * the stage is looked at the same way now (`sameView`): framed whole first, as always, then put in that view
 * where it is another than the framing.
 * With `fromStart` the diagram comes onto the stage in its start view (model/startView.ts), where it has one and
 * no view that a collapse left is taken: the stage takes the view's mode and the camera its place, at once,
 * while the veil is down. A person's own press asks for it (ui/linked/goInside.ts); a program, a film, a run and
 * a way back do not, so that none of them is turned flat or into 3D on its way. A start view that would show
 * nothing of the diagram (./poseShows.ts) is passed over: the framing stays, and the stage's mode with it.
 * Resolves true when the stage now shows the shape's diagram.
 */
export async function openDiagramOf(nodeId: ID, opts: { create?: boolean; asLeft?: boolean; fromStart?: boolean } = {}): Promise<boolean> {
  if (busy) return false
  const docStore = useDoc.getState()
  const ui = useUI.getState()
  const node = docStore.doc.nodes[nodeId]
  if (!node) return false
  // A Diagram shape leads to another diagram of the workspace: a person's gesture has that link followed (the
  // tabs open the diagram), and no diagram is made inside the shape.
  if (opts.create !== false && opensItsLink(node)) {
    await followLinkOf(node)
    return false
  }
  let created = false
  if (!node.explodesTo || !subDiagramsOf(docStore.doc)[node.explodesTo]) {
    if (opts.create === false) return false
    created = docStore.createSubDiagram(nodeId) !== null
  }
  if (!canEnter(useDoc.getState().doc, nodeId)) {
    ui.toast('That diagram is already open: you are inside it.', 'info')
    return false
  }

  busy = true
  const mine = ++begun
  let holding = true
  moveStarts()
  const still = reducedMotion()
  try {
    ui.setDiagramTransition('entering')
    const camera = bridge.camera
    const depth = diagramDepth(useDoc.getState().doc)
    const leaves = currentLevel(created)
    levels[depth] = leaves
    levels.length = depth + 1
    if (!still) {
      camera?.fit([nodeId], CLOSE_IN)
      await wait(LEAD_MS)
      useDiagramTransition.setState({ veil: true })
      await wait(VEIL_MS)
    }
    useDoc.getState().enterDiagram(nodeId)
    settleEditor()
    stageContent.scale = still ? 1 : BURST_FROM
    // Let React put the new diagram on the stage before framing it.
    await wait(0)
    bridge.camera?.fit('all', { animate: false })
    // After that fit, never in its place: the fit is what the stage reckons this diagram's framing from (the zoom's
    // read-out in 3D, the room it was framed into), as it did when the person first came in. And only where the
    // view left is another than that fit: a pose handed to the camera sets the read-out anew (through a lens to
    // another number for the same picture), and a person who never moved the view reads what they read before.
    const kept = opts.asLeft ? viewLeft(useDoc.getState().doc) : undefined
    const left = kept && sameView(kept) ? kept : undefined
    const fitted = bridge.camera
    if (fitted && left && !samePicture(fitted.getPose(), left.pose)) await fitted.setPose(left.pose, { animate: false })
    // As a press on that saved view takes the stage to it (the view's own mode, then its camera), without the flight.
    // Not where the view would show nothing of the diagram, as an operation or a file may lay one (a camera
    // millions of units away, a zoom that leaves a speck): the framing just made is what the person is shown.
    const start = opts.fromStart && !left ? startViewOf(useDoc.getState().doc.views) : undefined
    if (start && stageShowsFrom(start.pose)) {
      await ownTurn(() => goToView(start, { animate: false }))
      if (!sameMode(leaves)) modeFromStartView = true
    }
    liftVeil()
    holding = false
    if (!still) await animateScale(BURST_FROM, 1, BURST_MS)
    return true
  } finally {
    // Whatever went wrong, the veil never stays down and input is never left held back.
    if (holding) liftVeil()
    fullSize(mine)
    moveEnds()
  }
}

/**
 * Collapses the open diagram back into the shape it was exploded from.
 * Resolves false at the root (there is nothing to collapse).
 */
export function closeDiagram(): Promise<boolean> {
  return closeTo(diagramDepth(useDoc.getState().doc) - 1)
}

/**
 * Collapses back to the diagram `depth` levels below the root (0 is the root itself), however many levels up
 * that is, as one move: one veil, one swap, one camera return to where the camera was at that level.
 * Resolves false when that is not above the open diagram, or while another transition is running.
 */
export async function closeTo(depth: number): Promise<boolean> {
  if (busy) return false
  const target = Math.max(0, Math.floor(depth))
  if (!(target < diagramDepth(useDoc.getState().doc))) return false
  busy = true
  const mine = ++begun
  let holding = true
  moveStarts()
  const still = reducedMotion()
  try {
    useUI.getState().setDiagramTransition('leaving')
    // Read before anything moves: how the open diagram is looked at, kept for a "Go back" into it.
    const leaving = currentLevel(false)
    const from = diagramDepth(useDoc.getState().doc)
    if (!still) {
      useDiagramTransition.setState({ veil: true })
      // From the size it has now: the diagram may still be bursting open (Esc straight after going in).
      await animateScale(stageContent.scale, BURST_FROM, VEIL_MS)
    }
    let viaNodeId: ID | null = null
    for (let at = diagramDepth(useDoc.getState().doc); at > target; at--) {
      // A diagram above the open one that is left in the same move: as it was looked at when it was left for the one inside.
      keepViewLeft(useDoc.getState().doc, at === from ? leaving : levels[at])
      const via = useDoc.getState().exitDiagram()
      if (via === null) break
      viaNodeId = via
      // A look inside a shape that had no diagram, and nothing drawn there: the document is as it was.
      if (levels[at - 1]?.created) useDoc.getState().discardEmptySubDiagram(via)
    }
    settleEditor()
    stageContent.scale = 1
    await wait(0)
    const reached = diagramDepth(useDoc.getState().doc)
    const back = levels[reached]
    levels.length = reached
    const via = viaNodeId !== null && useDoc.getState().doc.nodes[viaNodeId] ? viaNodeId : null
    const camera = bridge.camera
    let to: (Level & { pose: CameraPose }) | null = null
    if (camera) {
      if (back) await backInItsMode(back)
      if (back && sameView(back) && ofThisSize(back)) to = back
      else {
        // The view changed while inside (2D ↔ 3D, the projection), or nothing is known of how this level was
        // looked at: stay in the view and frame the diagram instead. Framed at once, still under the veil, which
        // tells where that is; the camera's way there is then a way back like any other, so a shape opened while
        // it is still moving remembers the diagram in frame and not a point along the way.
        camera.fit('all', { animate: false })
        const { viewMode, projection } = useUI.getState()
        if (!still) to = { pose: camera.getPose(), viewMode, projection, modeGiven: modeFromStartView, created: false, stage: stageSize() }
      }
      // Start close to the shape we came out of, then pull back to where the camera was before the explosion.
      if (to && via && !still) camera.fit([via], { animate: false, padding: 0.35 })
    }
    liftVeil()
    holding = false
    if (camera && to) await returnTo(camera, to, !still)
    // Not when something newer has the stage by now: the user is already on the way somewhere else.
    // A closed diagram took the person back to its shape: a going. An undo that lands a level up (`land`) is none.
    if (mine === begun && selectCameFrom(via)) goingSelected(useUI.getState().selection)
    return true
  } finally {
    // Whatever went wrong, the veil never stays down and input is never left held back.
    if (holding) liftVeil()
    fullSize(mine)
    moveEnds()
  }
}

/** Collapses every open level, back to the root diagram, in one move. */
export async function closeToRoot(): Promise<void> {
  await closeTo(0)
}

/* ------------------------------------------------------ undo and redo across diagrams */

/** The diagrams from the root down to the open one, by id (null is the root). */
function wayDown(doc: ArchDocument): Array<ID | null> {
  return [...trailOf(doc).map((frame) => frame.diagramId), doc.openDiagramId ?? null]
}

function sameContent(a: DiagramContent, b: DiagramContent): boolean {
  return a.layers === b.layers && a.nodes === b.nodes && a.edges === b.edges && a.views === b.views && a.groundLayerId === b.groundLayerId
}

/**
 * The diagrams a history step changed, by id (null is the root), each with its name: the one it has after the
 * step, or had before when the step removed it. A new name for the diagram inside a shape is a change to that
 * diagram. The map is empty for a step that changed no diagram at all: what it changed belongs to the whole
 * document (the background, the grid, the spread of the layers, its name).
 */
function changedDiagrams(from: ArchDocument, to: ArchDocument): Map<ID | null, string> {
  const before = flattenToRoot(from)
  const after = flattenToRoot(to)
  const changed = new Map<ID | null, string>()
  if (!sameContent(before, after)) changed.set(null, after.name)
  const was = subDiagramsOf(before)
  const is = subDiagramsOf(after)
  for (const id of new Set([...Object.keys(was), ...Object.keys(is)])) {
    if (!was[id] || !is[id] || !sameContent(was[id], is[id]) || was[id].name !== is[id].name) changed.set(id, (is[id] ?? was[id]).name)
  }
  return changed
}

/**
 * Undo or redo put another diagram on the stage. Frames it (or, going back up, returns the camera to where it
 * was at that level), bursting open as an explode does, and keeps `levels` in step with where the user is now.
 * Runs up to its first wait inside the store's notification, so the new diagram is never drawn unframed.
 * It holds no input back (the next undo may come at once) and gives way to a newer landing or transition.
 */
async function land(from: ArchDocument, to: ArchDocument): Promise<void> {
  const mine = ++begun
  moveStarts()
  const still = reducedMotion()
  try {
    const was = wayDown(from)
    const now = wayDown(to)
    let shared = 0
    while (shared < was.length && shared < now.length && was[shared] === now[shared]) shared++
    const depth = now.length - 1
    // The diagram now open was on the way down to the one that was: this is a way back up.
    const up = shared === now.length
    const back = up ? levels[depth] : undefined
    if (!up) {
      for (let i = shared; i < depth; i++) levels[i] = undefined
      // Straight down from where the user was: that view is the one to come back to (the view the camera was
      // heading for, when this comes while it is still on its way back from a collapse or an earlier step).
      if (shared === was.length) levels[was.length - 1] = currentLevel(false)
    }
    levels.length = depth

    settleEditor()
    const camera = bridge.camera
    if (!camera) return
    if (back && sameView(back)) {
      // As a collapse does: out of the shape that led down, back to where the camera was, the shape selected.
      const via = trailOf(from)[depth]?.viaNodeId
      const shape = via && to.nodes[via] ? via : null
      if (shape && !still) camera.fit([shape], { animate: false, padding: 0.35 })
      await returnTo(camera, back, !still)
      if (mine === begun && !busy) selectCameFrom(shape)
    } else {
      camera.fit('all', { animate: false })
      if (!still) {
        stageContent.scale = BURST_FROM
        await animateScale(BURST_FROM, 1, BURST_MS)
      }
    }
  } finally {
    if (!busy) fullSize(mine)
    moveEnds()
  }
}

const stopFollowing = useDoc.subscribe((state, prev) => {
  if (state.doc.id !== prev.doc.id) {
    letGoOfTheLevels()
    return
  }
  const step = historyStep()
  if (!step || state.doc === prev.doc) return
  const open = state.doc.openDiagramId ?? null
  const swapped = open !== (prev.doc.openDiagramId ?? null)
  const changed = changedDiagrams(prev.doc, state.doc)
  // A step that changed the diagram on the stage, and left it there, speaks for itself. Anything else needs a
  // word: the stage has just shown another diagram, or the change is in a diagram that is out of sight.
  if (swapped || (changed.size > 0 && !changed.has(open))) {
    const where = changed.get(open) ?? [...changed.values()][0]
    const did = step === 'undo' ? 'Undid' : 'Redid'
    // No diagram changed: the step was about the document as a whole (its background, grid, spread, name).
    useUI.getState().toast(where ? `${did} a change in ${where}.` : `${did} a change to the whole document.`, 'info')
  }
  if (swapped) void land(prev.doc, state.doc)
})

/**
 * A capture never catches a diagram half-way open or closed. The veiled part it waits for itself
 * (`useUI.diagramTransition`); what follows is only for the eye, so when a capture begins during it the rest is
 * finished at once: the diagram at its full size, the camera where it was going.
 */
const stopWatchingCaptures = useUI.subscribe((state, prev) => {
  if (!state.exporting || prev.exporting || moves === 0 || state.diagramTransition !== null) return
  // The burst that is running sees a newer count and ends on its next frame.
  scaling++
  stageContent.scale = 1
  const camera = bridge.camera
  if (camera && heading?.pose) void camera.setPose(heading.pose, { animate: false })
  invalidate()
})

/** A turn of the stage's mode that is not this file's own is somebody's choice of it: no start view's any more. */
const stopWatchingTheMode = useUI.subscribe((state, prev) => {
  if (!turningMode && (state.viewMode !== prev.viewMode || state.projection !== prev.projection)) modeFromStartView = false
})

// In development a hot reload of this file must not leave the copy it replaces following the stores as well.
import.meta.hot?.dispose(() => {
  stopFollowing()
  stopWatchingCaptures()
  stopWatchingTheMode()
})
