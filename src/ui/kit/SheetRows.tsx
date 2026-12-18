import { useState } from 'react'
import type { CSSProperties, ReactNode, UIEvent } from 'react'
import { cx } from './cx'
import { linesMounted, MOUNTED_MOST } from './linesMounted'
import './sheetRows.css'

interface SheetRowsProps<Line> {
  /** What a screen reader calls the table. */
  label: string
  /** The class of the table: its columns and its cells are the sheet's own. */
  className?: string
  /** The row of the heads of the columns. */
  head: ReactNode
  /** How many columns the table has. */
  columns: number
  /** From top to bottom. */
  lines: readonly Line[]
  /** Draws a line as a row of the table, with what stands under it; `at` is its place among all the lines. */
  children: (line: Line, at: number) => ReactNode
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
 * A sheet whose lines become other lines is given another `key`, so that it starts at its top again.
 */
export function SheetRows<Line>({ label, className, head, columns, lines, children }: SheetRowsProps<Line>) {
  /** The first line in sight, as the box is scrolled. */
  const [top, setTop] = useState(0)
  const long = lines.length > MOUNTED_MOST
  const { from, to } = linesMounted(lines.length, top)
  const onScroll = (e: UIEvent<HTMLDivElement>): void => {
    const box = e.currentTarget
    const line = box.querySelector('tbody > tr:not(.sheet-rows__room)')?.getBoundingClientRect().height
    if (line) setTop(Math.floor(box.scrollTop / line))
  }
  return (
    <div className={cx('sheet-rows', long && 'sheet-rows--long')} onScroll={long ? onScroll : undefined}>
      <table className={className} aria-label={label}>
        <thead>{head}</thead>
        <tbody>
          <Room lines={from} columns={columns} />
          {lines.slice(from, to).map((line, at) => children(line, from + at))}
          <Room lines={lines.length - to} columns={columns} />
        </tbody>
      </table>
    </div>
  )
}
