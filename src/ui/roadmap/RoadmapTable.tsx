import { useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import type { Roadmap, RoadmapRow } from '../../api/roadmap'
import { DONE_MEANS, newsSaid, noNumbersSaid, numberSaid, problemsSaid, roadmapColumns, roadmapHead, WORKING_OUT } from '../../api/roadmapText'
import type { RoadmapNumber } from '../../api/roadmapText'
import { scenariosListed } from '../../model/scenarioNamed'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cx, Select } from '../kit'
import { InRoomOf } from '../phases/InRoomOf'
import { readNumbersNow, useRoadmapNumbers } from './numbers'
import './roadmap.css'
import { SCENARIO_LABEL } from './words'

/**
 * THE ROADMAP'S TABLE, the one of the window: its head line, the scenario's chooser and a row a phase. The sheet
 * "Roadmap" mounts it and so does the dock of the view "Phases": what a row says is written here once.
 *
 * THE ROW'S FORM. `whole`, the sheet's: a number with, under it, what it was and whether that is better, and
 * under every row that the scenario does not fit it. `line`, the dock's: ONE LINE A ROW: a number with its
 * verdict ("42 a day (better)"), what it was in the cell's tooltip and to a screen reader, and the line under a
 * row for the row in hand alone, on one line.
 *
 * THE KEYBOARD: the arrows, Home and End walk the rows; Enter (or a press on a row) shows that row's phase;
 * Escape is told to whoever mounts the table. While a run is being worked out the table steps back and the head
 * says so: an old number is never shown as new.
 */
export interface RoadmapTableProps {
  /** The phase of the row in hand: marked, brought into sight, and where the keyboard enters. Null: no row is marked. */
  inHand: ID | null
  form: 'whole' | 'line'
  /** True: the keyboard is put on the row in hand (the first row when none is) once the rows stand, and `onKeyboard` is told. */
  keyboard: boolean
  onKeyboard?: () => void
  /** The keyboard came onto a row. */
  onPick?: (phase: ID) => void
  /** A press on a row, or Enter on it. */
  onShow: (phase: ID) => void
  /** Escape on a row. Absent: the key is left to whatever holds the table (a dialog closes by it). */
  onLeave?: () => void
}

/** The measures of the table, in the columns' order. */
const MEASURES: readonly RoadmapNumber[] = ['done', 'leadTime', 'costEach']

/** What a number was and whether that is better, as the sheet says it under the number: "was 16 a day (better)". */
function wasSaid(was: string, judged: string | null): string {
  return `was ${was}${judged === null ? '' : ` (${judged})`}`
}

/** One number: with what it was under it (`whole`), or with its verdict beside it and what it was in the tooltip (`line`). */
function NumberCell({ row, which, form }: { row: RoadmapRow; which: RoadmapNumber; form: RoadmapTableProps['form'] }) {
  const said = numberSaid(row, which)
  if (!said || said.was === null) return <td className="roadmap__number">{said?.now ?? '–'}</td>
  const was = wasSaid(said.was, said.judged)
  if (form === 'whole')
    return (
      <td className="roadmap__number">
        {said.now}
        <span className="roadmap__was">{was}</span>
      </td>
    )
  const whole = `${said.now}, ${was}`
  return (
    <td className="roadmap__number" title={whole} aria-label={whole}>
      {said.now}
      {said.judged !== null && ` (${said.judged})`}
    </td>
  )
}

/** The row of one phase and, under it, that the scenario does not fit the phase. */
function PhaseRows({ roadmap, row, inHand, keyboardStop, form, onPick, onShow, register }: { roadmap: Roadmap; row: RoadmapRow; inHand: boolean; keyboardStop: boolean; form: RoadmapTableProps['form']; onPick: () => void; onShow: () => void; register: (el: HTMLTableRowElement | null) => void }) {
  const under = form === 'whole' || inHand ? problemsSaid(roadmap, row) : []
  return (
    <>
      <tr ref={register} className={cx('roadmap__row', inHand && 'is-in-hand')} tabIndex={keyboardStop ? 0 : -1} aria-selected={inHand} onFocus={onPick} onClick={onShow} data-roadmap="row" data-phase={row.phase.id}>
        <th scope="row" className="roadmap__phase" title={row.phase.name}>
          {row.phase.name}
        </th>
        {newsSaid(row).map((news) => (
          <td key={news.head}>{news.count}</td>
        ))}
        {!roadmap.picture &&
          (row.ran ? (
            <>
              {MEASURES.map((which) => (
                <NumberCell key={which} row={row} which={which} form={form} />
              ))}
              <td>{row.waitsMost ?? 'Nothing waits'}</td>
            </>
          ) : (
            <td colSpan={MEASURES.length + 1} className="roadmap__none">
              {noNumbersSaid(row)}
            </td>
          ))}
      </tr>
      {under.length > 0 && (
        <tr className="roadmap__under" data-roadmap="under">
          <td colSpan={roadmapColumns(roadmap).length} title={form === 'line' ? under.join(' ') : undefined}>
            {under.map((problem) => (
              <span key={problem}>{problem}</span>
            ))}
          </td>
        </tr>
      )}
    </>
  )
}

export function RoadmapTable({ inHand, form, keyboard, onKeyboard, onPick, onShow, onLeave }: RoadmapTableProps) {
  const doc = useDoc((s) => s.doc)
  const roadmap = useRoadmapNumbers((s) => s.roadmap)
  const working = useRoadmapNumbers((s) => s.working)
  const rowEls = useRef(new Map<ID, HTMLTableRowElement>())
  const rows = roadmap?.rows ?? []
  const ready = rows.length > 0
  const rowInHand = rows.find((row) => row.phase.id === inHand)
  const stop = rowInHand ?? rows[0]

  // The table may be drawn on a drawing whose numbers nobody asked for yet: they are read now, not after the rest.
  useEffect(() => void readNumbersNow(), [])
  useEffect(() => {
    if (!ready || !keyboard) return
    rowEls.current.get(stop.phase.id)?.focus()
    onKeyboard?.()
    // Only when it is asked, once the rows stand: a later render must not take the keyboard from where a person put it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, keyboard])
  // The row in hand is brought into sight by the least move, where the rows scroll: when another phase is taken in
  // hand, and when its row first stands (a phase just added has no row until its numbers are worked out).
  useEffect(() => {
    if (inHand !== null) rowEls.current.get(inHand)?.scrollIntoView?.({ block: 'nearest' })
  }, [inHand, rowInHand !== undefined])

  const walk = (event: KeyboardEvent): void => {
    const at = rows.findIndex((row) => rowEls.current.get(row.phase.id) === event.target)
    if (at < 0) return
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key]
    if (to !== undefined) {
      event.preventDefault()
      rowEls.current.get(rows[Math.max(0, Math.min(rows.length - 1, to))].phase.id)?.focus()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      onShow(rows[at].phase.id)
    } else if (event.key === 'Escape' && onLeave) {
      event.preventDefault()
      event.stopPropagation()
      onLeave()
    }
  }

  return (
    <>
      <div className="roadmap__head">
        <p data-roadmap="head" aria-live="polite">
          {roadmap && !working ? roadmapHead(roadmap) : <InRoomOf stood={roadmap ? roadmapHead(roadmap) : undefined}>{WORKING_OUT}</InRoomOf>}
        </p>
        <label className="roadmap__scenario">
          {SCENARIO_LABEL}
          <Select aria-label={SCENARIO_LABEL} value={roadmap?.scenario?.id ?? null} options={scenariosListed(doc, roadmap?.scenario?.id).map((scenario) => ({ value: scenario.id, label: scenario.name }))} onChange={(id) => useUI.getState().setScenario(id)} />
        </label>
      </div>
      {roadmap && ready && (
        <div className="roadmap__frame">
          <table className={cx('roadmap__table', working && 'is-stale')} aria-busy={working}>
            <thead>
              <tr>
                {roadmapColumns(roadmap).map((column) => (
                  <th key={column} scope="col" title={column === 'Done' ? DONE_MEANS : undefined}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody onKeyDown={walk}>
              {rows.map((row) => (
                <PhaseRows
                  key={row.phase.id}
                  roadmap={roadmap}
                  row={row}
                  inHand={row.phase.id === inHand}
                  keyboardStop={row === stop}
                  form={form}
                  onPick={() => onPick?.(row.phase.id)}
                  onShow={() => onShow(row.phase.id)}
                  register={(el) => {
                    if (el) rowEls.current.set(row.phase.id, el)
                    else rowEls.current.delete(row.phase.id)
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
