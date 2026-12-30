import { X } from 'lucide-react'
import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent, MouseEvent, RefObject } from 'react'
import { COPY_COMMAND } from '../connect/words'
import { useStageCorner } from '../extend/OfferCardBody'
import { Button, IconButton } from '../kit'
import { CopyLine } from '../kit/CopyLine'
import { cx } from '../kit/cx'
import { useColumnTop } from '../stageRoom/topRightColumn'
import type { News } from './news'
import { updateNews, useUpdateNews } from './own'
import { atFirst } from './releaseNews'
import type { ReleaseNews } from './releaseNews'
import { heldWhole } from './room'
import './updateCard.css'
import { changelogAt, changelogSays, moreSays, newerSays, NEWS_NAME, runSays, skipSays, whereSays } from './words'

/** A press of the pointer on the card takes the keyboard from nothing. */
const keepTheKeyboard = (event: MouseEvent): void => event.preventDefault()

/** The room that the card keeps from the foot of the stage where its list is long, in px. */
const FOOT = 12

/**
 * Whether the stage holds the card whole where it stands, and how tall the list of what is new may be so that it
 * does: the list alone gives way, and scrolls. Measured again whenever the stage or the card changes its size and
 * whenever the card is moved: to another corner, or under the view cube and back. With no stage there is nothing
 * to lie over.
 */
function useRoom(card: RefObject<HTMLElement | null>, corner: { top: number; right: number }): { whole: boolean; tallest: number | undefined } {
  const [room, setRoom] = useState<{ whole: boolean; tallest: number | undefined }>({ whole: true, tallest: undefined })
  useLayoutEffect(() => {
    const stage = document.querySelector('.app__stage')
    const drawn = card.current
    if (!stage || !drawn) return
    const measure = (): void => {
      const [holds, box] = [stage.getBoundingClientRect(), drawn.getBoundingClientRect()]
      const list = drawn.querySelector('.upd-card__whats-new')?.getBoundingClientRect().height ?? 0
      const tallest = Math.max(0, Math.floor(holds.bottom - FOOT - box.top - (box.height - list)))
      const whole = heldWhole(holds, box)
      setRoom((now) => (now.whole === whole && now.tallest === tallest ? now : { whole, tallest }))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(stage)
    watch.observe(drawn)
    return () => watch.disconnect()
  }, [card, corner.top, corner.right])
  return room
}

/** The way to the whole changelog of the newer version: a new window of the browser, told nothing of this page. */
function Changelog({ latest }: { latest: string }) {
  return (
    <a href={changelogAt(latest)} target="_blank" rel="noopener noreferrer">
      {changelogSays(latest)}
    </a>
  )
}

/**
 * What is new, as plain text: the first lines of the newest release, and the rest behind one button that says how
 * many they are. A release is named over its lines where the card's first line does not say which one it is.
 */
function WhatsNew({ news, latest, tallest }: { news: readonly ReleaseNews[]; latest: string; tallest: number | undefined }) {
  const [open, setOpen] = useState(false)
  const { shown, more } = atFirst(news)
  const releases = open ? news : shown
  const named = releases.length > 1 || releases[0].version !== latest
  return (
    <>
      <div className="upd-card__whats-new" role="group" aria-label={NEWS_NAME} tabIndex={open ? 0 : undefined} style={tallest === undefined ? undefined : { maxHeight: `min(18em, ${tallest}px)` }}>
        {releases.map(({ version, lines }) => (
          <Fragment key={version}>
            {named && <p className="upd-card__version">{version}</p>}
            <ul>
              {lines.map((line, at) => (
                <li key={at}>{line}</li>
              ))}
            </ul>
          </Fragment>
        ))}
      </div>
      <div className="upd-card__further">
        {more > 0 && (
          <Button size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            {moreSays(more, open)}
          </Button>
        )}
        <Changelog latest={latest} />
      </div>
    </>
  )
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
  const { whole, tallest } = useRoom(card, corner)
  const where = whereSays(news.way)
  /** Something is known of what is new. Where nothing is, the way to the changelog stands beside the words over the command. */
  const told = news.whatsNew.length > 0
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
        {told && <WhatsNew news={news.whatsNew} latest={news.latest} tallest={tallest} />}
        <div className="upd-card__run">
          <p>{runSays(news.way)}</p>
          {!told && <Changelog latest={news.latest} />}
        </div>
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
