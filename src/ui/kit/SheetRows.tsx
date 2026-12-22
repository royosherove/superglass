import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent, KeyboardEvent, ReactNode, UIEvent } from 'react'
import { isImeKey } from './chord'
import { cx } from './cx'
import { gridMove } from './gridMove'
import { linesMounted, MOUNTED_MOST } from './linesMounted'
import './sheetRows.css'

interface SheetRowsProps<Line> {
  /** What a screen reader calls the table. */
  label: string
  /** The class of the table: its columns and its cells are the sheet's own. */
  className?: string
  /** The cells of the row of the heads of the columns. */
  head: ReactNode
  /** How many columns the table has. */
  columns: number
  /** From top to bottom. */
  lines: readonly Line[]
  /** Whether a line has a field. Up, Down and Enter walk from field to field; a line without one is stepped over. */
  hasField?: (line: Line) => boolean
  /** Draws a line as a row of the table, with what stands under it; `at` is its place among all the lines. */
  children: (line: Line, at: number, told: SheetLineTold) => ReactNode
}

/** The name of a field of a line for the walk: the place of its line among all the lines. */
const FIELD = 'data-sheet-field'

/** What the rows tell a line as it is drawn. */
export interface SheetLineTold {
  /** The place of its row among all the rows of the table, the row of the column heads being the first: its `aria-rowindex`, and that of a row that stands under it. */
  row: number
  /** For the field of the line: its name for the walk, and whether it is the one stop of Tab among the fields of the rows. */
  field: { [FIELD]: number; tabIndex: 0 | -1 }
}

/** The rows of the heads of the columns, which a screen reader counts as the first rows of the table. */
const HEAD_ROWS = 1

/** The line whose field an element is, or -1. */
function lineOfField(el: Element): number {
  const at = el.getAttribute(FIELD)
  return at === null ? -1 : Number(at)
}

/** The key that a key walks as: Up and Down themselves, Enter as Down. Null for a key held with another, for one that an input method composes and for every other key. */
function walkKey(e: KeyboardEvent): 'ArrowUp' | 'ArrowDown' | null {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || isImeKey(e.nativeEvent)) return null
  if (e.key === 'Enter') return 'ArrowDown'
  return e.key === 'ArrowUp' || e.key === 'ArrowDown' ? e.key : null
}

/** Scrolls the box of a long sheet so that the row of a field is seen whole, under the heads of the columns, which stay at the top of the box. */
function bringInSight(box: HTMLElement, field: Element): void {
  const row = field.closest('tr')?.getBoundingClientRect()
  const heads = box.querySelector('thead')?.getBoundingClientRect()
  if (!row || !heads) return
  const within = box.getBoundingClientRect()
  const clear = within.top + heads.height
  if (row.top < clear) box.scrollTop -= clear - row.top
  else if (row.bottom > within.bottom) box.scrollTop += row.bottom - within.bottom
}

/**
 * The one stop of Tab among the mounted fields (from `from` up to `to`) where none of them had the keyboard: the
 * first at or after the line `whole`, the first that is seen whole, so that the box does not move when the
 * keyboard comes; where none stands there, the last before it. -1 where no field is mounted.
 */
function stopInSight(fields: readonly boolean[], from: number, to: number, whole: number): number {
  const after = fields.indexOf(true, whole)
  if (after >= 0 && after < to) return after
  const before = whole > 0 ? fields.lastIndexOf(true, whole - 1) : -1
  return before >= from ? before : -1
}

/** A row as high as so many lines that are not mounted. */
function Room({ lines, columns }: { lines: number; columns: number }) {
  if (lines <= 0) return null
  return (
    <tr className="sheet-rows__room" style={{ '--sheet-rows-lines': lines } as CSSProperties} aria-hidden="true">
      <td colSpan={columns} />
    </tr>
  )
}

/**
 * THE ROWS OF A SHEET, AS A TABLE THAT MOUNTS ONLY THE LINES NEAR THOSE IN SIGHT. A short sheet is drawn whole.
 * A long one scrolls in a box under the heads of its columns, and above and below the lines that are mounted
 * (`linesMounted`) stands room as high as those that are not: the box scrolls as if every line were there.
 *
 * BY THE KEYBOARD the fields of the rows are one stop of Tab: the field that had the keyboard last while it is
 * mounted, else the first that is in sight (`stopInSight`). A bare Up or Down in a field goes to the field of
 * the line before or after, and a bare Enter that the field lets through goes down as well; the line that the
 * keyboard goes to is mounted first and brought in sight. A scroll that takes the line with the keyboard off
 * the page hands the keyboard to the table first, so that it stays in the rows: the field is left as Tab leaves
 * it, and the next Tab goes to the one stop. TO A SCREEN READER the table tells how many rows the sheet has,
 * and each row its place among them, though few are mounted.
 *
 * A sheet whose lines become other lines is given another `key`, so that it starts at its top again.
 */
export function SheetRows<Line>({ label, className, head, columns, lines, hasField, children }: SheetRowsProps<Line>) {
  /** The first line in sight, as the box is scrolled. */
  const [top, setTop] = useState(0)
  /** Whether the heads of the columns cut that line: the first line seen whole is then the one after it. */
  const [cut, setCut] = useState(false)
  /** The line whose field had the keyboard last; -1 before any had it. */
  const [held, setHeld] = useState(-1)
  /** The line that the walk goes to; another object at every step, so that a step to the same line is taken again. */
  const [bound, setBound] = useState<{ line: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const table = useRef<HTMLTableElement>(null)
  const long = lines.length > MOUNTED_MOST
  const { from, to } = linesMounted(lines.length, top)
  const fields = hasField ? lines.map(hasField) : []
  const stop = held >= from && held < to && fields[held] ? held : stopInSight(fields, from, to, top + (cut ? 1 : 0))

  useLayoutEffect(() => {
    if (bound !== null) box.current?.querySelector<HTMLElement>(`[${FIELD}="${bound.line}"]`)?.focus()
  }, [bound])

  const onKeyDown = (e: KeyboardEvent): void => {
    const key = walkKey(e)
    const at = key === null ? -1 : lineOfField(e.target as Element)
    if (key === null || at < 0) return
    e.preventDefault()
    const next = gridMove(key, at, fields, 1)
    if (next < 0) return
    if (next < from || next >= to) setTop(next)
    setBound({ line: next })
  }
  const onFocus = (e: FocusEvent): void => {
    const at = lineOfField(e.target)
    if (at < 0) return
    setHeld(at)
    if (long && box.current) bringInSight(box.current, e.target)
  }
  const onScroll = (e: UIEvent<HTMLDivElement>): void => {
    const box = e.currentTarget
    const line = box.querySelector('tbody > tr:not(.sheet-rows__room)')?.getBoundingClientRect().height
    if (!line) return
    const next = Math.floor(box.scrollTop / line)
    const mounted = linesMounted(lines.length, next)
    const withKeyboard = document.activeElement && box.contains(document.activeElement) ? lineOfField(document.activeElement) : -1
    if (withKeyboard >= 0 && (withKeyboard < mounted.from || withKeyboard >= mounted.to)) table.current?.focus({ preventScroll: true })
    setTop(next)
    // A line that the heads hide less than a pixel of is seen whole.
    setCut(box.scrollTop - next * line >= 1)
  }
  return (
    <div ref={box} className={cx('sheet-rows', long && 'sheet-rows--long')} onScroll={long ? onScroll : undefined}>
      <table ref={table} tabIndex={-1} className={className} aria-label={label} aria-rowcount={lines.length + HEAD_ROWS} onKeyDown={onKeyDown} onFocus={onFocus}>
        <thead>
          <tr aria-rowindex={HEAD_ROWS}>{head}</tr>
        </thead>
        <tbody>
          <Room lines={from} columns={columns} />
          {lines.slice(from, to).map((line, i) => {
            const at = from + i
            return children(line, at, { row: at + HEAD_ROWS + 1, field: { [FIELD]: at, tabIndex: at === stop ? 0 : -1 } })
          })}
          <Room lines={lines.length - to} columns={columns} />
        </tbody>
      </table>
    </div>
  )
}
