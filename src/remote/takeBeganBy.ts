import { useTake } from '../record/takeSession'

/**
 * Who began the take in hand: a program, by the word "start" of ./recordAsked.ts, or the person, by their press
 * on Record. A take that the person began is theirs to forget: a program does not discard it, and does not take
 * the tab out of Basic under it. The fact is set when the take begins and cleared by a watch of the take the
 * moment none is in hand, so it never outlives its take. A take that a program began stays one that a program
 * began, whatever the person then does in it. A kept take that the person takes from the list of recordings
 * comes into an empty hand (../record/takeSession.ts), so it is the person's, whoever began the take before it.
 */

let byProgram = false

useTake.subscribe((session) => {
  if (session.phase === 'idle') byProgram = false
})

/** Says of the take that has just begun that a program began it. Nothing where no take is in hand. */
export function programBeganTake(): void {
  if (useTake.getState().phase !== 'idle') byProgram = true
}

/** True while a take that the person began is in hand: being recorded, held, played or saved. */
export function personsTakeInHand(): boolean {
  return useTake.getState().phase !== 'idle' && !byProgram
}

/** What a list that would forget the person's take is refused with. */
export const WOULD_FORGET_PERSONS_TAKE =
  'The person began a take on that tab, and leaving the Basic interface would forget it, so nothing was changed. Send the command again without the interface, or after the person has saved or discarded the take.'

/**
 * True for a list of a program that would forget a take that the person began: one of its actions takes the tab
 * out of Basic, where the tab Record goes off and its take with it.
 */
export function wouldForgetPersonsTake(actions: readonly unknown[]): boolean {
  if (!personsTakeInHand()) return false
  return actions.some((action) => {
    if (typeof action !== 'object' || action === null) return false
    const { type, mode } = action as { type?: unknown; mode?: unknown }
    return type === 'factory' && mode === 'factory'
  })
}
