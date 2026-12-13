import type { Pack } from '../../extend/packs/client'
import { insideCurlyMarks } from '../../model/line'
import { packBrings, packNameAmong } from '../myShapes/packs'
import type { NewPacksCard } from './raised'
import { showPackSays } from './show'

/** How many packs the card names where several came: the others are counted. */
const NAMED_MOST = 2

const count = (packs: number): string => packs.toLocaleString('en-US')

/**
 * A pack's name as the card says it: what "My shapes…" calls the pack among the listed ones, whole, between
 * curly quotation marks that it cannot close. The name is a stranger's text: a listener hears it between the
 * marks, and by them the card finds it and draws it in a chip of its own (`namesInParts`).
 */
const inMarks = (pack: Pack, listed: readonly Pack[]): string => `“${insideCurlyMarks(packNameAmong(pack, listed))}”`

/** A part of the line of the names: words of the app, or the name of a pack with the comma that the app sets right after it, if it sets one. */
export type NamesPart = { says: string } | { name: string; then: string }

/**
 * The line of the names in its parts, in order: what stands between a pair of curly marks is a name, whole, and
 * everything else is the app's. A name holds no such mark (`inMarks`), so no letter of it is among the app's words.
 */
export function namesInParts(names: string): NamesPart[] {
  const parts: NamesPart[] = []
  const texts = names.split(/“([^“”]*)”(,?)/)
  for (let at = 0; at < texts.length; at += 3) {
    if (texts[at] !== '') parts.push({ says: texts[at] })
    if (at + 1 < texts.length) parts.push({ name: texts[at + 1], then: texts[at + 2] })
  }
  return parts
}

/**
 * The words of the card for the packs that are new, among the packs listed with them. One pack: the word Pack
 * and its name in marks, and what it brings as "My shapes…" says it. Several: how many, the word Packs and the
 * names of the first two, each in marks of its own; the others are counted after them. A press shows the first.
 */
export function cardOf(fresh: readonly [Pack, ...Pack[]], listed: readonly Pack[]): NewPacksCard {
  const [first] = fresh
  const named = fresh.slice(0, NAMED_MOST).map((pack) => inMarks(pack, listed)).join(', ')
  const more = fresh.length - NAMED_MOST
  const shows = { press: showPackSays(first), folder: first.id }
  if (fresh.length === 1) return { heading: 'New pack installed', names: `Pack ${named}`, brings: packBrings(first), ...shows }
  return { heading: `${count(fresh.length)} new packs installed`, names: more > 0 ? `Packs ${named} and ${count(more)} more` : `Packs ${named}`, brings: null, ...shows }
}
