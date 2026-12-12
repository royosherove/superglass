import type { Pack } from '../../extend/packs/client'
import { cardOf } from './card'
import { newPacks } from './newPacks'
import { raiseCard } from './raised'

/**
 * Shows the card for the packs of a list that are new since the list before it, one card for all of them, in
 * place of a card that stands. No card where none is new. `before` is the folders of the list before; null
 * while none came.
 */
export function raiseForNewPacks(before: ReadonlySet<string> | null, listed: readonly Pack[]): void {
  const [first, ...rest] = newPacks(before, listed)
  if (first !== undefined) raiseCard(cardOf([first, ...rest], listed))
}
