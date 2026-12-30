import { wasSort } from '../model/shapeWas'
import type { ArchDocument, NodeItem, ShapeWas } from '../model/types'
import { quotedWhole } from './labelSaid'
import { byPhaseSaid } from './zoneByPhase'

/** What a shape was, as its sort says it. */
function wasSaid(was: ShapeWas): string {
  const sort = wasSort(was)
  return `was ${typeof sort === 'string' ? sort : `a plain ${sort.kind}`}, `
}

/**
 * The sort of a shape as a line of the outline says it: its concept, where it is a ready-made shape, what it was
 * before its drawing was turned to a notation, and its kind (`[c4-container, was service, roundedBox]`).
 */
export function sortSaid({ concept, was, kind }: Pick<NodeItem, 'concept' | 'was' | 'kind'>): string {
  return `[${concept ? `${concept}, ${was === undefined ? '' : wasSaid(was)}` : ''}${kind}]`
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
