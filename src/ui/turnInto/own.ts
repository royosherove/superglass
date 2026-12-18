import type { NodeItem, ShapeKind } from '../../model/types'
import { basicEntries } from '../rail/families'
import type { LibraryEntry } from '../rail/library'
import { entryOf, NOT_OFFERED, offered, regionsOffered } from '../wrap/chooser'
import type { KindChoice } from '../wrap/chooser'

/**
 * What the dialog of "Change shape…" offers for the selected shapes and what they already are, as a choice of
 * its list: the row it opens on, and the choice that changes nothing. Pure.
 */

/** A picture is given to a shape from a file: no list offers it, and "Change shape to" in the menu bar has none. */
const NO_OUTLINE: readonly ShapeKind[] = ['image']

/** True for a zone, a text, a sticky note and a picture: what is offered no shape that holds a diagram. */
const outlineOnly = (node: NodeItem): boolean => NOT_OFFERED.includes(node.kind)

export interface Offer {
  /** The rows of the list, in its order. */
  entries: LibraryEntry[]
  /** What the shapes all are, or null where they are of several sorts. */
  own: KindChoice | null
  /** True where the list is the basic outlines alone: one of the shapes is a text, a note or a picture, or a zone stands beside another sort. */
  outlinesOnly: boolean
  /** True where the list is the ready-made zones and then the basic outlines: every shape is a zone. */
  zones: boolean
}

/**
 * The list for these shapes. Every ready-made shape with every basic outline "Change shape to" has (the note,
 * the text and the zone close the basic shapes); the basic outlines come first for shapes that are one, and in
 * Basic. Where every shape is a zone: the ready-made zones, then the basic outlines. Where one of the shapes is
 * a text, a note or a picture, or a zone stands beside another sort: the basic outlines alone.
 */
export function offerFor(nodes: readonly NodeItem[], themeId: string, basic: boolean): Offer {
  if (nodes.some(outlineOnly)) {
    const zones = nodes.every((node) => node.kind === 'zone')
    const outlines = basicEntries().filter((entry) => !NO_OUTLINE.includes(entry.kind))
    const entries = zones ? [...regionsOffered(themeId), ...outlines] : outlines
    return { entries, own: sharedChoice(nodes, entries, themeId), outlinesOnly: !zones, zones }
  }
  const own = sharedChoice(nodes, offered(themeId, false, NO_OUTLINE), themeId)
  return { entries: offered(themeId, basic || (own !== null && 'kind' in own), NO_OUTLINE), own, outlinesOnly: false, zones: false }
}

/** What one shape is: the ready-made shape it was made as, where the list still has it (AWS's services among them), else its outline. */
export function ownChoice(node: NodeItem, entries: readonly LibraryEntry[], themeId: string): KindChoice {
  const made: KindChoice | null = node.concept ? { concept: node.concept } : null
  return made && entryOf(entries, made, themeId) ? made : { kind: node.kind }
}

function same(a: KindChoice, b: KindChoice): boolean {
  return 'concept' in a ? 'concept' in b && a.concept === b.concept : 'kind' in b && a.kind === b.kind
}

/** What the shapes all are, or null where they are of several sorts. */
export function sharedChoice(nodes: readonly NodeItem[], entries: readonly LibraryEntry[], themeId: string): KindChoice | null {
  const [first, ...rest] = nodes.map((node) => ownChoice(node, entries, themeId))
  return first && rest.every((other) => same(first, other)) ? first : null
}
