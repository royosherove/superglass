import { packArtwork, serializeArtwork } from '../../art'
import { cloudMakers } from '../../model/cloudMakers'
import { CONCEPT_GROUPS, conceptLook, CONCEPTS, SHIPPED_PACKS } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { laidPacks } from '../myShapes/packsLaid'
import { GENERAL_GROUPS } from './families'
import type { Family } from './families'

/**
 * The groups of shapes by pack: one for every pack that ships shapes (a folder of builtin/), under the pack's own
 * name. Pure, so the Library and the rail only have to draw them.
 */

export interface PackGroup extends Family {
  /** The pack's folder under builtin/. */
  pack: string
  /** The pack's own sentence. */
  about: string
}

type ShippedPack = (typeof SHIPPED_PACKS)[number]

/** The letters and the digits of a name, small: what the packs are put in order by. */
const lettersOf = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** The Library's order: from A to Z by their names, capitals and marks not counted: "C4 model" before "Channels", "CI/CD" after it. */
function fromAToZ<Named extends { name: string }>(packs: readonly Named[]): Named[] {
  return packs
    .map((pack) => ({ pack, letters: lettersOf(pack.name) }))
    .sort((a, b) => (a.letters < b.letters ? -1 : a.letters > b.letters ? 1 : 0))
    .map(({ pack }) => pack)
}

/** The category a pack stands beside: the one its first shape says. */
const besideCategory = (pack: ShippedPack): string => pack.shapes[0].group

/** Where a pack's first shape stands in the catalogue. */
const firstPlace = (pack: ShippedPack): number => CONCEPTS.findIndex((concept) => concept.id === pack.shapes[0].id)

/**
 * The rail's order: a pack named as a category stands where the category stands; any other right after the pack
 * of its first shape's category, two such in the catalogue's order of their first shapes; one whose category has
 * no pack, last. So the categories' buttons keep their places, and a new pack stands beside its relatives.
 */
function besideRelatives(packs: readonly ShippedPack[]): ShippedPack[] {
  const named = CONCEPT_GROUPS.flatMap((category) => packs.filter((pack) => pack.name === category))
  const others = packs.filter((pack) => !named.includes(pack)).sort((a, b) => firstPlace(a) - firstPlace(b))
  const homeless = others.filter((pack) => !named.some((home) => home.name === besideCategory(pack)))
  return [...named.flatMap((home) => [home, ...others.filter((pack) => besideCategory(pack) === home.name)]), ...homeless]
}

/** The packs that ship shapes. */
const shipped = (): ShippedPack[] => SHIPPED_PACKS.filter((pack) => pack.shapes.length > 0)

/** A pack as a group of shapes, its shapes in the catalogue's order. */
const asGroup = (pack: ShippedPack): PackGroup => ({ group: pack.name, pack: pack.id, about: pack.about, concepts: pack.shapes })

/** Every pack that ships shapes, in the Library's order, with its shapes in the catalogue's order. */
export function packGroups(): PackGroup[] {
  return fromAToZ(shipped()).map(asGroup)
}

/**
 * What tells the section of an installed pack from every section of the app and from every other installed pack:
 * the pack's folder in the workspace. A pack's name is a stranger's and may be any title of the Library.
 */
export const installedSection = (folder: string): string => `packs/${folder}`

export interface InstalledGroup extends Family {
  /** The section's key (`installedSection`). */
  section: string
  /** The pack's own sentence, left out where it says none. A stranger's words: not named `about`, so that nothing takes them for a sentence of the app. */
  sentence?: string
}

/** The packs of the workspace that brought shapes, each under the name it is called by, from A to Z by that name, with its shapes as they were laid. */
export function installedPackGroups(): InstalledGroup[] {
  return fromAToZ(laidPacks()).map((pack) => ({ group: pack.name, section: installedSection(pack.folder), concepts: [...pack.shapes], ...(pack.about ? { sentence: pack.about } : {}) }))
}

/** The name of the pack a shape ships in, or null when no pack has it (or it is not a shape at all). */
export function packOfConcept(conceptId: string | null | undefined): string | null {
  return packGroups().find((pack) => pack.concepts.some((concept) => concept.id === conceptId))?.group ?? null
}

/** Whether a pack is one of the general-purpose vocabularies: the pack named as the family Flow or as Architecture. */
export function isGeneralPack(group: string): boolean {
  return GENERAL_GROUPS.includes(group)
}

/** Whether a pack holds zones alone: they go round shapes that stand already, by "Put in…", from the Library or after "/". */
const holdsZonesAlone = (pack: ShippedPack): boolean => pack.shapes.every((shape) => shape.kind === 'zone')

/**
 * The packs that stand on the left bar, in the rail's order. A pack whose folder `chosen` holds stands if it holds
 * true for it; any other pack stands unless it is a general one, Flow or Architecture, holds only zones, or its
 * small file says that it stays off (`"bar": false`).
 */
export function barPacks(chosen: Readonly<Record<string, boolean>> = {}): PackGroup[] {
  return besideRelatives(shipped())
    .filter((pack) => (Object.hasOwn(chosen, pack.id) ? chosen[pack.id] : !isGeneralPack(pack.name) && !holdsZonesAlone(pack) && pack.bar !== false))
    .map(asGroup)
}

/** The packs of the services of one cloud maker each (`cloudMakers`), in the order in which they join the bar. The Library lists them last, after AWS. */
export function cloudMakerPacks(): PackGroup[] {
  const makers = cloudMakers()
  return besideRelatives(shipped())
    .filter((pack) => makers.includes(pack))
    .map(asGroup)
}

/** The words over the area that ends the Library's index and the names of the simple UI's list of shapes: AWS, then each pack of a cloud maker's services. */
export const CLOUD_AREA = 'Cloud services'

/** The mark that ends the drawn name of a row that opens a list of its own, as “Shape…” ends: the one character of three dots. */
export const OPENS = '…'

/** What a screen reader hears of such a row before the press: its name, the count that it draws, and that it opens a list of its own. */
export const heardAsDoor = (name: string, count: number): string => `${name} ${count}, opens its own list`

/** The last word of the name of a cloud maker's pack, which the word over their area says already. */
const SERVICES = ' services'

/**
 * What a row of the area of cloud makers draws for a pack: its maker alone, the pack's name less its last word
 * "services", so that the name stands whole beside its count. A name that ends otherwise is given whole.
 */
export function makerAlone(name: string): string {
  return name.endsWith(SERVICES) ? name.slice(0, -SERVICES.length) : name
}

const CATEGORIES: readonly string[] = CONCEPT_GROUPS

/** Whether a pack is named as a category of the catalogue, as Agents and Harnesses are; Kiro and "C4 model" are not. */
const isNamedAsCategory = (pack: Family): boolean => CATEGORIES.includes(pack.group)

/** What an icon draws for a shape in the icon set `themeId`: the set's picture of it, or its outline in its colour where the set has none. */
function drawnAs(concept: ConceptSpec, themeId: string): string {
  const look = conceptLook(concept, themeId)
  const picture = packArtwork(look.art)
  return picture ? serializeArtwork(picture) : `${look.kind} ${look.style.fill}`
}

/**
 * The shape that the icon of each of `packs` shows before anything was used from its pack, by the pack's name.
 * A pack named as a category shows its first shape, as the category's icon always did. Any other pack shows its
 * first shape that draws like the icon of no pack named as a category and of no pack before it, so that its
 * icon repeats no other; where it has no such shape, its first.
 */
export function shownBeforeUse(packs: readonly Family[], themeId: string): ReadonlyMap<string, string> {
  const drawn = new Set(packs.filter(isNamedAsCategory).map((pack) => drawnAs(pack.concepts[0], themeId)))
  const shown = new Map<string, string>()
  for (const pack of packs) {
    const [first] = pack.concepts
    const shape = isNamedAsCategory(pack) ? first : (pack.concepts.find((concept) => !drawn.has(drawnAs(concept, themeId))) ?? first)
    drawn.add(drawnAs(shape, themeId))
    shown.set(pack.group, shape.id)
  }
  return shown
}
