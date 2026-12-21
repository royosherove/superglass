import { useState } from 'react'
import type { ReactNode } from 'react'
import { sizeWords } from '../../files/words'
import { Button, Dialog } from '../kit'
import { askToForget } from './forget'
import { closeKeptList, useKeptList } from './keptCopies'
import type { KeptRow } from './keptCopies'
import { KEPT_LIST, whoseDownload } from './words'
import './linked.css'

/** A sentence's first letter as a capital: a row begins with words that the app also says in the middle of a line. */
const asBeginning = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`

/**
 * One copy: its host, under it the whole address where this browser knows it, then whose download it is, what
 * its files weigh and whether the app checks it by itself, and "Forget" at the end. A copy whose address this
 * browser does not know shows its host quiet, since only the folder names it, and says so in the address's
 * place, with the way to forget it; its "Forget" is greyed and the keyboard still reaches it.
 */
function Row({ row, now }: { row: KeptRow; now: number }) {
  const { asked } = row
  const about = `kept-${row.hash}`
  return (
    <li className="kept-list__row" data-kept-row={asked ? 'known' : 'unknown'}>
      <div className="kept-list__what">
        <span className={asked ? 'kept-list__host' : 'kept-list__host kept-list__host--quiet'} data-linked-host>
          {row.host}
        </span>
        {asked ? (
          <span className="linked-ask__place" data-linked-address>
            {asked.address}
          </span>
        ) : (
          <span id={about} data-kept-unknown>
            {KEPT_LIST.unknown} {KEPT_LIST.wayOut}
          </span>
        )}
        <span className="kept-list__detail" data-kept-detail>
          {[asBeginning(whoseDownload(row, now)), sizeWords(row.bytes), ...(row.itself ? [KEPT_LIST.itself] : [])].join(', ')}
        </span>
      </div>
      <Button
        data-kept-forget
        aria-label={KEPT_LIST.forgetFrom(row.host)}
        aria-disabled={!asked || undefined}
        aria-describedby={asked ? undefined : about}
        title={asked ? undefined : KEPT_LIST.wayOut}
        onClick={() => asked && askToForget(asked)}
      >
        {KEPT_LIST.forget}
      </Button>
    </li>
  )
}

/** The window: the rows scroll inside it, and the question of a forget stands over it. Esc closes it and nothing has changed. */
function List({ rows, more, children }: { rows: readonly KeptRow[]; more: boolean; children: ReactNode }) {
  const [now] = useState(Date.now)
  return (
    <Dialog open onClose={closeKeptList} title={KEPT_LIST.title} description={rows.length > 0 ? KEPT_LIST.about : undefined} width={600} className="linked-ask">
      {rows.length > 0 ? (
        <ul className="kept-list" aria-label={KEPT_LIST.title} data-kept-list>
          {rows.map((row) => (
            <Row key={row.hash} row={row} now={now} />
          ))}
        </ul>
      ) : (
        <p data-kept-none>{KEPT_LIST.none}</p>
      )}
      {more && <p data-kept-more>{KEPT_LIST.more}</p>}
      {children}
    </Dialog>
  )
}

/**
 * The list of the copies of linked diagrams that the workspace keeps, while it is open (./keptCopies.ts).
 * `children` is the question of a forget. While the window is open the question stands inside it, as a window
 * that the list opened: it then has the focus and the keys over the list. Else it stands where it would without
 * the list.
 */
export function KeptList({ children }: { children?: ReactNode }) {
  const list = useKeptList((s) => s.list)
  return list ? (
    <List rows={list.rows} more={list.more}>
      {children}
    </List>
  ) : (
    children
  )
}
