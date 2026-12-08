import { newId } from './ids'
import type { CameraPose, ID, SavedView } from './types'

/**
 * The start view of a diagram: the saved view it opens with (flat or 3D, the camera's place and its zoom). It is
 * a mark on that saved view (`SavedView.start`), and THE ONE RULE of the mark is here: a diagram has one start
 * view at the most. The store's action, the list of saved views and the repair of a file all ask here.
 */

/** What the saved view is called that "Set this view as the start view" keeps for itself. */
export const START_VIEW_NAME = 'Start view'

/** The saved view these open with: the first that carries the mark, or none. */
export function startViewOf(views: readonly SavedView[]): SavedView | undefined {
  return views.find((view) => view.start === true)
}

/** Leaves the mark on the view `id` and on no other (on none, for null). Says how many other views lost it. */
function markOnly(views: SavedView[], id: ID | null): number {
  let taken = 0
  for (const view of views) {
    if (view.id === id) view.start = true
    else if (view.start) {
      delete view.start
      taken += 1
    }
  }
  return taken
}

/** The view the command keeps for itself, looking through this camera: made when there is none. */
function ownView(views: SavedView[], pose: CameraPose): SavedView {
  const own = views.find((view) => view.name === START_VIEW_NAME)
  if (own) {
    own.pose = pose
    return own
  }
  const made: SavedView = { id: newId('v'), name: START_VIEW_NAME, pose }
  views.push(made)
  return made
}

/**
 * Moves the mark, in place, and answers the id of the view that carries it now (null for none).
 *
 * `to` is the id of the view to mark; or a camera, which is written into the view named "Start view" (made when
 * there is none), so that no view a person named is ever changed; or null, which takes the mark off. An id that
 * is no view's changes nothing.
 */
export function markStartView(views: SavedView[], to: ID | CameraPose | null): ID | null {
  if (typeof to === 'string' && !views.some((view) => view.id === to)) return startViewOf(views)?.id ?? null
  const id = to === null ? null : typeof to === 'string' ? to : ownView(views, to).id
  markOnly(views, id)
  return id
}

/** What a file with several marks is repaired to: the first stays. Says how many were taken off. */
export function keepFirstStartView(views: SavedView[]): number {
  return markOnly(views, startViewOf(views)?.id ?? null)
}
