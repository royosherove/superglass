import { coloursStanding, legendsStanding } from '../../api/legendStanding'
import { heldInAll } from '../../model/held'
import { lineStylesInUse } from '../../model/lineStylesInUse'
import type { ArchDocument, Color, ID } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { openAlong } from '../../remote/glide'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { currentDoc, keepShown, layerForNewShapes, layerTakingShapes, selectFromKeyboard, toast } from '../context'
import type { CommandDef } from '../meta'
import { COLOURS_COMMAND, COLOURS_HINT, COLOURS_TITLE, LEGEND_COMMAND, LEGEND_HINT, LEGEND_REFUSED, LEGEND_TITLE, legendAdded, legendMadeAnew, NO_FILL_TO_LIST, NO_LINE_TO_LIST } from './legendOfLinesWords'

/**
 * "Add a legend of the lines": a row of the list of commands that runs the operation `addLegend` (api/ops.ts) on
 * the open diagram. The operation makes the legend and finds the one that stands; here a person's layer is
 * asked, the drawing that the operation answers goes into the store as one step of Undo, and one sentence says
 * what was laid. The operations are loaded when the row is run, not with the page.
 *
 * "Add a legend of the colours…" opens a window (src/ui/legendColours) where a person says what each fill means,
 * and the window lays the legend by the same hand. A diagram has one legend: each command keeps the rows that the
 * other laid.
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
function refusalSaid(drawing: ArchDocument, legend: readonly ID[], rowsMost: number, colours: number): string {
  const kinds = kindsWithout(drawing, legend)
  if (heldInAll(drawing).shapes - legend.length + 1 + 2 * (colours + Math.min(kinds, rowsMost)) > LIMITS.nodes) return LEGEND_REFUSED.full
  return kinds + colours > 0 ? LEGEND_REFUSED.edge : LEGEND_REFUSED.other
}

/** Lays a whole drawing over the draft of the store: every key as the drawing has it, and none that it no longer has. */
function layOver(draft: ArchDocument, drawing: ArchDocument): void {
  for (const key of Object.keys(draft)) if (!Object.hasOwn(drawing, key)) delete draft[key as keyof ArchDocument]
  Object.assign(draft, drawing)
}

/** A colour and what a person says of it. */
export interface SaidOfColour {
  colour: Color
  words: string
}

/**
 * Lays the legend of the open diagram, or makes the one that stands anew in its place. A first legend goes to
 * the layer in hand; one that stands keeps its layer and its corner, so the operation is told neither. A layer
 * that is hidden or locked takes none, and `context.ts` says why. The answer: whether a legend was laid.
 */
export async function layLegend(asked: { colours?: readonly SaidOfColour[]; connectors?: boolean }): Promise<boolean> {
  const [{ applyOps }, { LEGEND_ROWS_MOST }] = await Promise.all([import('../../api/ops'), import('../../api/lineLegendRows')])
  const drawing = currentDoc()
  const colours = Object.fromEntries((asked.colours ?? []).map(({ colour, words }) => [colour, words]))
  const said = Object.keys(colours).length
  const stood = legendsStanding(drawing)
  const before = stood.zones.at(0)
  const layer = before ? layerTakingShapes(before.layerId) : layerForNewShapes()
  if (!layer) return false
  let answer: ReturnType<typeof applyOps>
  try {
    answer = applyOps(drawing, [{ op: 'addLegend', ...(drawing.openDiagramId != null && { diagram: drawing.openDiagramId }), ...(!before && { layer: layer.id }), ...(said > 0 && { colours, ...(asked.connectors !== undefined && { connectors: asked.connectors }) }) }])
  } catch {
    toast(refusalSaid(drawing, stood.shapes, LEGEND_ROWS_MOST, said), 'error')
    return false
  }
  // The operation answers the drawing with its root open: the diagrams that the stage has open are opened again.
  const laid = openAlong(answer.doc, (drawing.trail ?? []).map((frame) => frame.viaNodeId))
  useDoc.getState().apply((draft) => layOver(draft, laid))
  // A drawing that is held read only, or that would hold more than its file may, took nothing and said so.
  if (currentDoc() === drawing) return false
  const { ids = [], removedConnectors = [], removedLoops = [] } = answer.results[0]
  keepShown(ids)
  selectFromKeyboard(ids.slice(0, 1))
  // One zone, then a sample and a text a row, the colours first.
  const rows = (ids.length - 1) / 2 - said
  const counts = { colours: said, rows, unlisted: rows === 0 ? 0 : lineStylesInUse(currentDoc()).length - rows }
  toast(before ? legendMadeAnew(counts, { stay: stood.changed, connectorsGone: removedConnectors.length, loopsGone: removedLoops.length }) : legendAdded(counts), 'success')
  return true
}

/** The most letters that the words of one colour may have, as the operation takes them (LEGEND_WORDS_MOST of ../../api/colourLegendRows.ts, which comes with the operations). */
export const COLOUR_WORDS_MOST = 80

/** What a person wrote beside each colour of the legend that stands, as the operation takes it: on one line, within its bound. */
export function coloursSaid(drawing: ArchDocument): SaidOfColour[] {
  return coloursStanding(drawing, drawing.settings)
    .map(({ colour, words }) => ({ colour, words: words.replace(/\s+/g, ' ').trim().slice(0, COLOUR_WORDS_MOST).replace(/[\ud800-\udbff]$/, '') }))
    .filter(({ words }) => words !== '')
}

/** The legend of the lines, with what the legend that stands says of colours kept above them. */
async function addLegendOfLines(): Promise<void> {
  await layLegend({ colours: coloursSaid(currentDoc()), connectors: true })
}

/** Whether the open diagram has a shape with a fill that is no part of its legend. */
function hasFill(): boolean {
  const drawing = currentDoc()
  const legend = new Set(legendsStanding(drawing).shapes)
  return Object.values(drawing.nodes).some((node) => node.kind !== 'text' && !legend.has(node.id))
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
    {
      id: COLOURS_COMMAND,
      title: COLOURS_TITLE,
      group: 'Insert',
      run: () => useUI.getState().openDialog('legendColours'),
      enabled: hasFill,
      meta: { hint: () => (coloursSaid(currentDoc()).length > 0 ? COLOURS_HINT.again : COLOURS_HINT.first), unavailable: () => (hasFill() ? undefined : NO_FILL_TO_LIST) },
    },
  ]
}
