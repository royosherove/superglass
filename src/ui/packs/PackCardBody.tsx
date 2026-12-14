import { X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent, MouseEvent } from 'react'
import { useUI } from '../../store/uiStore'
import { usePageSeen } from '../agentSign/tail'
import { IconButton } from '../kit'
import { NameChip } from '../kit/NameChip'
import { useReducedMotion } from '../tutorials/useReducedMotion'
import { namesInParts } from './card'
import { cardClock } from './clock'
import type { CardClock } from './clock'
import './packCard.css'
import { endCard, useNewPacks } from './raised'
import type { NewPacksCard } from './raised'
import { showPack } from './show'

/** How far the card stands from the edges of the stage, in pixels. */
const INSET = 12

/** Where the card stands: the top left corner of the stage, under the bars. */
function useStageCorner(): { top: number; left: number } {
  const [corner, setCorner] = useState({ top: 56, left: INSET })
  useLayoutEffect(() => {
    const stage = document.querySelector('.app__stage')
    if (!stage) return
    const measure = (): void => {
      const box = stage.getBoundingClientRect()
      const next = { top: Math.round(box.top) + INSET, left: Math.max(0, Math.round(box.left)) + INSET }
      setCorner((now) => (now.top === next.top && now.left === next.left ? now : next))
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
 * The time that is left, as a bar: drawn from the card's clock at every frame, with no time of its own. Where
 * the system asks for less motion it stands full and still.
 */
function Bar({ clock }: { clock: CardClock }) {
  const still = useReducedMotion()
  const bar = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const drawn = bar.current
    if (!drawn) return
    if (still) {
      drawn.style.transform = ''
      return
    }
    let frame = requestAnimationFrame(function draw() {
      drawn.style.transform = `scaleX(${clock.left()})`
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [clock, still])
  return <span className="pack-card__bar" aria-hidden="true" ref={bar} />
}

/** The name of a pack in its chip, one piece of the line with the comma that the app sets after it: the comma never begins a line. */
function Named({ name, then }: { name: string; then: string }) {
  return (
    <span className="pack-card__name">
      <NameChip name={name} />
      {then}
    </span>
  )
}

/** A press of the pointer on the card takes the keyboard from nothing: no ring is left behind on the stage. */
const keepTheKeyboard = (event: MouseEvent): void => event.preventDefault()

/** Nothing touches the card. */
const UNTOUCHED = { pointer: false, keyboard: false }

/**
 * One card with its ten seconds. Its clock stands while the pointer rests on it or the keyboard is in it, while
 * the page is not seen, and while the card is not drawn: someone presents, the interface is hidden or a dialog
 * is open. So it never runs out unseen.
 */
function Card({ card }: { card: NewPacksCard }) {
  // Made standing: the effect below lets it go, so a clock that a second drawing in development made never runs.
  const [clock] = useState(() => cardClock(endCard))
  const away = useUI((s) => !s.showUI || s.presenting || s.dialog !== null)
  const seen = usePageSeen()
  const [touched, setTouched] = useState(UNTOUCHED)
  // A card that is not drawn is left by the pointer and the keyboard without a word of theirs.
  if (away && touched !== UNTOUCHED) setTouched(UNTOUCHED)
  const held = away || !seen || touched.pointer || touched.keyboard
  useEffect(() => {
    clock.hold(held)
    return () => clock.hold(true)
  }, [clock, held])
  const corner = useStageCorner()
  /** Where the keyboard was before it came into the card. */
  const cameFrom = useRef<Element | null>(null)
  if (away) return null

  const keyboardIn = (event: FocusEvent): void => {
    if (!event.currentTarget.contains(event.relatedTarget)) cameFrom.current = event.relatedTarget
    setTouched((now) => ({ ...now, keyboard: true }))
  }
  const keyboardOut = (event: FocusEvent): void => {
    if (!event.currentTarget.contains(event.relatedTarget)) setTouched((now) => ({ ...now, keyboard: false }))
  }
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return
    // Esc here means "this card", not the stage's "cancel what you are doing".
    event.preventDefault()
    event.stopPropagation()
    endCard()
    if (cameFrom.current instanceof HTMLElement) cameFrom.current.focus()
  }
  const show = (): void => {
    endCard()
    showPack(card.folder, card.press)
  }
  return (
    <div
      className="pack-card"
      role="status"
      style={corner}
      onPointerEnter={() => setTouched((now) => ({ ...now, pointer: true }))}
      onPointerLeave={() => setTouched((now) => ({ ...now, pointer: false }))}
      onFocus={keyboardIn}
      onBlur={keyboardOut}
      onKeyDown={onKey}
    >
      <button type="button" className="pack-card__show" onMouseDown={keepTheKeyboard} onClick={show}>
        <span className="pack-card__head">{card.heading}</span>{' '}
        <span className="pack-card__names">{namesInParts(card.names).map((part, at) => ('name' in part ? <Named key={at} name={part.name} then={part.then} /> : part.says))}</span>{' '}
        {card.brings !== null && <span className="pack-card__brings">{card.brings} </span>}
        <span className="pack-card__press">{card.press}</span>
      </button>
      <IconButton className="pack-card__close" size="sm" label="Close" icon={<X />} onMouseDown={keepTheKeyboard} onClick={endCard} />
      <Bar clock={clock} />
    </div>
  )
}

/** The card that stands. One that takes the place of another is a new card: its ten seconds begin again. */
export default function PackCardBody() {
  const card = useNewPacks((s) => s.card)
  const count = useNewPacks((s) => s.count)
  return card && <Card key={count} card={card} />
}
