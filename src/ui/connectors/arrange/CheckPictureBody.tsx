import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { currentDoc } from '../../../commands/context'
import { runCommand } from '../../../commands/registry'
import { useUI } from '../../../store/uiStore'
import { Button, Dialog } from '../../kit'
import { FIX_COMMAND } from './checkCommands'
import './checkPicture.css'
import { CHECK_TITLE, FIX_TITLE, foundCounted, foundSaid, moreFound } from './foundSaid'
import { foundNow, goToFound, mayBeFixed, nextInHand } from './pictureCheck'

const close = (): void => {
  if (useUI.getState().dialog === 'checkPicture') useUI.getState().openDialog(null)
}

/** The rows that the window lists at the most: a crowded drawing has thousands. */
const ROWS_MOST = 100

/** Up and Down go from row to row; Enter and a click are the row's own. */
function walk(e: KeyboardEvent<HTMLOListElement>): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const rows = [...e.currentTarget.querySelectorAll('button')]
  const next = rows[rows.indexOf(e.target as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : -1)]
  e.preventDefault()
  next?.focus()
}

/** What is found in the open diagram, a row for each, with the one after the row gone to last in hand. */
export default function CheckPictureBody() {
  const [{ found, rows }] = useState(() => {
    const all = foundNow()
    const doc = currentDoc()
    return { found: all, rows: all.slice(0, ROWS_MOST).map((finding) => foundSaid(doc, finding)) }
  })
  const inHand = nextInHand(found) % rows.length
  const leave = (then: () => void): void => {
    flushSync(close)
    then()
  }
  return (
    <Dialog
      open
      onClose={close}
      title={CHECK_TITLE}
      description={foundCounted(found.length)}
      width={520}
      footer={found.some(mayBeFixed) ? <Button onClick={() => leave(() => void runCommand(FIX_COMMAND))}>{FIX_TITLE}</Button> : undefined}
    >
      <ol className="check-picture" onKeyDown={walk}>
        {rows.map((sentence, at) => (
          <li key={at}>
            <button type="button" className="check-picture__row" data-autofocus={at === inHand || undefined} onClick={() => leave(() => goToFound(found, at))}>
              {sentence}
            </button>
          </li>
        ))}
      </ol>
      {found.length > rows.length && <p className="check-picture__more">{moreFound(found.length - rows.length)}</p>}
    </Dialog>
  )
}
