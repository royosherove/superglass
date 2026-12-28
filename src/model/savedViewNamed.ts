import { nameTyped } from './line'
import type { ID, SavedView } from './types'

/**
 * Gives the saved view of that id a new name, as a person typed it: cleaned as a file keeps a name. A name of
 * which nothing is kept leaves the view its old one, and so does an id that no view of the list has. Nothing
 * else of the view changes: not its id, its camera, its place in the list, its mark or its slow turn. The one
 * rename of a saved view: the app's (the action `renameView` of the store) and an agent's (`saveView` with
 * `view`, src/api/ops.ts) both come here. Pure but for the list it is handed.
 */
export function renameSavedView(views: readonly SavedView[], id: ID, typed: string): void {
  const view = views.find((one) => one.id === id)
  const name = nameTyped(typed)
  if (view && name) view.name = name
}
