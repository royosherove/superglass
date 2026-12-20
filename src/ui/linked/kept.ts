import type { LinkAddress } from '../../model/linkAddress'
import type { ID } from '../../model/types'
import { notify } from '../../persistence/notify'
import { useDoc } from '../../store/docStore'
import { askLinked } from '../../remote/linked'
import { mayAskServer } from '../agent/agent'
import { handIsBusy } from '../docTabs/swap'
import { askAbout, beginLook, endQuestion } from './ask'
import { checkBehind } from './check'
import { showCopy } from './onStage'
import { LINK_CHANGED_TO_COPY, linkChangedSays, refusalSays } from './words'

/**
 * A PERSON'S OWN PRESS ON A DIAGRAM SHAPE THAT LINKS TO THE WEB, as `goInsideByPress` hands it on (./goInside.ts).
 *
 * The press first asks the app's server for the copy that the workspace keeps of that address. The request goes
 * to the server on this computer and reaches no host. Where a copy is kept it opens at once, with no question:
 * the app's line says where the copy came from, and whether this server downloaded it. Behind the opened copy
 * the app asks the diagram's host whether it has changed, only where the person said yes to that for this
 * address and once a day at the most (`checkBehind` of ./check.ts). Only where no copy is kept is the person
 * asked whether to download one.
 *
 * A page that no Superglass server serves sends nothing: whoever serves its files would be told the address.
 *
 * The press may be the one that just linked the shape to this address, which a host named (./LinkedQuestion.tsx).
 * The question that stood then names the old host. Where no question about the new address follows, that one
 * ends and the app says in one line that the link changed and that Undo brings the old one back. Where one
 * follows, it is told that the link was just written, and says so itself.
 */

/**
 * Opens the kept copy of the address a person pressed on, or asks them about the address where none is kept.
 * Never rejects.
 *
 * @param namedByHost a host named this address in place of the one a shape links to: the question says so
 * @param shape the shape that was pressed and links to this address: the question is told which one it is,
 *   unless another drawing came onto the stage while the server answered
 * @param justLinked the press just linked the shape to this address
 */
export async function goKept(asked: LinkAddress, namedByHost = false, shape?: ID, justLinked = false): Promise<void> {
  if (handIsBusy()) return
  /** Nothing opens and nothing is asked, and `why` says why, where there is something to say. */
  const nothing = (why?: string): void => {
    if (justLinked) endQuestion()
    const changed = justLinked ? linkChangedSays(asked.host) : undefined
    if (why !== undefined) notify(changed === undefined ? why : `${changed} ${why}`, 'error')
    else if (changed !== undefined) notify(changed)
  }
  if (!mayAskServer()) {
    nothing(refusalSays({ why: 'no-server' }))
    return
  }
  const drawing = useDoc.getState().doc.id
  const look = beginLook()
  const answer = await askLinked('open', asked.address, look)
  // A new press, or the question that was left, ended this look: what it found opens nothing. A link that was
  // written stays, so the app says that, and whatever question stands by now is left alone.
  if (answer === null || look.aborted) {
    if (justLinked) notify(linkChangedSays(asked.host))
    return
  }
  if ('document' in answer) {
    const shown = await showCopy(asked, answer, undefined, justLinked ? LINK_CHANGED_TO_COPY : undefined)
    if ('says' in shown) nothing(shown.says)
    // A copy that stands is the answer to the question that led here, about the address a host named this one for.
    else if (shown.opened) {
      endQuestion()
      void checkBehind(asked)
    } else nothing()
  } else if (answer.why === 'no-copy') {
    // The question does not come while a label is typed or where no tab can be made.
    if (!askAbout(asked, namedByHost, useDoc.getState().doc.id === drawing ? shape : undefined, justLinked)) nothing()
  } else nothing(refusalSays(answer))
}
