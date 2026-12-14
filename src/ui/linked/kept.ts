import type { LinkAddress } from '../../model/linkAddress'
import { notify } from '../../persistence/notify'
import { askLinked } from '../../remote/linked'
import { mayAskServer } from '../agent/agent'
import { handIsBusy } from '../docTabs/swap'
import { askAbout, beginLook, endQuestion } from './ask'
import { checkBehind } from './check'
import { showCopy } from './onStage'
import { refusalSays } from './words'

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
 */

/**
 * Opens the kept copy of the address a person pressed on, or asks them about the address where none is kept.
 * Never rejects.
 *
 * @param namedByHost a host named this address in place of the one a shape links to: the question says so
 */
export async function goKept(asked: LinkAddress, namedByHost = false): Promise<void> {
  if (handIsBusy()) return
  if (!mayAskServer()) {
    notify(refusalSays({ why: 'no-server' }), 'error')
    return
  }
  const look = beginLook()
  const answer = await askLinked('open', asked.address, look)
  // A new press, or the question that was left, ended this look: what it found opens nothing.
  if (answer === null || look.aborted) return
  if ('document' in answer) {
    const shown = await showCopy(asked, answer)
    if ('says' in shown) notify(shown.says, 'error')
    // A copy that stands is the answer to the question that led here, about the address a host named this one for.
    else if (shown.opened) {
      endQuestion()
      void checkBehind(asked)
    }
  } else if (answer.why === 'no-copy') askAbout(asked, namedByHost)
  else notify(refusalSays(answer), 'error')
}
