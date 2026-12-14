import { useEffect, useLayoutEffect, useState } from 'react'
import { accept, putBack, putNewer, setOn } from '../../extend/client'
import { kindOf, workOf } from '../../extend/kinds'
import { knownById } from '../../extend/known'
import type { ShelfAnswer } from '../../extend/shelf'
import { useUI } from '../../store/uiStore'
import { Button } from '../kit'
import { useListed } from './follow'
import { endLook, lookFirst, useKindsWithLook, useLooks } from './look'
import { answerNotNow, endNotice, useExtendUi } from './open'
import type { Notice } from './open'
import { addedToast, noticeSaid, offerHead } from './words'
import './extend.css'

/**
 * "Put it back": whatever an agent did is one button away. A switch is turned again; a change and a taking out go
 * back to the state the shelf kept; and an agent's own put back is taken back by the step forward, since what it
 * replaced is kept ahead.
 */
function putItBack(notice: Notice): Promise<ShelfAnswer> {
  if (notice.what === 'on' || notice.what === 'off') return setOn(notice.id, notice.what === 'off')
  return notice.what === 'back' ? putNewer(notice.id) : putBack(notice.id)
}

/** Where the card stands: the top right corner of the stage, under the top bar and the strip. */
export function useStageCorner(): { top: number; right: number } {
  const [corner, setCorner] = useState({ top: 56, right: 12 })
  useLayoutEffect(() => {
    const stage = document.querySelector('.app__stage')
    if (!stage) return
    const measure = (): void => {
      const box = stage.getBoundingClientRect()
      const next = { top: Math.round(box.top) + 12, right: Math.max(12, Math.round(window.innerWidth - box.right) + 12) }
      setCorner((now) => (now.top === next.top && now.right === next.right ? now : next))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(stage)
    window.addEventListener('resize', measure)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  return corner
}

/**
 * One offer at a time ("1 of 3"). The card never takes the keyboard and Esc does not close it: it waits beside
 * the work until the person answers it, and steps back while a look of its offer has the two answers itself.
 * Over it, for a while, the word on what an agent did to something that was added, with the way back ("Put it
 * back").
 */
export default function OfferCardBody() {
  const rows = useListed()
  const notNow = useExtendUi((s) => s.notNow)
  const answering = useLooks((s) => s.answering)
  const offers = rows.filter((row) => !row.accepted && row.kind !== null && !row.fault && !notNow.includes(row.id) && !answering.includes(row.id))
  const offer = offers[0]
  const corner = useStageCorner()
  const [says, setSays] = useState<{ id: string; changed: string; text: string } | null>(null)
  const looks = useKindsWithLook(offers)
  const [busy, setBusy] = useState(false)
  const id = offer?.id
  const kind = offer?.kind ?? null
  const changed = offer?.changed

  useEffect(() => {
    if (id === undefined || kind === null || changed === undefined) return
    let stale = false
    const extension = knownById(id)?.extension
    void workOf(kind).then(
      (work) => {
        if (stale || !extension) return
        let text = ''
        try {
          text = work.says(extension.content as never)
        } catch {
          text = ''
        }
        setSays({ id, changed, text })
      },
      () => {},
    )
    return () => {
      stale = true
    }
  }, [id, kind, changed])

  const notice = useExtendUi((s) => s.notice)
  const back = async (): Promise<void> => {
    if (!notice) return
    endNotice(notice)
    const answer = await putItBack(notice)
    if (!answer.ok) useUI.getState().toast(answer.error, 'error')
  }
  const word = notice && (
    <div className="xt-notice" role="status" data-extend-notice={notice.id}>
      <span className="xt-notice__words">{noticeSaid(notice)}</span>
      <Button size="sm" onClick={() => void back()}>
        Put it back
      </Button>
    </div>
  )

  if (!offer || kind === null) {
    return word ? (
      <div className="xt-corner" style={{ top: corner.top, right: corner.right }}>
        {word}
      </div>
    ) : null
  }
  const row = kindOf(kind)
  const sentence = says && says.id === offer.id && says.changed === offer.changed ? says.text : ''

  const add = async (): Promise<void> => {
    setBusy(true)
    try {
      const answer = await accept(offer.id)
      if (answer.ok) useUI.getState().toast(addedToast(offer.name))
      else useUI.getState().toast(answer.error, 'error')
    } finally {
      setBusy(false)
    }
  }
  /** "Not now": the card goes, the offer stays, and a look at it is over. */
  const leaveIt = (): void => {
    answerNotNow(offer.id)
    endLook(offer.id)
  }

  return (
    <div className="xt-corner" style={{ top: corner.top, right: corner.right }}>
      {word}
      <section className="xt-card" aria-label={`Offered: ${offer.name}`} data-extend-offer={offer.id}>
        <p className="xt-card__head">
          <span data-extend-offer-head>{offerHead(row, offer)}</span>
          {offers.length > 1 && <span className="xt-card__count">1 of {offers.length}</span>}
        </p>
        <h3 className="xt-card__name">{offer.name}</h3>
        <p className="xt-card__about">{offer.about}</p>
        {sentence !== '' && (
          <p className="xt-card__says" data-extend-offer-says>
            {sentence}
          </p>
        )}
        <div className="xt-card__foot">
          {looks.has(kind) && (
            <Button size="sm" onClick={() => void lookFirst(offer.id)} disabled={busy}>
              Look first
            </Button>
          )}
          <span className="xt-card__gap" />
          <Button size="sm" variant="ghost" onClick={leaveIt} disabled={busy}>
            Not now
          </Button>
          <Button size="sm" variant="primary" onClick={() => void add()} disabled={busy}>
            Add to my app
          </Button>
        </div>
      </section>
    </div>
  )
}
