import { isInsideSubDiagram } from '../../model/diagrams'
import { startViewOf } from '../../model/startView'
import type { ID, SavedView } from '../../model/types'
import { useKeeping } from '../../persistence'
import { bridge } from '../../scene/bridge'
import { stageShowsFrom } from '../../scene/poseShows'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { poseViewMode } from '../inspector/views'
import { whenADrawingArrives } from './takesTheStage'
import { whenFramed } from './whenFramed'

/**
 * The one reader of a drawing's start view (model/startView.ts). A drawing that COMES ONTO THE STAGE is shown
 * the way it says it opens: flat or 3D at once, and through the saved camera once the stage has framed it by
 * itself. Never when the drawing on the stage changes in place: an edit, an undo, a change from the workspace, a
 * diagram inside a shape opened or closed.
 *
 * Four things come before it. A drawing that comes back to a stage it has left is shown as it was left: the
 * stage's one listener tells it from one that arrives and asks this reader of that one alone, so that neither
 * reads a view mode the other has just set (takesTheStage.ts). A reload of the same tab comes back as it was
 * left too (persistence/view.ts). An address that names a view mode says itself how its page shows a drawing,
 * as it does for the example of a first run (app/boot.ts): no start view is honoured on such a page, for the
 * drawing the app starts on or for one that comes later. The server takes every picture on such a page and puts
 * the drawing on its stage after the start (server/render.ts), so a picture is the view mode and the camera that
 * were asked for, whatever the drawing's start view. And on a page whose address names a workspace diagram the
 * drawing the app starts on is not the one the page is for: it only stands there while that diagram is fetched,
 * so it is left as the app starts, and the diagram is shown its own way when it arrives. A drawing without a
 * start view opens as it always did.
 *
 * And a start view from which the stage would show nothing of the drawing (scene/poseShows.ts: a camera that a
 * file or an operation put millions of units away, a zoom that leaves a speck) is passed over: the stage frames
 * the drawing by itself, in the mode it had. As the app starts the stage has no size yet to reckon that by: the
 * mode is taken at once, and where the view then proves to show nothing the stage is put back in the mode before.
 * Until the view is judged that mode is on trial (`onTrial`): it is nobody's choice, so a person who turns the
 * mode meanwhile keeps theirs, and another drawing that arrives meanwhile is read from the mode before.
 */

/**
 * The drawing whose start view took the stage's mode at once and is not judged yet, with the mode the stage had
 * before. Let go the moment anybody else turns the mode: that is their choice of it, and nothing is put back over
 * it. Null while no mode is on trial.
 */
let onTrial: { id: ID; before: ViewMode } | null = null
/** True while this file turns the stage's mode itself. */
let turning = false

/** A turn of the stage's mode that is this file's own, and nobody's choice of one. */
function turnTo(mode: ViewMode): void {
  turning = true
  try {
    useUI.getState().setViewMode(mode)
  } finally {
    turning = false
  }
}

/** Puts the stage back in the mode it had before a start view that was never judged took it, where nobody has chosen since. */
function endTrial(): void {
  if (onTrial) turnTo(onTrial.before)
  onTrial = null
}

/** The start view of the drawing `id`, for as long as that drawing is on the stage at its top diagram. */
function startViewOnStage(id: ID): SavedView | undefined {
  const { doc } = useDoc.getState()
  return doc.id === id && !isInsideSubDiagram(doc) ? startViewOf(doc.views) : undefined
}

/** What a caller is told when a start view has been shown through its camera. */
type ShownThroughCamera = (view: SavedView) => void

/**
 * Shows the drawing on the stage with its start view, when it has one from which something of the drawing would
 * be in sight, and tells `shown` once the stage has been sent its camera.
 */
function showStartView(shown: ShownThroughCamera | undefined): void {
  // The drawing before this one may have left a mode on trial: this one is read from the mode before that.
  endTrial()
  const { id } = useDoc.getState().doc
  const start = startViewOnStage(id)
  if (!start || !stageShowsFrom(start.pose)) return
  const mode = poseViewMode(start.pose)
  const trial = { id, before: useUI.getState().viewMode }
  onTrial = trial
  turnTo(mode)
  whenFramed(
    () => {
      // A person who picks the other view mode while the stage comes up has said what they want to see.
      const view = useUI.getState().viewMode === mode ? startViewOnStage(id) : undefined
      // No view is left to judge: the wait ends here, and the mode stands as it is, on trial no longer.
      if (!view && onTrial === trial) onTrial = null
      return view
    },
    (view) => {
      // Still this view's trial: nobody has turned the mode since it was taken.
      const nobodyChose = onTrial === trial
      if (nobodyChose) onTrial = null
      // Asked again of the stage that has framed the drawing: as the app started there was no stage to ask.
      if (!stageShowsFrom(view.pose)) {
        if (nobodyChose) turnTo(trial.before)
        return
      }
      void bridge.camera?.setPose(view.pose, { animate: false })
      shown?.(view)
    },
  )
}

/** What the address of the page says of the drawings it shows, read once as the app starts (app/boot.ts). */
interface PageAddress {
  /** It names a view mode (`?mode=`): the page shows every drawing in that one. */
  namesViewMode: boolean
  /** It names a workspace diagram (`?doc=`): the drawing the app starts on stands in for it until it arrives. */
  namesWorkspaceDiagram: boolean
}

/**
 * Begins honouring start views, for as long as the page lives. The app calls it once, as it starts, with what
 * its address says. Where that names a view mode the page is the address's and nothing is begun. Otherwise every
 * drawing that arrives on the stage from now on is shown with its start view, and so is the one the app started
 * on, unless this tab's own view of it was put back or it only stands in for a workspace diagram. The view mode
 * is listened to meanwhile, once: a turn of it that is not this file's own is somebody's choice (`onTrial`).
 * A caller that has more to do with a start view on the stage hands in `shown`, which is told each time a start
 * view has been shown through its camera. Answers the way to end it, which a page never takes.
 */
export function honourStartViews(address: PageAddress, shown?: ShownThroughCamera): () => void {
  if (address.namesViewMode) return () => {}
  const stopListening = useUI.subscribe((state, previous) => {
    if (!turning && state.viewMode !== previous.viewMode) onTrial = null
  })
  const show = () => showStartView(shown)
  if (!address.namesWorkspaceDiagram && !useKeeping.getState().viewRestored) show()
  const stopArrivals = whenADrawingArrives(show)
  return () => {
    stopArrivals()
    stopListening()
    onTrial = null
  }
}
