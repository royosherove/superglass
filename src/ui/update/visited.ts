import { browserKey, readItem, writeItem } from '../../store/browserMemory'

/**
 * The mark that the app was opened in this browser before. A page that works in the workspace alone keeps no
 * drawing in the browser, so every load of it would look like a first run, and no news would ever reach it.
 */
const VISITED_KEY = browserKey('update.visited')

/** How this page load stands to the ones before it; `unknown` in a browser that can keep no mark. */
export type Visit = 'first' | 'later' | 'unknown'

/** Which visit this page load is. The first load to ask leaves the mark for the next one. */
export function visitNow(): Visit {
  if (readItem(VISITED_KEY) !== null) return 'later'
  return writeItem(VISITED_KEY, '1') === 'ok' ? 'first' : 'unknown'
}
