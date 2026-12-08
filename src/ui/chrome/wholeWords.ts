import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'

/**
 * Whole or not at all (finding visual-chrome-5).
 *
 * The words that say where the diagram is kept share the middle of the top bar with the diagram's name. When
 * the two do not fit, the words used to shrink into a stub ("Ke…"), which reads as broken. Now they show only
 * while they fit whole; otherwise the picture stands alone and the words are in its tooltip.
 *
 * How wide a name is, only the browser knows, so this asks it: lay the words out at their full width, see how
 * wide that is, and compare with the room they actually get. No fixed widths, so it holds for any name, any
 * wording and whatever else the bar comes to carry.
 *
 * A warning is asked the same question and gets there much later: its words outrank the name, so the name gives
 * way first (chrome.css), and only when the name is down to its last few letters would the warning's words be
 * cut. Then it too is its picture, in the warning colour, and the room goes back to the name.
 *
 * Before any of that, the bar gives up words of its own. The interface switch beside the name says "AI factory"
 * and "Basic" only while the name and the words beside it fit whole next to them: its two words never cost the
 * diagram one of its own (docs/design/ai-factory-core.md, 1.3: "in a window too narrow for both words it keeps
 * the icons"). So the question is asked twice: with the switch's words, and without.
 */

/** Set on the title while the words do not fit: chrome.css shows the picture alone. */
export const COMPACT = 'data-compact'
/**
 * Set on the top bar while the name and the words beside it do not fit whole next to the interface switch's
 * two words: chrome.css takes those away, and the switch keeps its icons.
 */
export const CROWDED = 'data-crowded'
/** Set for the moment of measuring: chrome.css lets the name and the words take their full width. */
const MEASURING = 'data-measuring'
/**
 * Set on the top bar for the moment of asking whether everything fits: chrome.css then takes the menus to be as
 * wide as the wider interface has them, so the switch gets the same answer on both sides of a press.
 */
const ASKING = 'data-asking'

function widthOf(element: Element): number {
  return element.getBoundingClientRect().width
}

/** The words of a kit button: what is in it besides its icon, which the kit marks `aria-hidden`. */
export function wordsOf(button: Element | null | undefined): HTMLElement | null {
  if (!button) return null
  for (const child of button.children) {
    if (child instanceof HTMLElement && child.getAttribute('aria-hidden') !== 'true') return child
  }
  return null
}

/** True when a button's words are cut short (they end in an ellipsis). */
export function wordsAreCut(button: Element | null | undefined): boolean {
  const words = wordsOf(button)
  return words !== null && words.scrollWidth > words.clientWidth
}

/** True when a button's words are not on screen at all: only its picture is. */
export function wordsAreAway(button: Element | null | undefined): boolean {
  const words = wordsOf(button)
  return words !== null && words.getClientRects().length === 0
}

/**
 * Decides, for the title as it is laid out right now, whether the words beside the name fit, and marks the
 * title and the bar accordingly. Safe to call as often as anything changes: the answer depends only on the
 * layout.
 *
 * What gives way, in order: the interface switch's two words (the bar is marked, the switch keeps its icons),
 * then the words beside the name (the title is marked, the picture stands alone). Once the picture stands alone
 * the switch stays with its icons: it never has its words back at the cost of the diagram's.
 */
export function fitWords(title: HTMLElement): void {
  const badge = title.querySelector<HTMLElement>('.chrome-keeping')
  const bar = title.closest<HTMLElement>('.chrome-top')
  title.removeAttribute(COMPACT)
  bar?.removeAttribute(CROWDED)
  if (!badge) return
  // Absent while the name is being typed: the field is as wide as what is in it, and asks for nothing more.
  const name = title.querySelector<HTMLElement>('.chrome-title__name')
  // At their full width first, to learn what that is; then as the bar lays them out.
  title.setAttribute(MEASURING, '')
  const whole = widthOf(badge)
  const wholeName = name ? widthOf(name) : 0
  title.removeAttribute(MEASURING)
  const wordsFit = () => widthOf(badge) >= whole - 0.01
  // A warning's words outrank the name, so with one showing it is the name that says the bar is short of room.
  const nameFits = () => !name || widthOf(name) >= wholeName - 0.01

  bar?.setAttribute(ASKING, '')
  const roomy = wordsFit() && nameFits()
  bar?.removeAttribute(ASKING)
  if (roomy) return
  bar?.setAttribute(CROWDED, '')
  if (!wordsFit()) title.setAttribute(COMPACT, '')
}

/** What can change inside the title without changing the bar's width: the wording, the tone, a name being typed. */
const WATCHED = ['data-tone', 'data-value']

/**
 * Keeps the title marked as the bar changes width, the menus beside it do (the two interfaces have different
 * ones), the name or the wording changes, a name is typed, or a font arrives. The marks are written straight
 * to the elements, before the browser paints.
 */
export function useWholeWords(title: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = title.current
    const bar = element?.closest<HTMLElement>('.chrome-top')
    // Nothing to measure in a page without layout.
    if (!element || !bar || typeof ResizeObserver === 'undefined') return

    const fit = () => fitWords(element)
    fit()
    // The bar and its menus, not the title: how wide they are does not depend on what is decided here, so this
    // cannot loop. The menus change with the interface ("Flow" in Basic, "Factory" in AI factory) while the
    // bar keeps its width, and the room that is left for the name changes with them.
    const resized = new ResizeObserver(fit)
    resized.observe(bar)
    const menus = bar.querySelector('.chrome-menu-area')
    if (menus) resized.observe(menus)
    const changed = new MutationObserver(fit)
    changed.observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: WATCHED })
    let watching = true
    void document.fonts?.ready.then(() => {
      if (watching) fit()
    })
    // Not only at the start: letters outside basic Latin bring their part of the font in when they are first
    // drawn (a file opened with such a name). Until it is in, the name is measured in the wider stand-in, which
    // can only err towards the picture; when it arrives nothing else changes, so the question is asked again.
    const fonts = document.fonts
    fonts?.addEventListener('loadingdone', fit)
    return () => {
      watching = false
      resized.disconnect()
      changed.disconnect()
      fonts?.removeEventListener('loadingdone', fit)
    }
  }, [title])
}
