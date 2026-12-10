import { CONCEPT_GROUPS, CONCEPTS, SHIPPED_PACKS } from '../../model/defaults'
import { GENERAL_GROUPS } from './families'
import type { Family } from './families'

/**
 * The groups of shapes by pack: one for every pack that ships shapes (a folder of builtin/), under the pack's own
 * name. Pure, so the Library only has to draw them.
 */

export interface PackGroup extends Family {
  /** The pack's folder under builtin/. */
  pack: string
  /** The pack's own sentence. */
  about: string
}

type ShippedPack = (typeof SHIPPED_PACKS)[number]

/** The category a pack stands beside: the one its first shape says. */
const besideCategory = (pack: ShippedPack): string => pack.shapes[0].group

/** Where a pack's first shape stands in the catalogue. */
const firstPlace = (pack: ShippedPack): number => CONCEPTS.findIndex((concept) => concept.id === pack.shapes[0].id)

/**
 * A pack named as a category stands where the category stands; any other right after the pack of its first
 * shape's category, two such in the catalogue's order of their first shapes; one whose category has no pack, last.
 */
function inOrder(packs: readonly ShippedPack[]): ShippedPack[] {
  const named = CONCEPT_GROUPS.flatMap((category) => packs.filter((pack) => pack.name === category))
  const others = packs.filter((pack) => !named.includes(pack)).sort((a, b) => firstPlace(a) - firstPlace(b))
  const homeless = others.filter((pack) => !named.some((home) => home.name === besideCategory(pack)))
  return [...named.flatMap((home) => [home, ...others.filter((pack) => besideCategory(pack) === home.name)]), ...homeless]
}

/** Every pack that ships shapes, in the Library's order, with its shapes in the catalogue's order. */
export function packGroups(): PackGroup[] {
  return inOrder(SHIPPED_PACKS.filter((pack) => pack.shapes.length > 0)).map((pack) => ({
    group: pack.name,
    pack: pack.id,
    about: pack.about,
    concepts: pack.shapes,
  }))
}

/** The name of the pack a shape ships in, or null when no pack has it (or it is not a shape at all). */
export function packOfConcept(conceptId: string | null | undefined): string | null {
  return packGroups().find((pack) => pack.concepts.some((concept) => concept.id === conceptId))?.group ?? null
}

/** Whether a pack is one of the general-purpose vocabularies: the pack named as the family Flow or as Architecture. */
export function isGeneralPack(group: string): boolean {
  return GENERAL_GROUPS.includes(group)
}
