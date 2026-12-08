import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react'
import { Component, useRef, useState } from 'react'
import type { CSSProperties, ErrorInfo, KeyboardEvent, ReactNode } from 'react'
import { accept } from '../../../extend/client'
import type { FilledBlock, FilledColumn, FilledRow, FilledTable } from '../../../extend/view/types'
import { formatCount } from '../../../factory/words'
import { useUI } from '../../../store/uiStore'
import { answerNotNow } from '../../extend/open'
import { addedToast } from '../../extend/words'
import { Button, cx, EmptyState, IconButton, Tooltip } from '../../kit'
import { Facts } from '../observe/panel/LookTable'
import { selectStation } from '../simulate/session'
import { stageOfRun } from '../simulate/stageNotes'
import { useEntry } from './entries'
import { endLook } from './look'
import { useFilled } from './read'
import { choicesFor, useAdded } from './store'
import '../observe/panel/panel.css'
import '../simulate/dock/dock.css'
import '../simulate/dock/shapes.css'
import './added.css'

/**
 * What a described view puts in its places (the plan of "extend", section 3): the card on the stage, the dock
 * and the side tab. Each draws what `fill` answered and nothing else. The blocks are the product's own looks,
 * not new ones: the table is drawn as Simulate's table "Shapes" is (its classes, its head that sorts at a click,
 * its rows that select their shape), the facts as Observe's looks draw theirs.
 *
 * Every text of a description is a stranger's: it is written as text, into a text node, and nothing here makes
 * an element, an address or a style of it.
 */

/** The one sentence a block that fails while drawing leaves in its place: the rest of the view stands. */
export const PART_FAILED = 'This part of the view could not be drawn.'

/** Keeps a block that throws while drawing from taking the rest of the view with it. */
export class Part extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('A part of an added view could not be drawn', error, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <p className="added-failed" role="alert" data-testid="added-part-failed">
        {PART_FAILED}
      </p>
    )
  }
}

const NO_ROWS: readonly string[] = []

/** The rows that are on the screen: a row listed under another is there only while every row above it is unfolded. */
function unfolded(rows: readonly FilledRow[], open: ReadonlySet<string>): FilledRow[] {
  const shown = new Set<string>()
  const out: FilledRow[] = []
  for (const row of rows) {
    if (row.under !== null && !(shown.has(row.under) && open.has(row.under))) continue
    shown.add(row.id)
    out.push(row)
  }
  return out
}

/** A click on a column's head: the other way round for the column the table is sorted by, else as that column starts. */
function sortBy(view: string, table: FilledTable, column: FilledColumn): void {
  const descending = table.sort.by === column.field ? !table.sort.descending : column.descendingFirst
  useAdded.getState().sortTable(view, table.key, { by: column.field, descending })
}

/** Selects a row's shape and brings it into view wherever it is, as a row of Simulate's table does (its own function). */
function choose(row: FilledRow): void {
  if (row.station !== null) selectStation(row.station)
}

/** A table of a described view, drawn as Simulate's table "Shapes" is. */
function TableBlock({ view, table, nothing }: { view: string; table: FilledTable; nothing: string | null }) {
  const open = useAdded((s) => choicesFor(s.views, view).open[table.key]) ?? NO_ROWS
  const selection = useUI((s) => s.selection.nodeIds)
  /** The row the keyboard was last on: the one stop for Tab in the table. */
  const [cursor, setCursor] = useState<string | null>(null)
  const body = useRef<HTMLTableSectionElement>(null)
  if (table.rows.length === 0) {
    return (
      <p className="sim-shapes-nothing" data-testid="added-table-nothing" data-block={table.key}>
        {nothing ?? 'No shape of this run is listed here.'}
      </p>
    )
  }
  const { scope } = stageOfRun()
  const prefix = scope === '' ? '' : `${scope}/`
  const lit = new Set(selection.map((id) => prefix + id))
  const listed = unfolded(table.rows, new Set(open))
  const anyInside = table.rows.some((row) => row.holds > 0)
  const stop = listed.find((row) => row.id === cursor)?.id ?? listed.find((row) => row.station !== null && lit.has(row.station))?.id ?? listed[0]?.id ?? null
  // As in Simulate's table: the arrows walk the rows, Arrow right and left unfold and fold, Enter or Space selects
  // the row's shape; Esc is the kit's and gives the keys back to the stage.
  const onKeyDown = (e: KeyboardEvent<HTMLTableSectionElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const id = (e.target as HTMLElement).closest('tr')?.getAttribute('data-row')
    const at = id ? listed.findIndex((row) => row.id === id) : -1
    if (at < 0) return
    const row = listed[at]
    const isOpen = row.holds > 0 && open.includes(row.id)
    let to = at
    switch (e.key) {
      case 'ArrowDown':
        to = at + 1
        break
      case 'ArrowUp':
        to = at - 1
        break
      case 'Home':
        to = 0
        break
      case 'End':
        to = listed.length - 1
        break
      case 'ArrowRight':
        if (row.holds > 0 && !isOpen) useAdded.getState().fold(view, table.key, row.id, true)
        else if (row.holds > 0) to = at + 1
        break
      case 'ArrowLeft':
        if (isOpen) useAdded.getState().fold(view, table.key, row.id, false)
        else if (row.under !== null) to = listed.findIndex((one) => one.id === row.under)
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        e.stopPropagation()
        choose(row)
        return
      default:
        return
    }
    // The key is the table's whether or not there is a row further on: it never moves a shape or the view.
    e.preventDefault()
    e.stopPropagation()
    const lines = [...(body.current?.querySelectorAll<HTMLTableRowElement>('tr.sim-shapes-row') ?? [])]
    if (to !== at) lines[Math.min(listed.length - 1, Math.max(0, to))]?.focus()
  }
  return (
    <div className="sim-shapes-scroll" data-testid="added-table" data-block={table.key}>
      <table className={cx('sim-shapes-table', anyInside && 'has-folds')} role={anyInside ? 'treegrid' : 'grid'} aria-label={table.title ?? `What the run came to at each of the ${table.of}`}>
        <thead>
          <tr>
            {table.columns.map((column) => {
              const sorted = column.field === table.sort.by
              return (
                <th key={column.field} scope="col" className={cx('sim-shapes-head', column.number && 'sim-shapes-number')} aria-sort={sorted ? (table.sort.descending ? 'descending' : 'ascending') : undefined}>
                  <Tooltip content={column.about}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="sim-shapes-sort"
                      data-column={column.field}
                      data-sorted={sorted ? '' : undefined}
                      icon={sorted ? table.sort.descending ? <ArrowDown /> : <ArrowUp /> : undefined}
                      onClick={() => sortBy(view, table, column)}
                    >
                      {column.label}
                    </Button>
                  </Tooltip>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody ref={body} onKeyDown={onKeyDown}>
          {listed.map((row) => {
            const isSelected = row.station !== null && lit.has(row.station)
            const isOpen = row.holds > 0 && open.includes(row.id)
            return (
              <tr
                key={row.id}
                className={cx('sim-shapes-row', isSelected && 'is-selected')}
                tabIndex={row.id === stop ? 0 : -1}
                data-k-control=""
                data-station={row.station ?? undefined}
                data-row={row.id}
                aria-selected={isSelected}
                aria-level={anyInside ? row.depth + 1 : undefined}
                aria-expanded={row.holds > 0 ? isOpen : undefined}
                onClick={() => choose(row)}
                onFocus={() => setCursor(row.id)}
              >
                {table.columns.map((column, at) =>
                  at === 0 ? (
                    <th key={column.field} scope="row" className="sim-shapes-name" style={{ '--depth': row.depth } as CSSProperties} data-column={column.field}>
                      {row.holds > 0 ? (
                        <IconButton
                          size="sm"
                          className="sim-shapes-fold"
                          tabIndex={-1}
                          icon={isOpen ? <ChevronDown /> : <ChevronRight />}
                          label={isOpen ? `Fold the shapes inside ${row.cells[0]}` : `Unfold the ${row.holds === 1 ? 'shape' : `${row.holds} shapes`} inside ${row.cells[0]}`}
                          aria-expanded={isOpen}
                          onClick={(e) => {
                            e.stopPropagation()
                            useAdded.getState().fold(view, table.key, row.id, !isOpen)
                          }}
                        />
                      ) : (
                        anyInside && <span className="sim-shapes-fold sim-shapes-fold--none" aria-hidden="true" />
                      )}
                      {row.cells[0]}
                      {row.inside !== undefined && <span className="sim-shapes-inside">, {row.inside}</span>}
                    </th>
                  ) : (
                    <td key={column.field} className={column.number ? 'sim-shapes-number' : undefined} data-column={column.field}>
                      {row.cells[at]}
                    </td>
                  ),
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Block({ view, block, nothing }: { view: string; block: FilledBlock; nothing: string | null }) {
  return (
    <section className="added-block" data-block={block.key} data-block-kind={block.block}>
      {block.title !== null && <h4 className="added-block__title">{block.title}</h4>}
      {block.block === 'table' ? <TableBlock view={view} table={block} nothing={nothing} /> : <Facts facts={block.facts} />}
    </section>
  )
}

/** The band over the card of a view that is only looked at: it is not added yet, and says so with the two answers. */
function LookBand({ view, name }: { view: string; name: string }) {
  const add = (): void => {
    void accept(view).then((answer) => {
      if (answer.ok) useUI.getState().toast(addedToast(name))
      else useUI.getState().toast(answer.error, 'error')
    })
  }
  const notNow = (): void => {
    answerNotNow(view)
    endLook(view, { back: true })
  }
  return (
    <div className="added-band" data-testid="added-look-band">
      <span className="added-band__words">Not added yet</span>
      <span className="added-band__answers">
        <Button size="sm" variant="ghost" onClick={notNow}>
          Not now
        </Button>
        <Button size="sm" variant="primary" onClick={add}>
          Add to my app
        </Button>
      </span>
    </div>
  )
}

/** The card of a described view: its name, the scenario and "whole run", its one sentence and its facts. */
export function AddedCard({ view }: { view: string }) {
  const entry = useEntry(view)
  const filled = useFilled(view)
  if (!entry || !filled) return null
  return (
    <div className="added-card" data-testid="added-card" data-added-view={view}>
      {entry.look && <LookBand view={view} name={entry.name} />}
      <p className="added-card__head">
        <span className="added-card__name">{entry.name}</span>
        <span className="added-card__scenario">{filled.scenario}, whole run</span>
      </p>
      {filled.empty !== null ? (
        <EmptyState title={filled.empty.title} hint={filled.empty.hint} />
      ) : (
        <Part>
          <p className="added-card__say" data-part="say">
            {filled.card.say}
          </p>
          <Facts facts={filled.card.facts} />
        </Part>
      )}
    </div>
  )
}

/** The dock of a described view: its title, how many rows its first table has and how it is sorted, then its blocks. */
export function AddedDock({ view }: { view: string }) {
  const entry = useEntry(view)
  const filled = useFilled(view)
  if (!entry || !filled || filled.dock === null) return null
  const first = filled.dock.blocks.find((block): block is FilledTable => block.block === 'table')
  const nothing = filled.empty === null ? null : filled.empty.title
  return (
    <div className="added-dock" data-testid="added-dock" data-added-view={view}>
      <div className="sim-dock-header">
        <h3 className="sim-dock-title">{filled.dock.title ?? entry.name}</h3>
        {first && first.rows.length > 0 && (
          <>
            <span className="sim-dock-count" data-testid="added-dock-count">
              {formatCount(first.count)}
            </span>
            <span className="sim-dock-sorted" data-testid="added-dock-sorted">
              {first.sorted}
            </span>
          </>
        )}
      </div>
      <div className="added-dock__body">
        {filled.dock.blocks.map((block) => (
          <Part key={block.key}>
            <Block view={view} block={block} nothing={nothing} />
          </Part>
        ))}
      </div>
    </div>
  )
}

/** The side tab of a described view: its blocks, one under the other. */
export function AddedPanel({ view }: { view: string }) {
  const entry = useEntry(view)
  const filled = useFilled(view)
  if (!entry || !filled || filled.panel === null) return null
  const nothing = filled.empty === null ? null : filled.empty.title
  return (
    <div className="added-panel" data-testid="added-panel" data-added-view={view}>
      {filled.panel.blocks.map((block) => (
        <Part key={block.key}>
          <Block view={view} block={block} nothing={nothing} />
        </Part>
      ))}
    </div>
  )
}
