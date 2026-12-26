import type { ComponentType } from 'react'
import { entryOf } from '../../files/table'
import { decisionsOf } from '../../model/decisions'
import { opensItsLink } from '../../model/linkedDiagram'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { decisionsAboutItems } from '../decisions/about'
import { DefinitionBody } from '../definition/DefinitionBody'
import { allSlots } from '../definition/needs'
import { foldTitle } from '../decisions/words'
import { SECTION } from '../explain/words'
import { barsHaveSheet } from '../sankeySheet/rows'
import { BarAmounts } from '../sankeySheet/SankeySheet'
import { AMOUNTS } from '../sankeySheet/words'
import { AboutBody, DecisionsBody, ExplainBody, FileBody, FlowBody, InsideBody, LinkedBody, RunBody } from './partBodies'
import type { BodyProps } from './partBodies'
import { drawnBy, PART, PART_TITLE } from './partNames'
import type { PartId, PartView } from './partNames'
import { Geometry, Placement, ShapeColours, ShapeIdentity } from './shapeBodies'

/**
 * EVERYTHING A SHAPE HAS, AS ONE LIST OF PARTS. The right bar and the dialog of a shape's options are two views
 * of this list: each asks it which parts are there for the selected shapes, what each is called and what its
 * fields are, and draws its own frame round them (sections that fold; tabs), each part's fields through `PartBody`
 * (PartBody.tsx). So a field that is added to a part, or a part that is added here, is in both views or in
 * neither (shapeParts.test.tsx holds the two equal), but for the row "State" under the name, which the right bar
 * alone has, and for a part that names its one view (`only`): the amounts of a bar of a Sankey, which the dialog
 * alone draws.
 */

/** What both views know of the selection the parts are about. */
export interface PartSelection {
  /** The selected shapes, and their ids in the same order. */
  nodes: NodeItem[]
  ids: ID[]
  /** The interface is AI factory. */
  factory: boolean
  /** A connector is selected too: then only what is worth saying of many things at once is there. */
  together: boolean
}

export interface ShapePart {
  id: PartId
  /** The right bar's word for it, which both views show over it: for the decisions with how many there are. */
  title: string | ((selection: PartSelection, doc: ArchDocument) => string)
  /** THE ONE PLACE that says for which shapes and in which interface the part is there. */
  shows: (selection: PartSelection, doc: ArchDocument) => boolean
  /** Its fields with no frame: no title, no fold, no panel round them (shapeBodies.tsx; partBodies.tsx where they stand in another folder). */
  Body: ComponentType<BodyProps>
  /** The one view that draws it, where the other does not. */
  only?: PartView
}

/** Shapes alone are selected. */
const alone = (selection: PartSelection): boolean => !selection.together
/** One shape and nothing else: a diagram of its own and a file are a matter for one shape. */
const single = (selection: PartSelection): boolean => alone(selection) && selection.nodes.length === 1
const inFactory = (selection: PartSelection): boolean => selection.factory
/** One Diagram shape: its gesture opens the diagram it links to, so that link is what it has in place of a diagram inside. */
const linking = (selection: PartSelection): boolean => single(selection) && opensItsLink(selection.nodes[0])

/** The parts, in the right bar's order (the decisions where they stand when the selection has one). */
export const SHAPE_PARTS: readonly ShapePart[] = [
  { id: PART.explain, title: SECTION, shows: () => true, Body: ExplainBody },
  { id: PART.needs, title: PART_TITLE.needs, shows: (selection) => allSlots(selection.nodes), Body: DefinitionBody },
  {
    id: PART.decisions,
    title: (selection, doc) => foldTitle(decisionsAboutItems(doc, selection.ids, []).length),
    // Basic stays as it is until the drawing has a decision.
    shows: (selection, doc) => selection.factory || decisionsOf(doc).length > 0,
    Body: DecisionsBody,
  },
  { id: PART.run, title: PART_TITLE.run, shows: inFactory, Body: RunBody },
  { id: PART.about, title: PART_TITLE.about, shows: inFactory, Body: AboutBody },
  { id: PART.file, title: PART_TITLE.file, shows: (selection, doc) => single(selection) && entryOf(doc, selection.nodes[0].file) !== undefined, Body: FileBody },
  { id: PART.name, title: PART_TITLE.name, shows: alone, Body: ShapeIdentity },
  { id: PART.colours, title: PART_TITLE.colours, shows: alone, Body: ShapeColours },
  { id: PART.linked, title: PART_TITLE.linked, shows: linking, Body: LinkedBody },
  { id: PART.inside, title: PART_TITLE.inside, shows: (selection) => single(selection) && !linking(selection), Body: InsideBody },
  { id: PART.geometry, title: PART_TITLE.geometry, shows: alone, Body: Geometry },
  { id: PART.placement, title: PART_TITLE.placement, shows: alone, Body: Placement },
  // AI factory has no trace of the data flow, as Basic has none of a run.
  { id: PART.flow, title: PART_TITLE.flow, shows: (selection) => alone(selection) && !selection.factory, Body: FlowBody },
  // A sheet is the size of the dialog: the right bar keeps to what it showed of a bar.
  { id: PART.amounts, title: AMOUNTS, shows: (selection, doc) => alone(selection) && barsHaveSheet(doc, selection.ids), Body: BarAmounts, only: 'dialog' },
]

/** The parts that a view draws for the selection, by id, in the list's order; none where no shape is selected. */
export function partsShown(selection: PartSelection, doc: ArchDocument, view: PartView = 'bar'): PartId[] {
  if (selection.nodes.length === 0) return []
  return SHAPE_PARTS.filter((part) => drawnBy(view, part.only) && part.shows(selection, doc)).map((part) => part.id)
}

/** The same for a component, which is drawn again only when a part comes or goes. */
export function usePartsShown(selection: PartSelection, view: PartView = 'bar'): ReadonlySet<PartId> {
  const said = useDoc((s) => partsShown(selection, s.doc, view).join(' '))
  return new Set(SHAPE_PARTS.map((part) => part.id).filter((id) => said.split(' ').includes(id)))
}

/** What a part is called for this selection. */
export function partTitle(id: PartId, selection: PartSelection, doc: ArchDocument): string {
  const title = SHAPE_PARTS.find((part) => part.id === id)?.title ?? ''
  return typeof title === 'string' ? title : title(selection, doc)
}
