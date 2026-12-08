import { useEffect } from 'react'
import { useStore } from 'zustand'
import { showLarge } from '../explain/shownLarge'
import { showLarger } from '../explain/words'
import type { ChatTurn } from './chat'
import { keptPictures, messageKey, NOT_SHOWN } from './keptPictures'
import { leaveOnEsc } from './leaveOnEsc'
import './pictures.css'
import { PICTURE_OF_MESSAGE, picturesGone, picturesNotShown, sentLargeName, sentName } from './words'

export interface SaidPicturesProps {
  chatId: string
  turn: ChatTurn
  /** The message is the conversation's one stop for Tab: its pictures are stops then, and only then. */
  stop: boolean
}

/**
 * The pictures of a message, in a row above its words. ONE square for each card at once, so that the row has
 * its room before any byte is there and nothing moves when the bytes come. A square whose picture is there is a
 * button that shows it large; one whose picture is gone stays an empty plate, and a line under the row says how
 * many are gone; so does one that is here and that this page does not show, under a line of its own. The pictures
 * are the ones this tab sent, while it holds them, else what the server gives back.
 */
export function SaidPictures({ chatId, turn, stop }: SaidPicturesProps) {
  const cards = turn.pictures ?? []
  const held = cards.every((card) => card.data !== undefined)
  const kept = useStore(keptPictures.store, (s) => (turn.id === null ? undefined : s.shown[messageKey(chatId, turn.id)]))
  useEffect(() => {
    if (!held && turn.id !== null) keptPictures.show(chatId, turn.id)
  }, [held, chatId, turn.id])
  if (cards.length === 0) return null
  // By its place: the picture's address; null for one that is gone; `NOT_SHOWN` for one that is here and is not shown; undefined for one the server was not answered for yet.
  const sources = cards.map((card, at) => card.data ?? kept?.[at])
  // The viewer counts the pictures it is given. Where every picture of the message is among them its count is the
  // message's; where one is not (it is gone, or not shown here) each says its own place, as its square does.
  const whole = sources.every((src) => typeof src === 'string')
  const there = sources.flatMap((src, at) => (typeof src === 'string' ? [{ src, alt: whole ? PICTURE_OF_MESSAGE : sentLargeName(at + 1, cards.length) }] : []))
  const gone = sources.filter((src) => src === null).length
  const notShown = sources.filter((src) => src === NOT_SHOWN).length
  return (
    <div className="agent__said-pictures">
      <div className="agent__said-pictures-row">
        {sources.map((src, at) =>
          typeof src === 'string' ? (
            <button
              key={at}
              type="button"
              className="agent__said-picture"
              aria-label={showLarger(sentName(at + 1, cards.length))}
              tabIndex={stop ? 0 : -1}
              onClick={() => showLarge(there, sources.slice(0, at).filter((before) => typeof before === 'string').length)}
              onKeyDown={leaveOnEsc}
            >
              <img src={src} alt="" decoding="async" draggable={false} />
            </button>
          ) : (
            <span key={at} className="agent__said-picture" />
          ),
        )}
      </div>
      {gone > 0 && <p className="agent__pictures-gone">{picturesGone(gone)}</p>}
      {notShown > 0 && <p className="agent__pictures-gone">{picturesNotShown(notShown)}</p>}
    </div>
  )
}
