import { useKeeping } from './status'
import { BACKUP_KEY, BACKUP_UNREAD_KEY, readItem, removeItem, writeItem } from './storage'

/**
 * Setting a copy aside: the way out for a diagram kept in this browser that can no longer be opened.
 *
 * There is one place for such a copy (`BACKUP_KEY`), and File offers what lies there as a download, exactly as
 * it was found ("Download the diagram that could not be opened", `downloadSetAside` in `files.ts`). A copy that
 * waits there and has not been downloaded is the only one of its kind, so nothing here writes over it.
 */

/** The set-aside copy that was downloaded since the page was loaded: the person has it, so it may make way. */
let downloaded: string | null = null

/** Notes that the person has downloaded this set-aside copy. */
export function noteSetAsideDownloaded(text: string): void {
  downloaded = text
}

/**
 * How setting a copy aside went. `aside`: it is there, and File offers it. `waiting`: another copy that could
 * not be opened lies there and has not been downloaded yet, so it was left alone. `failed`: storage did not take it.
 */
export type SetAside = 'aside' | 'waiting' | 'failed'

/**
 * Sets aside, exactly as it is, the text of a diagram that could not be opened. It takes the place of the copy
 * of a restored diagram as it was before repairs, which is on hand only while there is room for it.
 */
export function setAsideUnread(text: string): SetAside {
  const there = readItem(BACKUP_KEY)
  const unread = readItem(BACKUP_UNREAD_KEY) !== null
  if (there !== null && unread && there !== text && there !== downloaded) return 'waiting'
  if (writeItem(BACKUP_KEY, text) !== 'ok') return 'failed'
  if (writeItem(BACKUP_UNREAD_KEY, '1') !== 'ok') {
    // A copy nobody could tell from one that was merely repaired would be offered under the wrong name, or not
    // at all. What lay there before goes back if it can.
    if (there === null || writeItem(BACKUP_KEY, there) !== 'ok') removeItem(BACKUP_KEY)
    return 'failed'
  }
  const report = useKeeping.getState().repairs
  // The copy as it was found before repairs, if that is what lay there, is no longer on hand.
  useKeeping.setState(report?.asFound ? { setAside: true, repairs: { ...report, asFound: false } } : { setAside: true })
  return 'aside'
}
