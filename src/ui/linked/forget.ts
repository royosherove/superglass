import { create } from 'zustand'
import type { LinkAddress } from '../../model/linkAddress'
import { notify } from '../../persistence/notify'
import { askLinkedForget } from '../../remote/linked'
import { handIsBusy } from '../docTabs/swap'
import { serverMayBeAsked } from './check'
import { forgetDownload } from './downloaded'
import { forgetMet } from './opened'
import { setYes } from './standingYes'
import { FORGET_SAYS, notForgottenSays } from './words'

/**
 * FORGETTING THE COPY THAT THE WORKSPACE KEEPS OF A LINKED DIAGRAM.
 *
 * A person asks for it by a command, which a row of the shape's own menu runs too, and is asked first
 * (./ForgetQuestion.tsx). Only their answer there sends the word: the server then removes the files that it
 * keeps for that one address and asks no host. Once the server says that no copy is kept any more, this browser
 * forgets the download of that address and the yes to checks of it, for the workspace folder that the server
 * names, and the page forgets what it met of the copy. Where the server refused or failed, nothing of the
 * browser's goes: the copy still lies there. No tab is closed: one that shows the copy keeps its drawing.
 */

/** The address that the question is about, while it is open. One question at a time. */
export const useForgetQuestion = create<{ asked: LinkAddress | null }>()(() => ({ asked: null }))

/** How many forgets the server has answered, whatever it said: the list of the kept copies reads itself again at each (./keptCopies.ts). */
export const useForgetsAnswered = create<{ count: number }>()(() => ({ count: 0 }))

/** Opens the question for an address. Nothing happens while a shape is in hand or a label is typed. */
export function askToForget(asked: LinkAddress): void {
  if (!handIsBusy()) useForgetQuestion.setState({ asked })
}

/** The question is answered or left: nothing is asked any more. */
export function leaveForget(): void {
  useForgetQuestion.setState({ asked: null })
}

/**
 * The answer that forgets: the one place that sends the word, and the question's answer alone calls it. The
 * question closes, and the app says in one line what came of it. Never rejects.
 */
export async function forgetByAnswer(asked: LinkAddress): Promise<void> {
  leaveForget()
  if (!serverMayBeAsked()) return
  const answer = await askLinkedForget(asked.address, new AbortController().signal)
  if (answer === null) return
  useForgetsAnswered.setState(({ count }) => ({ count: count + 1 }))
  // The server keeps nothing of the address where it removed the copy and where none was kept; anything else leaves the copy there.
  const noneWasKept = 'why' in answer && answer.why === 'no-copy'
  if ('why' in answer && !noneWasKept) {
    notify(notForgottenSays(answer), 'error')
    return
  }
  forgetMet(asked.address)
  await forgetDownload(asked.address)
  await setYes(asked.address, false, Date.now())
  if (noneWasKept) notify(FORGET_SAYS.none(asked.host))
  else notify(FORGET_SAYS.forgotten(asked.host), 'success')
}
