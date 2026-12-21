import { create } from 'zustand'
import type { LinkAddress } from '../../model/linkAddress'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { tabCanBeMade } from '../docTabs/linked'
import { handIsBusy } from '../docTabs/swap'

/**
 * The question a person is asked before a linked diagram is downloaded from the web: which address it is
 * about, while it is open, whether a host named that address in place of the one the shape links to, and the
 * shape whose press opened it with the drawing that shape is of, where a press on a shape did. Where the press
 * that led to it just linked that shape to the address, the question knows that too. One question at a time; a
 * new address takes the place of the one before.
 */
export const useLinkedQuestion = create<{ asked: LinkAddress | null; namedByHost: boolean; shape?: ID; drawing?: string; justLinked?: true }>()(() => ({
  asked: null,
  namedByHost: false,
}))

/** Whether a question stands now: what could change a kept copy waits until it is answered. */
export const questionStands = (): boolean => useLinkedQuestion.getState().asked !== null

/**
 * Opens the question for an address. Nothing happens while a shape is in hand or a label is typed. Where no tab
 * can be made for the diagram, the app says what "New tab" says then and asks nothing: a yes could open nothing.
 *
 * @param shape the shape that was pressed, a shape of the drawing on the stage
 * @param justLinked the press that led here just linked the shape to this address
 * @returns whether the question came
 */
export function askAbout(asked: LinkAddress, namedByHost = false, shape?: ID, justLinked = false): boolean {
  if (handIsBusy() || !tabCanBeMade()) return false
  useLinkedQuestion.setState({ asked, namedByHost, shape, drawing: shape === undefined ? undefined : useDoc.getState().doc.id, justLinked: justLinked || undefined })
  return true
}

/** The look for a kept copy that a press began, while the server has not answered it. */
let look: AbortController | undefined

/** A press begins a look for a kept copy, and the look of the press before it ends. What ends the look ends its request. */
export function beginLook(): AbortSignal {
  look?.abort()
  look = new AbortController()
  return look.signal
}

/**
 * The question is answered or left: nothing is asked any more. A look for a kept copy that the question began
 * ends with it, so its answer opens nothing after the person left.
 */
export function endQuestion(): void {
  look?.abort()
  useLinkedQuestion.setState({ asked: null, namedByHost: false, shape: undefined, drawing: undefined, justLinked: undefined })
}
