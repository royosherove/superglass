import { legendsStanding } from '../../api/legendStanding'
import { heldInAll } from '../../model/held'
import { lineStylesInUse } from '../../model/lineStylesInUse'
import type { ArchDocument, ID } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { openAlong } from '../../remote/glide'
import { useDoc } from '../../store/docStore'
import { currentDoc, keepShown, layerForNewShapes, layerTakingShapes, selectFromKeyboard, toast } from '../context'
import type { CommandDef } from '../meta'
import { LEGEND_COMMAND, LEGEND_HINT, LEGEND_REFUSED, LEGEND_TITLE, legendAdded, legendMadeAnew, NO_LINE_TO_LIST } from './legendOfLinesWords'

/**
 * "Add a legend of the lines": a row of the list of commands that runs the operation `addLegend` (api/ops.ts) on
 * the open diagram. The operation makes the legend and finds the one that stands; here a person's layer is
 * asked, the drawing that the operation answers goes into the store as one step of Undo, and one sentence says
 * what was laid. The operations are loaded when the row is run, not with the page.
 */

/** Why the row is greyed, in one sentence; nothing where the open diagram has a connector that a legend lists. */
function whyNot(): string | undefined {
  const drawing = currentDoc()
  if (lineStylesInUse(drawing).length > 0) return undefined
  return Object.keys(drawing.edges).length === 0 ? NO_LINE_TO_LIST.none : NO_LINE_TO_LIST.bands
}

/** The kinds of line that are left to list once the shapes of a legend went, with every connector that ends at one of them. */
function kindsWithout(drawing: ArchDocument, legend: readonly ID[]): number {
  const gone = new Set(legend)
  const edges = Object.fromEntries(Object.entries(drawing.edges).filter(([, edge]) => !gone.has(edge.source.nodeId) && !gone.has(edge.target.nodeId)))
  return lineStylesInUse({ ...drawing, edges }).length
}

/**
 * Why the operation refused, told by what the drawing holds and never by the sentence of the operation, which
 * speaks to an agent: a full document by its count of shapes; the edge of the world where the document is not
 * full and lines are left to list; any other refusal plainly.
 */
function refusalSaid(drawing: ArchDocument, legend: readonly ID[], rowsMost: number): string {
  const kinds = kindsWithout(drawing, legend)
  if (heldInAll(drawing).shapes - legend.length + 1 + 2 * Math.min(kinds, rowsMost) > LIMITS.nodes) return LEGEND_REFUSED.full
  return kinds > 0 ? LEGEND_REFUSED.edge : LEGEND_REFUSED.other
}

/** Lays a whole drawing over the draft of the store: every key as the drawing has it, and none that it no longer has. */
function layOver(draft: ArchDocument, drawing: ArchDocument): void {
  for (const key of Object.keys(draft)) if (!Object.hasOwn(drawing, key)) delete draft[key as keyof ArchDocument]
  Object.assign(draft, drawing)
}

/**
 * Lays the legend of the open diagram, or makes the one that stands anew in its place. A first legend goes to
 * the layer in hand; one that stands keeps its layer and its corner, so the operation is told neither. A layer
 * that is hidden or locked takes none, and `context.ts` says why.
 */
async function addLegendOfLines(): Promise<void> {
  const [{ applyOps }, { LEGEND_ROWS_MOST }] = await Promise.all([import('../../api/ops'), import('../../api/lineLegendRows')])
  const drawing = currentDoc()
  const stood = legendsStanding(drawing)
  const before = stood.zones.at(0)
  const layer = before ? layerTakingShapes(before.layerId) : layerForNewShapes()
  if (!layer) return
  let answer: ReturnType<typeof applyOps>
  try {
    answer = applyOps(drawing, [{ op: 'addLegend', ...(drawing.openDiagramId != null && { diagram: drawing.openDiagramId }), ...(!before && { layer: layer.id }) }])
  } catch {
    toast(refusalSaid(drawing, stood.shapes, LEGEND_ROWS_MOST), 'error')
    return
  }
  // The operation answers the drawing with its root open: the diagrams that the stage has open are opened again.
  const laid = openAlong(answer.doc, (drawing.trail ?? []).map((frame) => frame.viaNodeId))
  useDoc.getState().apply((draft) => layOver(draft, laid))
  // A drawing that is held read only, or that would hold more than its file may, took nothing and said so.
  if (currentDoc() === drawing) return
  const { ids = [], removedConnectors = [], removedLoops = [] } = answer.results[0]
  keepShown(ids)
  selectFromKeyboard(ids.slice(0, 1))
  // One zone, then a sample and a text a row.
  const rows = (ids.length - 1) / 2
  const counts = { rows, unlisted: lineStylesInUse(currentDoc()).length - rows }
  toast(before ? legendMadeAnew(counts, { stay: stood.changed, connectorsGone: removedConnectors.length, loopsGone: removedLoops.length }) : legendAdded(counts), 'success')
}

export function legendOfLinesCommands(): CommandDef[] {
  return [
    {
      id: LEGEND_COMMAND,
      title: LEGEND_TITLE,
      group: 'Insert',
      // No word of “key”, “colours” or “explain” here: those words lead to other commands in the list (palette/firstRows.ts).
      keywords: 'connector styles dashes sample',
      run: addLegendOfLines,
      enabled: () => whyNot() === undefined,
      meta: { hint: () => (legendsStanding(currentDoc()).zones.length > 0 ? LEGEND_HINT.again : LEGEND_HINT.first), unavailable: whyNot },
    },
  ]
}
