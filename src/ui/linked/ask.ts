import { create } from 'zustand'
import type { LinkAddress } from '../../model/linkAddress'
import { tabCanBeMade } from '../docTabs/linked'
import { handIsBusy } from '../docTabs/swap'

/**
 * The question a person is asked before a linked diagram is downloaded from the web: which address it is
 * about, while it is open, and whether a host named that address in place of the one the shape links to. One
 * question at a time; a new address takes the place of the one before.
 */
export const useLinkedQuestion = create<{ asked: LinkAddress | null; namedByHost: boolean }>()(() => ({ asked: null, namedByHost: false }))

/**
 * Opens the question for an address. Nothing happens while a shape is in hand or a label is typed. Where no tab
 * can be made for the diagram, the app says what "New tab" says then and asks nothing: a yes could open nothing.
 */
export function askAbout(asked: LinkAddress, namedByHost = false): void {
  if (handIsBusy() || !tabCanBeMade()) return
  useLinkedQuestion.setState({ asked, namedByHost })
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
  useLinkedQuestion.setState({ asked: null, namedByHost: false })
}
