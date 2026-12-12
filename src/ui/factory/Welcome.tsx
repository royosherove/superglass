import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import { isTextInput } from '../../commands/registry'
import { PLAY_KEY } from '../../factory/words/playKey'
import { FIRST_RUN_SAMPLE, SAMPLES } from '../../samples'
import { openSample } from '../../samples/browser/open'
import { useUI } from '../../store/uiStore'
import { Button, isImeKey } from '../kit'
import { inFloatingLayer } from '../kit/focus'
import { useViewsWithTab, viewsSentence } from './views'
import { dismissWelcome, placeWelcome, useWelcomeDue, welcomeAppeared, welcomeTakesKeyboard } from './welcomeOnce'
import type { Box, WelcomePlace } from './welcomeOnce'
import './welcome.css'

/**
 * The welcome card of the AI factory interface: shown once in each browser, at the top centre of the stage, to
 * a person whose own diagram opens in an interface they have not seen (docs/design/ai-factory-spec.md, 2.11).
 * It says what the four views are and offers the reference example; either button, or any edit of the diagram,
 * dismisses it for good.
 *
 * The app mounts it in the stage's overlay, in AI factory and while the interface is shown (src/App.tsx). Its
 * root carries `data-stage-bar`, as the open view's card does (StageCard.tsx), so that the selection toolbar
 * keeps off it.
 *
 * Whether it is due is decided once for each page load, outside this component (welcomeOnce.ts): after Basic,
 * a hidden interface or presenting it is there again until it is dismissed.
 *
 * The keyboard. The card takes it as it appears: its first button has the focus. Enter and Esc are the card's
 * own keys, as in a dialog, and only while the keyboard is in the card: Enter presses the button that has the
 * focus, which is "Open …" unless Tab moved on, and Esc is "Not now". No command is registered for either, so
 * with the keyboard elsewhere Enter still types into the selected shape and Esc still does what it did. A press
 * anywhere else gives the keyboard back to the stage, or to what was pressed, and leaves the card where it is.
 * So does Space, which is the key of Play and presses no button of the card: the card took the keyboard by
 * itself, and a person whose first move is to play what they drew plays it.
 */
export function Welcome() {
  const due = useWelcomeDue()
  if (!due) return null
  return <WelcomeCard />
}

/** The view cube stands in the top right corner of the 3D view: this far in and down, at the most, as it turns. */
const VIEW_CUBE_CORNER = 120

/** What else floats on the stage: its bars, and whatever says it floats there. The selection's bar keeps off the card itself. */
const OTHERS = '[role="toolbar"], [data-stage-bar]'

function othersOn(overlay: HTMLElement, card: HTMLElement): HTMLElement[] {
  return [...overlay.querySelectorAll<HTMLElement>(OTHERS)].filter(
    (el) => el !== card && !card.contains(el) && !el.classList.contains('seltool'),
  )
}

/**
 * Where the card stands, measured: the top centre of the stage, beside or under whatever else is at the top
 * (the open view's card, the breadcrumb of a diagram inside a shape, the view cube) and off what stands lower
 * (the legend, the bars). Null until the stage has been measured, and where there is nothing to measure: the
 * stylesheet's top centre stands then.
 */
function usePlace(card: RefObject<HTMLElement | null>): WelcomePlace | null {
  const [place, setPlace] = useState<WelcomePlace | null>(null)
  const spatial = useUI((s) => s.viewMode === '3d')

  useLayoutEffect(() => {
    const el = card.current
    const overlay = el?.parentElement
    if (!el || !overlay) return
    let frame = 0

    const measure = () => {
      const stage = overlay.getBoundingClientRect()
      if (stage.width <= 0) return
      const boxes: Box[] = othersOn(overlay, el).map((other) => {
        const box = other.getBoundingClientRect()
        return { left: box.left - stage.left, top: box.top - stage.top, right: box.right - stage.left, bottom: box.bottom - stage.top }
      })
      if (spatial) boxes.push({ left: stage.width - VIEW_CUBE_CORNER, top: 0, right: stage.width, bottom: VIEW_CUBE_CORNER })
      // How tall the card is at another width (narrower, its words and its buttons wrap): asked of the page, and
      // put back before anything is painted.
      const heights = new Map<number, number>()
      const heightAt = (width: number): number => {
        let height = heights.get(width)
        if (height === undefined) {
          const was = el.style.width
          el.style.width = `${width}px`
          height = el.getBoundingClientRect().height
          el.style.width = was
          heights.set(width, height)
        }
        return height
      }
      const next = placeWelcome({ width: stage.width, height: stage.height }, boxes, heightAt)
      setPlace((now) => (now && now.left === next.left && now.top === next.top && now.width === next.width ? now : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return

    // Once a frame at the most: the bars of the stage change while a run plays.
    const soon = () => {
      if (frame !== 0) return
      frame = requestAnimationFrame(() => {
        frame = 0
        watch()
        measure()
      })
    }
    // The stage and whatever else floats on it, each watched once: watching something anew would be told as a
    // change of its size, and so on for ever.
    const sizes = new ResizeObserver(soon)
    const watched = new Set<Element>()
    const watch = () => {
      const now = new Set<Element>([overlay, ...othersOn(overlay, el)])
      for (const other of watched) {
        if (now.has(other)) continue
        sizes.unobserve(other)
        watched.delete(other)
      }
      for (const other of now) {
        if (watched.has(other)) continue
        sizes.observe(other)
        watched.add(other)
      }
    }
    watch()
    // A card or a bar that comes, goes, or moves under the breadcrumb.
    const comings = new MutationObserver((records) => {
      if (records.some((record) => !(record.target instanceof Node && el.contains(record.target)))) soon()
    })
    comings.observe(overlay, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] })
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame)
      sizes.disconnect()
      comings.disconnect()
    }
  }, [card, spatial])

  return place
}

function WelcomeCard() {
  const card = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const title = useId()
  const text = useId()
  const place = usePlace(card)
  const reference = SAMPLES.find((sample) => sample.id === FIRST_RUN_SAMPLE)?.name ?? 'the example'
  // The views that are on the strip: a view that waits for its card is not named before it has one.
  const views = viewsSentence(useViewsWithTab())

  useEffect(() => {
    welcomeAppeared()
    if (!welcomeTakesKeyboard()) return
    // Someone who is typing, or who has a menu or a dialog open, keeps the keyboard.
    const holder = document.activeElement
    if (holder instanceof HTMLElement && holder !== document.body && (isTextInput(holder) || inFloatingLayer(holder))) return
    first.current?.focus({ preventScroll: true })
  }, [])

  // A press anywhere else gives the keyboard back: to the stage, or to whatever was pressed. The card stays.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const el = card.current
      const holder = document.activeElement
      if (!el || !(holder instanceof HTMLElement) || !el.contains(holder)) return
      if (e.target instanceof Node && el.contains(e.target)) return
      holder.blur()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [])

  /** The card goes for good, and the keyboard is back with the stage. */
  const leave = () => {
    const holder = document.activeElement
    if (holder instanceof HTMLElement && card.current?.contains(holder)) holder.blur()
    dismissWelcome()
  }

  /** The reference opens as it says it opens; the diagram that was there is kept (File, "Reopen previous"). */
  const openReference = () => {
    leave()
    openSample(FIRST_RUN_SAMPLE)
  }

  // Esc is the card's while the keyboard is in it. Enter needs nothing here: it presses the button that has the focus.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (isImeKey(e.nativeEvent)) return
    if (e.code === 'Space' || e.key === ' ') {
      // Space is the key of Play, and no key of the card: a button would be pressed when the key comes up, and
      // the person's diagram swapped for the reference. So the keyboard goes back to the stage, as on a press
      // there, and the card stays. The key itself is left to go on: it comes from no control that has the
      // keyboard any more, so the page's hotkeys play on this very press.
      const holder = document.activeElement
      if (holder instanceof HTMLElement && card.current?.contains(holder)) holder.blur()
      // With Control, Alt or Meta held no command has a use for it: the browser is kept from pressing the button.
      if (e.metaKey || e.ctrlKey || e.altKey) e.preventDefault()
      return
    }
    if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    e.preventDefault()
    e.stopPropagation()
    leave()
  }

  return (
    <div
      ref={card}
      className="factory-welcome"
      // Not modal: the stage and every key but Enter and Esc go on as they were.
      role="dialog"
      aria-labelledby={title}
      aria-describedby={text}
      data-stage-bar=""
      data-testid="factory-welcome"
      data-placed={place ? '' : undefined}
      style={place ? { left: place.left, top: place.top, width: place.width } : undefined}
      onKeyDown={onKeyDown}
    >
      <h2 id={title} className="factory-welcome__title">
        AI factory
      </h2>
      <p id={text} className="factory-welcome__text">
        {views} Shift+0 is Basic. {PLAY_KEY} plays one piece of work through what you drew.
      </p>
      <div className="factory-welcome__actions">
        <Button ref={first} variant="primary" shortcut="Enter" data-testid="factory-welcome-open" onClick={openReference}>
          Open {reference}
        </Button>
        <Button shortcut="Escape" data-testid="factory-welcome-dismiss" onClick={leave}>
          Not now
        </Button>
      </div>
    </div>
  )
}
