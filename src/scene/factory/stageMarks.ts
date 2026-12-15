import { factoryGraph, graphOfRun, stageScope, useRun } from '../../factory'
import type { MovingItem, RestingItem } from '../../factory/engine'
import type { ArchDocument, Color, FactoryRun, MarkForm, Seconds, StationId, WorkMark } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { carriedMarks } from '../../workMark/carried'
import type { CarriedMarks } from '../../workMark/carried'
import { countMarks, markedStations } from '../../workMark/marked'
import { fromShape } from '../../workMark/words'
import { UNKNOWN_MARK } from './marks'

/**
 * The marks of the run on the stage: the mark a piece of work is drawn with where it carries one
 * (`src/workMark`), and the shape each of those marks comes from, for the legend. Read from the stores as
 * they stand. With no shape marked, or no run on the stage, it says so at once and reads nothing of the record:
 * a drawing with no mark is drawn as it always was, and costs what it always did.
 *
 * What is kept between two readings is kept for as long as it holds: which shapes are marked for one document,
 * and the marks carried for one record and one set of marked shapes (a colour that changes keeps them).
 */

interface Marked {
  doc: ArchDocument
  /** The marked shapes by the ids a run knows shapes by. */
  marks: ReadonlyMap<StationId, WorkMark>
  shapes: ReadonlySet<StationId>
}

const NO_MARKS: ReadonlyMap<StationId, WorkMark> = new Map()

let marked: Marked | null = null
let carried: CarriedMarks | null = null

function markedNow(): Marked {
  const { doc } = useDoc.getState()
  if (marked?.doc !== doc) {
    // The factory is read only where a shape is marked: a drawing with no mark asks nothing of it.
    const marks = countMarks(doc) === 0 ? NO_MARKS : markedStations(doc, factoryGraph().stations)
    marked = { doc, marks, shapes: new Set(marks.keys()) }
  }
  return marked
}

function carriedNow(run: FactoryRun, shapes: ReadonlySet<StationId>): CarriedMarks {
  if (!carried?.of(run, shapes)) carried = carriedMarks(run, graphOfRun(), shapes)
  return carried
}

/** The mark of a shape as the document has it now, by the id a run knows the shape by; undefined where it has none. */
export function markOfShape(id: StationId): WorkMark | undefined {
  return markedNow().marks.get(id)
}

/** One line of the legend: a mark that work of the run carries (its colour, and its glyph and form where it has them), and the shape it comes from. */
export interface StageMark extends WorkMark {
  /** The marked shape, by the id a run knows it by. */
  id: StationId
  /** What the shape is called. */
  name: string
}

/**
 * The mark a piece of work is drawn with where the stage's picture of a moment has it (`RunFrame.moving`,
 * `resting`), where it carries one (null from the function: it carries none). Asked by where it is drawn
 * and not by the clock alone: the picture of a step shows a piece before hops it makes in the same instant,
 * and it has not left a shape it is still drawn at. Null where no shape is marked or no run is on the stage.
 */
export function stageMarkOf(): ((piece: MovingItem | RestingItem, time: Seconds) => WorkMark | null) | null {
  const { run, alone } = useRun.getState()
  const { marks, shapes } = markedNow()
  if (!run || marks.size === 0) return null
  const carries = carriedNow(run, shapes)
  // A picture names shapes and connectors as the diagram on the stage does; the record, with the shapes they are inside.
  const scope = alone ? '' : stageScope()
  const inside = scope === '' ? '' : `${scope}/`
  return (piece, time) => {
    const from = carries.at(piece.item, time, 'edgeId' in piece ? { link: inside + piece.edgeId, back: piece.back } : { shape: inside + piece.nodeId })
    return from === null ? null : (marks.get(from) ?? null)
  }
}

/**
 * The marks as the legend in the picture lists them after the kinds of work (`LegendPlate.tsx`): a tile of the
 * mark's colour, in the mark's form where it has one, with the mark's own glyph, or with the plain dot where it
 * has none, since work of any kind may carry it; and "from" with its shape's name.
 */
export function plateMarks(): Array<{ name: string; color: Color; glyph: string; form?: MarkForm }> {
  return stageMarks().map((mark) => ({ name: fromShape(mark.name), color: mark.color, glyph: mark.glyph ?? UNKNOWN_MARK, ...(mark.form === undefined ? {} : { form: mark.form }) }))
}

/**
 * The marks that work of the run on the stage wears at some moment, in the order work first took them: each
 * names a shape that work started at or reached with no mark, never one that marked work only passed.
 */
export function stageMarks(): StageMark[] {
  const { run } = useRun.getState()
  const { marks, shapes } = markedNow()
  if (!run || marks.size === 0) return []
  const { stations } = graphOfRun()
  return carriedNow(run, shapes)
    .worn()
    .flatMap((id) => {
      const mark = marks.get(id)
      return mark ? [{ ...mark, id, name: stations.get(id)?.label ?? '' }] : []
    })
}
