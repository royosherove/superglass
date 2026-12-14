import { revealNodes } from '../../commands/context'
import { inFactory } from '../../commands/interface'
import { useRun } from '../../factory/runStore'
import type { ArchDocument, ID } from '../../model/types'
import { getDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge, stageOnPage, worldToScreen } from '../bridge'
import type { StageOnPage } from '../bridge'
import { useLayerCarry } from '../layerCarry/carry'
import { cubeCornerOf, freeNow, legendCornerOf } from '../stage/freeNow'
import { drawnAtRest, framingOnItsWay } from '../stage/Rig'
import { cameraHand } from '../stage/rig/hand'
import { takenCorners } from '../stage/rig/keep'
import { onActOver, prefersReducedMotion } from '../stage/sheets/pulse'
import { layerChanges, layersBack, sameDiagram, stackChanges, stackUnclosed } from './changes'
import type { LayersBack, StackChanges, Travel } from './changes'
import { heightOverTheTop, layerPoints } from './fromTheTop'
import { landedInView } from './landing'
import type { StageSeen } from './landing'
import { beginLayerMotion, layerMotionActive, resetLayerMotion } from './motion'

/**
 * Hears every act that changed the document and puts on their way the shapes it sent to another layer and the
 * layers it made, removed or moved (./motion.ts), whichever door the act came through: the two keys, the carry,
 * a menu, the Layers pane, the Design panel, Undo, Redo, a script's change. The acts are told by
 * stage/sheets/pulse.ts, each once and as a whole; nobody subscribes to the document a second time for it. The
 * only file of this folder that reads a store and is not a drawing.
 *
 * Two things it knows that the two documents of an act do not say. ANOTHER DRAWING on the stage, or another
 * diagram of the same one, is another picture: everything on its way is let go of, so that no sheet that left one
 * drawing stands over another. And a layer made by letting go of a CARRY that showed its dashed outline
 * (scene/layerCarry) forms in place, out of that outline.
 *
 * AND THE VIEW FOLLOWS A SEND HERE, in the AI factory interface: this is the one place every door's send goes
 * through, so the camera is asked here and by no door (`viewFollows`). Only of a send that a person's hand made
 * (`hearHands`): an agent's move that the server puts on the stage is an act like any other here, and it moves
 * nobody's view.
 *
 * AND A LAYER THAT COMES BACK IS HEARD HERE: one that was hidden in this window with nothing saved
 * (`useUI.asideLayerIds`) is no act of the document, so the set is heard, once and here, whichever door brought
 * the layer back: the list "Layers hidden here", "Show everything", an agent. The layer glides in from the top
 * (`layersReturn`), and for a person's hand the view makes its least move to show it.
 */

/** Nothing moves by itself in a picture or a clip, while a shape explodes or collapses, or for a person who asked for less motion. */
function mayMove(): boolean {
  const { exporting, diagramTransition } = useUI.getState()
  return !exporting && diagramTransition === null && !prefersReducedMotion()
}

/** A sheet forms or dissolves only where sheets are drawn: in the 3D view, with "Show sheets" on in that document. */
function sheetsDrawn(doc: ArchDocument): boolean {
  return useUI.getState().viewMode === '3d' && doc.settings.showLayerPlanes
}

/** What an act did to the stack, as far as the eye is shown it: the layers and their shapes slide in every view, a field needs a sheet. */
function stackShown(before: ArchDocument, after: ArchDocument): StackChanges | null {
  const stack = stackChanges(before, after)
  return stack && { ...stack, came: sheetsDrawn(after) ? stack.came : [], gone: sheetsDrawn(before) ? stack.gone : [] }
}

/** What the eye is shown of an act: the shapes it sent on, what it did to the stack, and what of that waits until those shapes have landed. */
interface ActShown {
  travels: Travel[]
  stack: StackChanges | null
  closing: StackChanges | null
}

/**
 * What the eye is shown of an act. A shape is sent in the stack as the act found it (`stackUnclosed`): where the
 * act also took a layer away (the layer a shape was the last on goes with the send, model/layersLeft.ts), the
 * layers the shape passed are counted there. And where the stack then closes UNDER a shape that travels (it went
 * up past the layer that went, and the layer it lands on comes down by as much), the two would cancel: the shape
 * would stand still and the sheet come to it. In the 3D view the shape is therefore shown going first, the
 * emptied sheet closing behind it, and the stack closes when it has landed (`closing`), as it does when a layer
 * is deleted: the two steps of history the edit made, in their order. In the flat view no height is seen: the
 * shape is where the closed stack has it at once, and the ring closes onto it.
 */
function actShown(before: ArchDocument, after: ArchDocument): ActShown {
  const open = stackUnclosed(before, after)
  const { travels } = layerChanges(before, open)
  const stack = stackShown(before, after)
  const closing = stack && open !== after && travels.length > 0 ? stackChanges(open, after) : null
  const sent = new Set(travels.map((travel) => travel.id))
  const under = closing?.rides.filter((ride) => sent.has(ride.id)) ?? []
  if (!stack || !closing || under.length === 0) return { travels, stack, closing: null }
  if (useUI.getState().viewMode !== '3d') return { travels, stack: { ...stack, rides: [...stack.rides, ...under] }, closing: null }
  const first = stackChanges(before, open)
  return { travels, stack: { ...stack, slides: first?.slides ?? [], rides: first?.rides ?? [] }, closing }
}

/**
 * Hears the carry of a shape along the stack: whether one that showed the dashed outline of a layer to be has
 * just been let go. The carry clears its store before it sends the shapes, so the answer is kept until the task
 * is over, as a press is (`hearPresses` of stage/sheets/pulse.ts). Returns the answer and the call that stops it.
 */
function hearCarries(): { leftAnOutline: () => boolean; stop: () => void } {
  let left = false
  const stop = useLayerCarry.subscribe((now, was) => {
    if (now.carry !== null || !was.carry?.plan.makes) return
    left = true
    setTimeout(() => (left = false), 0)
  })
  return { leftAnOutline: () => left, stop }
}

/**
 * Hears a person's hands on the page: whether a key or a button of the pointer is being answered right now. An
 * act that is told meanwhile is the person's own: a key, a row of a menu, a button of a bar, a carry let go,
 * Undo and Redo. One that no hand began is not: a change of an agent's or of a script's. Kept until the task is
 * over, as a press is (`hearPresses` of stage/sheets/pulse.ts). Returns the answer and the call that stops it.
 */
function hearHands(): { atWork: () => boolean; stop: () => void } {
  if (typeof window === 'undefined') return { atWork: () => false, stop: () => {} }
  let heard = false
  const hear = () => {
    heard = true
    setTimeout(() => (heard = false), 0)
  }
  const types = ['keydown', 'pointerdown', 'pointerup', 'click'] as const
  for (const type of types) window.addEventListener(type, hear, true)
  return {
    atWork: () => heard,
    stop: () => {
      for (const type of types) window.removeEventListener(type, hear, true)
    },
  }
}

/** A view of the stage as the function that says where it draws a point, in pixels from the stage's top left-hand corner: null where it draws it nowhere (behind the lens). */
function drawnBy(onPage: typeof worldToScreen, stage: StageOnPage): StageSeen['draws'] {
  const corner = stage.toPage(0, 0)
  return (point) => {
    const at = onPage(point)
    return at && !at.behind ? { x: at.x - corner.x, y: at.y - corner.y } : null
  }
}

/** The stage as ./landing.ts reads it: as the camera will draw it once a move of its own that is under way is over. Null where there is no stage. */
function stageSeen(): StageSeen | null {
  const stage = stageOnPage()
  if (!stage) return null
  const { showUI, exporting, viewMode } = useUI.getState()
  return {
    width: stage.width,
    height: stage.height,
    // Where a thing can be seen is the camera rig's to say, and it is asked as the page is now: what the bars and
    // cards leave free of the stage, and the corners its own least move keeps a shape out of (the view buttons'
    // in the 3D view while the interface shows, the legend's, the view cube's).
    free: freeNow(true),
    corners: takenCorners(stage, showUI && !exporting && viewMode === '3d', [legendCornerOf(stage), cubeCornerOf(stage)]),
    draws: drawnBy(drawnAtRest() ?? worldToScreen, stage),
  }
}

/** Whether the camera is to be asked for these shapes: one of them does not stand whole in view (./landing.ts). */
function outOfView(doc: ArchDocument, ids: readonly ID[]): boolean {
  const stage = stageSeen()
  return ids.length > 0 && stage !== null && !landedInView(doc, ids, stage)
}

/**
 * In the AI factory interface the view follows shapes that were sent out of it, by the camera's least move
 * (`revealNodes`). The camera is asked only where the shapes did not land in view (./landing.ts): asked of a
 * shape in view it kept a strip under the stage's top free and brought the whole picture down. Basic is as it
 * always was: its camera slides over the ground at its own height, which ends beside the top of a shape that
 * went up a layer, and would take the place of the step back for a layer the move made. Answers whether the
 * camera has set out, so that the shapes travel by its time.
 */
function viewFollows(doc: ArchDocument, sent: readonly ID[]): boolean {
  if (!inFactory() || !outOfView(doc, sent)) return false
  revealNodes(sent)
  // On its way now: it set out for them, or was still on a move of its own that goes on to them.
  return drawnAtRest() !== null
}

/**
 * The view shows the shapes of layers that a person brought back, by the camera's least move (`fit` with `least`:
 * a slide where that is enough, a step back only where the room cannot hold them, never closer), in Basic and in
 * the AI factory interface alike. The camera is asked only where one of them does not stand whole in view: for a
 * layer that fits, the view stays exactly where it is. Answers whether the camera has set out, so that the layer
 * glides by its time.
 */
function viewShows(doc: ArchDocument, shapes: readonly ID[]): boolean {
  if (!outOfView(doc, shapes)) return false
  bridge.camera?.fit(shapes, { least: true })
  return framingOnItsWay()
}

/** Whether the camera is nobody's: no story and no run holds the view (stage/rig/hand.ts). */
function viewIsFree(): boolean {
  return cameraHand(useRun.getState(), inFactory(), useUI.getState().exporting) === 'free'
}

/**
 * From how high the layers that come back glide in: from just over the top edge of the stage, as the view is now
 * and as a move of the camera that is under way will leave it, so that the first frame shows nothing of them
 * (./fromTheTop.ts). Null where there is no top to come from: in the flat view, and in the 3D view looking
 * straight down.
 */
function topOver(doc: ArchDocument, back: LayersBack): number | null {
  const stage = stageOnPage()
  if (!stage || useUI.getState().viewMode !== '3d') return null
  const atRest = drawnAtRest()
  const views = [worldToScreen, ...(atRest ? [atRest] : [])].map((onPage) => ({ width: stage.width, height: stage.height, draws: drawnBy(onPage, stage) }))
  return heightOverTheTop(layerPoints(doc, back), views)
}

/** What a return with nothing to glide still does: it puts a layer that an earlier return has on its way at its end. */
const NOTHING_GLIDES = { layers: [], shapes: [], height: 0 }

/**
 * Layers that were hidden in this window are on the stage again: they glide in from the top, on one clock, each
 * sheet with the shapes on it. `byHand`: a person brought them back, and the view makes its least move to show
 * them, at the same time; a return that no hand made moves nobody's view. `shown`: the diagram the last act left
 * on the stage: where the stage was given to another one, the set was emptied for it and nothing comes back.
 *
 * The layers come back where they stand, as they always did, where nothing moves by itself (`mayMove`), while a
 * story or a run holds the view, and where there is no top to come from. Answers whether a frame is wanted.
 */
function layersReturn(ids: readonly ID[], shown: ArchDocument, byHand: boolean): boolean {
  const doc = getDoc()
  if (!sameDiagram(shown, doc)) return false
  const back = layersBack(doc, ids)
  const free = viewIsFree()
  // Asked whether the layers may glide or not: with less motion asked the camera goes at once.
  const withTheView = byHand && free && viewShows(doc, back.shapes)
  if (!mayMove() || !free) return false
  const height = topOver(doc, back)
  return beginLayerMotion({ travels: [], returns: height === null ? NOTHING_GLIDES : { ...back, height }, withTheView })
}

/**
 * For scripts and the browser tests, `window.__app.layerMotion.active()`: true from the act that sent a shape
 * or changed the stack until the stage has drawn its frame at rest. Whatever reads or pictures the stage after
 * such an act waits for it to be false and then finds every shape and every sheet where the document has it.
 * (The app's handle is made while the app starts, src/app/boot.ts; a stage that is mounted without the app has
 * none.)
 */
function answerScripts(): void {
  const handle = (globalThis as { __app?: Record<string, unknown> }).__app
  if (handle) handle.layerMotion = { active: layerMotionActive }
}

/**
 * Follows the acts for as long as the stage is mounted; `redraw` asks for the first frame of a motion. Returns
 * the call that stops following, which also puts every shape and every sheet where the document has it.
 */
export function followLayerMotion(redraw: () => void): () => void {
  const carries = hearCarries()
  const hands = hearHands()
  let shown = getDoc()
  const stopActs = onActOver(({ before, after }) => {
    shown = after
    const act = actShown(before, after)
    // Asked whether the shapes may travel or not: with less motion asked the camera goes at once, and the shapes are in view all the same.
    const withTheView = hands.atWork() && viewFollows(after, act.travels.map((travel) => travel.id))
    if (!mayMove() || !sameDiagram(before, after)) resetLayerMotion()
    else if (beginLayerMotion({ ...act, withTheView, inPlace: carries.leftAnOutline() })) redraw()
  })
  const stopUI = useUI.subscribe((state, prev) => {
    // A capture or an explode that begins in the middle of a travel finds every shape at its place.
    const captureBegan = state.exporting && !prev.exporting
    const explodeBegan = state.diagramTransition !== null && prev.diagramTransition === null
    if (captureBegan || explodeBegan) resetLayerMotion()
    if (state.asideLayerIds === prev.asideLayerIds) return
    const back = prev.asideLayerIds.filter((id) => !state.asideLayerIds.includes(id))
    if (back.length > 0 && layersReturn(back, shown, hands.atWork())) redraw()
  })
  answerScripts()
  return () => {
    stopActs()
    stopUI()
    carries.stop()
    hands.stop()
    resetLayerMotion()
  }
}
