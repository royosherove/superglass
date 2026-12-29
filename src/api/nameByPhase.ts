import type { ArchDocument, NodeItem } from '../model/types'
import { quotedWhole } from './labelSaid'
import { byPhaseSaid } from './zoneByPhase'

/** The sort of a shape as a line of the outline says it: its concept, where it is a ready-made shape, and its kind. */
export function sortSaid({ concept, kind }: Pick<NodeItem, 'concept' | 'kind'>): string {
  return `[${concept ? `${concept}, ` : ''}${kind}]`
}

/** The name and the sort of a shape, in the order and in the words of the head of its line. */
const nameAndSort = (shape: NodeItem): string[] => [quotedWhole(shape.label), sortSaid(shape)]

/**
 * From which phases on a shape is drawn by another name or as another sort (`byPhaseSaid`): the name where it is
 * another and the sort where it is another than the phase before draws
 * (`from p2 on "Second look" [agent, roundedBox], from p3 on "Review"`). A name is said whole: whoever is asked
 * about the shape by its name on the stage looks for that name.
 */
export function nameByPhaseSaid(doc: ArchDocument, shape: NodeItem): string | null {
  return byPhaseSaid(doc, shape, (before, drawn) => {
    const was = nameAndSort(before)
    return nameAndSort(drawn).filter((word, index) => word !== was[index])
  })
}
