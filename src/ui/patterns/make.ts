import { isRefused } from '../../patterns/answers'
import { makeFrom } from '../../patterns/make'
import { openMade } from '../../samples/browser/open'
import { openByClick } from '../docTabs/byClick'
import { whatOf } from './cards'
import { useGallery } from './store'

/** The mark on the button that makes the drawing: where the keyboard starts on a reference, whose questions are answered. */
export const MAKE_BUTTON = 'data-make-drawing'

/** The keys held with a press on "Make the drawing": with Ctrl (Cmd on a Mac) the drawing opens in a tab of its own, as an example does. */
type Held = Parameters<typeof openByClick>[0]

/**
 * Makes the drawing of the answers that are in the rows NOW and opens it as an example opens. Answers false,
 * with nothing done, when they make nothing (the button says why). With no press handed over (Mod+Enter) it
 * lands where the foot of the dialog says an opening lands.
 */
export function makeAsked(held?: Held): boolean {
  const asked = useGallery.getState().asked
  if (!asked) return false
  const made = makeFrom(whatOf(asked.card, asked.given))
  if (isRefused(made)) return false
  const open = (): void => openMade(made.doc, made.says)
  if (held) openByClick(held, open)
  else open()
  return true
}
