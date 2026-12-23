import { useEffect, useRef, useState } from 'react'
import { RECORDINGS_FOLDER } from '../../record/keptTakeBounds'
import { openOnRecording } from '../../export/dialog/recordingEntry'
import { timeSaid } from '../../record/take'
import { heldBy, playTake, takePlays, useTake } from '../../record/takeSession'
import type { KeptTake } from '../../record/takesKept'
import { closeTakeList, forgetListed, takeListed, useTakesListed } from '../../record/takesListed'
import { Button, Tooltip } from '../kit'
import { useTakesPresses } from '../linked/firstMoment'
import { TAKE_LIST } from './recordWords'
import './takeList.css'

/**
 * The list of the kept recordings: a small panel that hangs from the corner of Record over what stands under
 * it, and moves nothing. A row says the name of the drawing, the day and the length of a take, and has three
 * things to press. Play brings the take back into the corner, as after Stop, and plays it; Save again brings it
 * back and opens the Export window on it; both close the list, and both are greyed, with what holds the corner
 * at a rest on them, while a take is recorded, played or saved, while one that is not kept is in the corner, and
 * while a row is read. Forget asks once in the row itself. Under the rows one line says where the recordings
 * are kept. Esc closes the list, and the keyboard goes back to where it was.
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

/** A press of the page is spared by a replay where it is of the corner's own buttons. */
type Spares = (event: Event) => boolean

/** Play and Save again of a row: greyed, and pressed for nothing, while `held` says what holds the corner. */
function Again({ take, held, spares }: { take: KeptTake; held: string | null; spares: Spares }) {
  const again = (then: () => void) => (): void => {
    if (held === null) void takeListed(take.take, then)
  }
  const play = again(() => playTake(spares))
  // On another drawing the take is in the corner, whose Save says where it saves.
  const save = again(() => {
    if (takePlays()) openOnRecording()
  })
  return (
    <>
      <Tooltip content={held ?? undefined} side="bottom">
        <Button size="sm" variant="ghost" aria-disabled={held !== null || undefined} onClick={play}>
          {TAKE_LIST.play}
        </Button>
      </Tooltip>
      <Tooltip content={held ?? undefined} side="bottom">
        <Button size="sm" variant="ghost" aria-disabled={held !== null || undefined} onClick={save}>
          {TAKE_LIST.saveAgain}
        </Button>
      </Tooltip>
    </>
  )
}

function Row({ take, held, spares }: { take: KeptTake; held: string | null; spares: Spares }) {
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
          <Again take={take} held={held} spares={spares} />
          <Button ref={forget} size="sm" variant="ghost" onClick={() => setAsks(true)}>
            {TAKE_LIST.forget}
          </Button>
        </>
      )}
    </li>
  )
}

function Panel({ spares }: { spares: Spares }) {
  const listed = useTakesListed((s) => s.listed)
  const reading = useTakesListed((s) => s.reading !== null)
  const hand = useTake(heldBy)
  const held = reading ? TAKE_LIST.held.reading : hand && TAKE_LIST.held[hand]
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
            <Row key={take.take} take={take} held={held} spares={spares} />
          ))}
        </ul>
      )}
      {strangers !== null && <p className="take-list__said">{strangers}</p>}
      <p className="take-list__said">{TAKE_LIST.where(RECORDINGS_FOLDER)}</p>
    </div>
  )
}

/** The list while it is open. `spares` says of a press that it is of the corner's own buttons. */
export function TakeList({ spares }: { spares: Spares }) {
  return useTakesListed((s) => s.open) ? <Panel spares={spares} /> : null
}
