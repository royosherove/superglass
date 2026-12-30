import { newId } from './ids'
import type { CameraPose, ID, SavedView } from './types'

/**
 * The start view of a diagram: the saved view it opens with (flat or 3D, the camera's place and its zoom). It is
 * a mark on that saved view (`SavedView.start`), and THE ONE RULE of the mark is here: a diagram has one start
 * view at the most. The store's action, the list of saved views and the repair of a file all ask here.
 *
 * The start view may say that the diagram opens turning slowly (`SavedView.slowTurn`). That word goes where the
 * mark goes: no view without the mark carries it.
 */

/** The standard directions that a drawing is looked at from: degrees round it, and degrees above it. */
export const LOOK_ANGLES = { iso: [35, 35], top: [0, 89.5], front: [0, 6], side: [90, 6] } as const satisfies Record<string, readonly [number, number]>

/** How far a camera may stand from a standard direction and be in it: a kept place is in whole units. */
const SAME_DIRECTION = Math.cos((1.5 * Math.PI) / 180)

/** The standard direction that a camera looks from, or undefined where it stands in a place of its own. */
export function lookOfPose({ position, target, projection }: CameraPose): keyof typeof LOOK_ANGLES | undefined {
  if (projection !== 'perspective') return undefined
  const [x, y, z] = position.map((at, axis) => at - target[axis])
  const far = Math.hypot(x, y, z)
  return (Object.keys(LOOK_ANGLES) as Array<keyof typeof LOOK_ANGLES>).find((look) => {
    const [round, above] = LOOK_ANGLES[look].map((degrees) => (degrees * Math.PI) / 180)
    return Math.sin(round) * Math.cos(above) * x + Math.sin(above) * y + Math.cos(round) * Math.cos(above) * z > SAME_DIRECTION * far
  })
}

/** What the saved view is called that "Set this view as the start view" keeps for itself. */
export const START_VIEW_NAME = 'Start view'

/** The saved view these open with: the first that carries the mark, or none. */
export function startViewOf(views: readonly SavedView[]): SavedView | undefined {
  // A list with an empty place has no view there: it is passed by.
  return views.find((view) => view?.start === true)
}

/** Whether these open turning slowly: the view that carries the mark carries the word, each as its own. */
export function opensTurning(views: readonly SavedView[]): boolean {
  const start = startViewOf(views)
  return start !== undefined && Object.hasOwn(start, 'start') && Object.hasOwn(start, 'slowTurn') && start.slowTurn === true
}

/**
 * Leaves the mark on the view `id` and on no other (on none, for null), and the word of a slow turn on that view
 * alone, where `turning` says so. Says how many other views lost the mark.
 */
function markOnly(views: SavedView[], id: ID | null, turning: boolean): number {
  let taken = 0
  for (const view of views) {
    if (view.id !== id && view.start) {
      delete view.start
      taken += 1
    }
    if (view.id === id) view.start = true
    if (view.id === id && turning) view.slowTurn = true
    else delete view.slowTurn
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
 * Moves the mark, in place, and answers the id of the view that carries it now (null for none). A slow turn that
 * the start view said moves with the mark.
 *
 * `to` is the id of the view to mark; or a camera, which is written into the view named "Start view" (made when
 * there is none), so that no view a person named is ever changed; or null, which takes the mark off. An id that
 * is no view's changes nothing.
 */
export function markStartView(views: SavedView[], to: ID | CameraPose | null): ID | null {
  if (typeof to === 'string' && !views.some((view) => view.id === to)) return startViewOf(views)?.id ?? null
  const turning = opensTurning(views)
  const id = to === null ? null : typeof to === 'string' ? to : ownView(views, to).id
  markOnly(views, id, turning)
  return id
}

/**
 * Lays the word of a slow turn on the start view (`turning`) or takes it off, in place: the one writer of the word
 * for a caller that leaves the mark where it is. Answers false, and writes no word, where no view carries the mark.
 */
export function turnStartView(views: SavedView[], turning: boolean): boolean {
  const start = startViewOf(views)
  markOnly(views, start?.id ?? null, turning && start !== undefined)
  return start !== undefined
}

/** What a file with several marks is repaired to: the first stays, with its own word. Says how many were taken off. */
export function keepFirstStartView(views: SavedView[]): number {
  return markOnly(views, startViewOf(views)?.id ?? null, opensTurning(views))
}
