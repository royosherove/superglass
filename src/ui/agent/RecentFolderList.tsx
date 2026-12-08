import { recentRowId } from './recentFolders'
import type { RecentFolders } from './recentFolders'
import { RECENT_FOLDERS } from './words'
import './recentFolders.css'

export interface RecentFolderListProps {
  /** The list's id: the field names it as the list it goes through. */
  id: string
  /** The folders offered, the newest first; at least one. */
  rows: RecentFolders
  /** The row the field's arrow keys stand on, counted from the top; null for none. */
  onRow: number | null
  /** A row was pressed: its folder is taken. */
  onTake: (folder: string) => void
}

/** Brings the row the arrow keys came to into sight, where long paths made the list longer than its room. */
const intoSight = (row: HTMLLIElement | null): void => row?.scrollIntoView({ block: 'nearest' })

/**
 * The folders chosen before, hanging under the folder's field: rows that a press takes. The keyboard never comes
 * here: it stays in the field, which goes through the rows with its arrow keys and says the row it stands on. A
 * path is said whole, on as many lines as it needs.
 */
export function RecentFolderList({ id, rows, onRow, onTake }: RecentFolderListProps) {
  return (
    // A press anywhere on the list leaves the keyboard in the field: a field that lost it would hand its own text over and take the list away under the press.
    <div className="agent__recent" data-agent-recent-folders="" onMouseDown={(e) => e.preventDefault()}>
      <p className="agent__recent-name" aria-hidden="true">
        {RECENT_FOLDERS}
      </p>
      <ul id={id} className="agent__recent-list" role="listbox" aria-label={RECENT_FOLDERS}>
        {rows.map((folder, at) => (
          <li key={folder} ref={at === onRow ? intoSight : undefined} id={recentRowId(id, at)} className="agent__recent-row" role="option" aria-selected={at === onRow} title={folder} onClick={() => onTake(folder)}>
            {folder}
          </li>
        ))}
      </ul>
    </div>
  )
}
