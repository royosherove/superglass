import { create } from 'zustand'
import { toast } from '../../commands/context'
import { useUI } from '../../store/uiStore'
import { readingTime } from '../chrome/toastTiming'
import { cardForm } from './form'
import { useCardOpen } from './open'
import { cardOnStage } from './shown'

/**
 * What is said about a step: why one cannot be made, and that Step into took the scenario's own piece in hand.
 *
 * A message of the app stands at the foot of the stage, which is where the stepping card stands: it lay on the
 * card's second and third lines for as long as it showed. So while the card is on the stage with those lines,
 * the card says the sentence itself, in their room, and no message is sent. With the card away it is a message as before; and where
 * the card is its first line and its buttons (./form.ts: folded, and in Story and Observe), with the messages
 * standing above it.
 */

/** The sentence the card says in the room of its second and third lines; null where it says its own. */
export const useSaid = create<{ said: string | null }>()(() => ({ said: null }))

let goes: ReturnType<typeof setTimeout> | null = null

/** Takes back what the card says about a step: it was read, or the next step is made. */
export function unsay(): void {
  if (goes !== null) clearTimeout(goes)
  goes = null
  if (useSaid.getState().said !== null) useSaid.setState({ said: null })
}

/** Says a sentence about a step: on the card where it has the room for it, else as a message of the app. It stays as long as a message would. */
export function say(sentence: string): void {
  if (!cardOnStage() || cardForm(useUI.getState().factoryView, useCardOpen.getState().open) !== 'whole') {
    toast(sentence)
    return
  }
  unsay()
  useSaid.setState({ said: sentence })
  goes = setTimeout(unsay, readingTime(sentence, 'info') ?? 0)
}
