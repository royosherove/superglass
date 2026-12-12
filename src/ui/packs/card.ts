import type { Pack } from '../../extend/packs/client'
import { packBrings, packNameAmong } from '../myShapes/packs'
import type { NewPacksCard } from './raised'
import { showPackSays } from './show'

/** How many packs the card names where several came: the others are counted. */
const NAMED_MOST = 2

const count = (packs: number): string => packs.toLocaleString('en-US')

/**
 * The words of the card for the packs that are new, among the packs listed with them. One pack: its name and
 * what it brings, both as "My shapes…" says them, so the two can never say two things of one pack. Several:
 * how many, and the names of the first two. A press shows the first.
 */
export function cardOf(fresh: readonly [Pack, ...Pack[]], listed: readonly Pack[]): NewPacksCard {
  const [first] = fresh
  const names = fresh.slice(0, NAMED_MOST).map((pack) => packNameAmong(pack, listed)).join(', ')
  const more = fresh.length - NAMED_MOST
  const shows = { press: showPackSays(first), folder: first.id }
  if (fresh.length === 1) return { heading: 'New pack installed', names, brings: packBrings(first), ...shows }
  return { heading: `${count(fresh.length)} new packs installed`, names: more > 0 ? `${names} and ${count(more)} more` : names, brings: null, ...shows }
}
