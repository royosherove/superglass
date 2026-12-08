import type { ArchDocument, ID } from '../../model/types'
import { isExample } from '../../persistence/builtInExample'
import { slotElsewhere } from '../../persistence/documents'
import { linkedPlace } from '../../persistence/opened'
import { openRecentRow, recentRows } from '../../persistence/recentList'
import type { RecentRow } from '../../persistence/recentList'
import { openWorkspaceDiagram } from '../../remote'
import type { Place } from '../../visited/history'

/**
 * The drawings that hold visited places: what each was called, which row of File, Recent diagrams opens it
 * again, and which copy of an example a later copy of that example stands for.
 */

/**
 * A drawing as it was at the last visit in it: its name, and its place in the workspace where it lives there;
 * and, once it has left the stage, the drawing itself as it left.
 */
const known = new Map<ID, { name: string; place: string | null; asItLeft?: ArchDocument }>()

/** Notes the drawing a visit was made in. */
export function noteDrawing(doc: ArchDocument): void {
  known.set(doc.id, { name: doc.name, place: linkedPlace() })
}

/** The name a place's drawing had at the last visit in it. */
export function drawingName(place: Place): string | undefined {
  return known.get(place.drawing)?.name
}

/** A drawing with a visited place that is not on the stage, as it was when it left; undefined where it was never seen to leave. */
export function asItLeft(drawing: ID): ArchDocument | undefined {
  return known.get(drawing)?.asItLeft
}

/** The drawings a row of File, Recent diagrams opens, as far as they are known here. */
function drawingsOf(row: RecentRow): ID[] {
  const { opens } = row
  if (opens === null) return []
  if (opens.from === 'kept' || opens.from === 'file') return [opens.id]
  if (opens.from === 'slot') return [slotElsewhere()?.id].filter((id) => id !== undefined)
  return [...known].filter(([, drawing]) => drawing.place === opens.place).map(([id]) => id)
}

/**
 * The row of File, Recent diagrams that opens each drawing. Where two rows open one drawing (a kept copy with
 * work that was never saved, and its file) the kept copy's is the row: the file's reads the file as it is on
 * disk, without that work. It reads the browser's storage: asked when the drawing on the stage changes and at a
 * press of an arrow, never at a draw.
 */
function rowsThatOpen(): Map<ID, RecentRow> {
  const rows = new Map<ID, RecentRow>()
  for (const row of recentRows()) {
    for (const id of drawingsOf(row)) if (!rows.has(id) || row.opens?.from === 'kept') rows.set(id, row)
  }
  return rows
}

/** The drawings, other than the open one, that File, Recent diagrams opens. */
export function drawingsRecentOpens(): Set<ID> {
  return new Set(rowsThatOpen().keys())
}

/**
 * Puts the drawing of a visited place on the stage again BY FILE'S OWN ROAD, as choosing its row of File, Recent
 * diagrams does: the drawing that is left is put away with its unkept work, and the app's own "Reopened …" is
 * the one message. Nothing happens where no row opens it any more.
 */
export async function openDrawing(drawing: ID): Promise<void> {
  const row = rowsThatOpen().get(drawing)
  if (row) await openRecentRow(row, openWorkspaceDiagram)
}

/** The example nobody changed that left the stage, by its name: an example gets a new id at every opening. */
const examplesLeft = new Map<string, ID>()

/**
 * Notes a drawing that leaves the stage: as it left, where a place was visited in it (its places are held so
 * until it is on the stage again); and by its name, where it is an example as the examples give it.
 */
export function noteDrawingLeft(left: ArchDocument): void {
  const drawing = known.get(left.id)
  if (drawing) known.set(left.id, { ...drawing, asItLeft: left })
  if (isExample(left)) examplesLeft.set(left.name, left.id)
}

/**
 * The copy that left the stage before of the example that came onto it, where the drawing that came is an
 * example as the examples give it: the places of that copy are the new copy's.
 */
export function copyThatLeft(came: ArchDocument): ID | null {
  return (isExample(came) && examplesLeft.get(came.name)) || null
}

/**
 * What is known of the copy that left is known of the copy that came. Without it a new copy that is left again
 * with no visit in it would have no name for the arrows to say.
 */
export function sameDrawing(left: ID, came: ID): void {
  const drawing = known.get(left)
  if (!drawing) return
  known.delete(left)
  known.set(came, drawing)
}
