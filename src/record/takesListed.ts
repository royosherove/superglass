import { create } from 'zustand'
import { useUI } from '../store/uiStore'
import { TAKE_LIST } from '../ui/record/recordWords'
import { closeTake, useTake } from './takeSession'
import { askForget, askKeptList, folderAnswers } from './takesKept'
import type { KeptList } from './takesKept'

/**
 * The list of the takes that the folder of recordings keeps, while the tab Record is on: whether a folder
 * answers this page at all, whether the list is open, and what it read last. Whether a folder answers is asked
 * once a page load, when the tab first goes on (./takesKept.ts remembers it), and learned again when the list
 * opens. The list is read at its opening and after each forget.
 */

interface TakesListed {
  /** A folder of recordings answers this page. */
  answers: boolean
  open: boolean
  /** What the folder keeps; `not-read` where it answered and its list could not be read; null until it has answered. */
  listed: KeptList | 'not-read' | null
}

const NOTHING: TakesListed = { answers: false, open: false, listed: null }

export const useTakesListed = create<TakesListed>(() => NOTHING)

/** Ends the asking of the list that is on its way; null while none is. */
let asking: AbortController | null = null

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
  useTakesListed.setState({ open: false })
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
