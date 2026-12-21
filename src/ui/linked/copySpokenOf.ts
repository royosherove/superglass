import { onlySelectedNode, untoast } from '../../commands/context'
import type { LinkAddress } from '../../model/linkAddress'
import { addressLinkedBy } from '../../model/linkedDiagram'
import { notify } from '../../persistence/notify'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { copyInFront } from './opened'

/**
 * THE ADDRESS THAT THE COMMANDS ABOUT A KEPT COPY SPEAK OF, AND THE MESSAGE OF A CHANGE THAT OFFERS ONE OF THEM.
 *
 * A message of the app offers a command by its id, and the button beside it runs that command as the list of
 * commands does: the command reads at the press which address it speaks of. The message that a linked diagram
 * has changed online is said of one address. So it offers the command that takes the change only while that
 * command speaks of the same address, and it is taken back the moment the command speaks of another: a press
 * on its button never takes the change of an address that the message was not said of.
 */

/**
 * The web address that the commands about a kept copy speak of: the one the selected Diagram shape links to,
 * else the address of the kept copy that stands in front.
 */
export function copyAddress(): LinkAddress | undefined {
  return addressLinkedBy(onlySelectedNode() ?? undefined) ?? copyInFront()
}

/** The command that takes a changed diagram (src/commands/defs/diagrams.ts). */
const TAKES_THE_CHANGE = 'diagram.updateLinked'

/** What ends the hearing behind each sentence that offers the command, by its words. */
const hearings = new Map<string, () => void>()

const idOf = (sentence: string): number | undefined => useUI.getState().toasts.find((up) => up.message === sentence)?.id

/**
 * Hears, from the saying of the sentence on, what the command speaks of: the selection and the drawing in
 * front. The moment that is another address than the one the sentence was said of, the sentence is taken back.
 *
 * The page may show a message for longer than the store keeps it, so the hearing does not end with the store's
 * own message. It ends when it took the sentence back, and when the same sentence was said anew: that saying
 * stands in its place wherever it was shown.
 */
function hearWhatIsSpokenOf(asked: LinkAddress, sentence: string): void {
  const said = idOf(sentence)
  const end = (): void => {
    for (const stop of stops) stop()
    hearings.delete(sentence)
  }
  const look = (): void => {
    const up = idOf(sentence)
    const spoken = copyAddress()
    if (up !== undefined && up !== said) end()
    else if (spoken !== undefined && spoken.address !== asked.address) {
      end()
      untoast(sentence)
    }
  }
  const stops = [useUI.subscribe(look), useDoc.subscribe(look)]
  hearings.set(sentence, end)
}

/**
 * Says that the diagram at the address has changed online and waits to be taken. The sentence names the command
 * and where to find it, and is true without a button. Where the command speaks of that address now, the
 * message offers it too: the store keeps the first of a sentence that is up, with or without what it offered,
 * so the standing sentence is taken back first and said anew.
 */
export function sayChangeWaits(asked: LinkAddress, sentence: string): void {
  if (copyAddress()?.address !== asked.address) return notify(sentence)
  hearings.get(sentence)?.()
  untoast(sentence)
  notify(sentence, 'info', TAKES_THE_CHANGE)
  hearWhatIsSpokenOf(asked, sentence)
}
