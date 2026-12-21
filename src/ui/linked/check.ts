import { untoast } from '../../commands/context'
import type { LinkAddress } from '../../model/linkAddress'
import { notify } from '../../persistence/notify'
import { askLinked, askLinkedCheck } from '../../remote/linked'
import type { LinkedChecked, LinkedFinding, LinkedWhy } from '../../remote/linked'
import { mayAskServer } from '../agent/agent'
import { whyNoTab } from '../docTabs/linked'
import { handIsBusy } from '../docTabs/swap'
import { questionStands } from './ask'
import { checkBegins, checkEnds, isChecking, stopChecking } from './asking'
import { checkIsDue } from './checkDue'
import { sayChangeWaits } from './copySpokenOf'
import { isOwnDownload } from './downloaded'
import { showCopy } from './onStage'
import { metCopy, noteCopy, noteGone, noteMovedOut, secondCopyHasTab, useMetCopies, whichCopy } from './opened'
import type { WhichCopy } from './opened'
import { checkWasSent } from './standingYes'
import { CHANGED_UNOPENED, CHECK_SAYS, findingSays, notChangedSays, notCheckedSays, previousSays, refusalSays, updatedSays } from './words'

/**
 * THE COPY THAT THE WORKSPACE KEEPS OF A LINKED DIAGRAM: whether the diagram has changed at its address, taking
 * the changed one, and going back to the copy before it.
 *
 * Only the check reaches a host: the server asks the address once, with what the host said of the copy's
 * version, and never downloads a change over the copy. A changed diagram waits beside the copy until the person
 * takes it, and it then opens in a tab of its own beside the old one. Each of the three is sent from here and
 * nowhere else, and each is run by its command (src/commands/defs/diagrams.ts), which a row of the shape's own
 * menu runs too.
 *
 * The check has one more door, `checkBehind`: the app makes it by itself behind a kept copy that a person's own
 * press just opened (./kept.ts), where the person said yes to that for the address, once a day at the most
 * (./checkDue.ts). Nothing here runs when a diagram is opened, drawn or changed, by a clock or by a program.
 */

/** Whether the app's server may be asked at all; where not, the app says so and nothing is sent. */
export function serverMayBeAsked(): boolean {
  if (mayAskServer()) return true
  notify(refusalSays({ why: 'no-server' }), 'error')
  return false
}

/**
 * Notes what a check found of the copy, and says it. Of a check that nobody asked for, only a change is said.
 */
async function found(asked: LinkAddress, finding: LinkedFinding, unasked = false): Promise<void> {
  const name = useMetCopies.getState().met[asked.address]?.name ?? finding.card.name
  noteCopy(asked.address, metCopy(name, finding.card, await isOwnDownload(asked.address, finding.card)))
  if (unasked && finding.found === 'same') return
  // The card says whether a changed diagram waits to be taken, and that alone is offered. Where a check found a
  // change and none waits, because another hand took the file away since, the app says that and never "no change".
  if (finding.found === 'changed' && !finding.card.changed) notify(CHECK_SAYS.notKept)
  else if (finding.found === 'changed') sayChangeWaits(asked, findingSays(asked.host, finding))
  else notify(findingSays(asked.host, finding), 'success')
}

/**
 * Sends one check of the address, which asks from now until it is answered or stopped. Whoever chose it, it is
 * the day's check of an address that the app checks by itself.
 */
async function sendCheck(asked: LinkAddress): Promise<LinkedChecked | null> {
  const stop = checkBegins(asked.address)
  void checkWasSent(asked.address, Date.now())
  const answer = await askLinkedCheck(asked.address, stop.signal)
  checkEnds(asked.address)
  return answer
}

/**
 * Asks the host whether the diagram at the address has changed since its copy was kept, and says what came of
 * it. While a check of the address asks, the same press stops it. Never rejects.
 */
export async function checkByPress(asked: LinkAddress): Promise<void> {
  if (isChecking(asked.address)) {
    stopChecking(asked.address)
    return
  }
  if (!serverMayBeAsked()) return
  const asking = CHECK_SAYS.asking(asked.host)
  notify(asking)
  const answer = await sendCheck(asked)
  // The asking is over, so what was said of it goes: what came of it is said in its place.
  untoast(asking)
  if (answer === null) notify(CHECK_SAYS.stopped)
  else if ('found' in answer) await found(asked, answer)
  else notify(notCheckedSays(answer, useMetCopies.getState().met[asked.address], Date.now()), 'error')
}

/**
 * The check that the app makes by itself, behind a kept copy that a person's own press just opened. It is sent
 * only where a check of the address is due (./checkDue.ts). A change is said as a check by a press says it;
 * of every other answer nothing is said, because nobody asked. A person who stops it is told so. It opens
 * nothing and takes nothing. Where it is asked for several times at once, one check is sent. Never rejects.
 */
export async function checkBehind(asked: LinkAddress): Promise<void> {
  if (!(await checkIsDue(asked.address, Date.now()))) return
  // Others may have waited for the same answer: the first of them sends, and from then on the address is asking.
  if (isChecking(asked.address)) return
  const answer = await sendCheck(asked)
  if (answer === null) notify(CHECK_SAYS.stopped)
  else if ('found' in answer) await found(asked, answer, true)
}

/**
 * What each of the two words takes, as the page remembers it of a copy, the server's word for having none to
 * give, and the app's line once the copy that came stands.
 */
const TAKES: Record<'update' | 'previous', { what: 'changed' | 'previous'; none: LinkedWhy; says: (host: string, came: WhichCopy | undefined) => string }> = {
  update: { what: 'changed', none: 'no-next', says: updatedSays },
  previous: { what: 'previous', none: 'no-previous', says: previousSays },
}

/** The addresses whose copy the server is asked to change now. */
const changing = new Set<string>()

/**
 * Asks the server to change the copy of an address, once at a time: a second press while the first is on its
 * way sends nothing more. Nothing is sent while a question of a download stands either: that is answered first,
 * and a button that stands over it takes no press.
 */
async function changeCopy(word: keyof typeof TAKES, asked: LinkAddress): Promise<void> {
  if (changing.has(asked.address) || questionStands()) return
  changing.add(asked.address)
  await copyChanged(word, asked).finally(() => changing.delete(asked.address))
}

/** Has the server change which diagram is the copy, which reaches no host, and puts the copy that it answers on the stage. */
async function copyChanged(word: keyof typeof TAKES, asked: LinkAddress): Promise<void> {
  if (handIsBusy() || !serverMayBeAsked()) return
  // The copy that the page met in the copy's place before the press: the one that comes is told from it by its time.
  const left = useMetCopies.getState().met[asked.address]?.fetched
  const answer = await askLinked(word, asked.address, new AbortController().signal)
  if (answer === null) return
  if (!('document' in answer)) {
    // The server has none to give where it started again since the page met the copy's card, or where the
    // change was taken already. That is no fault: the sentence says what to choose first, and the page forgets
    // what it knew, so that it is offered again only once a card says so.
    const none = answer.why === TAKES[word].none
    // Where a file could not be put back, the copy may lie under another name: neither is offered after that.
    const gone = answer.why === 'not-put-back' ? (['changed', 'previous'] as const) : none ? [TAKES[word].what] : []
    for (const what of gone) noteGone(asked.address, what)
    notify(notChangedSays(word, answer), none ? 'info' : 'error')
    return
  }
  const shown = await showCopy(asked, answer, TAKES[word].says(asked.host, whichCopy(answer.card.fetched, left)))
  noteMovedOut(asked.address, left)
  if ('says' in shown) notify(shown.says, 'error')
  // The copy was changed on the server whether or not a tab could be opened for it: that is said under a busy hand too.
  else if (!shown.opened) notify(CHANGED_UNOPENED)
}

/**
 * Takes the changed diagram that a check found: it becomes the copy, and opens in a new tab beside the one that
 * shows the copy before it. Nothing is sent where no tab can be made. Never rejects.
 */
export async function takeUpdate(asked: LinkAddress): Promise<void> {
  const full = whyNoTab()
  if (full !== undefined) notify(full)
  else await changeCopy('update', asked)
}

/**
 * Has the two kept copies change places: the copy from before the last update is the copy again, or the updated
 * one after a step back. Its own tab comes to the front where one still shows it. Never rejects.
 */
export async function takePrevious(asked: LinkAddress): Promise<void> {
  // As for an update, nothing is sent where the copy that would come could be shown in no tab.
  const full = secondCopyHasTab(asked.address) ? undefined : whyNoTab()
  if (full !== undefined) notify(full)
  else await changeCopy('previous', asked)
}
