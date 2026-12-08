import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { openRecentRow, recentRows } from '../../persistence/recentList'
import type { RecentRow } from '../../persistence/recentList'
import { openWorkspaceDiagram } from '../../remote'
import { useUI } from '../../store/uiStore'
import { inNewTab } from '../docTabs/openTabs'
import { cx, Dialog, Kbd } from '../kit'
import './recentAll.css'

const TITLE = 'All recent diagrams'

const close = (): void => useUI.getState().openDialog(null)

/** Every row of the list that opens a diagram, the newest first: the diagram on the stage is not one of them. */
const rowsThatOpen = (): RecentRow[] => recentRows().filter((row) => row.opens !== null)

/**
 * The dialog of "All recent diagrams…": every diagram of File, Recent diagrams as a row, also those the submenu
 * has no row for, so that every copy this browser keeps can be opened. Mounted only while it is open: every
 * opening reads the list anew.
 */
export function AllRecentDialog() {
  const open = useUI((s) => s.dialog === 'recentAll')
  return open ? <AllRecent /> : null
}

/**
 * The list, read once at the opening so that no row moves under the keyboard. Each row says the diagram's name
 * and, under it, where it lives and when it was open; work that was never saved to a file wears a mark. The
 * arrows, Home and End walk the rows, Enter or a press opens the row's diagram as its row of the menu does, Esc
 * closes and nothing has changed.
 */
function AllRecent() {
  const [rows] = useState(rowsThatOpen)
  const [current, setCurrent] = useState(0)
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  useEffect(() => buttons.current[current]?.focus(), [current])

  const open = (row: RecentRow): void => {
    close()
    void inNewTab(() => openRecentRow(row, openWorkspaceDiagram))
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const last = rows.length - 1
    const to = e.key === 'ArrowDown' ? Math.min(current + 1, last) : e.key === 'ArrowUp' ? Math.max(current - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? last : null
    if (to === null) return
    e.preventDefault()
    setCurrent(to)
  }

  return (
    <Dialog
      open
      onClose={close}
      title={TITLE}
      description="The newest first. A diagram marked “not saved” is in no file: this browser alone keeps it."
      width={520}
      footer={
        <div className="recent-all__keys">
          <span>
            <Kbd chord="ArrowUp" />
            <Kbd chord="ArrowDown" />
            Choose
          </span>
          <span>
            <Kbd chord="Enter" />
            Open
          </span>
          <span>
            <Kbd chord="Escape" />
            Close
          </span>
        </div>
      }
    >
      <div className="recent-all" role="listbox" aria-label={TITLE} data-recent-all="" onKeyDown={onKeyDown}>
        {rows.map((row, at) => (
          <button
            key={row.key}
            ref={(el) => {
              buttons.current[at] = el
            }}
            type="button"
            role="option"
            aria-selected={at === current}
            tabIndex={at === current ? 0 : -1}
            data-autofocus={at === current ? '' : undefined}
            className={cx('recent-all__row', row.unsaved && 'recent-all__row--unsaved')}
            onClick={() => open(row)}
            onFocus={() => setCurrent(at)}
          >
            <span className="recent-all__name">{row.name.trim() || 'Untitled diagram'}</span>
            <span className="recent-all__detail">{row.detail}</span>
          </button>
        ))}
      </div>
    </Dialog>
  )
}
