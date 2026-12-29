import type { LinkAddress } from '../../model/linkAddress'
import type { ID } from '../../model/types'
import { notify } from '../../persistence/notify'
import { useDoc } from '../../store/docStore'
import { shapeOnStage } from '../../store/shapeOnStage'
import type { Toast } from '../../store/uiStore'
import { askLinked } from '../../remote/linked'
import { mayAskServer } from '../agent/agent'
import { handIsBusy } from '../docTabs/swap'
import { askAbout, beginLook, endQuestion } from './ask'
import { checkBehind } from './check'
import { linesAreFull } from './linesOfApp'
import { showCopy } from './onStage'
import { linkChangedSays, linkChangedToCopySays, refusalSays, SERVER_SILENT } from './words'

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
 * ends and the app says in one line which shape's link changed and that Undo brings the old one back. Where
 * the app already shows as many lines as it shows at once, each waiting to be closed, that line waits too, so
 * that it is shown. Where a question follows, it is told that the link was just written, and says so itself. The question that stood at such a
 * press waits for the look, so that look has a bound: past it the question ends, and the line says that the
 * server has not answered.
 */

/**
 * The tone of the line that says a shape's link changed: `calm`, or the tone that waits to be closed and is the
 * last to make way, where a line that goes by itself would find no room among the lines of the app.
 */
const toneOfChange = (calm: Toast['tone']): Toast['tone'] => (linesAreFull() ? 'error' : calm)

/** How long the look for a kept copy may take after a press that linked the shape, in milliseconds. */
export const LOOK_BOUND_MS = 10_000

/** What `answer` comes to, or 'silent' where it has not come after `ms`. */
async function within<T>(ms: number, answer: Promise<T>): Promise<T | 'silent'> {
  let bound: ReturnType<typeof setTimeout> | undefined
  const silent = new Promise<'silent'>((resolve) => {
    bound = setTimeout(() => resolve('silent'), ms)
  })
  try {
    return await Promise.race([answer, silent])
  } finally {
    clearTimeout(bound)
  }
}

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
  // The drawing of the press: a copy that opens takes its place on the stage.
  const { doc } = useDoc.getState()
  const { id: drawing, name: drawingName } = doc
  const pressed = shape === undefined ? undefined : doc.nodes[shape]
  /** The name that the stage drew of the shape at the press. */
  const shapeName = pressed ? shapeOnStage(doc, pressed).label : ''
  /** Nothing opens and nothing is asked, and `why` says why, where there is something to say. */
  const nothing = (why?: string): void => {
    if (justLinked) endQuestion()
    const changed = justLinked ? linkChangedSays(shapeName, asked.host) : undefined
    if (why !== undefined) notify(changed === undefined ? why : `${changed} ${why}`, 'error')
    else if (changed !== undefined) notify(changed, toneOfChange('info'))
  }
  if (!mayAskServer()) {
    nothing(refusalSays({ why: 'no-server' }))
    return
  }
  const look = beginLook()
  const asking = askLinked('open', asked.address, look)
  const answer = await (justLinked ? within(LOOK_BOUND_MS, asking) : asking)
  // A new press, or the question that was left, ended this look: what it found opens nothing. A link that was
  // written stays, so the app says that, and whatever question stands by now is left alone.
  if (answer === null || look.aborted) {
    if (justLinked) notify(linkChangedSays(shapeName, asked.host), toneOfChange('info'))
    return
  }
  if (answer === 'silent') {
    nothing(SERVER_SILENT)
    return
  }
  if ('document' in answer) {
    const shown = await showCopy(asked, answer, undefined, justLinked ? { says: linkChangedToCopySays(shapeName, drawingName), tone: toneOfChange('success') } : undefined)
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
