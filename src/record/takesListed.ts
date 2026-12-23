import { create } from 'zustand'
import { useUI } from '../store/uiStore'
import { TAKE_LIST } from '../ui/record/recordWords'
import { closeTake, heldBy, takeFromList, useTake } from './takeSession'
import { askForget, askKeptList, folderAnswers, readKept } from './takesKept'
import type { KeptList } from './takesKept'

/**
 * The list of the takes that the folder of recordings keeps, while the tab Record is on: whether a folder
 * answers this page at all, whether the list is open, and what it read last. Whether a folder answers is asked
 * once a page load, when the tab first goes on (./takesKept.ts remembers it), and learned again when the list
 * opens. The list is read at its opening and after each forget. A row brings its take back into the hand: the
 * take is read for it, one at a time, and the reading ends with the list.
 */

interface TakesListed {
  /** A folder of recordings answers this page. */
  answers: boolean
  open: boolean
  /** What the folder keeps; `not-read` where it answered and its list could not be read; null until it has answered. */
  listed: KeptList | 'not-read' | null
  /** The name of the kept take that is being read for a row; null while none is. */
  reading: string | null
}

const NOTHING: TakesListed = { answers: false, open: false, listed: null, reading: null }

export const useTakesListed = create<TakesListed>(() => NOTHING)

/** Ends the asking of the list that is on its way; null while none is. */
let asking: AbortController | null = null

/** Ends the reading of a kept take that is on its way; null while none is. */
let reading: AbortController | null = null

/** The reading that is on its way is ended: its row says that nothing was opened. */
function endReading(): void {
  reading?.abort()
  reading = null
}

/** Asks the folder what it keeps. An answer that a later asking, or the leaving of the tab, overtook is dropped. */
async function read(): Promise<void> {
  asking?.abort()
  const mine = new AbortController()
  asking = mine
  const answer = await askKeptList(mine.signal)
  if (answer === null || asking !== mine) return
  asking = null
  if (!('why' in answer)) useTakesListed.setState({ answers: true, listed: answer })
  else if (answer.why === 'no-folder') useTakesListed.setState(NOTHING)
  else useTakesListed.setState({ answers: true, listed: 'not-read' })
}

/** The tab Record went on: whether a folder answers, as this page load learned it. An answer that the leaving of the tab overtook is dropped. */
export function recordingsAsked(): void {
  asking?.abort()
  const mine = new AbortController()
  asking = mine
  void folderAnswers().then((answers) => {
    if (asking !== mine) return
    asking = null
    useTakesListed.setState({ answers })
  })
}

/** The tab Record went off: the list closes, and nothing is known of a folder. */
export function recordingsLeft(): void {
  asking?.abort()
  asking = null
  endReading()
  useTakesListed.setState(NOTHING)
}

/** Whether the list can be opened now: the tab Record is on and a folder answers. */
export const takeListOpens = (): boolean => useUI.getState().record && useTakesListed.getState().answers

/** Recordings…: the list opens and is read; run again, it closes. */
export function toggleTakeList(): void {
  if (useTakesListed.getState().open) return closeTakeList()
  useTakesListed.setState({ open: true })
  void read()
}

export function closeTakeList(): void {
  endReading()
  useTakesListed.setState({ open: false, reading: null })
}

/**
 * Play and Save again of a row: the kept take is read, comes into the hand as after Stop, the list closes, and
 * `then` does what the row was pressed for. One take is read at a time, and none while something holds the
 * hand. One sentence, and nothing new in hand, where the take was not read: its bytes are no recording (the
 * sentence of the reader), the folder no longer keeps it (the list is read again) or did not hand it out, or
 * the reading was ended: by the list closing, by the tab Record going off, or at its bound of time.
 */
export async function takeListed(take: string, then: () => void): Promise<void> {
  if (reading !== null || heldBy(useTake.getState()) !== null) return
  const mine = new AbortController()
  reading = mine
  useTakesListed.setState({ reading: take })
  const answer = await readKept(take, mine.signal)
  const overtaken = reading !== mine
  if (!overtaken) {
    reading = null
    useTakesListed.setState({ reading: null })
  }
  const { toast } = useUI.getState()
  if (answer === null) return toast(TAKE_LIST.readEnded)
  if ('said' in answer) return toast(answer.said)
  if ('why' in answer) {
    toast(answer.why === 'no-take' ? TAKE_LIST.gone : TAKE_LIST.notOpened)
    if (answer.why === 'no-take') await read()
    return
  }
  if (overtaken || !takeFromList(answer.take, take)) return toast(TAKE_LIST.readEnded)
  closeTakeList()
  then()
}

/**
 * Forget, after its question: the folder removes the take and the list is read again. A take that is in hand
 * leaves the hand. One sentence where the folder could not remove it.
 */
export async function forgetListed(take: string): Promise<void> {
  const answer = await askForget(take)
  if (answer !== null && 'why' in answer && answer.why !== 'no-take') useUI.getState().toast(TAKE_LIST.notRemoved)
  else if (useTake.getState().kept === take) closeTake()
  await read()
}
