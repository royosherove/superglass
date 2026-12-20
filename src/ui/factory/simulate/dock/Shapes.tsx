import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import { runReader, useRun } from '../../../../factory'
import type { RunState } from '../../../../factory'
import { TONE_COLORS } from '../../../../model/factory'
import type { ArchDocument, FactoryRun, ID, StationId, StationTotals } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Button, cx, IconButton, Tooltip } from '../../../kit'
import { besideOnStage } from '../../besideOnStage'
import { verdict } from '../model/verdict'
import { selectStation } from '../session'
import { stageOfRun } from '../stageNotes'
import { useSimulate } from '../store'
import { knownColumn, rowsAbove, SHAPE_COLUMNS, shapeRows, sortedWords, unfoldedRows } from './shapeRows'
import type { Ending, ShapeCells, ShapeColumn, ShapeRow } from './shapeRows'
import './shapes.css'

/**
 * The table "Shapes", the product's one table of shapes (docs/design/ai-factory-spec.md, 10.4): every shape that
 * takes part in the run on the stage, one row each, in eleven columns, sorted by one of them. The shapes inside
 * a shape are listed under it, folded until its row is unfolded. While two runs are compared a second, muted
 * line under each row has the other run's numbers ("was"). It is the index of a large factory: a click or Enter
 * on a row selects its shape and brings it into view wherever it is, the row of a selected shape is lit and
 * brought into view, and pointing at a row lights its shape for as long as the pointer is there. A row whose
 * shape is not on the stage says where it is ("inside Coding agent", "on a hidden layer", "not shown"); in a
 * run in which work stops moving the table leads with the row where it stopped.
 *
 * The table is one stop for Tab, and the first of the dock: the shell's `focusDock()` and F6 land on its row.
 * The arrows walk the rows, Arrow right and left unfold and fold, and Arrow up from the first row reaches the
 * columns' names, where Enter sorts.
 *
 * The rows are made once for each run that is ready and kept while the next one is being worked out. Nothing
 * here reads the clock, so playing a run draws nothing in this file again.
 */

/** How many rows Page Up and Page Down go. */
const PAGE = 8

/**
 * What the table reads of the drawing, as text: which shapes take part, their names and what they are inside,
 * and which diagram is on the stage. The table is drawn again when this changes, not when a shape is moved.
 */
function drawingKey(): string {
  const { graph, scope } = stageOfRun()
  let key = `${scope}|`
  for (const station of graph.stations.values()) if (station.role !== 'none') key += `${station.id}:${station.parent ?? ''}:${station.label};`
  return key
}

type Stations = Readonly<Record<StationId, StationTotals>>

/** What a run that kept nothing of its shapes knows of them. */
const NO_STATIONS: Stations = {}

/**
 * The rows that were made last, and what they were made from: asked for again with the same, they are not made
 * again. They also stand in while the next run of the same document is being worked out.
 */
let made: { doc: ID; run: FactoryRun; status: RunState['status']; drawing: string; by: ShapeColumn; descending: boolean; was: Stations | null; rows: ShapeRow[] } | null = null

function rowsOf(doc: ID, run: FactoryRun, status: RunState['status'], drawing: string, by: ShapeColumn, descending: boolean, was: Stations | null): ShapeRow[] {
  const last = made
  if (last && last.doc === doc && last.run === run && last.status === status && last.drawing === drawing && last.by === by && last.descending === descending && last.was === was) return last.rows
  const { graph } = stageOfRun()
  // Where work stopped moving, as the card's sentence has it ("Stops moving at Join"): that row leads (3.8).
  // The verdict is read with the reader of the run on the stage, as the card reads it.
  const reader = run.stopped === 'stalled' ? runReader() : null
  const stoppedAt = reader !== null ? (verdict(run, graph, reader).at ?? null) : null
  const rows = shapeRows(run, graph, by, descending, stoppedAt, was)
  made = { doc, run, status, drawing, by, descending, was, rows }
  return rows
}

interface Table {
  run: FactoryRun | null
  /** Null while there is nothing to list: no run yet, or the first one is still being worked out. */
  rows: ShapeRow[] | null
  /** False while the rows are the last run's and the next is on its way: the factory or the scenario changed since, or the next run is being worked out. */
  fresh: boolean
  by: ShapeColumn
  descending: boolean
  /** The diagram on the stage as the run names it: '' the main one. */
  scope: StationId
}

/** The table as the stores have it now: its rows, and how it is sorted. Read by the table and by the dock's header. */
function useTable(): Table {
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  // A run of the open inner diagram alone names its shapes differently: `stageOfRun` reads it.
  useRun((s) => s.alone)
  // The run it is compared with, as the runtime has it: its record once that is whole, its summary until then.
  const comparing = useRun((s) => s.comparing)
  const { sortBy, descending } = useSimulate((s) => s.shapes)
  const drawing = useDoc(drawingKey)
  const doc = useDoc((s) => s.doc.id)
  const { scope } = stageOfRun()
  const by = knownColumn(sortBy)
  // Beside a run that ended too big, whichever of the two it is, no shape says what it was.
  const { compared } = besideOnStage(run, comparing)
  const was: Stations | null = compared ? (compared.stations ?? NO_STATIONS) : null

  // A record that is still being worked out has no totals yet: the rows of the run before it stand until it has.
  const whole = run !== null && (status === 'ready' || status === 'old')
  const read = whole && run ? rowsOf(doc, run, status, drawing, by, descending, was) : null
  const rows = read ?? (run !== null && made?.doc === doc ? made.rows : null)
  // A run the factory or the scenario has changed since is the last one as well: the next is on its way, and the
  // card says "Working it out…" of both. Its rows stand dimmed until the next run is whole.
  return { run, rows, fresh: read !== null && status === 'ready', by, descending, scope }
}

/**
 * What the dock's header says of the table (10.2): how many rows it has, "38", and the column it is sorted by,
 * in words, "sorted by Waited in all". Nothing while there are no rows.
 */
export function ShapesSummary() {
  const { rows, by, descending } = useTable()
  if (rows === null || rows.length === 0) return null
  const folded = rows.filter((row) => row.under !== null).length
  const count = `${rows.length} ${rows.length === 1 ? 'shape takes' : 'shapes take'} part in this run.${folded > 0 ? ` ${folded} of them are inside other shapes: unfold a row to see them.` : ''}`
  return (
    <>
      <Tooltip content={count}>
        <span className="sim-dock-count" data-testid="sim-shapes-count" aria-label={count}>
          {rows.length}
        </span>
      </Tooltip>
      <span className="sim-dock-sorted" data-testid="sim-shapes-sorted">
        {sortedWords(by, descending)}
      </span>
    </>
  )
}

/** Why a row's shape is not drawn on the stage: its layer is hidden, "show only" has taken it off, or it is in another diagram. */
type OutOfSight = 'hidden' | 'notShown' | 'elsewhere'

/**
 * The shapes of the open diagram whose layer is hidden, as text: the table is drawn again when a layer is hidden
 * or shown, not when a shape is moved.
 */
function hiddenKey({ doc }: { doc: ArchDocument }): string {
  const hidden = doc.layers.filter((layer) => !layer.visible).map((layer) => layer.id)
  if (hidden.length === 0) return ''
  let key = ''
  for (const node of Object.values(doc.nodes)) if (hidden.includes(node.layerId)) key += `${node.id}\n`
  return key
}

/** The shape of the diagram on the stage that a row is about, or is inside; null when nothing on the stage leads to it. */
function nodeOnStage(id: StationId, scope: StationId): ID | null {
  const prefix = scope === '' ? '' : `${scope}/`
  if (!id.startsWith(prefix)) return null
  return id.slice(prefix.length).split('/')[0] || null
}

/**
 * Selects a row's shape and brings it into view wherever it is (10.4). The session does it (`selectStation`):
 * it opens the diagram the shape is in, shows its layer when that is hidden and leaves "show only" when the
 * shape is not among what is shown. Nothing is said here: the row says where its shape is.
 */
function choose(row: ShapeRow): void {
  selectStation(row.id)
}

/** Sorts by a column: the largest first, and the other way round when it is asked for again. Names start at A. */
function sortBy(column: ShapeColumn, sorted: ShapeColumn): void {
  const { sortShapes } = useSimulate.getState()
  sortShapes(column)
  // The store's first way round is the largest first, which for a name is Z: asked for again, it starts at A.
  if (column === 'name' && sorted !== 'name') sortShapes(column)
}

/** The rows a person has unfolded, kept for the document while the table is off the screen. */
let keptOpen: { doc: ID; open: ReadonlySet<StationId> } | null = null

const NONE: ReadonlySet<StationId> = new Set()

/** How visits ended, as a split bar; in words where none did. */
function Ended({ ended, say }: { ended: readonly Ending[]; say: string }) {
  if (ended.length === 0) return <span className="sim-shapes-none">{say}</span>
  return (
    <Tooltip content={say}>
      <span className="sim-shapes-ended" role="img" aria-label={say}>
        {ended.map((end) => (
          <span key={end.outcome} className="sim-shapes-part" style={{ flexGrow: end.share, '--tone': TONE_COLORS[end.tone] } as CSSProperties} />
        ))}
      </span>
    </Tooltip>
  )
}

/** The cells that hold a number, in the columns' order. */
function Numbers({ cells }: { cells: ShapeCells }) {
  return (
    <>
      {SHAPE_COLUMNS.map((column) =>
        column.id === 'name' || column.id === 'ended' ? null : (
          <td key={column.id} className="sim-shapes-number" data-column={column.id}>
            {cells[column.id]}
          </td>
        ),
      )}
    </>
  )
}

export function Shapes() {
  const { run, rows, fresh, by, descending, scope } = useTable()
  const doc = useDoc((s) => s.doc.id)
  const selection = useUI((s) => s.selection.nodeIds)
  const shown = useUI((s) => s.shownNodeIds)
  const hiddenNodes = useDoc(hiddenKey)
  const hidden = useMemo(() => new Set(hiddenNodes === '' ? [] : hiddenNodes.split('\n')), [hiddenNodes])

  const prefix = scope === '' ? '' : `${scope}/`
  const lit = useMemo(() => new Set(selection.map((id) => prefix + id)), [selection, prefix])

  // The rows that are unfolded. The shapes inside a shape are folded under it until its row is unfolded; a row
  // unfolds by itself when the selected shape is inside, and can be folded again.
  const [open, setOpen] = useState<ReadonlySet<StationId>>(() => (keptOpen?.doc === doc ? keptOpen.open : NONE))
  const [openFor, setOpenFor] = useState(doc)
  const [unfoldedFor, setUnfoldedFor] = useState('')
  const selected = [...lit].join('\n')
  let unfolded = open
  if (openFor !== doc) {
    // Another document: nothing of the last one is unfolded in it.
    unfolded = NONE
    setOpenFor(doc)
    setOpen(NONE)
    setUnfoldedFor('')
  }
  if (rows !== null && unfoldedFor !== selected) {
    const above = [...lit].flatMap((id) => rowsAbove(rows, id))
    if (above.some((id) => !unfolded.has(id))) {
      unfolded = new Set([...unfolded, ...above])
      setOpen(unfolded)
    }
    setUnfoldedFor(selected)
  }
  useEffect(() => {
    keptOpen = { doc, open }
  }, [doc, open])
  const fold = (id: StationId, to: boolean): void => {
    setOpen((was) => {
      if (was.has(id) === to) return was
      const next = new Set(was)
      if (to) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const listed = useMemo(() => (rows === null ? null : unfoldedRows(rows, unfolded)), [rows, unfolded])
  const anyInside = rows !== null && rows.some((row) => row.holds > 0)

  // One row takes Tab: the one the keyboard was last on, else the selected shape's, else the first.
  const [cursor, setCursor] = useState<StationId | null>(null)
  const stop = listed === null ? null : (listed.find((row) => row.id === cursor)?.id ?? listed.find((row) => lit.has(row.id))?.id ?? listed[0]?.id ?? null)

  // What this table lit on the stage: let go of when the pointer leaves, and when the tab or the dock closes.
  const mine = useRef<RunState['spotlight']>(null)
  const letGo = (): void => {
    if (mine.current !== null && useRun.getState().spotlight === mine.current) useRun.getState().setSpotlight(null)
    mine.current = null
  }
  /** Why the shape a row is about, or the shape of the open diagram it is inside, is not drawn; null when it is. */
  const outOfSight = (row: ShapeRow): OutOfSight | null => {
    const node = nodeOnStage(row.id, scope)
    if (node === null) return 'elsewhere'
    if (hidden.has(node)) return 'hidden'
    return shown !== null && !shown.includes(node) ? 'notShown' : null
  }
  /** Where a row's shape is when it is not on the stage as itself, in the row's own words. */
  const placeOf = (row: ShapeRow, where: OutOfSight | null): string | undefined => {
    // A shape inside another names its doorway (4.7), and its outer shape's row says the rest.
    if (row.inside !== undefined) return row.inside
    if (where === 'hidden') return 'on a hidden layer'
    if (where === 'notShown') return 'not shown'
    return where === 'elsewhere' ? 'in the main diagram' : undefined
  }
  const light = (row: ShapeRow): void => {
    const node = nodeOnStage(row.id, scope)
    // A shape that is not drawn cannot be lit: lighting it would step everything else back for nothing.
    if (node === null || outOfSight(row) !== null) {
      letGo()
      return
    }
    if (mine.current?.nodes[0] === node && useRun.getState().spotlight === mine.current) return
    mine.current = { nodes: [node], edges: [] }
    useRun.getState().setSpotlight(mine.current)
  }
  useEffect(
    () => () => {
      if (mine.current !== null && useRun.getState().spotlight === mine.current) useRun.getState().setSpotlight(null)
      mine.current = null
    },
    [],
  )

  // The row under the pointer has its shape lit, and so has its line "was". The pointer is followed over the rows
  // as a whole and not row by row: a table that is sorted again, a run that is worked out again and a scroll all
  // put another row under a pointer that has not moved, and that row's shape is the one to light.
  const head = useRef<HTMLTableSectionElement>(null)
  const body = useRef<HTMLTableSectionElement>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const rowUnder = (target: Element | null): ShapeRow | undefined => {
    const line = target?.closest('tr')
    const id = line?.getAttribute('data-station') ?? line?.getAttribute('data-was-of')
    return id ? listed?.find((one) => one.id === id) : undefined
  }
  const lightUnder = (target: Element | null): void => {
    const row = rowUnder(target)
    if (row) light(row)
    else letGo()
  }
  const lightAgain = (): void => {
    const at = pointer.current
    if (at === null) return
    const under = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(at.x, at.y) : null
    lightUnder(under !== null && body.current?.contains(under) ? under : null)
  }
  // Drawn again with other rows, or with a shape hidden or shown: the row under the pointer may be another one.
  useEffect(lightAgain)

  // The row of a shape that was just selected on the stage is brought into view, so that the stage leads to its
  // number as the row leads to its shape. Not while the keyboard walks the rows: the row it is on stays put.
  useEffect(() => {
    const table = body.current
    if (!table || selection.length === 0 || table.contains(document.activeElement)) return
    const row = table.querySelector<HTMLElement>('tr.is-selected')
    if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' })
  }, [selection])

  if (rows === null || listed === null) {
    return (
      <p className="sim-shapes-nothing" data-testid="sim-shapes-nothing">
        {run === null ? 'There is no run to read yet.' : 'Working it out'}
      </p>
    )
  }
  if (rows.length === 0) {
    return (
      <p className="sim-shapes-nothing" data-testid="sim-shapes-nothing">
        Nothing here takes part in a run.
      </p>
    )
  }

  /** The rows of shapes as they are on the page, in the order of `listed`: the lines "was" are not among them. */
  const lines = (): HTMLTableRowElement[] => [...(body.current?.querySelectorAll<HTMLTableRowElement>('tr.sim-shapes-row') ?? [])]

  // Arrows walk the rows, Arrow right and left unfold and fold, Enter or Space selects the row's shape; Esc is
  // the kit's: it gives the keys back to the stage.
  const onKeyDown = (e: KeyboardEvent<HTMLTableSectionElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const id = (e.target as HTMLElement).closest('tr')?.getAttribute('data-station')
    const at = id ? listed.findIndex((row) => row.id === id) : -1
    if (at < 0) return
    const row = listed[at]
    let to = at
    switch (e.key) {
      case 'ArrowDown':
        to = at + 1
        break
      case 'ArrowUp':
        to = at - 1
        break
      case 'PageDown':
        to = at + PAGE
        break
      case 'PageUp':
        to = at - PAGE
        break
      case 'Home':
        to = 0
        break
      case 'End':
        to = listed.length - 1
        break
      case 'ArrowRight':
        // Unfolds; on a row that is unfolded, goes to the first row inside it.
        if (row.holds > 0 && !unfolded.has(row.id)) fold(row.id, true)
        else if (row.holds > 0) to = at + 1
        break
      case 'ArrowLeft':
        // Folds; on a row with nothing unfolded, goes to the row it is listed under.
        if (row.holds > 0 && unfolded.has(row.id)) fold(row.id, false)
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
    if (e.key === 'ArrowUp' && at === 0) {
      // Above the first row are the columns' names: the one the table is sorted by takes the keyboard.
      head.current?.querySelector<HTMLElement>('.sim-shapes-sort[data-sorted]')?.focus()
      return
    }
    if (to !== at) lines()[Math.min(listed.length - 1, Math.max(0, to))]?.focus()
  }

  // Among the columns' names: Arrow left and right go from one to the next, Enter sorts by it (the button's own
  // key), Arrow down goes back to the rows.
  const onHeadKeyDown = (e: KeyboardEvent<HTMLTableSectionElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const names = [...e.currentTarget.querySelectorAll<HTMLElement>('.sim-shapes-sort')]
    const at = names.indexOf((e.target as HTMLElement).closest<HTMLElement>('.sim-shapes-sort') ?? names[0])
    if (at < 0) return
    let to = at
    switch (e.key) {
      case 'ArrowLeft':
        to = at - 1
        break
      case 'ArrowRight':
        to = at + 1
        break
      case 'Home':
        to = 0
        break
      case 'End':
        to = names.length - 1
        break
      case 'ArrowDown':
        e.preventDefault()
        e.stopPropagation()
        ;(lines().find((line) => line.tabIndex === 0) ?? lines()[0])?.focus()
        return
      case 'ArrowUp':
        break
      default:
        return
    }
    e.preventDefault()
    e.stopPropagation()
    names[Math.min(names.length - 1, Math.max(0, to))]?.focus()
  }

  return (
    <div className="sim-shapes-scroll" data-testid="sim-shapes" onScroll={lightAgain}>
      <table className={cx('sim-shapes-table', !fresh && 'is-stale', anyInside && 'has-folds')} role={anyInside ? 'treegrid' : 'grid'} aria-label="What the run came to at each shape" aria-busy={!fresh || undefined}>
        <thead ref={head} onKeyDown={onHeadKeyDown}>
          <tr>
            {SHAPE_COLUMNS.map((column) => {
              const sorted = column.id === by
              return (
                <th key={column.id} scope="col" className={cx('sim-shapes-head', column.number && 'sim-shapes-number')} aria-sort={sorted ? (descending ? 'descending' : 'ascending') : undefined}>
                  <Tooltip content={column.about}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="sim-shapes-sort"
                      data-column={column.id}
                      data-sorted={sorted ? '' : undefined}
                      // The table is one stop for Tab, on its row: the names are reached from there with Arrow up.
                      tabIndex={-1}
                      icon={sorted ? descending ? <ArrowDown /> : <ArrowUp /> : undefined}
                      onClick={() => sortBy(column.id, by)}
                    >
                      {column.label}
                    </Button>
                  </Tooltip>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody
          ref={body}
          onKeyDown={onKeyDown}
          onPointerMove={(e: PointerEvent<HTMLTableSectionElement>) => {
            pointer.current = { x: e.clientX, y: e.clientY }
            lightUnder(e.target as Element)
          }}
          onPointerLeave={() => {
            pointer.current = null
            letGo()
          }}
        >
          {listed.map((row) => {
            const isSelected = lit.has(row.id)
            const where = outOfSight(row)
            const place = placeOf(row, where)
            const isOpen = row.holds > 0 && unfolded.has(row.id)
            const depth = { '--depth': row.depth } as CSSProperties
            return (
              <Fragment key={row.id}>
                <tr
                  className={cx('sim-shapes-row', isSelected && 'is-selected', row.was && 'has-was')}
                  tabIndex={row.id === stop ? 0 : -1}
                  data-k-control=""
                  data-sim-dock-first={row.id === stop ? '' : undefined}
                  data-station={row.id}
                  aria-selected={isSelected}
                  aria-level={anyInside ? row.depth + 1 : undefined}
                  aria-expanded={row.holds > 0 ? isOpen : undefined}
                  data-out-of-sight={where ?? undefined}
                  onClick={() => choose(row)}
                  onFocus={() => setCursor(row.id)}
                >
                  <th scope="row" className="sim-shapes-name" style={depth}>
                    {row.holds > 0 ? (
                      <IconButton
                        size="sm"
                        className="sim-shapes-fold"
                        // The row has the keys for it (Arrow right and left): the mark is for the pointer.
                        tabIndex={-1}
                        icon={isOpen ? <ChevronDown /> : <ChevronRight />}
                        label={isOpen ? `Fold the shapes inside ${row.name}` : `Unfold the ${row.holds === 1 ? 'shape' : `${row.holds} shapes`} inside ${row.name}`}
                        aria-expanded={isOpen}
                        onClick={(e) => {
                          e.stopPropagation()
                          fold(row.id, !isOpen)
                        }}
                      />
                    ) : (
                      anyInside && <span className="sim-shapes-fold sim-shapes-fold--none" aria-hidden="true" />
                    )}
                    {row.name}
                    {place !== undefined && <span className="sim-shapes-inside">, {place}</span>}
                    {row.stopped && <span className="sim-shapes-inside sim-shapes-stopped">, work stops moving here</span>}
                  </th>
                  <Numbers cells={row.cells} />
                  <td>
                    <Ended ended={row.ended} say={row.endedSay} />
                  </td>
                </tr>
                {row.was && (
                  <tr className={cx('sim-shapes-was', isSelected && 'is-selected')} data-was-of={row.id} onClick={() => choose(row)}>
                    <th scope="row" className="sim-shapes-name sim-shapes-was__lead" style={depth}>
                      {anyInside && <span className="sim-shapes-fold sim-shapes-fold--none" aria-hidden="true" />}
                      was
                    </th>
                    <Numbers cells={row.was.cells} />
                    <td>
                      <Ended ended={row.was.ended} say={row.was.endedSay} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
