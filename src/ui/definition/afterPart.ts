import { PART } from '../inspector/partNames'

/**
 * WHERE THE KEYBOARD GOES WHEN THE PART "What it needs" GOES AWAY UNDER IT. A shape that is a slot only by what it
 * says is none once the cross of the row "It is" (./SlotRows.tsx) takes that back: the part leaves the page with the
 * cross in it. The keyboard then goes to the title of the part that follows, in each of the views that draw the
 * part, each by its own titles.
 */

/** The name of a shape, which stands under no title of its own in Basic and over the tabs of the dialog. */
const NAME = `[data-part~="${PART.name}"] textarea`
/** The titles of the page Properties (../kit/Layout.tsx) and the words above which the simple UI opens a part (../lean/PartWord.tsx). */
const TITLES = `.k-section__toggle, .lean-pressed__opens, ${NAME}`
/** A place that is in the page and not on the screen: a section that does not apply to the selection, and the rows of a folded one. */
const NOT_SHOWN = '.insp-off, [hidden]'
/** The tab of the dialog that is shown (../shapeOptions/ShapeOptionsDialog.tsx). */
const TAB_SHOWN = '[role="tab"][aria-selected="true"]'

/** The control whose panel this is: it names the panel while that is open. */
const openerOf = (panel: Element): Element | undefined => [...document.querySelectorAll('[aria-controls]')].find((each) => each.getAttribute('aria-controls') === panel.id)

/**
 * The place that takes the keyboard after the part that holds `control`: asked while the part stands, and found
 * by the answer once the part is gone. The title of the part that follows, or the name where that comes first
 * or where no title follows; in the dialog the tab that is shown then.
 */
export function placeAfterPart(control: Element): () => HTMLElement | null | undefined {
  const layer = control.closest('[role="dialog"]')
  if (layer?.querySelector(TAB_SHOWN)) return () => layer.querySelector<HTMLElement>(TAB_SHOWN)
  const own = layer ? openerOf(layer) : control.closest('.k-section')
  const view = own?.parentElement
  if (!own || !view) return () => null
  const following = [...view.querySelectorAll<HTMLElement>(TITLES)].filter((each) => !own.contains(each) && (own.compareDocumentPosition(each) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
  return () => following.find((each) => each.isConnected && each.closest(NOT_SHOWN) === null) ?? view.querySelector<HTMLElement>(NAME)
}
