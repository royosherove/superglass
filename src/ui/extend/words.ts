import type { Listed } from '../../extend/listing'
import type { KindRow } from '../../extend/kinds'
import type { TakenOut } from '../../extend/known'
import { whenSaid } from '../../model/whenSaid'
import type { Notice } from './open'

/** The words of File, Extensions and of the card that asks. One place, so that both say a thing one way. */

export const PAGE_ONLY = 'Kept until this page closes: there is no workspace here.'

/** "Ask the agent for more: "make me a view that ..."." from the kinds that are registered: the app offers no other. */
export function headOf(kinds: readonly KindRow[]): string {
  const asks = kinds.map((kind) => `"${kind.ask}"`).join(', ')
  return asks === '' ? 'What this app is made of, and what you added.' : `What this app is made of, and what you added. Ask the agent for more: ${asks}.`
}

/** The line that leads to the dialog which says how each of these is made, here and in Settings, Icon packs: it ends in the button that opens it. */
export const MAKE_YOUR_OWN = 'Make your own:'

/** "the agent, 07:10" and "from a file, just now": who made a row of the list, and when. */
export function madeBy(row: Pick<Listed, 'by' | 'changed'>, now?: Date): string {
  const who = row.by === 'agent' ? 'the agent' : 'from a file'
  const when = whenSaid(row.changed, now)
  return when === '' ? who : `${who}, ${when}`
}

const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'An' : 'A')

/** The card's head: "A view, made by the agent just now" and "A view, from a file just now". */
export function offerHead(kind: KindRow | undefined, row: Pick<Listed, 'by' | 'changed'>, now?: Date): string {
  const what = kind ? kind.name.toLowerCase() : 'extension'
  const who = row.by === 'agent' ? 'made by the agent' : 'from a file'
  const when = whenSaid(row.changed, now)
  return `${article(what)} ${what}, ${who}${when === '' ? '' : ` ${when}`}`
}

/** A row under "Offered": "A view, made by the agent." */
export function offeredSaid(kind: KindRow | undefined, row: Pick<Listed, 'by'>): string {
  const what = kind ? kind.name.toLowerCase() : 'extension'
  return `${article(what)} ${what}, ${row.by === 'agent' ? 'made by the agent' : 'from a file'}.`
}

/** A member whose part of the app failed, in one sentence: "Costs could not be shown: There is no room for it." */
export function troubleSaid(name: string, trouble: string): string {
  return `${name} ${trouble}${/[.!?]$/.test(trouble) ? '' : '.'}`
}

export function addedToast(name: string): string {
  return `${name} is added. File, Extensions switches it off or takes it out.`
}

const AGENT_DID: Record<Notice['what'], string> = { changed: 'Updated', back: 'Updated', removed: 'Taken out', on: 'Switched on', off: 'Switched off' }

/** What an agent did to something that was added: "Updated by an agent: Costs.", "Switched off by an agent: Costs.". */
export function noticeSaid(notice: Pick<Notice, 'name' | 'what'>): string {
  return `${AGENT_DID[notice.what]} by an agent: ${notice.name}.`
}

/** A row under "Taken out": what went was part of the app, or was an offer that nobody had added. */
export function takenOutSaid(one: Pick<TakenOut, 'accepted'>): string {
  return one.accepted ? 'Taken out of this app.' : 'An offer that was withdrawn.'
}
