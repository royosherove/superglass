import { openFromWorkspace } from '../persistence/recentList'
import { openWorkspaceDiagram } from './sync'

/**
 * Opens the workspace diagram `id` in place of the diagram on the stage, for whoever knows it by its id alone (a
 * kept chat that is about it): by the one road a workspace row of File, Recent diagrams takes
 * (`openFromWorkspace`). What the stage holds as the workspace answers is put away as before any replacement, so
 * "Reopen previous diagram" goes back to it, and the tab is linked to the diagram as `?doc=<id>` links one.
 * Resolves to whether the diagram took the stage. Where it could not be had, the stage is as it was and the link
 * has said why when the workspace answered; where no server answers at all, nothing is said of a diagram that has
 * no row. Null where the person went on to another drawing, or to another open, before the workspace answered:
 * the stage is where they chose to be, and that is no failure to tell them of.
 */
export function openDiagramOfWorkspace(id: string): Promise<boolean | null> {
  return openFromWorkspace(id, openWorkspaceDiagram)
}
