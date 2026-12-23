import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { fitFreeRoom, FORM, useFreeRoom } from '../chrome/freeRoom'

/*
 * The measured fit of the simple UI's (UI-v2's) lines, by the house's own rule (../chrome/freeRoom.ts): a line
 * is the room, its one inner row the thing, and the row is laid in the first of the line's forms, the roomiest
 * first, in which everything left stands whole; in the last where none holds it. No width is written down: the
 * sheet draws each form by the room's `data-form` (./lean.css), and the browser says what fits.
 */

/**
 * The place line's forms: all whole, the saying to the end of its sentence · without the run chip's line of
 * what work waited for · without the counts of Build's and Basic's sentence · the scenario's name at its least ·
 * without a chip's second sentence (the count of a stop stays) · what was last said held to its room, which is its first eighty letters or
 * more, ending in "…" · the place's sentence giving way from its end, down to the place's name, beside a saying
 * that keeps those eighty · last: the run's headline may be cut, after it the saying down to its least, and
 * after that the place's name goes; a stop's count has left.
 */
export const PLACE_FORMS = ['whole', 'no-waits', 'no-counts', 'short-scenario', 'no-more', 'held', 'short-place', 'least'] as const

/**
 * The foot line's forms: all whole · without the dimmed layers' words · the name on the layer's button at its
 * least, six letters and "…" · "Find" without its printed key · in the distraction-free build without the
 * mode's name · the way back in its short words, the name of the interface it goes to · the sentence free to end in "…", but not before the end of its first clause · so that the clause
 * stands, the layer's button reads its word alone · and then the figure after "Fit" leaves · last: the sentence
 * gives down to nothing, and after that the facts of a state are cut. Never: "Sheets" (it stands in 3D only,
 * and in every form its room comes out of the sentence, of its first clause too, but for a sentence that stands
 * for a longer hint, which counts whole), the layer's button, the way back, the pair, "Fit", "3D", the kept words.
 */
export const FOOT_FORMS = ['whole', 'no-dimmed', 'short-layer', 'short-find', 'no-mode-name', 'short-switch', 'short-says', 'layer-alone', 'no-zoom', 'least'] as const

/** The attribute of the page's root that says the size of the interface's text (src/ui/settings): the letters grow in a room that stays as wide. */
const TEXT_SIZE = 'data-text-size'

/**
 * Keeps a line fitted: as the house's rule does, when the room's width or the font changes; and whenever the
 * words inside the row change, by a watch of the row's own nodes (the classic run chip changes its words by
 * itself) and of their classes ("Said earlier" comes into the row and leaves it by a class), and when the size
 * of the interface's text changes. A form changes no node and no class, so this cannot loop; the one part that
 * reads the form (`useLineForm`) turns its words in the last form alone and keeps its claim, by which the line
 * is in that form again.
 */
export function useLineFit(room: RefObject<HTMLElement | null>, forms: readonly string[]): void {
  useFreeRoom(room, forms)
  useLayoutEffect(() => {
    const element = room.current
    const row = element?.firstElementChild
    // Nothing to watch in a page that has no such watcher.
    if (!element || !row || typeof MutationObserver === 'undefined') return
    const fit = (): void => fitFreeRoom(element, forms)
    const words = new MutationObserver(fit)
    words.observe(row, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    const text = new MutationObserver(fit)
    text.observe(document.documentElement, { attributes: true, attributeFilter: [TEXT_SIZE] })
    return () => {
      words.disconnect()
      text.disconnect()
    }
  }, [room, forms])
}

/** Tells no change: a page with no room or no watcher of attributes has no form to hear of. */
const NO_WATCH = (): void => {}

/**
 * The form that a line is laid in, for a part of the line that reads differently in one of them: null until the
 * first fit, and drawn again whenever the fit lays the line in another form.
 */
export function useLineForm(room: RefObject<HTMLElement | null>): string | null {
  const form = useCallback(() => room.current?.getAttribute(FORM) ?? null, [room])
  const watch = useCallback(
    (changed: () => void) => {
      const element = room.current
      if (!element || typeof MutationObserver === 'undefined') return NO_WATCH
      const marked = new MutationObserver(changed)
      marked.observe(element, { attributes: true, attributeFilter: [FORM] })
      return () => marked.disconnect()
    },
    [room],
  )
  return useSyncExternalStore(watch, form, form)
}
