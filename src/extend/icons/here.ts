import { hasTaker, registerTaker } from '../taking'
import { iconsKind } from './kind'
import { keepShelfSetsAtRest } from './rest'
import { take } from './take'

/**
 * Icon sets in a process that has no page (the server's, the command line's on a folder): the pure taker,
 * registered at hand, and the shelf's sets that nobody draws kept at rest. What such a process answers of sets
 * is then what a tab shows: the catalogue lists an added set, a drawing can be put in it, and a shape added to a
 * drawing of the set is the set's in size and colour.
 *
 * Not lazy, as a tab's taker is: the server's shelf does not wait for what is taken in, and with the taker at
 * hand that is done before the next request is read. Once in a process: a second call does nothing.
 */
export function takeIconSetsHere(): void {
  if (hasTaker(iconsKind.id)) return
  registerTaker(iconsKind.id, take)
  keepShelfSetsAtRest()
}
