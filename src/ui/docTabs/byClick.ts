import { modsOf } from '../../scene/interaction/pointer'
import { landNext } from './openTabs'

/**
 * A click that opens a diagram (an example's card): with Ctrl held (Cmd on a Mac) the diagram opens in a tab of
 * its own, whatever the tab in front holds. The word is for this opening alone.
 */
export function openByClick(event: Parameters<typeof modsOf>[0], open: () => void): void {
  landNext(modsOf(event).mod ? 'tab' : null)
  try {
    open()
  } finally {
    landNext(null)
  }
}
