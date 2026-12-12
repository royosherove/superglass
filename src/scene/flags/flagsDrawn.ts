import { standsOnStage } from '../../flags/flagRules'
import type { Flag } from '../../flags/flagRules'
import type { ArchDocument, NodeItem } from '../../model/types'
import type { UIState } from '../../store/uiStore'
import { shapeIsDrawn } from '../breakpoints/markRooms'
import { MOST_FLAGS } from './flagStands'

const NO_FLAGS: readonly NodeItem[] = []

/**
 * The shapes that wear a flag in this drawing, in the order their changes came: of the flags the page keeps
 * for the drawing (src/store/flags.ts), those of a shape that was added or changed, that stands in the open
 * diagram and is drawn itself; the first `MOST_FLAGS` of them. None while a picture or a film is made (the
 * flags are the page's alone), and none during the passage into or out of a diagram inside a shape.
 *
 * A changed connector, layer or step, what was removed and a shape of a diagram that is not open have no flag
 * on the stage: they are counted and walked. A flagged shape of a diagram inside wears its flag once that
 * diagram is open.
 */
export function flagsDrawn(flags: readonly Flag[], doc: ArchDocument, ui: Pick<UIState, 'exporting' | 'diagramTransition'>): readonly NodeItem[] {
  if (flags.length === 0 || ui.exporting || ui.diagramTransition !== null) return NO_FLAGS
  const drawn: NodeItem[] = []
  for (const { changed } of flags) {
    if (drawn.length === MOST_FLAGS) break
    if (changed.kind !== 'shape' || standsOnStage(changed, doc) !== 'here') continue
    const node = doc.nodes[changed.id]
    if (node && shapeIsDrawn(doc, node)) drawn.push(node)
  }
  return drawn
}
