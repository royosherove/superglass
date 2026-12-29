import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { FactoryGraph } from '../../../factory/engine'
import type { PlacingRow, SpanWhat } from '../../../factory/traces'
import { formatCount } from '../../../factory'
import { backgroundOf } from '../../../model/backgroundOf'
import type { StationId } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useShapeOnStage } from '../../../store/shapeOnStage'
import { ShapePicture } from '../../inspector/pictures'
import { Select } from '../../kit'
import type { SelectOption } from '../../kit'
import { NO_SHAPE, shapeValue } from './keep'
import { foldWords, howWords, offered, ordered, rankOf, WHAT_WORDS, WINDOW_PAST } from './table'

/**
 * The table of names (docs/traces.md): one row for each NAME of the trace, never one for a span. What it is,
 * the name as text, how many spans carry it, the shape it is placed on (a choice among the shapes that take
 * part in a run, "No shape" among them) and how it came there. Rows with no shape first, then the guesses, then
 * the sure ones, folded. Choosing places every span of that name at once.
 *
 * A name of a trace is untrusted text: it is React text in a `<bdi>`, on one line, as the reader kept it (cut
 * to 200 characters with its true length). It is never markup, a class name, an id or a key of an object.
 */

const ROW = 32
const OVERSCAN = 6
const VIEW = 320

/**
 * A name of the trace as it is shown: text, one line, in its own direction. `lead`: it begins a sentence that
 * goes on after it ("…: done at Support agent after 4 s."), and leaves room on its line for the mark that follows.
 */
export function TraceName({ name, lead }: { name: string; lead?: boolean }) {
  return (
    <bdi className={lead ? 'traces-name traces-name--lead' : 'traces-name'} title={name}>
      {name}
    </bdi>
  )
}

interface Offered {
  id: StationId
  label: string
  family?: string
  concept?: string
  icon: ReactNode
}

function Picture({ id }: { id: StationId }) {
  // A shape of the open diagram has its picture; one inside another shape is named by its text alone.
  const node = useShapeOnStage(id)
  const background = useDoc((s) => backgroundOf(s.doc))
  return node ? <ShapePicture node={node} background={background} size={16} /> : null
}

/** The shapes that take part in a run, by their texts: what a name can be placed on. */
function useShapes(graph: FactoryGraph): Offered[] {
  return useMemo(() => {
    const shapes: Offered[] = []
    for (const [id, station] of graph.stations) {
      if (station.role === 'none') continue
      shapes.push({ id, label: station.label.trim() || 'A shape with no name', family: station.family, concept: station.concept, icon: <Picture id={id} /> })
    }
    return shapes
  }, [graph])
}

export interface NamesTableProps {
  rows: readonly PlacingRow[]
  /** The drawing with each shape named as the stage draws it (`graphAsDrawn`): a person picks by the name in sight. */
  graph: FactoryGraph
  /** The person's choice for a row: a shape, or null for no shape. */
  onChoose: (row: PlacingRow, shape: StationId | null) => void
  /** The row the table opens at, by its key: its fold is open. */
  at?: string | null
}

export function NamesTable({ rows, graph, onChoose, at = null }: NamesTableProps) {
  const shapes = useShapes(graph)
  // Where each row stood when the table opened: a row a person has chosen for stays in sight.
  const [stood] = useState(() => new Map(rows.map((row) => [row.key, rankOf(row)] as const)))
  const { open, sure } = useMemo(() => ordered(rows, stood), [rows, stood])
  const [unfolded, setUnfolded] = useState(() => at !== null && sure.some((row) => row.key === at))
  const [top, setTop] = useState(0)
  const shown = unfolded ? [...open, ...sure] : open
  const windowed = shown.length > WINDOW_PAST
  const first = windowed ? Math.max(0, Math.floor(top / ROW) - OVERSCAN) : 0
  const last = windowed ? Math.min(shown.length, Math.ceil((top + VIEW) / ROW) + OVERSCAN) : shown.length

  // The shapes of the fitting family first (for a tool: the shapes a tool call lands on), each part by its text:
  // one list for each kind of name.
  const options = useMemo((): Record<SpanWhat, Array<SelectOption<string>>> => {
    const list = (what: SpanWhat): Array<SelectOption<string>> => [{ value: NO_SHAPE, label: 'No shape' }, ...offered(what, shapes).map((shape) => ({ value: shape.id, label: shape.label, icon: shape.icon }))]
    return { agent: list('agent'), model: list('model'), tool: list('tool'), step: list('step') }
  }, [shapes])

  return (
    <div className="traces-table" data-testid="traces-table">
      <div role="table" aria-label="Names of this trace" className="traces-table__table">
        <div className="traces-table__head" role="row">
          <span role="columnheader">What</span>
          <span role="columnheader">Name</span>
          <span role="columnheader" className="traces-table__count">
            Spans
          </span>
          <span role="columnheader">Placed on</span>
          <span role="columnheader">How</span>
        </div>
        <div
          role="rowgroup"
          className="traces-table__rows"
          data-windowed={windowed ? '' : undefined}
          style={windowed ? { maxHeight: VIEW } : undefined}
          onScroll={windowed ? (e) => setTop(e.currentTarget.scrollTop) : undefined}
        >
          {windowed && first > 0 && <div style={{ height: first * ROW }} aria-hidden="true" />}
          {shown.slice(first, last).map((row) => (
            <div key={row.key} className="traces-table__row" role="row" data-testid="traces-row" data-how={row.how} data-placed={row.shape === null ? 'no' : 'yes'} data-at={at !== null && row.key === at ? '' : undefined}>
              <span role="cell" className="traces-table__what">
                {row.more !== undefined ? '' : WHAT_WORDS[row.what]}
              </span>
              <span role="cell" className="traces-table__name">
                {row.more !== undefined ? `${formatCount(row.more)} more ${row.more === 1 ? 'name' : 'names'}` : <TraceName name={row.name} />}
              </span>
              <span role="cell" className="traces-table__count">
                {formatCount(row.spans)}
              </span>
              <span role="cell" className="traces-table__shape">
                {row.more !== undefined ? (
                  'No shape'
                ) : (
                  <Select
                    size="sm"
                    aria-label="Placed on"
                    value={shapeValue(row.shape)}
                    options={options[row.what]}
                    onChange={(value) => onChoose(row, value === NO_SHAPE ? null : value)}
                  />
                )}
              </span>
              <span role="cell" className="traces-table__how">
                {howWords(row)}
              </span>
            </div>
          ))}
          {windowed && last < shown.length && <div style={{ height: (shown.length - last) * ROW }} aria-hidden="true" />}
        </div>
      </div>
      {sure.length > 0 && (
        <button type="button" className="traces-table__fold" data-testid="traces-fold" aria-expanded={unfolded} onClick={() => setUnfolded((on) => !on)}>
          <span aria-hidden="true">{unfolded ? '▾' : '▸'}</span> {foldWords(sure)}
        </button>
      )}
    </div>
  )
}
