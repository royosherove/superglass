import { useEffect, useRef, useState } from 'react'
import { RECORDINGS_FOLDER } from '../../record/keptTakeBounds'
import { timeSaid } from '../../record/take'
import type { KeptTake } from '../../record/takesKept'
import { closeTakeList, forgetListed, useTakesListed } from '../../record/takesListed'
import { Button } from '../kit'
import { useTakesPresses } from '../linked/firstMoment'
import { TAKE_LIST } from './recordWords'
import './takeList.css'

/**
 * The list of the kept recordings: a small panel that hangs from the corner of Record over what stands under
 * it, and moves nothing. A row says the name of the drawing, the day and the length of a take, and has one thing
 * to press, Forget, which asks once in the row itself. Under the rows one line says where the recordings are
 * kept. Esc closes the list, and the keyboard goes back to where it was.
 *
 * A name is the text of whoever laid the folder: it is drawn as text inside an element that keeps its reading
 * order to itself, and stands in no attribute.
 */

/** The row as its question: the answer that keeps holds the keyboard, and for its first moment the other takes no press. */
function Question({ take, keep }: { take: KeptTake; keep: () => void }) {
  const takesPresses = useTakesPresses(take.take)
  const forget = (): void => {
    if (takesPresses) void forgetListed(take.take)
  }
  return (
    <>
      <Button size="sm" variant="danger" aria-disabled={!takesPresses || undefined} onClick={forget}>
        {TAKE_LIST.forgetIt}
      </Button>
      <Button size="sm" autoFocus onClick={keep}>
        {TAKE_LIST.keepIt}
      </Button>
    </>
  )
}

function Row({ take }: { take: KeptTake }) {
  const [asks, setAsks] = useState(false)
  const forget = useRef<HTMLButtonElement>(null)
  const keep = (): void => {
    setAsks(false)
    // The keyboard goes back to where the question came from, once the button stands again.
    requestAnimationFrame(() => forget.current?.focus())
  }
  const keepByEscape = (event: React.KeyboardEvent): void => {
    if (!asks || event.key !== 'Escape') return
    event.stopPropagation()
    keep()
  }
  return (
    <li className="take-list__row" data-take-asks={asks || undefined} onKeyDown={keepByEscape}>
      <bdi className="take-list__name">{take.name || TAKE_LIST.untitled}</bdi>
      {asks ? (
        <Question take={take} keep={keep} />
      ) : (
        <>
          {take.made !== null && <span className="take-list__fact">{new Date(take.made).toLocaleDateString()}</span>}
          <span className="take-list__fact">{timeSaid(take.ms)}</span>
          <Button ref={forget} size="sm" variant="ghost" onClick={() => setAsks(true)}>
            {TAKE_LIST.forget}
          </Button>
        </>
      )}
    </li>
  )
}

function Panel() {
  const listed = useTakesListed((s) => s.listed)
  const panel = useRef<HTMLDivElement>(null)
  // The keyboard comes to the list, and goes back to where it was when the list closes.
  useEffect(() => {
    const was = document.activeElement
    return () => {
      if (was instanceof HTMLElement && was.isConnected) was.focus()
    }
  }, [])
  // It stays in the list when the row that held it is gone.
  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus()
  }, [listed])
  // Esc closes the list before the page hears it; inside a question it is the question's.
  useEffect(() => {
    const closes = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || (event.target instanceof Element && event.target.closest('[data-take-asks]'))) return
      event.stopPropagation()
      closeTakeList()
    }
    document.addEventListener('keydown', closes, true)
    return () => document.removeEventListener('keydown', closes, true)
  }, [])
  const takes = listed === null || listed === 'not-read' ? [] : listed.takes
  const strangers = listed !== null && listed !== 'not-read' && (listed.passedOver > 0 || listed.more) ? TAKE_LIST.notRecordings(listed.more ? 0 : listed.passedOver) : null
  return (
    <div ref={panel} className="take-list" role="dialog" aria-label={TAKE_LIST.name} tabIndex={-1}>
      {listed === 'not-read' && <p className="take-list__said">{TAKE_LIST.notRead}</p>}
      {listed !== null && listed !== 'not-read' && takes.length === 0 && <p className="take-list__said">{TAKE_LIST.none}</p>}
      {takes.length > 0 && (
        <ul className="take-list__rows">
          {takes.map((take) => (
            <Row key={take.take} take={take} />
          ))}
        </ul>
      )}
      {strangers !== null && <p className="take-list__said">{strangers}</p>}
      <p className="take-list__said">{TAKE_LIST.where(RECORDINGS_FOLDER)}</p>
    </div>
  )
}

/** The list while it is open. */
export function TakeList() {
  return useTakesListed((s) => s.open) ? <Panel /> : null
}
