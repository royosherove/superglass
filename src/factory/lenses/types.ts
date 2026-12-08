import type { Color, ID } from '../../model/types'
import type { FactoryLens } from '../../store/uiStore'

/**
 * What a lens is (docs/design/ai-factory-spec.md, 2.7 and 6.1): one list for every view, what each
 * reads from the drawing and the run, and what the legend lists. Pure: the two imports above are types only.
 */

export interface LensInfo { id: FactoryLens; name: string; about: string; needsRun: boolean }

export interface LensGroup {
  id: string
  name: string            // "Agents", "Read by 6 shapes"
  color: Color | null     // null: no ring
  nodes: ID[]             // in the diagram on the stage
  edges: ID[]
  count: number           // in the whole document: shapes inside shapes are counted
}
export interface LensReading {
  lens: FactoryLens
  groups: LensGroup[]
  /** Everything outside the groups steps back even when no group is lit alone. */
  focus: boolean
  /** One or two sentences: "People stand at Reviewer and Partner." */
  says: string[]
  /**
   * What the lens found that is worth a look: "Never read: Sessions." `finding` is the id of the finding of
   * advice that says the same, when advice has one: then a click goes to it. In this wave advice has no rule
   * about stores or records (Build's own rules come later, 15.4), so it is absent and the line is words only.
   */
  found: Array<{ say: string; finding?: string }>
}
