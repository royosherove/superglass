import { ChevronDown, ChevronRight, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { formatCount, openScenario, useRun } from '../../../../factory'
import type { RunState } from '../../../../factory'
import { whatIfOf } from '../../../../factory/simulate'
import type { ID } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { useGraphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { cx, IconButton } from '../../../kit'
import { runOr, useShellCommand } from '../../useShellCommand'
import { whatIfActions } from '../../whatIfActions'
import { useSession } from '../session'
import { COLUMNS, dockOf, NOT_RUN_YET, TRIALS_TITLE, TRIED_COMPARED, TRIED_TITLE } from './model'
import type { DockRow } from './model'
import { triedWithDrawing } from './rows'
import './dock.css'

/**
 * The dock "Tried" (ai-factory-toc.md, T3.5): the product's one table of runs. "No what-if", then every what-if
 * of the scenario, each with what its run came to and where the bottleneck was, compared with "No what-if"; the
 * trials of "Prove it" that are in no file under one fold; the rounds before, muted, each under the line that
 * names its ground. Enter or a click puts a row on the stage, which runs it; pointing at a row lights what it
 * changes. The view works no run out and keeps no result: the numbers are the runtime's trail's
 * (`useRun.tried`), the rows the view's pure half's (`triedRows`, handed the drawing: `./rows.ts`).
 */

/** The shell's command that shows or hides the dock (the key Y, T3.5): what the dock's "Close" runs. */
const DOCK_COMMAND = 'factory.dock'

/** The shapes and connectors of the open diagram that a what-if changes: what pointing at its row lights. */
function litBy(id: ID): RunState['spotlight'] {
  const whatIf = whatIfOf(openScenario(), id)
  if (!whatIf) return null
  const { doc } = useDoc.getState()
  const open = doc.openDiagramId ?? null
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  for (const change of whatIf.changes) {
    const target = change.target
    if ('node' in target) {
      if ((target.diagram ?? null) === open && doc.nodes[target.node]) nodes.add(target.node)
    } else if ('edge' in target) {
      if ((target.diagram ?? null) === open && doc.edges[target.edge]) edges.add(target.edge)
    }
  }
  return nodes.size + edges.size === 0 ? null : { nodes: [...nodes], edges: [...edges] }
}

/**
 * The triangle of a row, by the one rule of a gain: better or worse than "No what-if", or none. It points the way
 * the number went, as the mark beside "was" on the card does (10.3: a lead time that fell is better and points
 * down); its tone and its name say better or worse.
 */
function Triangle({ gain, went }: { gain: DockRow['gain']; went: DockRow['went'] }) {
  if (gain !== 'more' && gain !== 'less') return null
  const up = went !== null ? went === 'up' : gain === 'more'
  return (
    <span className="bn-dock__triangle" data-gain={gain} data-went={up ? 'up' : 'down'} role="img" aria-label={gain === 'more' ? 'better' : 'worse'}>
      {up ? '▲' : '▼'}
    </span>
  )
}

/** The columns that can carry a triangle (Done, Lead time and Still open), by their place in `COLUMNS`. */
const MARKED: ReadonlySet<number> = new Set([1, 2, 3])

/**
 * The triangle's own place at the right of a number, kept in every row of a column that can carry one and under
 * its heading, whether or not the row has a triangle: the digits of a column end on one line (a table of runs is
 * read down its columns). The space before a triangle is for whoever reads the row as text ("308 ▲"); at the
 * start of the slot it takes no room.
 */
function Mark({ row, on }: { row?: DockRow; on?: DockRow['on'] }) {
  const marked = row !== undefined && row.on === on && (row.gain === 'more' || row.gain === 'less')
  return (
    <span className="bn-dock__mark">
      {marked && (
        <>
          {' '}
          <Triangle gain={row.gain} went={row.went} />
        </>
      )}
    </span>
  )
}

function Row({ row, muted }: { row: DockRow; muted: boolean }) {
  /** What this row lit on the stage, and what was lit before: it lets go of its own light and of nothing else. */
  const lit = useRef<{ mine: RunState['spotlight']; before: RunState['spotlight'] } | null>(null)
  const canStage = !muted && (row.whatIf !== null || row.none)
  const stage = () => {
    if (canStage) whatIfActions().putOnStage(row.whatIf)
  }
  const light = () => {
    if (row.whatIf === null || lit.current) return
    const mine = litBy(row.whatIf)
    if (mine === null) return
    lit.current = { mine, before: useRun.getState().spotlight }
    useRun.getState().setSpotlight(mine)
  }
  const dim = () => {
    const held = lit.current
    lit.current = null
    if (held && useRun.getState().spotlight === held.mine) useRun.getState().setSpotlight(held.before)
  }
  // A row that goes away while it is pointed at lets go of its light.
  useEffect(() => dim, [])
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const stops = [...(event.currentTarget.closest('table')?.querySelectorAll<HTMLElement>('[data-bn-stop]') ?? [])]
    const next = stops[stops.indexOf(event.currentTarget) + (event.key === 'ArrowDown' ? 1 : -1)]
    if (!next) return
    event.preventDefault()
    next.focus()
  }
  const { cells } = row
  return (
    <tr
      className={cx('bn-dock__row', row.staged && 'is-staged', muted && 'is-muted', canStage && 'is-pressable')}
      data-testid="bottleneck-tried-row"
      data-what-if={row.whatIf ?? (row.none ? 'none' : 'trial')}
      aria-current={row.staged ? 'true' : undefined}
      onClick={stage}
      onPointerEnter={light}
      onPointerLeave={dim}
    >
      <th scope="row" className="bn-dock__name">
        {canStage ? (
          <button type="button" className="bn-dock__name-button" data-bn-stop="" data-k-control="" onKeyDown={onKeyDown} onFocus={light} onBlur={dim}>
            {row.name}
          </button>
        ) : (
          <span>{row.name}</span>
        )}
        {row.agent && <span className="bn-dock__agent">agent</span>}
      </th>
      {cells === null ? (
        <td className="bn-dock__none" colSpan={COLUMNS.length - 1}>
          {NOT_RUN_YET}
        </td>
      ) : (
        <>
          <td className="bn-dock__number">
            {cells.done}
            <Mark row={row} on="done" />
          </td>
          <td className="bn-dock__number">
            {cells.leadTime}
            <Mark row={row} on="leadTime" />
          </td>
          <td className="bn-dock__number">
            {cells.open}
            <Mark row={row} on="open" />
          </td>
          <td className="bn-dock__number">{cells.cost}</td>
          <td className="bn-dock__number">{cells.escaped}</td>
          <td className="bn-dock__where">{cells.bottleneck}</td>
        </>
      )}
    </tr>
  )
}

export function BottleneckDock() {
  // Everything the session reads: the table is drawn again when the trail, the scenario or the stage changes.
  useSession()
  const staged = useRun((s) => s.whatIf)
  // "Close" runs the shell's own command for the dock (Y: T3.5), so it shows that command's key.
  const close = useShellCommand(DOCK_COMMAND)
  const [trials, showTrials] = useState(true)

  // The rows with the drawing handed in: a round before is named by its changes in words.
  const graph = useGraphAsDrawn()
  const rows = triedWithDrawing(graph)
  const run = useRun.getState().run
  const table = useMemo(() => dockOf(rows, staged, graph, run), [rows, staged, graph, run])

  return (
    <div className="bn-dock" data-testid="bottleneck-dock">
      <header className="bn-dock__head">
        <h2 className="bn-dock__title">
          {TRIED_TITLE} <span className="bn-dock__count">{formatCount(table.count)}</span>
        </h2>
        <span className="bn-dock__compared">{TRIED_COMPARED}</span>
      </header>
      <div className="bn-dock__scroll">
        <table className="bn-dock__table">
          <thead>
            <tr>
              {COLUMNS.map((column, index) => (
                <th key={column} scope="col" className={cx('bn-dock__col', index > 0 && index < COLUMNS.length - 1 && 'is-number')}>
                  {column}
                  {MARKED.has(index) && <Mark />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.now.map((row) => (
              <Row key={row.key} row={row} muted={false} />
            ))}
          </tbody>
          {table.trials.length > 0 && (
            <tbody data-testid="bottleneck-trials">
              <tr className="bn-dock__group">
                <th scope="rowgroup" colSpan={COLUMNS.length}>
                  <button type="button" className="bn-dock__fold" data-k-control="" aria-expanded={trials} onClick={() => showTrials(!trials)}>
                    {trials ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                    {TRIALS_TITLE} <span className="bn-dock__count">{formatCount(table.trials.length)}</span>
                  </button>
                </th>
              </tr>
              {trials && table.trials.map((row) => <Row key={row.key} row={row} muted={false} />)}
            </tbody>
          )}
          {table.before.map((round) => (
            <tbody key={round.say} data-testid="bottleneck-before">
              <tr className="bn-dock__group">
                <th scope="rowgroup" colSpan={COLUMNS.length}>
                  {round.say}
                </th>
              </tr>
              {round.rows.map((row) => (
                <Row key={row.key} row={row} muted />
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {/*
        After the table in the document, at the head's right on the screen: the keyboard's first stop in the dock
        is the first row's name, so that "Show what was tried" and then Enter put a row on the stage (T3.5).
      */}
      <IconButton
        icon={<X size={14} />}
        label="Close"
        shortcut={close.chord}
        size="sm"
        className="bn-dock__close"
        onClick={() => runOr(DOCK_COMMAND, () => useUI.getState().setDock({ open: false }))}
      />
    </div>
  )
}
