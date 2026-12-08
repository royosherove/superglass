import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { onTextSizeChange } from '../settings/textSizeChoices'

/**
 * The sentence first.
 *
 * The status bar's corner names the key of the list of commands, in a long wording and, in AI factory, a short
 * one (../StatusBar.tsx). The sentence at the bar's left is what teaches the next key, and how long it is the
 * app cannot know: it names shapes as a person called them, and the layer's name beside it takes its own room.
 * So the corner never costs the sentence a word. It says its long wording where the sentence is whole beside
 * that, else its short one where the sentence is whole beside that, else it leaves the bar.
 *
 * Whether a sentence is whole only the browser can say, so this asks it, as wholeWords.ts does for the top bar:
 * each wording is laid out in turn and the first one that leaves the sentence every word stays. No width is
 * written down anywhere, so it holds for any sentence, any name, any key and whatever else the bar comes to
 * carry.
 */

/** The corner's wordings by the class each one wears, in the order they are tried: the longest first. */
export const WORDINGS = { long: 'chrome-status__palette-long', short: 'chrome-status__palette-short' } as const

/** The class the corner wears. */
export const CORNER = 'chrome-status__palette'

/** Two widths that the browser lays out as equal are reported this close to each other. */
const SAME = 0.01

/** The sentence, the corner and the corner's wordings in the order they are tried; null on a bar without a corner. */
type Parts = { sentence: HTMLElement; corner: HTMLElement; wordings: HTMLElement[] }

function partsOf(bar: HTMLElement): Parts | null {
  const sentence = bar.querySelector<HTMLElement>('.chrome-status__hint')
  const corner = bar.querySelector<HTMLElement>(`.${CORNER}`)
  if (!sentence || !corner) return null
  return { sentence, corner, wordings: Object.values(WORDINGS).flatMap((worn) => [...corner.getElementsByClassName(worn)]) as HTMLElement[] }
}

/** How wide the sentence's words are, whether the bar shows them all or not. */
function wordsOf(sentence: HTMLElement): number {
  const words = document.createRange()
  words.selectNodeContents(sentence)
  return words.getBoundingClientRect().width
}

const roomOf = (sentence: HTMLElement): number => sentence.getBoundingClientRect().width

/**
 * Decides, for the bar as it is laid out right now, what the corner says, and hides the rest of it (the
 * `hidden` attribute: chrome.css). Safe to call as often as anything changes: the answer depends only on the
 * layout.
 */
export function fitCorner(bar: HTMLElement): void {
  const parts = partsOf(bar)
  if (!parts) return
  const { sentence, corner, wordings } = parts
  corner.hidden = false
  for (const said of wordings) {
    for (const wording of wordings) wording.hidden = wording !== said
    if (wordsOf(sentence) <= roomOf(sentence) + SAME) return
  }
  corner.hidden = true
}

/**
 * What the answer depends on, as far as the bar says it without being laid out anew: the sentence's words, the
 * room they get beside the corner as it stands, what the corner holds and shows, and the words of whatever a
 * rule has hidden: other words may fit where those did not. While none of that has changed the answer has not
 * changed either.
 */
function standing(bar: HTMLElement): string {
  const parts = partsOf(bar)
  if (!parts) return ''
  const { sentence, corner, wordings } = parts
  const gone = [...bar.querySelectorAll<HTMLElement>('[hidden]')].map((hid) => hid.textContent)
  return [wordsOf(sentence), roomOf(sentence), corner.textContent, corner.hidden, ...wordings.map((wording) => wording.hidden), ...gone].join('|')
}

/**
 * Keeps the bar fitted by `fit`: the corner's own `fitCorner`, or a rule that calls it for what gives way before
 * the corner does (./pairFit.ts). It is asked as the bar changes width, as the sentence or anything beside it
 * changes (another layer, the counts, a run's step, the corner of a mode), as a font arrives, and as the size of
 * the interface text changes: larger letters change no box and no word of the bar, so nothing else would ask
 * again. What is decided is written straight to the elements, before the browser paints.
 */
export function useFitted(bar: RefObject<HTMLElement | null>, fit: (bar: HTMLElement) => void): void {
  useLayoutEffect(() => {
    const element = bar.current
    // Nothing to measure in a page without layout.
    if (!element || typeof ResizeObserver === 'undefined') return

    // Asking lays the bar out once for each wording, and a run that plays changes the bar's digits many times a
    // second: the bar is asked only when what the answer depends on has changed.
    // Not yet asked: a bar that has no corner yet is fitted once all the same.
    let answered: string | null = null
    const ask = () => {
      if (standing(element) === answered) return
      fit(element)
      answered = standing(element)
    }
    // A font that arrives, or letters of another size, can change the width of what is not shown, which nothing
    // on the bar says.
    const afresh = () => {
      answered = null
      ask()
    }
    ask()
    // The bar, not the sentence or the facts: how wide it is does not depend on what is decided here, so this
    // cannot loop.
    const resized = new ResizeObserver(ask)
    resized.observe(element)
    // Words and elements, not attributes: `hidden` is what this writes, and it must not call itself.
    const changed = new MutationObserver(ask)
    changed.observe(element, { subtree: true, childList: true, characterData: true })
    const sized = onTextSizeChange(afresh)
    let watching = true
    void document.fonts?.ready.then(() => {
      if (watching) afresh()
    })
    const fonts = document.fonts
    fonts?.addEventListener('loadingdone', afresh)
    return () => {
      watching = false
      resized.disconnect()
      changed.disconnect()
      sized()
      fonts?.removeEventListener('loadingdone', afresh)
    }
  }, [bar, fit])
}
