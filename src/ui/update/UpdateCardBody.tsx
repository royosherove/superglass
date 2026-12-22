import { X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent, MouseEvent, RefObject } from 'react'
import { COPY_COMMAND } from '../connect/words'
import { useStageCorner } from '../extend/OfferCardBody'
import { IconButton } from '../kit'
import { CopyLine } from '../kit/CopyLine'
import { cx } from '../kit/cx'
import { useColumnTop } from '../stageRoom/topRightColumn'
import type { News } from './news'
import { updateNews, useUpdateNews } from './own'
import { heldWhole } from './room'
import './updateCard.css'
import { newerSays, runSays, skipSays, whereSays } from './words'

/** A press of the pointer on the card takes the keyboard from nothing. */
const keepTheKeyboard = (event: MouseEvent): void => event.preventDefault()

/**
 * Whether the stage holds the card whole where it stands, measured again whenever either changes its size and
 * whenever the card is moved: to another corner, or under the view cube and back. With no stage there is nothing
 * to lie over.
 */
function useHeldWhole(card: RefObject<HTMLElement | null>, corner: { top: number; right: number }): boolean {
  const [whole, setWhole] = useState(true)
  useLayoutEffect(() => {
    const stage = document.querySelector('.app__stage')
    const drawn = card.current
    if (!stage || !drawn) return
    const measure = (): void => setWhole(heldWhole(stage.getBoundingClientRect(), drawn.getBoundingClientRect()))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(stage)
    watch.observe(drawn)
    return () => watch.disconnect()
  }, [card, corner.top, corner.right])
  return whole
}

/**
 * The card has no clock and no key of its own: it waits beside the work until its cross is pressed, and Esc does
 * not close it. Nothing is focused as it appears.
 */
function Card({ news }: { news: News }) {
  const stageCorner = useStageCorner()
  const card = useRef<HTMLElement>(null)
  // The card is the last of the column at the stage's top right: it stands under the room of the view cube, the
  // corner of Record and the list of hidden layers, each while it is there, and a press on each is its own.
  const corner = { top: stageCorner.top + (useColumnTop('update', card) ?? 0), right: stageCorner.right }
  const whole = useHeldWhole(card, corner)
  const where = whereSays(news.way)
  /** Where the keyboard was before it came into the card. */
  const cameFrom = useRef<Element | null>(null)

  const keyboardIn = (event: FocusEvent): void => {
    if (!event.currentTarget.contains(event.relatedTarget)) cameFrom.current = event.relatedTarget
  }
  /** The card goes with its cross: a keyboard that was on it goes back to where it came from. */
  const skip = (): void => {
    const held = card.current?.contains(document.activeElement) === true
    updateNews.skip()
    if (held && cameFrom.current instanceof HTMLElement) cameFrom.current.focus()
  }
  return (
    <div className="xt-corner" style={{ top: corner.top, right: corner.right }}>
      <section ref={card} className={cx('upd-card', !whole && 'upd-card--no-room')} role="status" data-update-card={news.latest} onMouseDown={keepTheKeyboard} onFocus={keyboardIn}>
        <p className="upd-card__news">{newerSays(news.latest, news.version)}</p>
        <p className="upd-card__run">{runSays(news.way)}</p>
        <CopyLine className="upd-card__line" text={news.line} label={COPY_COMMAND} />
        {where !== null && <p className="upd-card__where">{where}</p>}
        <IconButton className="upd-card__skip" size="sm" icon={<X />} label={skipSays(news.latest)} onClick={skip} />
      </section>
    </div>
  )
}

export default function UpdateCardBody() {
  const news = useUpdateNews((s) => s.card)
  return news && <Card news={news} />
}
